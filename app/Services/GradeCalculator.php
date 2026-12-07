<?php

namespace App\Services;

use App\Models\Assignment;
use App\Models\AssignmentOverride;
use App\Models\AttendanceRecord;
use App\Models\AttendanceSession;
use App\Models\CourseClass;
use App\Models\Grade;
use App\Models\GradeScale;
use App\Models\QuizAttempt;
use App\Models\Submission;
use Illuminate\Support\Collection;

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

    public static function resolveLetter(float $score, ?Collection $cachedScales = null): string
    {
        if ($cachedScales !== null) {
            $scale = $cachedScales->first(fn (GradeScale $s) => (float) $s->min_score <= $score && (float) $s->max_score >= $score);
        } else {
            $scale = GradeScale::query()
                ->where('min_score', '<=', $score)
                ->where('max_score', '>=', $score)
                ->orderByDesc('min_score')
                ->first();
        }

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

        $publishedAssignments = Assignment::query()
            ->where('class_id', $courseClass->id)
            ->where('is_published', true)
            ->get(['id', 'due_at', 'max_score']);
        $assignmentIds = $publishedAssignments->pluck('id');
        $maxScoreByAsg = $publishedAssignments->pluck('max_score', 'id');

        $publishedQuizzes = $courseClass->quizzes()
            ->where('is_published', true)
            ->get(['id', 'closes_at']);
        $quizIds = $publishedQuizzes->pluck('id');

        $sessionIds = AttendanceSession::query()
            ->where('class_id', $courseClass->id)
            ->pluck('id');
        $totalSessions = $sessionIds->count();

        $enrollments = $courseClass->enrollments()
            ->where('status', 'aktif')
            ->get(['student_id']);

        if ($enrollments->isEmpty()) {
            return;
        }

        $studentIds = $enrollments->pluck('student_id');
        $scales = GradeScale::query()->orderByDesc('min_score')->get();

        $gradesByStudent = Grade::query()
            ->where('class_id', $courseClass->id)
            ->whereIn('student_id', $studentIds)
            ->get()
            ->keyBy('student_id');

        $presentCounts = $totalSessions > 0
            ? AttendanceRecord::query()
                ->whereIn('attendance_session_id', $sessionIds)
                ->whereIn('student_id', $studentIds)
                ->whereIn('status', ['hadir', 'izin', 'sakit'])
                ->selectRaw('student_id, COUNT(*) as cnt')
                ->groupBy('student_id')
                ->pluck('cnt', 'student_id')
            : collect();

        $subsByStudent = $assignmentIds->isNotEmpty()
            ? Submission::query()
                ->whereIn('assignment_id', $assignmentIds)
                ->whereIn('student_id', $studentIds)
                ->whereNotNull('score')
                ->where('is_grade_published', true)
                ->get(['assignment_id', 'student_id', 'score'])
                ->groupBy('student_id')
            : collect();

        $overridesByStudent = $assignmentIds->isNotEmpty()
            ? AssignmentOverride::query()
                ->whereIn('assignment_id', $assignmentIds)
                ->whereIn('student_id', $studentIds)
                ->get(['assignment_id', 'student_id', 'due_at'])
                ->groupBy('student_id')
            : collect();

        $attemptsByStudent = $quizIds->isNotEmpty()
            ? QuizAttempt::query()
                ->whereIn('quiz_id', $quizIds)
                ->whereIn('student_id', $studentIds)
                ->whereNotNull('submitted_at')
                ->orderByDesc('total_score')
                ->get(['quiz_id', 'student_id', 'total_score'])
                ->groupBy('student_id')
                ->map(fn ($rows) => $rows->unique('quiz_id'))
            : collect();

        foreach ($enrollments as $enrollment) {
            $studentId = $enrollment->student_id;

            $grade = $gradesByStudent->get($studentId) ?? new Grade([
                'class_id' => $courseClass->id,
                'student_id' => $studentId,
            ]);

            if ($grade->exists && ($grade->is_locked ?? false)) {
                continue;
            }

            if ($totalSessions > 0) {
                $presentCount = (int) ($presentCounts[$studentId] ?? 0);
                $grade->presensi_score = round(($presentCount / $totalSessions) * 100, 2);
            } elseif (! $grade->exists) {
                $grade->presensi_score = 100;
            }

            if ($assignmentIds->isNotEmpty()) {
                $gradedSubs = $subsByStudent->get($studentId, collect());
                $gradedIds = $gradedSubs->pluck('assignment_id');
                $studentOverrides = $overridesByStudent->get($studentId, collect())->keyBy('assignment_id');

                $dueOrGradedCount = $publishedAssignments
                    ->filter(function (Assignment $a) use ($gradedIds, $studentOverrides) {
                        $effectiveDue = $studentOverrides->get($a->id)?->due_at ?? $a->due_at;

                        return ($effectiveDue && $effectiveDue->isPast()) || $gradedIds->contains($a->id);
                    })
                    ->count();

                $denominator = max($dueOrGradedCount, $gradedSubs->count());
                $normalizedSum = $gradedSubs->sum(function (Submission $s) use ($maxScoreByAsg): float {
                    $maxScore = max(1, (int) ($maxScoreByAsg[$s->assignment_id] ?? 100));

                    return min(100.0, ((float) $s->score / $maxScore) * 100.0);
                });
                $grade->tugas_score = $denominator > 0
                    ? round($normalizedSum / $denominator, 2)
                    : 0;
            } else {
                $grade->tugas_score = 0;
            }

            if ($quizIds->isNotEmpty()) {
                $submittedAttempts = $attemptsByStudent->get($studentId, collect());
                $submittedQuizIds = $submittedAttempts->pluck('quiz_id');
                $closedOrSubmittedCount = $publishedQuizzes
                    ->filter(fn ($q) => ($q->closes_at && $q->closes_at->isPast()) || $submittedQuizIds->contains($q->id))
                    ->count();

                $denominator = max($closedOrSubmittedCount, $submittedAttempts->count());
                $grade->kuis_score = $denominator > 0
                    ? round((float) $submittedAttempts->sum('total_score') / $denominator, 2)
                    : 0;
            } else {
                $grade->kuis_score = 0;
            }

            $final = (
                (($grade->presensi_score ?? 0) * ($weights['presensi'] ?? 10)) +
                (($grade->tugas_score ?? 0) * ($weights['tugas'] ?? 25)) +
                (($grade->kuis_score ?? 0) * ($weights['kuis'] ?? 15)) +
                (($grade->uts_score ?? 0) * ($weights['uts'] ?? 25)) +
                (($grade->uas_score ?? 0) * ($weights['uas'] ?? 25))
            ) / 100;

            $grade->final_score = round($final, 2);
            $grade->letter_grade = self::resolveLetter($grade->final_score, $scales);
            $grade->save();
        }
    }
}
