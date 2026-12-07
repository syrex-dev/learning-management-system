<?php

namespace App\Console\Commands;

use App\Mail\LmsNotificationMail;
use App\Models\User;
use App\Models\UserNotification;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Mail;

class SendDailyDigestCommand extends Command
{
    protected $signature = 'lms:send-daily-digest';

    protected $description = 'Mengirim ringkasan harian notifikasi belum dibaca bagi pengguna yang mengaktifkan digest_daily';

    public function handle(): int
    {
        $since = now()->subDay();
        $sent = 0;

        $users = User::query()
            ->where('is_active', true)
            ->whereNotNull('personal_email')
            ->whereNotNull('personal_email_verified_at')
            ->get();

        foreach ($users as $user) {
            $prefs = is_array($user->notification_preferences) ? $user->notification_preferences : [];
            if (! (bool) ($prefs['digest_daily'] ?? false)) {
                continue;
            }

            $unread = UserNotification::query()
                ->where('user_id', $user->id)
                ->whereNull('read_at')
                ->where('created_at', '>=', $since)
                ->latest()
                ->limit(10)
                ->get();

            if ($unread->isEmpty()) {
                continue;
            }

            $summaryLines = $unread->map(fn (UserNotification $n) => "• {$n->title}")->implode("\n");
            $digestNotif = new UserNotification([
                'user_id' => $user->id,
                'title' => "Ringkasan Harian LMS ({$unread->count()} notifikasi baru)",
                'body' => "Anda memiliki {$unread->count()} pembaruan belum dibaca dalam 24 jam terakhir:\n{$summaryLines}",
                'category' => 'ringkasan',
                'action_url' => '/dashboard',
            ]);

            $targetEmail = $user->notificationEmail();
            if (! $targetEmail) {
                continue;
            }

            $mailable = new LmsNotificationMail($user, $digestNotif);
            if (app()->runningUnitTests() || in_array((string) config('queue.default', 'sync'), ['sync', 'null'], true)) {
                Mail::to($targetEmail)->send($mailable);
            } else {
                Mail::to($targetEmail)->queue($mailable);
            }
            $sent++;
        }

        $this->info("Ringkasan harian terkirim: {$sent}");

        return self::SUCCESS;
    }
}
