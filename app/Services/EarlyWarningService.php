<?php

namespace App\Services;

use App\Models\Assignment;
use App\Models\Enrollment;
use App\Models\Grade;
use App\Models\Material;
use App\Models\MaterialView;
use App\Models\Submission;
use App\Models\User;
use App\Models\UserNotification;

class EarlyWarningService
{
    /**
     * Evaluate at-risk active students using attendance, overdue assignments, grades, and material views.
     *
     * @return array{evaluated: int, flagged: int, notifications_sent: int}
     */
    public static function evaluateAndNotify(): array
    {
        $students = User::query()
            ->where('role', 'mahasiswa')
            ->where('is_active', true)
            ->get(['id', 'identifier', 'name', 'advisor_id']);

        if ($students->isEmpty()) {
            return ['evaluated' => 0, 'flagged' => 0, 'notifications_sent' => 0];
        }

        $studentIds = $students->pluck('id');
        $grades = Grade::query()
            ->with('courseClass.period:id,min_attendance_percent')
            ->whereIn('student_id', $studentIds)
            ->whereHas('courseClass', fn ($q) => $q->where('is_active', true))
            ->get()
            ->groupBy('student_id');

        $enrollments = Enrollment::query()
            ->whereIn('student_id', $studentIds)
            ->where('status', 'aktif')
            ->get(['student_id', 'class_id'])
            ->groupBy('student_id');

        $overdueAssignmentsByClass = Assignment::query()
            ->where('is_published', true)
            ->where('due_at', '<', now())
            ->get(['id', 'class_id'])
            ->groupBy('class_id');

        $submittedMap = Submission::query()
            ->whereIn('student_id', $studentIds)
            ->whereNotNull('submitted_at')
            ->get(['assignment_id', 'student_id'])
            ->groupBy('student_id')
            ->map(fn ($rows) => $rows->pluck('assignment_id')->all());

        $materialCountByClass = Material::query()
            ->join('course_sessions', 'course_sessions.id', '=', 'materials.course_session_id')
            ->where('materials.status', 'terbit')
            ->selectRaw('course_sessions.class_id, COUNT(materials.id) as total')
            ->groupBy('course_sessions.class_id')
            ->pluck('total', 'course_sessions.class_id');

        $viewedCounts = MaterialView::query()
            ->whereIn('user_id', $studentIds)
            ->selectRaw('user_id, COUNT(*) as total')
            ->groupBy('user_id')
            ->pluck('total', 'user_id');

        $cutoff = now()->subDays(7);
        $flagged = 0;
        $sent = 0;

        foreach ($students as $student) {
            $studentGrades = $grades->get($student->id, collect());
            $lowAttCount = $studentGrades->filter(function (Grade $g) {
                $threshold = (int) ($g->courseClass?->period?->min_attendance_percent ?? 75);

                return (float) $g->presensi_score < $threshold;
            })->count();

            $lowScoreCount = $studentGrades->filter(fn (Grade $g) => (float) $g->final_score > 0 && (float) $g->final_score < 55)->count();

            $classIds = $enrollments->get($student->id, collect())->pluck('class_id');
            $submittedIds = $submittedMap->get($student->id, []);
            $missingCount = 0;
            $publishedMaterials = 0;
            foreach ($classIds as $cid) {
                $publishedMaterials += (int) ($materialCountByClass[$cid] ?? 0);
                foreach ($overdueAssignmentsByClass->get($cid, collect()) as $asg) {
                    if (! in_array($asg->id, $submittedIds, true)) {
                        $missingCount++;
                    }
                }
            }

            $views = (int) ($viewedCounts[$student->id] ?? 0);
            $zeroEngagement = $publishedMaterials >= 3 && $views === 0;

            $reasons = [];
            if ($lowAttCount > 0) {
                $reasons[] = "{$lowAttCount} MK di bawah ambang presensi";
            }
            if ($missingCount > 0) {
                $reasons[] = "{$missingCount} tugas melewati tenggat";
            }
            if ($lowScoreCount > 0) {
                $reasons[] = "{$lowScoreCount} nilai < 55";
            }
            if ($zeroEngagement) {
                $reasons[] = 'belum mengakses materi perkuliahan';
            }

            if ($reasons === []) {
                continue;
            }

            $flagged++;
            $summary = implode('; ', $reasons);

            $studentTitle = 'Peringatan Dini Akademik (EWS)';
            $studentAlready = UserNotification::query()
                ->where('user_id', $student->id)
                ->where('title', $studentTitle)
                ->where('created_at', '>=', $cutoff)
                ->exists();

            if (! $studentAlready) {
                UserNotification::query()->create([
                    'user_id' => $student->id,
                    'title' => $studentTitle,
                    'body' => "Terdeteksi indikator risiko akademik: {$summary}. Segera konsultasi dengan Dosen PA Anda.",
                    'category' => 'perwalian',
                    'action_url' => '/grades',
                ]);
                $sent++;
            }

            if ($student->advisor_id) {
                $paTitle = "EWS Mahasiswa Bimbingan: {$student->name}";
                $paAlready = UserNotification::query()
                    ->where('user_id', $student->advisor_id)
                    ->where('title', $paTitle)
                    ->where('created_at', '>=', $cutoff)
                    ->exists();

                if (! $paAlready) {
                    UserNotification::query()->create([
                        'user_id' => $student->advisor_id,
                        'title' => $paTitle,
                        'body' => "{$student->identifier} ({$student->name}) memerlukan perhatian: {$summary}.",
                        'category' => 'perwalian',
                        'action_url' => '/advising',
                    ]);
                    $sent++;
                }
            }
        }

        return [
            'evaluated' => $students->count(),
            'flagged' => $flagged,
            'notifications_sent' => $sent,
        ];
    }
}
