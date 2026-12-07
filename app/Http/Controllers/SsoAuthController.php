<?php

namespace App\Http\Controllers;

use App\Models\User;
use App\Services\AuditLogger;
use App\Services\OidcAuthService;
use App\Services\PasswordSecurityService;
use App\Services\TotpService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Inertia\Inertia;
use Inertia\Response;

class SsoAuthController extends Controller
{
    public function showAuthorize(Request $request): Response|RedirectResponse
    {
        if (Auth::check()) {
            return redirect()->route('dashboard');
        }

        $demoUsers = $this->isDemoModeEnabled()
            ? User::query()
                ->where('is_active', true)
                ->orderByRaw("CASE role
                    WHEN 'mahasiswa' THEN 1
                    WHEN 'dosen' THEN 2
                    WHEN 'kaprodi' THEN 3
                    WHEN 'dosen_pa' THEN 4
                    WHEN 'admin_akademik' THEN 5
                    WHEN 'admin_sistem' THEN 6
                    ELSE 7 END")
                ->limit(60)
                ->get(['id', 'identifier', 'name', 'email', 'avatar_path', 'updated_at', 'role', 'prodi', 'semester', 'must_change_password', 'privacy_accepted_at'])
                ->map(function (User $u) {
                    $angkatan = null;
                    if ($u->role === 'mahasiswa' && preg_match('/^(2[0-9])\d{8}$/', $u->identifier, $m)) {
                        $angkatan = '20'.$m[1];
                    }

                    return [
                        'id' => $u->id,
                        'identifier' => $u->identifier,
                        'name' => $u->name,
                        'email' => $u->email,
                        'avatar_url' => null,
                        'role' => $u->role,
                        'role_label' => $u->roleLabel(),
                        'prodi' => $u->prodi,
                        'semester' => $u->semester,
                        'angkatan' => $angkatan,
                        'must_change_password' => (bool) $u->must_change_password,
                        'needs_privacy_consent' => $u->privacy_accepted_at === null,
                    ];
                })
            : collect();

        $pkce = OidcAuthService::generatePkceChallenge();
        $request->session()->put('oidc_pkce', $pkce);

        return Inertia::render('Auth/SsoLogin', [
            'oidcChallenge' => [
                'client_id' => config('services.oidc.client_id', 'lms-poltekmi-web'),
                'redirect_uri' => config('services.oidc.redirect_uri') ?: url('/sso/callback'),
                'code_challenge_method' => $pkce['code_challenge_method'],
                'code_challenge' => $pkce['code_challenge'],
                'state' => $pkce['state'],
                'external_oidc_enabled' => OidcAuthService::isExternalOidcEnabled(),
            ],
            'demoMode' => $this->isDemoModeEnabled(),
            'demoUsers' => $demoUsers,
        ]);
    }

    public function login(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'identifier' => ['required', 'string'],
            'password' => ['nullable', 'string'],
            'demo_user_id' => ['nullable', 'integer', 'exists:users,id'],
            'totp_code' => ['nullable', 'string', 'max:24'],
        ]);

