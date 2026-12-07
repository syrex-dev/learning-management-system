<?php

namespace App\Services;

use App\Models\Assignment;
use App\Models\CourseClass;
use App\Models\ForumReply;
use App\Models\ForumThread;
use App\Models\MaterialView;
use App\Models\QuizAttempt;
use App\Models\SessionProgress;
use App\Models\Submission;

class GamificationService
{
    /**
     * Compute XP, level, earned badges, and class leaderboard for an opt-in course class.
     *
     * @return array{
     *     enabled: bool,
     *     my_summary: array{
     *         xp: int,
     *         level: int,
     *         next_level_xp: int,
     *         rank: int|null,
     *         badges: list<array{code: string, label: string, description: string}>
     *     }|null,
     *     leaderboard: list<array{
     *         rank: int,
     *         student_id: int,
     *         name: string,
     *         identifier: string,
     *         xp: int,
     *         level: int,
     *         badges_count: int
     *     }>
     * }
     */
    public static function buildClassBoard(CourseClass $courseClass, int $viewerId): array
    {
        if (! $courseClass->gamification_enabled) {
            return [
                'enabled' => false,
                'my_summary' => null,
                'leaderboard' => [],
            ];
        }

        $courseClass->loadMissing([
            'enrollments' => fn ($q) => $q->where('status', 'aktif')->with('student:id,name,identifier'),
            'sessions:id,class_id',
        ]);

        $students = $courseClass->enrollments
            ->map(fn ($e) => $e->student)
            ->filter()
            ->values();

        if ($students->isEmpty()) {
            return [
                'enabled' => true,
                'my_summary' => null,
                'leaderboard' => [],
            ];
        }

        $studentIds = $students->pluck('id')->all();
        $sessionIds = $courseClass->sessions->pluck('id')->all();
        $assignmentIds = Assignment::query()->where('class_id', $courseClass->id)->pluck('id')->all();
        $quizIds = $courseClass->quizzes()->pluck('id')->all();
        $threadIds = ForumThread::query()->where('class_id', $courseClass->id)->pluck('id')->all();

        $sessionCounts = $sessionIds !== []
            ? SessionProgress::query()
                ->whereIn('course_session_id', $sessionIds)
                ->whereIn('student_id', $studentIds)
                ->selectRaw('student_id, COUNT(*) as cnt')
                ->groupBy('student_id')
                ->pluck('cnt', 'student_id')
            : collect();

        $materialViewCounts = $sessionIds !== []
            ? MaterialView::query()
                ->whereIn('user_id', $studentIds)
                ->whereHas('material', fn ($q) => $q->whereIn('course_session_id', $sessionIds))
                ->selectRaw('user_id, COUNT(*) as cnt')
                ->groupBy('user_id')
                ->pluck('cnt', 'user_id')
            : collect();

        $submissionsByStudent = $assignmentIds !== []
            ? Submission::query()
                ->whereIn('assignment_id', $assignmentIds)
                ->whereIn('student_id', $studentIds)
                ->get(['student_id', 'assignment_id', 'status'])
                ->groupBy('student_id')
            : collect();

        $bestQuizzesByStudent = $quizIds !== []
            ? QuizAttempt::query()
                ->whereIn('quiz_id', $quizIds)
                ->whereIn('student_id', $studentIds)
                ->whereNotNull('submitted_at')
                ->selectRaw('student_id, quiz_id, MAX(total_score) as best_score')
                ->groupBy('student_id', 'quiz_id')
                ->get()
                ->groupBy('student_id')
            : collect();

        $threadCounts = ForumThread::query()
            ->where('class_id', $courseClass->id)
            ->whereIn('author_id', $studentIds)
            ->selectRaw('author_id, COUNT(*) as cnt')
            ->groupBy('author_id')
            ->pluck('cnt', 'author_id');

        $replyStats = $threadIds !== []
            ? ForumReply::query()
                ->whereIn('forum_thread_id', $threadIds)
                ->whereIn('author_id', $studentIds)
                ->selectRaw('author_id, COUNT(*) as total_cnt, SUM(CASE WHEN is_verified_answer THEN 1 ELSE 0 END) as verified_cnt')
                ->groupBy('author_id')
                ->get()
                ->keyBy('author_id')
            : collect();

        $rows = [];
        $badgesByStudent = [];

        foreach ($students as $student) {
            $sid = $student->id;
            $sessDone = (int) ($sessionCounts[$sid] ?? 0);
            $matViews = (int) ($materialViewCounts[$sid] ?? 0);
            $subs = $submissionsByStudent->get($sid, collect());
            $onTimeSubs = $subs->where('status', '!=', 'terlambat')->count();
            $quizzes = $bestQuizzesByStudent->get($sid, collect());
            $highQuizzes = $quizzes->filter(fn ($q) => (float) $q->best_score >= 85)->count();
            $threads = (int) ($threadCounts[$sid] ?? 0);
            $rep = $replyStats->get($sid);
            $repliesCount = (int) ($rep?->total_cnt ?? 0);
            $verifiedReplies = (int) ($rep?->verified_cnt ?? 0);

            $xp = ($sessDone * 15)
                + ($matViews * 10)
                + ($subs->count() * 25)
                + ($onTimeSubs * 15)
                + ($quizzes->count() * 25)
                + ($highQuizzes * 20)
                + ($threads * 20)
                + ($repliesCount * 10)
                + ($verifiedReplies * 25);

            $badges = [];
            if ($sessDone >= 3) {
                $badges[] = ['code' => 'rajin_sesi', 'label' => 'Pembelajar Konsisten', 'description' => 'Menyelesaikan minimal 3 pertemuan kelas'];
            }
            if ($onTimeSubs >= 1) {
                $badges[] = ['code' => 'tepat_waktu', 'label' => 'Disiplin Tenggat', 'description' => 'Mengumpulkan tugas sebelum batas waktu'];
            }
            if ($highQuizzes >= 1) {
                $badges[] = ['code' => 'bintang_kuis', 'label' => 'Akurasi Tinggi', 'description' => 'Meraih skor >= 85 pada kuis kelas'];
            }
            if ($verifiedReplies >= 1) {
                $badges[] = ['code' => 'tutor_sebaya', 'label' => 'Kontributor Terverifikasi', 'description' => 'Balasan diskusi diverifikasi oleh dosen'];
            }

            $level = max(1, (int) floor($xp / 100) + 1);
            $badgesByStudent[$sid] = $badges;

            $rows[] = [
                'rank' => 0,
                'student_id' => $sid,
                'name' => $student->name,
                'identifier' => $student->identifier,
                'xp' => $xp,
                'level' => $level,
                'badges_count' => count($badges),
            ];
        }

        usort($rows, fn (array $a, array $b) => $b['xp'] <=> $a['xp'] ?: strcmp($a['identifier'], $b['identifier']));

        $mySummary = null;
        foreach ($rows as $idx => &$row) {
            $row['rank'] = $idx + 1;
            if ($row['student_id'] === $viewerId) {
                $mySummary = [
                    'xp' => $row['xp'],
                    'level' => $row['level'],
                    'next_level_xp' => $row['level'] * 100,
                    'rank' => $row['rank'],
                    'badges' => $badgesByStudent[$viewerId] ?? [],
                ];
            }
        }
        unset($row);

        return [
            'enabled' => true,
            'my_summary' => $mySummary,
            'leaderboard' => array_slice($rows, 0, 15),
        ];
    }
}
