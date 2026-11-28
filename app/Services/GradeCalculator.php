<?php

namespace App\Services;

use App\Models\Assignment;
use App\Models\AttendanceRecord;
use App\Models\AttendanceSession;
use App\Models\CourseClass;
use App\Models\Grade;
use App\Models\GradeScale;
use App\Models\QuizAttempt;
use App\Models\Submission;

class GradeCalculator
{
    public const DEFAULT_WEIGHTS = [
        'presensi' => 10,
        'tugas' => 25,
        'kuis' => 15,
        'uts' => 25,
        'uas' => 25,
    ];

    public static function validateWeights(array $weights): bool
    {
        $keys = ['presensi', 'tugas', 'kuis', 'uts', 'uas'];
        $total = 0;

        foreach ($keys as $key) {
            $value = (int) ($weights[$key] ?? 0);
            if ($value < 0 || $value > 100) {
                return false;
            }
            $total += $value;
        }

        return $total === 100;
    }

    public static function resolveLetter(float $score): string
    {
        $scale = GradeScale::query()
            ->where('min_score', '<=', $score)
            ->where('max_score', '>=', $score)
            ->orderByDesc('min_score')
            ->first();

        if ($scale) {
            return $scale->letter;
        }

        return match (true) {
            $score >= 85 => 'A',
            $score >= 80 => 'AB',
            $score >= 70 => 'B',
            $score >= 65 => 'BC',
            $score >= 56 => 'C',
            $score >= 45 => 'D',
            default => 'E',
        };
    }

    public static function recalculateClass(CourseClass $courseClass): void
    {
        $courseClass->loadMissing('rps');
        $weights = $courseClass->rps?->weights ?? self::DEFAULT_WEIGHTS;

        $totalSessions = AttendanceSession::query()
            ->where('class_id', $courseClass->id)
            ->count();

        $assignmentIds = Assignment::query()
            ->where('class_id', $courseClass->id)
            ->pluck('id');

        $quizIds = $courseClass->quizzes()->pluck('id');

        $enrollments = $courseClass->enrollments()
            ->where('status', 'aktif')
            ->get();

        foreach ($enrollments as $enrollment) {
            $studentId = $enrollment->student_id;

            $grade = Grade::query()->firstOrNew([
                'class_id' => $courseClass->id,
                'student_id' => $studentId,
            ]);

            if ($totalSessions > 0) {
                $presentCount = AttendanceRecord::query()
                    ->whereIn('attendance_session_id', AttendanceSession::query()->where('class_id', $courseClass->id)->pluck('id'))
                    ->where('student_id', $studentId)
                    ->whereIn('status', ['hadir', 'izin', 'sakit'])
                    ->count();
                $grade->presensi_score = round(($presentCount / $totalSessions) * 100, 2);
            } elseif (! $grade->exists) {
                $grade->presensi_score = 100;
            }

            if ($assignmentIds->isNotEmpty()) {
                $avgTugas = Submission::query()
                    ->whereIn('assignment_id', $assignmentIds)
                    ->where('student_id', $studentId)
                    ->whereNotNull('score')
                    ->avg('score');
                if ($avgTugas !== null) {
                    $grade->tugas_score = round((float) $avgTugas, 2);
                }
            }

            if ($quizIds->isNotEmpty()) {
                $avgKuis = QuizAttempt::query()
                    ->whereIn('quiz_id', $quizIds)
                    ->where('student_id', $studentId)
                    ->whereNotNull('submitted_at')
                    ->avg('total_score');
                if ($avgKuis !== null) {
                    $grade->kuis_score = round((float) $avgKuis, 2);
                }
            }

            $final = (
                (($grade->presensi_score ?? 0) * ($weights['presensi'] ?? 10)) +
                (($grade->tugas_score ?? 0) * ($weights['tugas'] ?? 25)) +
                (($grade->kuis_score ?? 0) * ($weights['kuis'] ?? 15)) +
                (($grade->uts_score ?? 0) * ($weights['uts'] ?? 25)) +
                (($grade->uas_score ?? 0) * ($weights['uas'] ?? 25))
            ) / 100;

            $grade->final_score = round($final, 2);
            $grade->letter_grade = self::resolveLetter($grade->final_score);
            $grade->save();
        }
    }
}