        if (! empty($validated['demo_user_id'])) {
            if (! $this->isDemoModeEnabled()) {
                AuditLogger::log(
                    'SSO_DEMO_BYPASS_BLOCKED',
                    'Upaya login menggunakan demo_user_id ditolak karena mode demo tidak aktif.',
                    null,
                    'User',
                    $validated['demo_user_id'],
                    [],
                    $request
                );

                return back()->withErrors([
                    'identifier' => 'Mode akses cepat demo dinonaktifkan pada lingkungan ini. Gunakan kredensial SSO resmi.',
                ]);
            }

            $user = User::query()->findOrFail($validated['demo_user_id']);
            if ($user->locked_until && $user->locked_until->isFuture()) {
                $remainingMinutes = max(1, (int) ceil(now()->diffInSeconds($user->locked_until) / 60));

                return back()->withErrors([
                    'identifier' => "Akun terkunci sementara. Silakan coba lagi dalam {$remainingMinutes} menit.",
                ]);
            }
        } else {
            $credential = trim($validated['identifier']);
            $user = User::query()
                ->where('identifier', $credential)
                ->orWhere('email', $credential)
                ->first();

            if ($user && $user->locked_until && $user->locked_until->isFuture()) {
                $remainingMinutes = max(1, (int) ceil(now()->diffInSeconds($user->locked_until) / 60));

                AuditLogger::log(
                    'SSO_LOGIN_BLOCKED',
                    "Percobaan login akun {$user->identifier} ditolak karena masih terkunci sementara ({$remainingMinutes} menit tersisa).",
                    $user,
                    'User',
                    $user->id,
                    ['locked_until' => $user->locked_until->toIso8601String()],
                    $request
                );

                return back()->withErrors([
                    'identifier' => "Akun terkunci sementara setelah 5 kali percobaan gagal. Silakan coba lagi dalam {$remainingMinutes} menit.",
                ])->onlyInput('identifier');
            }

            if (! $user || ! Hash::check((string) ($validated['password'] ?? ''), $user->password)) {
                if ($user) {
                    $attempts = (int) $user->failed_login_attempts + 1;
                    if ($attempts >= 5) {
                        $lockedUntil = now()->addMinutes(15);
                        $user->update([
                            'failed_login_attempts' => 0,
                            'locked_until' => $lockedUntil,
                        ]);

                        AuditLogger::log(
                            'ACCOUNT_LOCKED',
                            "Akun {$user->identifier} dikunci otomatis selama 15 menit setelah 5 kali gagal login SSO.",
                            $user,
                            'User',
                            $user->id,
                            ['locked_until' => $lockedUntil->toIso8601String()],
                            $request
                        );

                        return back()->withErrors([
                            'identifier' => '5 kali percobaan login gagal dalam 15 menit. Akun dikunci sementara selama 15 menit.',
                        ])->onlyInput('identifier');
                    }

                    $user->update(['failed_login_attempts' => $attempts]);
                    $remaining = 5 - $attempts;

                    AuditLogger::log(
                        'SSO_LOGIN_FAILED',
                        "Percobaan login gagal untuk {$user->identifier} (percobaan {$attempts}/5).",
                        $user,
                        'User',
                        $user->id,
                        ['attempts' => $attempts],
                        $request
                    );

                    return back()->withErrors([
                        'identifier' => "NIM/NIDN/ID Staf atau kata sandi SSO tidak cocok (sisa percobaan sebelum terkunci: {$remaining}x).",
                    ])->onlyInput('identifier');
                }

                AuditLogger::log(
                    'SSO_LOGIN_FAILED',
                    "Percobaan login gagal dengan kredensial tidak dikenal ({$credential}).",
                    null,
                    'User',
                    null,
                    ['credential' => $credential],
                    $request
                );

                return back()->withErrors([
                    'identifier' => 'NIM/NIDN/ID Staf atau kata sandi SSO tidak cocok.',
                ])->onlyInput('identifier');
            }

            if ($user->must_change_password && $user->initial_password_expires_at && $user->initial_password_expires_at->isPast()) {
                AuditLogger::log(
                    'SSO_LOGIN_BLOCKED',
                    "Login {$user->identifier} ditolak karena masa berlaku kata sandi awal (14 hari) telah habis.",
                    $user,
                    'User',
                    $user->id,
                    [],
                    $request
                );

                return back()->withErrors([
                    'identifier' => 'Kata sandi awal Anda telah kedaluwarsa (> 14 hari). Ajukan reset sandi ke Admin Sistem / Admin Akademik.',
                ])->onlyInput('identifier');
            }

            if ($user->two_factor_confirmed_at !== null && ! empty($user->two_factor_secret)) {
                $totpInput = trim((string) ($validated['totp_code'] ?? ''));
                if ($totpInput === '') {
                    return back()->withErrors([
                        'totp_code' => 'Akun dilindungi 2FA. Masukkan kode TOTP 6 digit dari aplikasi autentikator atau kode pemulihan.',
                    ])->onlyInput('identifier');
                }

                $validTotp = TotpService::verifyCode((string) $user->two_factor_secret, $totpInput);
                if (! $validTotp) {
                    $recoveryList = is_array($user->two_factor_recovery_codes) ? $user->two_factor_recovery_codes : [];
                    $normalizedInput = strtoupper($totpInput);
                    $matchedIndex = array_search($normalizedInput, array_map('strtoupper', $recoveryList), true);

                    if ($matchedIndex === false) {
                        $attempts = (int) $user->failed_login_attempts + 1;
                        if ($attempts >= 5) {
                            $lockedUntil = now()->addMinutes(15);
                            $user->update([
                                'failed_login_attempts' => 0,
                                'locked_until' => $lockedUntil,
                            ]);

                            AuditLogger::log(
                                'ACCOUNT_LOCKED',
                                "Akun {$user->identifier} dikunci otomatis selama 15 menit setelah 5 kali kegagalan autentikasi/2FA.",
                                $user,
                                'User',
                                $user->id,
                                ['locked_until' => $lockedUntil->toIso8601String(), 'reason' => '2fa_failed'],
                                $request
                            );

                            return back()->withErrors([
                                'totp_code' => 'Terlalu banyak percobaan verifikasi 2FA gagal. Akun dikunci sementara selama 15 menit.',
                            ])->onlyInput('identifier');
                        }

                        $user->update(['failed_login_attempts' => $attempts]);

                        AuditLogger::log(
                            'SSO_2FA_FAILED',
                            "Verifikasi 2FA gagal untuk akun {$user->identifier} (percobaan {$attempts}/5).",
                            $user,
                            'User',
                            $user->id,
                            ['attempts' => $attempts],
                            $request
                        );

                        return back()->withErrors([
                            'totp_code' => 'Kode TOTP atau kode pemulihan tidak valid.',
                        ])->onlyInput('identifier');
                    }

                    unset($recoveryList[$matchedIndex]);
                    $user->update(['two_factor_recovery_codes' => array_values($recoveryList)]);
                }
            }

            if ($user->failed_login_attempts > 0 || $user->locked_until !== null) {
                $user->update([
                    'failed_login_attempts' => 0,
                    'locked_until' => null,
                ]);
            }
        }

