<?php

namespace App\Mail;

use App\Models\User;
use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;

class PasswordOtpMail extends Mailable
{
    use Queueable, SerializesModels;

    public function __construct(
        public User $user,
        public string $otpCode,
        public string $purpose = 'forgot_password',
        public int $expiresInMinutes = 10,
    ) {}

    public function envelope(): Envelope
    {
        $actionLabel = match ($this->purpose) {
            'change_password' => 'Verifikasi Ganti Kata Sandi',
            'verify_personal_email' => 'Verifikasi Email Pribadi',
            default => 'Verifikasi Lupa Kata Sandi',
        };

        return new Envelope(
            subject: "[PANDU Poltekmi] Kode OTP {$actionLabel}: {$this->otpCode}",
        );
    }

    public function content(): Content
    {
        $heading = $this->purpose === 'verify_personal_email'
            ? 'Verifikasi Alamat Email Pribadi Anda'
            : 'Kode Verifikasi OTP Kata Sandi';

        $actionText = match ($this->purpose) {
            'change_password' => 'pembaruan kata sandi akun SSO Anda',
            'verify_personal_email' => 'penautan email pribadi aktif agar seluruh informasi akademik, nilai, pengumuman, tugas, presensi, dan OTP keamanan dari PANDU Poltekmi dikirim ke alamat ini',
            default => 'pengaturan ulang (reset) kata sandi akun SSO Anda yang terlupa',
        };

        $footerNote = $this->purpose === 'verify_personal_email'
            ? 'Jika Anda tidak pernah meminta penautan email ini di portal PANDU Poltekmi, abaikan pesan ini dan jangan bagikan kode OTP kepada siapa pun.'
            : 'Jika Anda tidak mengakses email ini atau merasa kesulitan, Anda dapat mengajukan pembaruan sandi langsung ke <strong>Admin Akademik</strong> melalui portal LMS.';

        $safeName = e($this->user->name);
        $safeId = e($this->user->identifier);
        $safeOtp = e($this->otpCode);

        $html = <<<HTML
<!DOCTYPE html>
<html lang="id">
<head><meta charset="UTF-8"></head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background:#f8fafc; color:#0f172a; padding:24px;">
  <div style="max-width:520px; margin:0 auto; background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; padding:24px;">
    <div style="font-size:12px; font-weight:700; color:#2563eb; letter-spacing:0.06em; text-transform:uppercase;">PANDU · Politeknik Mardira Indonesia</div>
    <h2 style="margin:8px 0 12px; font-size:18px; color:#0f172a;">{$heading}</h2>
    <p style="font-size:14px; line-height:1.6; color:#334155;">Halo <strong>{$safeName}</strong> ({$safeId}),</p>
    <p style="font-size:14px; line-height:1.6; color:#334155;">Gunakan kode OTP berikut untuk melanjutkan {$actionText}:</p>
    <div style="margin:20px 0; padding:16px; background:#eff6ff; border:1px dashed #3b82f6; border-radius:10px; text-align:center;">
      <span style="font-family: 'Courier New', monospace; font-size:28px; font-weight:800; letter-spacing:8px; color:#1d4ed8;">{$safeOtp}</span>
    </div>
    <p style="font-size:13px; color:#475569;">Kode ini berlaku selama <strong>{$this->expiresInMinutes} menit</strong> dan bersifat rahasia. Jangan bagikan kepada siapa pun.</p>
    <hr style="border:none; border-top:1px solid #e2e8f0; margin:20px 0;" />
    <p style="font-size:12px; color:#64748b;">{$footerNote}</p>
  </div>
</body>
</html>
HTML;

        return new Content(htmlString: $html);
    }
}
