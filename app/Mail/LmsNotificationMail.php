<?php

namespace App\Mail;

use App\Models\User;
use App\Models\UserNotification;
use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;

class LmsNotificationMail extends Mailable
{
    use Queueable, SerializesModels;

    public function __construct(
        public User $user,
        public UserNotification $notification,
    ) {}

    public function envelope(): Envelope
    {
        return new Envelope(
            subject: "[PANDU Poltekmi] {$this->notification->title}",
        );
    }

    public function content(): Content
    {
        $safeName = e($this->user->name);
        $safeId = e($this->user->identifier);
        $safeTitle = e($this->notification->title);
        $safeBody = nl2br(e($this->notification->body));
        $safeCategory = e(strtoupper((string) ($this->notification->category ?: 'INFORMASI')));
        $actionPath = (string) ($this->notification->action_url ?: '/dashboard');
        $fullUrl = e(str_starts_with($actionPath, 'http') ? $actionPath : url($actionPath));
        $safeLoginEmail = e($this->user->email);
        $safePersonalEmail = e((string) $this->user->personal_email);

        $html = <<<HTML
<!DOCTYPE html>
<html lang="id">
<head><meta charset="UTF-8"></head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background:#f8fafc; color:#0f172a; padding:24px;">
  <div style="max-width:560px; margin:0 auto; background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; padding:24px;">
    <div style="font-size:11px; font-weight:700; color:#2563eb; letter-spacing:0.06em; text-transform:uppercase;">PANDU · Politeknik Mardira Indonesia · {$safeCategory}</div>
    <h2 style="margin:8px 0 12px; font-size:18px; color:#0f172a;">{$safeTitle}</h2>
    <p style="font-size:14px; line-height:1.6; color:#334155;">Halo <strong>{$safeName}</strong> ({$safeId}),</p>
    <div style="margin:14px 0; padding:14px 16px; background:#f8fafc; border-left:3px solid #2563eb; border-radius:6px; font-size:14px; line-height:1.65; color:#1e293b;">
      {$safeBody}
    </div>
    <div style="margin:20px 0;">
      <a href="{$fullUrl}" style="display:inline-block; background:#2563eb; color:#ffffff; text-decoration:none; font-size:13px; font-weight:600; padding:10px 18px; border-radius:8px;">Buka di Portal PANDU</a>
    </div>
    <hr style="border:none; border-top:1px solid #e2e8f0; margin:20px 0;" />
    <p style="font-size:12px; line-height:1.5; color:#64748b;">
      Pesan ini dikirim ke email pribadi terverifikasi Anda (<strong>{$safePersonalEmail}</strong>). Email kampus (<strong>{$safeLoginEmail}</strong>) tetap hanya digunakan sebagai identitas login SSO. Anda dapat mengatur jenis notifikasi melalui menu <strong>Profil &amp; Pengaturan Akun</strong>.
    </p>
  </div>
</body>
</html>
HTML;

        return new Content(htmlString: $html);
    }
}