        if (! $user->is_active) {
            AuditLogger::log(
                'SSO_LOGIN_BLOCKED',
                "Percobaan login SSO ditolak karena akun {$user->identifier} berstatus nonaktif.",
                $user,
                'User',
                $user->id,
                ['identifier' => $user->identifier],
                $request
            );

            return back()->withErrors([
                'identifier' => 'Akun Anda sedang dinonaktifkan sementara oleh Admin.',
            ]);
        }

        Auth::login($user, remember: false);
        $request->session()->regenerate();
        $request->session()->put('sso_auth_time', now()->toIso8601String());

        AuditLogger::log(
            'SSO_LOGIN',
            "{$user->name} ({$user->roleLabel()}) masuk melalui SSO OIDC PKCE.",
            $user,
            'User',
            $user->id,
            ['sso_sub' => $user->sso_sub, 'method' => ! empty($validated['demo_user_id']) ? 'demo_quick_switch' : 'oidc_credentials'],
            $request
        );

        if ($user->must_change_password) {
            return redirect()->route('password.required');
        }

        if (! $user->privacy_accepted_at) {
            return redirect()->route('privacy.consent');
        }

        return redirect()->to($this->resolveSafeIntendedUrl($request, route('dashboard')));
    }

    public function showForcePasswordChange(Request $request): Response|RedirectResponse
    {
        $user = $request->user();
        if (! $user->must_change_password) {
            return redirect()->route($user->privacy_accepted_at ? 'dashboard' : 'privacy.consent');
        }

        return Inertia::render('Auth/ForcePasswordChange', [
            'expiresAt' => $user->initial_password_expires_at?->toIso8601String(),
            'needsPrivacyConsent' => $user->privacy_accepted_at === null,
        ]);
    }

    public function updateRequiredPassword(Request $request): RedirectResponse
    {
        $user = $request->user();
        $validated = $request->validate([
            'password' => ['required', 'string', 'min:8', 'confirmed'],
        ], [
            'password.required' => 'Kata sandi baru wajib diisi.',
            'password.min' => 'Kata sandi baru minimal 8 karakter.',
            'password.confirmed' => 'Konfirmasi kata sandi baru tidak cocok.',
        ]);

        if (strcasecmp($validated['password'], $user->identifier) === 0) {
            return back()->withErrors([
                'password' => 'Kata sandi baru tidak boleh sama dengan NIM/NIDN/ID Staf bawaan Anda.',
            ]);
        }

        $user->update([
            'password' => Hash::make($validated['password']),
            'must_change_password' => false,
            'initial_password_expires_at' => null,
        ]);

        AuditLogger::log(
            'INITIAL_PASSWORD_CHANGED',
            "{$user->name} ({$user->identifier}) menyelesaikan penggantian kata sandi wajib login pertama (L-02).",
            $user,
            'User',
            $user->id,
            [],
            $request
        );

        if (! $user->privacy_accepted_at) {
            return redirect()
                ->route('privacy.consent')
                ->with('success', 'Kata sandi pribadi berhasil disimpan. Lanjutkan dengan persetujuan privasi UU PDP 2022.');
        }

        return redirect()->route('dashboard')->with('success', 'Kata sandi pribadi berhasil disimpan. Selamat datang di LMS Poltekmi.');
    }

    public function showPrivacyConsent(Request $request): Response|RedirectResponse
    {
        $user = $request->user();
        if ($user->must_change_password) {
            return redirect()->route('password.required');
        }
        if ($user->privacy_accepted_at) {
            return redirect()->route('dashboard');
        }

        return Inertia::render('Auth/PrivacyConsent');
    }

    public function acceptPrivacyConsent(Request $request): RedirectResponse
    {
        $request->validate([
            'agree_pdp' => ['accepted'],
        ], [
            'agree_pdp.accepted' => 'Anda wajib menyetujui pemberitahuan privasi UU PDP 2022 untuk melanjutkan ke LMS.',
        ]);

        $user = $request->user();
        $user->update(['privacy_accepted_at' => now()]);

        AuditLogger::log(
            'PRIVACY_CONSENT_ACCEPTED',
            "{$user->name} menyetujui pemberitahuan privasi pemrosesan data akademik (UU No. 27 Tahun 2022).",
            $user,
            'User',
            $user->id,
            ['accepted_at' => $user->privacy_accepted_at?->toIso8601String()],
            $request
        );

        if ($user->must_change_password) {
            return redirect()->route('password.required');
        }

        return redirect()->route('dashboard')->with('success', 'Persetujuan privasi UU PDP 2022 berhasil dicatat.');
    }

    public function logout(Request $request): RedirectResponse
    {
        $user = $request->user();
        if ($user) {
            AuditLogger::log(
                'SSO_LOGOUT',
                "{$user->name} melakukan Back-Channel Logout dari sesi SSO OIDC.",
                $user,
                'User',
                $user->id,
                [],
                $request
            );
        }

        Auth::logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return redirect()->route('sso.authorize')->with('success', 'Anda telah keluar dari sesi SSO OIDC Poltekmi.');
    }

    public function redirectToOidc(Request $request): RedirectResponse
    {
        if (! OidcAuthService::isExternalOidcEnabled()) {
            return redirect()->route('sso.authorize')->with('warning', 'IdP OIDC eksternal tidak aktif (mode simulasi lokal aktif).');
        }

        $pkce = OidcAuthService::generatePkceChallenge();
        $request->session()->put('oidc_pkce', $pkce);

        return redirect()->away(OidcAuthService::buildAuthorizeUrl($pkce));
    }

    public function handleOidcCallback(Request $request): RedirectResponse
    {
        $pkce = $request->session()->pull('oidc_pkce');
        $state = (string) $request->query('state', '');
        $code = (string) $request->query('code', '');

        if (! $pkce || $code === '' || ! hash_equals((string) ($pkce['state'] ?? ''), $state)) {
            return redirect()->route('sso.authorize')->withErrors([
                'identifier' => 'Sesi OIDC PKCE tidak valid atau state kedaluwarsa. Silakan ulangi login.',
            ]);
        }

        try {
            $result = OidcAuthService::exchangeCode($code, (string) $pkce['code_verifier'], (string) ($pkce['nonce'] ?? ''));
            $user = OidcAuthService::resolveUserFromClaims($result['claims']);
        } catch (\Throwable $e) {
            return redirect()->route('sso.authorize')->withErrors([
                'identifier' => 'Gagal memverifikasi token SSO OIDC: '.$e->getMessage(),
            ]);
        }

        if (! $user || ! $user->is_active) {
            return redirect()->route('sso.authorize')->withErrors([
                'identifier' => 'Akun civitas belum terdaftar di LMS atau sedang dinonaktifkan.',
            ]);
        }

        Auth::login($user, remember: false);
        $request->session()->regenerate();
        $request->session()->put('sso_auth_time', now()->toIso8601String());

        AuditLogger::log(
            'SSO_LOGIN',
            "{$user->name} ({$user->roleLabel()}) masuk melalui SSO OIDC PKCE eksternal.",
            $user,
            'User',
            $user->id,
            ['sso_sub' => $user->sso_sub, 'method' => 'oidc_pkce_external'],
            $request
        );

        if ($user->must_change_password) {
            return redirect()->route('password.required');
        }

        if (! $user->privacy_accepted_at) {
            return redirect()->route('privacy.consent');
        }

        return redirect()->to($this->resolveSafeIntendedUrl($request, route('dashboard')));
    }

    public function backChannelLogout(Request $request): JsonResponse
    {
        if (! OidcAuthService::isExternalOidcEnabled()) {
            return response()->json([
                'error' => 'oidc_disabled',
                'message' => 'Endpoint Back-Channel Logout hanya aktif ketika IdP OIDC eksternal diaktifkan.',
            ], 403);
        }

        $logoutToken = (string) $request->input('logout_token', '');
        if ($logoutToken === '') {
            return response()->json(['error' => 'invalid_request'], 400);
        }

        try {
            $discovery = OidcAuthService::discovery();
            $jwksUri = $discovery['jwks_uri'] ?? config('services.oidc.jwks_uri');
            $claims = OidcAuthService::verifyJwt(
                $logoutToken,
                $jwksUri ? (string) $jwksUri : null,
                $discovery['issuer'] ?? config('services.oidc.issuer'),
                config('services.oidc.client_id'),
                true,
                true
            );
        } catch (\Throwable $e) {
            return response()->json(['error' => 'invalid_token', 'message' => $e->getMessage()], 400);
        }

        $events = $claims['events'] ?? [];
        $sub = $claims['sub'] ?? null;
        if (! is_array($events) || ! array_key_exists('http://schemas.openid.net/event/backchannel-logout', $events) || ! $sub) {
            return response()->json(['error' => 'invalid_logout_token'], 400);
        }

        $user = User::query()->where('sso_sub', $sub)->first();
        if ($user && config('session.driver') === 'database') {
            DB::table(config('session.table', 'sessions'))->where('user_id', $user->id)->delete();
        }

        AuditLogger::log(
            'SSO_BACKCHANNEL_LOGOUT',
            'Back-Channel Logout OIDC diterima untuk sub '.$sub.'.',
            $user,
            'User',
            $user?->id,
            ['sub' => $sub],
            $request
        );

        return response()->json(['ok' => true]);
    }

    public function keepAlive(Request $request): JsonResponse
    {
        // Pertahankan batas keras token 8 jam (sso_auth_time tetap dari waktu login awal, FR-IDN-05)
        if (! $request->session()->has('sso_auth_time')) {
            $request->session()->put('sso_auth_time', now()->toIso8601String());
        }
        $request->session()->put('last_keep_alive_at', now()->toIso8601String());

        return response()->json([
            'ok' => true,
            'server_time' => now()->toIso8601String(),
        ]);
    }

    public function sendForgotOtp(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'account' => ['required', 'string'],
        ], [
            'account.required' => 'Masukkan email kampus atau NIM/NIDN Anda terlebih dahulu.',
        ]);

        $user = $this->resolveActiveAccount($validated['account']);
        if (! $user) {
            return back()->withErrors([
                'account' => 'Akun aktif dengan email atau NIM/NIDN tersebut tidak ditemukan.',
            ]);
        }

        $issued = PasswordSecurityService::issueEmailOtp($user, 'forgot_password', $request);
        $maskedEmail = $this->maskEmailAddress($issued['email']);

        return back()
            ->with('success', "Kode OTP 6 digit telah dikirim ke email {$maskedEmail} (berlaku {$issued['expires_in_minutes']} menit).")
            ->with('dev_otp', $issued['dev_otp']);
    }

    public function resetWithOtp(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'account' => ['required', 'string'],
            'otp_code' => ['required', 'digits:6'],
            'password' => ['required', 'string', 'min:8', 'confirmed'],
        ], [
            'otp_code.digits' => 'Kode OTP harus berupa 6 digit angka.',
            'password.min' => 'Kata sandi baru minimal 8 karakter.',
            'password.confirmed' => 'Konfirmasi kata sandi baru tidak cocok.',
        ]);

        $user = $this->resolveActiveAccount($validated['account']);
        if (! $user) {
            return back()->withErrors([
                'account' => 'Akun aktif dengan email atau NIM/NIDN tersebut tidak ditemukan.',
            ]);
        }

        $otpError = PasswordSecurityService::verifyAndConsumeOtp($user, 'forgot_password', $validated['otp_code']);
        if ($otpError) {
            return back()->withErrors(['otp_code' => $otpError]);
        }

        $user->update([
            'password' => Hash::make($validated['password']),
            'failed_login_attempts' => 0,
            'locked_until' => null,
            'must_change_password' => false,
            'initial_password_expires_at' => null,
        ]);

        if (config('session.driver') === 'database') {
            DB::table(config('session.table', 'sessions'))
                ->where('user_id', $user->id)
                ->delete();
        }

        AuditLogger::log(
            'PASSWORD_RESET_VIA_OTP',
            "{$user->name} ({$user->identifier}) mengatur ulang kata sandi menggunakan verifikasi OTP email.",
            $user,
            'User',
            $user->id,
            ['email' => $user->email],
            $request
        );

        return back()->with('success', "Kata sandi akun {$user->identifier} berhasil diatur ulang. Silakan masuk dengan sandi baru Anda.");
    }

    public function requestAdminReset(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'account' => ['required', 'string'],
            'reason' => ['nullable', 'string', 'max:500'],
        ], [
            'account.required' => 'Masukkan email kampus atau NIM/NIDN Anda terlebih dahulu.',
        ]);

        $user = $this->resolveActiveAccount($validated['account']);
        if (! $user) {
            return back()->withErrors([
                'account' => 'Akun aktif dengan email atau NIM/NIDN tersebut tidak ditemukan.',
            ]);
        }

        PasswordSecurityService::submitAdminResetRequest($user, 'login_forgot', $validated['reason'] ?? null, $request);

        return back()->with('success', "Permintaan pembaruan sandi untuk {$user->name} ({$user->identifier}) telah dikirim ke Admin Akademik.");
    }

    private function isDemoModeEnabled(): bool
    {
        return app()->environment(['local', 'testing']) && (bool) config('app.demo_mode', false);
    }

    private function maskEmailAddress(string $email): string
    {
        if (! str_contains($email, '@')) {
            return '***';
        }

        [$local, $domain] = explode('@', $email, 2);
        $visible = mb_substr($local, 0, min(2, mb_strlen($local)));

        return "{$visible}***@{$domain}";
    }

    private function resolveActiveAccount(string $account): ?User
    {
        $clean = trim($account);
        $lower = strtolower($clean);

        return User::query()
            ->where('is_active', true)
            ->where(function ($q) use ($clean, $lower) {
                $q->where('email', $lower)
                    ->orWhere('identifier', $clean)
                    ->orWhere(function ($sub) use ($lower) {
                        $sub->where('personal_email', $lower)
                            ->whereNotNull('personal_email_verified_at');
                    });
            })
            ->first();
    }

    /**
     * Pull url.intended only when it targets a safe same-origin Inertia HTML page.
     * Prevents post-login Inertia redirects to binary assets, downloads, or JSON endpoints.
     */
    private function resolveSafeIntendedUrl(Request $request, string $fallback): string
    {
        $intended = trim((string) $request->session()->pull('url.intended', ''));
        if ($intended === '') {
            return $fallback;
        }

        $parsed = parse_url($intended);
        if ($parsed === false) {
            return $fallback;
        }

        $host = $parsed['host'] ?? null;
        if ($host !== null && strcasecmp($host, $request->getHost()) !== 0) {
            return $fallback;
        }

        $path = '/'.ltrim((string) ($parsed['path'] ?? '/'), '/');
        $lowerPath = strtolower($path);

        if ($lowerPath === '/' || str_starts_with($lowerPath, '/sso/')) {
            return $fallback;
        }

        $blockedPrefixes = [
            '/avatars/',
            '/api/',
            '/storage/',
            '/build/',
        ];
        foreach ($blockedPrefixes as $prefix) {
            if (str_starts_with($lowerPath, $prefix)) {
                return $fallback;
            }
        }

        if (preg_match('#/(export|accreditation-export|export-my-data|download|viewer|preview|preview-draft|signed-link|verify|keep-alive|feed)(/|$)#i', $lowerPath) === 1) {
            return $fallback;
        }

        if (preg_match('/\.(ics|pdf|xlsx|csv|json|png|jpe?g|webp|gif|svg|ico|js|css|map)$/i', $lowerPath) === 1) {
            return $fallback;
        }

        return $intended;
    }
}
