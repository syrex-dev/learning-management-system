<?php

namespace App\Console\Commands;

use App\Models\Assignment;
use App\Models\Enrollment;
use App\Models\Quiz;
use App\Models\QuizAttempt;
use App\Models\Submission;
use App\Models\UserNotification;
use Illuminate\Console\Command;

class SendDeadlineRemindersCommand extends Command
{
    protected $signature = 'lms:send-reminders';

    protected $description = 'Mengirim notifikasi pengingat otomatis H-24 jam untuk tugas dan kuis yang mendekati tenggat';

    public function handle(): int
    {
        $now = now();
        $windowEnd = $now->copy()->addHours(24);
        $sent = 0;

        $upcomingAssignments = Assignment::query()
            ->with('courseClass:id,code')
            ->where('is_published', true)
            ->whereBetween('due_at', [$now, $windowEnd])
            ->get();

        foreach ($upcomingAssignments as $asg) {
            $enrolledStudentIds = Enrollment::query()
                ->where('class_id', $asg->class_id)
                ->where('status', 'aktif')
                ->pluck('student_id');

            $submittedIds = Submission::query()
                ->where('assignment_id', $asg->id)
                ->pluck('student_id')
                ->flip();

            $actionUrl = "/classes/{$asg->class_id}/assignments/{$asg->id}";
            $existingNotifUserIds = UserNotification::query()
                ->where('category', 'pengingat')
                ->where('action_url', $actionUrl)
                ->pluck('user_id')
                ->flip();

            foreach ($enrolledStudentIds as $studentId) {
                if ($submittedIds->has($studentId) || $existingNotifUserIds->has($studentId)) {
                    continue;
                }

                UserNotification::query()->create([
                    'user_id' => $studentId,
                    'title' => "Pengingat Tenggat Tugas ({$asg->courseClass?->code})",
                    'body' => "\"{$asg->title}\" berakhir pada ".$asg->due_at->timezone('Asia/Jakarta')->format('d M Y H:i').' WIB.',
                    'category' => 'pengingat',
                    'action_url' => $actionUrl,
                ]);
                $sent++;
            }
        }

        $upcomingQuizzes = Quiz::query()
            ->with('courseClass:id,code')
            ->where('is_published', true)
            ->whereNotNull('closes_at')
            ->whereBetween('closes_at', [$now, $windowEnd])
            ->get();

        foreach ($upcomingQuizzes as $quiz) {
            $enrolledStudentIds = Enrollment::query()
                ->where('class_id', $quiz->class_id)
                ->where('status', 'aktif')
                ->pluck('student_id');

            $submittedIds = QuizAttempt::query()
                ->where('quiz_id', $quiz->id)
                ->whereNotNull('submitted_at')
                ->pluck('student_id')
                ->flip();

            $actionUrl = "/classes/{$quiz->class_id}/quizzes/{$quiz->id}";
            $existingNotifUserIds = UserNotification::query()
                ->where('category', 'pengingat')
                ->where('action_url', $actionUrl)
                ->pluck('user_id')
                ->flip();

            foreach ($enrolledStudentIds as $studentId) {
                if ($submittedIds->has($studentId) || $existingNotifUserIds->has($studentId)) {
                    continue;
                }

                UserNotification::query()->create([
                    'user_id' => $studentId,
                    'title' => "Pengingat Batas Kuis ({$quiz->courseClass?->code})",
                    'body' => "Kuis \"{$quiz->title}\" ditutup pada ".$quiz->closes_at->timezone('Asia/Jakarta')->format('d M Y H:i').' WIB.',
                    'category' => 'pengingat',
                    'action_url' => $actionUrl,
                ]);
                $sent++;
            }
        }

        $this->info("Pengingat otomatis terkirim: {$sent}");

        return self::SUCCESS;
    }
}
