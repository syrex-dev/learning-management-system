<?php

namespace App\Http\Controllers;

use App\Models\AuditLog;
use App\Models\Grade;
use App\Models\PasswordOtp;
use App\Models\PasswordResetRequest;
use App\Models\UsabilitySurvey;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\LmsStorage;
use App\Services\PasswordSecurityService;
use App\Services\PersonalDataExporter;
use App\Services\TotpService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response as HttpResponse;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ProfileController extends Controller
{
    public function show(Request $request): Response
    {
        $user = $request->user();
        $user->load('advisor:id,name,identifier,email');

        $recentActivity = AuditLog::query()
            ->where('actor_id', $user->id)
            ->latest('created_at')
            ->limit(25)
            ->get(['id', 'action', 'summary', 'ip_address', 'created_at']);

        $passwordRequests = PasswordResetRequest::query()
            ->with('handler:id,name')
            ->where('user_id', $user->id)
            ->latest()
            ->limit(5)
            ->get();

        $hasActiveOtp = PasswordOtp::query()
            ->where('user_id', $user->id)
            ->where('purpose', 'change_password')
            ->whereNull('used_at')
            ->where('expires_at', '>', now())
            ->exists();

        $hasActivePersonalEmailOtp = PasswordOtp::query()
            ->where('user_id', $user->id)
            ->where('purpose', 'verify_personal_email')
            ->whereNull('used_at')
            ->where('expires_at', '>', now())
            ->exists();

        $currentSessionId = $request->session()->getId();
        $activeSessions = [];
        if (config('session.driver') === 'database' && Schema::hasTable(config('session.table', 'sessions'))) {
            $activeSessions = DB::table(config('session.table', 'sessions'))
                ->where('user_id', $user->id)
                ->orderByDesc('last_activity')
                ->get(['id', 'ip_address', 'user_agent', 'last_activity'])
                ->map(function ($row) use ($currentSessionId) {
                    $ua = (string) ($row->user_agent ?: 'Browser Tidak Diketahui');
                    $meta = $this->describeUserAgent($ua);

                    return [
                        'id' => $row->id,
                        'ip_address' => $row->ip_address ?: '-',
                        'user_agent' => $ua,
                        'device_type' => $meta['device_type'],
                        'device_label' => $meta['label'],
                        'last_active_at' => Carbon::createFromTimestamp((int) $row->last_activity)->toIso8601String(),
                        'is_current' => $row->id === $currentSessionId,
                    ];
                })
                ->all();
        }
        if ($activeSessions === []) {
            $ua = (string) ($request->userAgent() ?: 'Sesi Aktif Ini');
            $meta = $this->describeUserAgent($ua);
            $activeSessions = [[
                'id' => $currentSessionId,
                'ip_address' => $request->ip() ?: '127.0.0.1',
                'user_agent' => $ua,
                'device_type' => $meta['device_type'],
                'device_label' => $meta['label'],
                'last_active_at' => now()->toIso8601String(),
                'is_current' => true,
            ]];
        }

        return Inertia::render('Profile/Index', [
            'advisor' => $user->advisor,
            'contactProfile' => [
                'phone' => (string) ($user->phone ?? ''),
                'gender' => (string) ($user->gender ?? ''),
                'city' => (string) ($user->city ?? ''),
                'district' => (string) ($user->district ?? ''),
                'village' => (string) ($user->village ?? ''),
                'address' => (string) ($user->address ?? ''),
            ],
            'stats' => [
                'enrolled_classes' => $user->enrollments()->where('status', 'aktif')->count(),
                'taught_classes' => $user->taughtClasses()->where('is_active', true)->count(),
                'advisees_count' => $user->advisees()->where('is_active', true)->count(),
                'published_grades' => Grade::query()->where('student_id', $user->id)->where('is_published', true)->count(),
                'audit_events' => AuditLog::query()->where('actor_id', $user->id)->count(),
            ],
            'recentActivity' => $recentActivity,
            'passwordRequests' => $passwordRequests,
            'hasActiveOtp' => $hasActiveOtp,
            'hasActivePersonalEmailOtp' => $hasActivePersonalEmailOtp,
            'activeSessions' => $activeSessions,
            'mySusSurvey' => UsabilitySurvey::query()
                ->where('user_id', $user->id)
                ->first(['id', 'responses', 'sus_score', 'feedback', 'updated_at']),
            'twoFactor' => [
                'enabled' => $user->two_factor_confirmed_at !== null && ! empty($user->two_factor_secret),
                'confirmed_at' => $user->two_factor_confirmed_at?->toIso8601String(),
                'has_pending_secret' => $user->two_factor_confirmed_at === null && ! empty($user->two_factor_secret),
                'pending_secret' => $user->two_factor_confirmed_at === null ? $user->two_factor_secret : null,
                'pending_uri' => ($user->two_factor_confirmed_at === null && ! empty($user->two_factor_secret))
                    ? TotpService::provisioningUri('PANDU Poltekmi', $user->identifier, (string) $user->two_factor_secret)
                    : null,
                'recovery_codes_count' => is_array($user->two_factor_recovery_codes) ? count($user->two_factor_recovery_codes) : 0,
            ],
            'notificationPreferences' => array_merge([
                'in_app' => true,
                'email_assignments' => true,
                'email_grades' => true,
                'email_attendance' => false,
                'digest_daily' => false,
            ], is_array($user->notification_preferences) ? $user->notification_preferences : []),
        ]);
    }

    public function exportMyData(Request $request): HttpResponse
    {
        $user = $request->user();
        $json = PersonalDataExporter::build($user);

        AuditLogger::log(
            'UU_PDP_SELF_DATA_EXPORT',
            "{$user->name} mengunduh arsip data pribadi mandiri (Portabilitas UU PDP 2022).",
            $user,
            'User',
            $user->id,
            [],
            $request
        );

        return response($json, 200, [
            'Content-Type' => 'application/json; charset=UTF-8',
            'Content-Disposition' => "attachment; filename=\"arsip_pribadi_{$user->identifier}.json\"",
        ]);
    }

    public function sendPasswordOtp(Request $request): RedirectResponse
    {
        $user = $request->user();
        $issued = PasswordSecurityService::issueEmailOtp($user, 'change_password', $request);

        return back()
            ->with('success', "Kode OTP verifikasi 6 digit telah dikirim ke email {$issued['email']} (berlaku {$issued['expires_in_minutes']} menit).")
            ->with('dev_otp', $issued['dev_otp']);
    }

    public function updatePassword(Request $request): RedirectResponse
    {
        $user = $request->user();
        $validated = $request->validate([
            'current_password' => ['required', 'string'],
            'otp_code' => ['required', 'digits:6'],
            'password' => ['required', 'string', 'min:8', 'confirmed'],
        ], [
            'otp_code.required' => 'Kode OTP email wajib diisi sebelum mengubah kata sandi.',
            'otp_code.digits' => 'Kode OTP harus berupa 6 digit angka.',
            'password.min' => 'Kata sandi baru minimal 8 karakter.',
            'password.confirmed' => 'Konfirmasi kata sandi baru tidak cocok.',
        ]);

        if (! Hash::check($validated['current_password'], $user->password)) {
            return back()->withErrors([
                'current_password' => 'Kata sandi saat ini tidak cocok.',
            ]);
        }

        $otpError = PasswordSecurityService::verifyAndConsumeOtp($user, 'change_password', $validated['otp_code']);
        if ($otpError) {
            return back()->withErrors([
                'otp_code' => $otpError,
            ]);
        }

        $user->update([
            'password' => Hash::make($validated['password']),
            'failed_login_attempts' => 0,
            'locked_until' => null,
            'must_change_password' => false,
            'initial_password_expires_at' => null,
        ]);

        if (config('session.driver') === 'database' && Schema::hasTable(config('session.table', 'sessions'))) {
            DB::table(config('session.table', 'sessions'))
                ->where('user_id', $user->id)
                ->where('id', '!=', $request->session()->getId())
                ->delete();
        }

        AuditLogger::log(
            'PASSWORD_CHANGED',
            "{$user->name} memperbarui kata sandi akun SSO secara mandiri dengan verifikasi OTP email.",
            $user,
            'User',
            $user->id,
            [],
            $request
        );

        return back()->with('success', 'Kata sandi akun berhasil diperbarui setelah verifikasi OTP.');
    }

    public function requestAdminPasswordReset(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'reason' => ['nullable', 'string', 'max:500'],
        ]);

        $user = $request->user();
        PasswordSecurityService::submitAdminResetRequest($user, 'profile_change', $validated['reason'] ?? null, $request);

        return back()->with('success', 'Pengajuan pembaruan kata sandi telah diteruskan ke antrean Admin Akademik.');
    }

    public function showAvatar(User $user): BinaryFileResponse|StreamedResponse|HttpResponse
    {
        if ($user->avatar_path && LmsStorage::disk()->exists($user->avatar_path)) {
            return LmsStorage::streamInline(
                $user->avatar_path,
                basename($user->avatar_path),
                ['Cache-Control' => 'public, max-age=3600']
            );
        }

        $parts = preg_split('/\s+/', trim($user->name)) ?: [];
        $initials = '';
        foreach ($parts as $p) {
            if ($p !== '' && ! preg_match('/^(Dr\.|Ir\.|M\.T\.|M\.Kom\.|S\.Kom\.|S\.T\.)$/i', $p)) {
                $initials .= mb_strtoupper(mb_substr($p, 0, 1));
                if (mb_strlen($initials) >= 2) {
                    break;
                }
            }
        }
        $initials = e($initials ?: 'PM');

        $svg = <<<SVG
<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
  <rect width="128" height="128" rx="24" fill="#1d4ed8" />
  <text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="#ffffff" font-family="system-ui, sans-serif" font-size="44" font-weight="700">{$initials}</text>
</svg>
SVG;

        return response($svg, 200, [
            'Content-Type' => 'image/svg+xml; charset=UTF-8',
            'Cache-Control' => 'public, max-age=300',
        ]);
    }

    public function updateAvatar(Request $request): RedirectResponse
    {
        $request->validate([
            'avatar' => ['required', 'image', 'mimes:jpg,jpeg,png,webp,gif', 'max:3072'],
        ], [
            'avatar.required' => 'Pilih berkas foto profil terlebih dahulu.',
            'avatar.image' => 'Berkas harus berupa gambar (JPG, PNG, WebP, atau GIF).',
            'avatar.max' => 'Ukuran foto profil maksimal 3 MB.',
        ]);

        $user = $request->user();
        if ($user->avatar_path && LmsStorage::disk()->exists($user->avatar_path)) {
            LmsStorage::disk()->delete($user->avatar_path);
        }

        $path = $request->file('avatar')->store('avatars', LmsStorage::diskName());
        $user->update(['avatar_path' => $path]);

        AuditLogger::log(
            'PROFILE_AVATAR_UPDATED',
            "{$user->name} ({$user->roleLabel()}) memperbarui foto profil publik.",
            $user,
            'User',
            $user->id,
            [],
            $request
        );

        return back()->with('success', 'Foto profil berhasil diperbarui dan kini terlihat oleh publik di seluruh LMS.');
    }

    public function destroyAvatar(Request $request): RedirectResponse
    {
        $user = $request->user();
        if ($user->avatar_path && LmsStorage::disk()->exists($user->avatar_path)) {
            LmsStorage::disk()->delete($user->avatar_path);
        }

        $user->update(['avatar_path' => null]);

        AuditLogger::log(
            'PROFILE_AVATAR_REMOVED',
            "{$user->name} menghapus foto profil dan kembali ke avatar inisial.",
            $user,
            'User',
            $user->id,
            [],
            $request
        );

        return back()->with('success', 'Foto profil berhasil dihapus.');
    }

    public function revokeOtherSessions(Request $request): RedirectResponse
    {
        $user = $request->user();
        $currentSessionId = $request->session()->getId();
        $revoked = 0;

        if (config('session.driver') === 'database' && Schema::hasTable(config('session.table', 'sessions'))) {
            $revoked = DB::table(config('session.table', 'sessions'))
                ->where('user_id', $user->id)
                ->where('id', '!=', $currentSessionId)
                ->delete();
        }

        AuditLogger::log(
            'PROFILE_OTHER_SESSIONS_REVOKED',
            "{$user->name} mengakhiri {$revoked} sesi aktif pada perangkat lain.",
            $user,
            'User',
            $user->id,
            ['revoked_sessions' => $revoked],
            $request
        );

        return back()->with('success', "Berhasil keluar dari {$revoked} sesi perangkat lain. Hanya sesi ini yang tetap aktif.");
    }

    public function revokeSingleSession(Request $request, string $sessionId): RedirectResponse
    {
        $user = $request->user();
        $currentSessionId = $request->session()->getId();

        if ($sessionId === $currentSessionId) {
            return back()->with('error', 'Gunakan tombol Keluar untuk mengakhiri sesi perangkat yang sedang Anda gunakan.');
        }

        $deleted = 0;
        if (config('session.driver') === 'database' && Schema::hasTable(config('session.table', 'sessions'))) {
            $deleted = DB::table(config('session.table', 'sessions'))
                ->where('user_id', $user->id)
                ->where('id', $sessionId)
                ->delete();
        }

        if ($deleted > 0) {
            AuditLogger::log(
                'PROFILE_SESSION_REVOKED',
                "{$user->name} mengakhiri 1 sesi perangkat jarak jauh.",
                $user,
                'User',
                $user->id,
                ['revoked_session_id' => substr($sessionId, 0, 8).'***'],
                $request
            );
        }

        return back()->with('success', $deleted > 0 ? 'Sesi perangkat tersebut berhasil dihentikan.' : 'Sesi perangkat sudah tidak aktif.');
    }

    public function updateContact(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'phone' => ['nullable', 'string', 'max:32'],
            'gender' => ['nullable', 'in:L,P'],
            'city' => ['nullable', 'string', 'max:100'],
            'district' => ['nullable', 'string', 'max:100'],
            'village' => ['nullable', 'string', 'max:100'],
            'address' => ['nullable', 'string', 'max:300'],
        ], [
            'gender.in' => 'Jenis kelamin harus L atau P.',
            'phone.max' => 'Nomor HP maksimal 32 karakter.',
            'address.max' => 'Alamat domisili maksimal 300 karakter.',
        ]);

        $user = $request->user();
        $clean = static fn (?string $val): ?string => ($trimmed = trim((string) $val)) !== '' ? $trimmed : null;

        $user->update([
            'phone' => $clean($validated['phone'] ?? null),
            'gender' => ($validated['gender'] ?? '') !== '' ? $validated['gender'] : null,
            'city' => $clean($validated['city'] ?? null),
            'district' => $clean($validated['district'] ?? null),
            'village' => $clean($validated['village'] ?? null),
            'address' => $clean($validated['address'] ?? null),
        ]);

        AuditLogger::log(
            'PROFILE_CONTACT_UPDATED',
            "{$user->name} memperbarui informasi kontak dan domisili pribadi secara mandiri.",
            $user,
            'User',
            $user->id,
            ['has_phone' => $user->phone !== null, 'city' => $user->city],
            $request
        );

        return back()->with('success', 'Data kontak & domisili berhasil diperbarui.');
    }

    public function sendPersonalEmailOtp(Request $request): RedirectResponse
    {
        $user = $request->user();
        $validated = $request->validate([
            'personal_email' => ['required', 'string', 'email:rfc', 'max:160'],
        ], [
            'personal_email.required' => 'Masukkan alamat email pribadi aktif Anda terlebih dahulu.',
            'personal_email.email' => 'Format alamat email pribadi tidak valid.',
            'personal_email.max' => 'Alamat email pribadi maksimal 160 karakter.',
        ]);

        $target = strtolower(trim($validated['personal_email']));
        $domain = substr(strrchr($target, '@') ?: '', 1);

        if ($target === strtolower((string) $user->email) || str_ends_with($domain, '.ac.id') || $domain === 'ac.id') {
            return back()->withErrors([
                'personal_email' => 'Email kampus (.ac.id) hanya untuk login. Masukkan alamat email pribadi aktif seperti Gmail, Outlook, atau Yahoo.',
            ]);
        }

        if ($user->hasVerifiedPersonalEmail() && strtolower((string) $user->personal_email) === $target) {
            return back()->withErrors([
                'personal_email' => 'Email pribadi ini sudah terverifikasi dan aktif pada akun Anda.',
            ]);
        }

        $claimedByOther = User::query()
            ->where('personal_email', $target)
            ->whereNotNull('personal_email_verified_at')
            ->where('id', '!=', $user->id)
            ->exists();

        if ($claimedByOther) {
            return back()->withErrors([
                'personal_email' => 'Alamat email pribadi ini sudah terverifikasi pada akun lain. Gunakan alamat email lain.',
            ]);
        }

        $issued = PasswordSecurityService::issuePersonalEmailVerificationOtp($user, $target, $request);

        return back()
            ->with('success', "Kode OTP verifikasi 6 digit telah dikirim ke {$issued['email']} (berlaku {$issued['expires_in_minutes']} menit).")
            ->with('dev_otp', $issued['dev_otp']);
    }

    public function verifyPersonalEmailOtp(Request $request): RedirectResponse
    {
        $user = $request->user();
        $validated = $request->validate([
            'otp_code' => ['required', 'digits:6'],
        ], [
            'otp_code.required' => 'Masukkan kode OTP 6 digit dari email pribadi Anda.',
            'otp_code.digits' => 'Kode OTP harus berupa 6 digit angka.',
        ]);

        $otpError = PasswordSecurityService::verifyPersonalEmailOtp($user, $validated['otp_code'], $request);
        if ($otpError) {
            return back()->withErrors([
                'otp_code' => $otpError,
            ]);
        }

        $user->refresh();

        return back()->with('success', "Email pribadi {$user->personal_email} berhasil diverifikasi! Informasi akademik, pengumuman, nilai, dan OTP kini dikirim ke email ini.");
    }

    public function cancelPendingPersonalEmail(Request $request): RedirectResponse
    {
        $user = $request->user();

        PasswordOtp::query()
            ->where('user_id', $user->id)
            ->where('purpose', 'verify_personal_email')
            ->whereNull('used_at')
            ->update(['used_at' => now()]);

        $user->update(['pending_personal_email' => null]);

        return back()->with('success', 'Pengajuan verifikasi email pribadi dibatalkan.');
    }

    public function destroyPersonalEmail(Request $request): RedirectResponse
    {
        $user = $request->user();
        $oldEmail = $user->personal_email;

        PasswordOtp::query()
            ->where('user_id', $user->id)
            ->where('purpose', 'verify_personal_email')
            ->whereNull('used_at')
            ->update(['used_at' => now()]);

        $user->update([
            'personal_email' => null,
            'personal_email_verified_at' => null,
            'pending_personal_email' => null,
        ]);

        AuditLogger::log(
            'PERSONAL_EMAIL_REMOVED',
            "{$user->name} ({$user->identifier}) memutuskan tautan email pribadi {$oldEmail}.",
            $user,
            'User',
            $user->id,
            ['removed_email' => $oldEmail],
            $request
        );

        return back()->with('success', 'Tautan email pribadi telah diputuskan. Anda dapat menautkan dan memverifikasi email baru kapan saja.');
    }

    /**
     * @return array{device_type: 'mobile'|'desktop', label: string}
     */
    private function describeUserAgent(string $ua): array
    {
        $lower = strtolower($ua);
        $isMobile = str_contains($lower, 'mobile') || str_contains($lower, 'android') || str_contains($lower, 'iphone');

        $browser = match (true) {
            str_contains($lower, 'edg/') || str_contains($lower, 'edge/') => 'Microsoft Edge',
            str_contains($lower, 'opr/') || str_contains($lower, 'opera') => 'Opera',
            str_contains($lower, 'firefox/') => 'Mozilla Firefox',
            str_contains($lower, 'chrome/') && ! str_contains($lower, 'edg/') => 'Google Chrome',
            str_contains($lower, 'safari/') && ! str_contains($lower, 'chrome/') => 'Safari',
            default => 'Browser Web',
        };

        $os = match (true) {
            str_contains($lower, 'windows nt 10') => 'Windows 10/11',
            str_contains($lower, 'windows') => 'Windows',
            str_contains($lower, 'iphone') || str_contains($lower, 'ipad') => 'iOS / iPadOS',
            str_contains($lower, 'android') => 'Android',
            str_contains($lower, 'mac os x') || str_contains($lower, 'macintosh') => 'macOS',
            str_contains($lower, 'linux') => 'Linux',
            default => 'Perangkat',
        };

        return [
            'device_type' => $isMobile ? 'mobile' : 'desktop',
            'label' => "{$browser} · {$os}",
        ];
    }

    public function storeUsabilitySurvey(Request $request): RedirectResponse
    {
        $user = $request->user();
        $validated = $request->validate([
            'responses' => ['required', 'array', 'size:10'],
            'responses.*' => ['required', 'integer', 'min:1', 'max:5'],
            'feedback' => ['nullable', 'string', 'max:1000'],
        ]);

        $cleanResponses = array_values(array_map('intval', $validated['responses']));
        $susScore = UsabilitySurvey::calculateSusScore($cleanResponses);

        UsabilitySurvey::query()->updateOrCreate(
            ['user_id' => $user->id],
            [
                'role_snapshot' => $user->role,
                'responses' => $cleanResponses,
                'sus_score' => $susScore,
                'feedback' => $validated['feedback'] ?? null,
            ]
        );

        AuditLogger::log(
            'SUS_SURVEY_SUBMITTED',
            "{$user->name} mengirimkan survei kegunaan SUS (skor: {$susScore}/100).",
            $user,
            'UsabilitySurvey',
            null,
            ['sus_score' => $susScore],
            $request
        );

        return back()->with('success', "Terima kasih! Skor SUS Anda ({$susScore}/100) berhasil dicatat untuk evaluasi mutu LMS.");
    }

    public function enableTwoFactor(Request $request): RedirectResponse
    {
        $user = $request->user();
        if ($user->two_factor_confirmed_at !== null) {
            $validated = $request->validate([
                'current_password' => ['required', 'string'],
            ], [
                'current_password.required' => 'Masukkan kata sandi saat ini untuk mengatur ulang 2FA yang sudah aktif.',
            ]);

            if (! Hash::check($validated['current_password'], $user->password)) {
                return back()->withErrors([
                    'current_password' => 'Kata sandi saat ini tidak cocok.',
                ]);
            }
        }

        $secret = TotpService::generateSecret(16);

        $user->update([
            'two_factor_secret' => $secret,
            'two_factor_confirmed_at' => null,
            'two_factor_recovery_codes' => null,
        ]);

        AuditLogger::log(
            'PROFILE_2FA_SETUP_STARTED',
            "{$user->name} memulai penyiapan Autentikasi Dua Faktor (TOTP).",
            $user,
            'User',
            $user->id,
            [],
            $request
        );

        return back()->with('success', 'Kunci TOTP dibuat. Pindai URI atau masukkan kunci ke aplikasi autentikator lalu konfirmasi kode 6 digit.');
    }

    public function confirmTwoFactor(Request $request): RedirectResponse
    {
        $user = $request->user();
        $validated = $request->validate([
            'code' => ['required', 'string', 'max:12'],
        ]);

        if (empty($user->two_factor_secret)) {
            return back()->withErrors([
                'totp_code' => 'Belum ada kunci TOTP yang disiapkan. Klik Aktifkan 2FA terlebih dahulu.',
            ]);
        }

        if (! TotpService::verifyCode((string) $user->two_factor_secret, $validated['code'])) {
            return back()->withErrors([
                'totp_code' => 'Kode verifikasi 6 digit tidak sesuai atau sudah kedaluwarsa.',
            ]);
        }

        $recoveryCodes = TotpService::generateRecoveryCodes(6);
        $user->update([
            'two_factor_confirmed_at' => now(),
            'two_factor_recovery_codes' => $recoveryCodes,
        ]);

        AuditLogger::log(
            'PROFILE_2FA_ENABLED',
            "{$user->name} mengaktifkan Autentikasi Dua Faktor (TOTP) beserta ".count($recoveryCodes).' kode pemulihan.',
            $user,
            'User',
            $user->id,
            ['recovery_codes_count' => count($recoveryCodes)],
            $request
        );

        return back()
            ->with('success', 'Autentikasi Dua Faktor (2FA) berhasil diaktifkan. Simpan kode pemulihan di tempat aman.')
            ->with('dev_otp', implode(' · ', $recoveryCodes));
    }

    public function disableTwoFactor(Request $request): RedirectResponse
    {
        $user = $request->user();
        if ($user->two_factor_confirmed_at !== null) {
            $validated = $request->validate([
                'current_password' => ['required', 'string'],
            ], [
                'current_password.required' => 'Masukkan kata sandi saat ini untuk menonaktifkan 2FA.',
            ]);

            if (! Hash::check($validated['current_password'], $user->password)) {
                return back()->withErrors([
                    'current_password' => 'Kata sandi saat ini tidak cocok untuk menonaktifkan 2FA.',
                ]);
            }
        }

        $user->update([
            'two_factor_secret' => null,
            'two_factor_confirmed_at' => null,
            'two_factor_recovery_codes' => null,
        ]);

        AuditLogger::log(
            'PROFILE_2FA_DISABLED',
            "{$user->name} menonaktifkan Autentikasi Dua Faktor (TOTP).",
            $user,
            'User',
            $user->id,
            [],
            $request
        );

        return back()->with('success', 'Autentikasi Dua Faktor (2FA) berhasil dinonaktifkan.');
    }

    public function updateNotificationPreferences(Request $request): RedirectResponse
    {
        $user = $request->user();
        $validated = $request->validate([
            'in_app' => ['required', 'boolean'],
            'email_assignments' => ['required', 'boolean'],
            'email_grades' => ['required', 'boolean'],
            'email_attendance' => ['required', 'boolean'],
            'digest_daily' => ['required', 'boolean'],
        ]);

        $prefs = [
            'in_app' => (bool) $validated['in_app'],
            'email_assignments' => (bool) $validated['email_assignments'],
            'email_grades' => (bool) $validated['email_grades'],
            'email_attendance' => (bool) $validated['email_attendance'],
            'digest_daily' => (bool) $validated['digest_daily'],
        ];

        $user->update(['notification_preferences' => $prefs]);

        AuditLogger::log(
            'PROFILE_NOTIFICATION_PREFS_UPDATED',
            "{$user->name} memperbarui preferensi kanal notifikasi LMS.",
            $user,
            'User',
            $user->id,
            ['preferences' => $prefs],
            $request
        );

        return back()->with('success', 'Preferensi kanal notifikasi berhasil disimpan.');
    }
}
