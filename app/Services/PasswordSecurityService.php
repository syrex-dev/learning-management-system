<?php

namespace App\Services;

use App\Mail\PasswordOtpMail;
use App\Models\PasswordOtp;
use App\Models\PasswordResetRequest;
use App\Models\User;
use App\Models\UserNotification;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;

class PasswordSecurityService
{
    public const OTP_TTL_MINUTES = 10;

    public const MAX_OTP_ATTEMPTS = 5;

    /**
     * Terbitkan OTP 6-digit dan kirim melalui email terdaftar pengguna.
     *
     * @return array{email: string, expires_in_minutes: int, dev_otp: string|null}
     */
    public static function issueEmailOtp(User $user, string $purpose, ?Request $request = null): array
    {
        $code = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);

        PasswordOtp::query()
            ->where('user_id', $user->id)
            ->where('purpose', $purpose)
            ->whereNull('used_at')
            ->update(['used_at' => now()]);

        PasswordOtp::query()->create([
            'user_id' => $user->id,
            'email' => $user->email,
            'purpose' => $purpose,
            'code_hash' => Hash::make($code),
            'attempts' => 0,
            'expires_at' => now()->addMinutes(self::OTP_TTL_MINUTES),
            'created_at' => now(),
        ]);

        Mail::to($user->email)->send(
            new PasswordOtpMail($user, $code, $purpose, self::OTP_TTL_MINUTES)
        );

        AuditLogger::log(
            'PASSWORD_OTP_SENT',
            "Kode OTP verifikasi ({$purpose}) dikirim ke email {$user->email} untuk akun {$user->identifier}.",
            $user,
            'User',
            $user->id,
            ['purpose' => $purpose, 'email' => $user->email],
            $request
        );

        $isSimulatedMailer = in_array(config('mail.default'), ['log', 'array'], true);

        return [
            'email' => $user->email,
            'expires_in_minutes' => self::OTP_TTL_MINUTES,
            'dev_otp' => (app()->environment('local') && $isSimulatedMailer) ? $code : null,
        ];
    }

    /**
     * Validasi dan konsumsi OTP 6-digit; kembalikan null jika valid, atau pesan error jika gagal.
     */
    public static function verifyAndConsumeOtp(User $user, string $purpose, string $otpCode): ?string
    {
        $otp = PasswordOtp::query()
            ->where('user_id', $user->id)
            ->where('purpose', $purpose)
            ->whereNull('used_at')
            ->latest('id')
            ->first();

        if (! $otp) {
            return 'Belum ada kode OTP aktif. Silakan klik kirim OTP ke email terlebih dahulu.';
        }

        if ($otp->expires_at->isPast()) {
            $otp->update(['used_at' => now()]);

            return 'Kode OTP sudah kedaluwarsa (lebih dari 10 menit). Silakan minta kode baru.';
        }

        if ($otp->attempts >= self::MAX_OTP_ATTEMPTS) {
            $otp->update(['used_at' => now()]);

            return 'Terlalu banyak percobaan OTP salah. Silakan kirim ulang kode OTP baru.';
        }

        if (! Hash::check(trim($otpCode), $otp->code_hash)) {
            $otp->increment('attempts');

            return 'Kode OTP email tidak sesuai. Periksa kembali inbox/log email Anda.';
        }

        $otp->update(['used_at' => now()]);

        return null;
    }

    /**
     * Buat atau perbarui pengajuan reset kata sandi kepada Admin Akademik.
     */
    public static function submitAdminResetRequest(
        User $user,
        string $channel,
        ?string $reason = null,
        ?Request $request = null,
    ): PasswordResetRequest {
        $existing = PasswordResetRequest::query()
            ->where('user_id', $user->id)
            ->where('status', 'pending')
            ->latest()
            ->first();

        if ($existing) {
            $existing->update([
                'requested_by_email' => $user->email,
                'channel' => $channel,
                'reason' => $reason ?: $existing->reason,
            ]);
            $resetRequest = $existing;
        } else {
            $resetRequest = PasswordResetRequest::query()->create([
                'user_id' => $user->id,
                'requested_by_email' => $user->email,
                'channel' => $channel,
                'reason' => $reason ?: 'Pengajuan pembaruan kata sandi akun mahasiswa melalui portal LMS.',
                'status' => 'pending',
            ]);

            $admins = User::query()
                ->where('is_active', true)
                ->where('role', 'admin_akademik')
                ->get(['id']);

            foreach ($admins as $admin) {
                UserNotification::query()->create([
                    'user_id' => $admin->id,
                    'title' => "Permintaan Reset Sandi: {$user->name}",
                    'body' => "{$user->identifier} ({$user->email}) mengajukan pembaruan kata sandi.",
                    'category' => 'keamanan',
                    'action_url' => '/admin/academic',
                ]);
            }
        }

        AuditLogger::log(
            'PASSWORD_RESET_REQUESTED',
            "{$user->name} ({$user->identifier}) mengajukan pembaruan kata sandi kepada Admin Akademik.",
            $user,
            'PasswordResetRequest',
            $resetRequest->id,
            ['channel' => $channel],
            $request
        );

        return $resetRequest;
    }

    /**
     * Perbarui kata sandi pengguna langsung oleh Admin Akademik dan selesaikan antrean pending.
     */
    public static function adminApplyNewPassword(
        User $targetUser,
        string $newPassword,
        User $admin,
        ?PasswordResetRequest $resetRequest = null,
        ?string $adminNote = null,
        ?Request $request = null,
    ): void {
        $targetUser->update([
            'password' => Hash::make($newPassword),
        ]);

        // Batalkan OTP lama yang belum dipakai agar bersih
        PasswordOtp::query()
            ->where('user_id', $targetUser->id)
            ->whereNull('used_at')
            ->update(['used_at' => now()]);

        $resolvedNote = $adminNote ?: "Kata sandi diperbarui langsung oleh Admin Akademik ({$admin->name}).";

        if ($resetRequest) {
            $resetRequest->update([
                'status' => 'approved',
                'handled_by' => $admin->id,
                'admin_note' => $resolvedNote,
                'handled_at' => now(),
            ]);
        }

        // Selesaikan antrean pending lain milik user yang sama
        PasswordResetRequest::query()
            ->where('user_id', $targetUser->id)
            ->where('status', 'pending')
            ->update([
                'status' => 'approved',
                'handled_by' => $admin->id,
                'admin_note' => $resolvedNote,
                'handled_at' => now(),
            ]);

        UserNotification::query()->create([
            'user_id' => $targetUser->id,
            'title' => 'Kata Sandi Diperbarui Admin Akademik',
            'body' => "Admin Akademik ({$admin->name}) telah memperbarui kata sandi akun SSO Anda. Silakan gunakan sandi baru saat masuk.",
            'category' => 'keamanan',
            'action_url' => '/profile',
        ]);

        AuditLogger::log(
            'PASSWORD_RESET_BY_ADMIN',
            "Admin Akademik {$admin->name} memperbarui kata sandi {$targetUser->name} ({$targetUser->identifier}).",
            $admin,
            'User',
            $targetUser->id,
            ['request_id' => $resetRequest?->id],
            $request
        );
    }
}
