<?php

namespace App\Services;

use App\Mail\LmsNotificationMail;
use App\Models\User;
use App\Models\UserNotification;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;

class PersonalEmailNotificationService
{
    /**
     * Kirim salinan email ke email pribadi terverifikasi pengguna bila preferensi kategori aktif.
     */
    public static function dispatchFromUserNotification(UserNotification $notification): void
    {
        $user = $notification->relationLoaded('user')
            ? $notification->user
            : User::query()->find($notification->user_id);

        if (! $user || ! $user->is_active || ! $user->hasVerifiedPersonalEmail()) {
            return;
        }

        $targetEmail = $user->notificationEmail();
        if (! $targetEmail || ! self::shouldSendEmailForCategory($user, (string) $notification->category)) {
            return;
        }

        try {
            $mailable = new LmsNotificationMail($user, $notification);
            if (app()->runningUnitTests() || in_array((string) config('queue.default', 'sync'), ['sync', 'null'], true)) {
                Mail::to($targetEmail)->send($mailable);
            } else {
                Mail::to($targetEmail)->queue($mailable);
            }
        } catch (\Throwable $e) {
            Log::warning('Gagal mengirim email notifikasi LMS ke email pribadi.', [
                'user_id' => $user->id,
                'notification_id' => $notification->id,
                'category' => $notification->category,
                'error' => $e->getMessage(),
            ]);
        }
    }

    public static function shouldSendEmailForCategory(User $user, string $category): bool
    {
        $prefs = array_merge([
            'in_app' => true,
            'email_assignments' => true,
            'email_grades' => true,
            'email_attendance' => false,
            'digest_daily' => false,
        ], is_array($user->notification_preferences) ? $user->notification_preferences : []);

        $norm = strtolower(trim($category));

        return match ($norm) {
            'pengingat', 'assignment', 'tugas', 'quiz', 'kuis', 'forum' => (bool) ($prefs['email_assignments'] ?? true),
            'grade', 'nilai', 'advising', 'akademik', 'rps' => (bool) ($prefs['email_grades'] ?? true),
            'attendance', 'presensi' => (bool) ($prefs['email_attendance'] ?? false),
            default => true, // Pengumuman & keamanan tetap dikirim bila email pribadi terverifikasi
        };
    }
}
