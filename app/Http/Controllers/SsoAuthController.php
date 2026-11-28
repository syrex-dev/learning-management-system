<?php

namespace App\Http\Controllers;

use App\Models\User;
use App\Services\AuditLogger;
use App\Services\PasswordSecurityService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Inertia\Inertia;
use Inertia\Response;

class SsoAuthController extends Controller
{
    public function showAuthorize(Request $request): Response|RedirectResponse
    {
        if (Auth::check()) {
            return redirect()->route('dashboard');
        }

        $demoUsers = User::query()
            ->where('is_active', true)
            ->orderByRaw("CASE role
                WHEN 'mahasiswa' THEN 1
                WHEN 'dosen' THEN 2
                WHEN 'kaprodi' THEN 3
                WHEN 'dosen_pa' THEN 4
                WHEN 'admin_akademik' THEN 5
                WHEN 'admin_sistem' THEN 6
                ELSE 7 END")
            ->get(['id', 'identifier', 'name', 'email', 'avatar_path', 'updated_at', 'role', 'prodi', 'privacy_accepted_at'])
            ->map(fn (User $u) => [
                'id' => $u->id,
                'identifier' => $u->identifier,
                'name' => $u->name,
                'email' => $u->email,
                'avatar_url' => $u->avatar_url,
                'role' => $u->role,
                'role_label' => $u->roleLabel(),
                'prodi' => $u->prodi,
                'needs_privacy_consent' => $u->privacy_accepted_at === null,
            ]);

        return Inertia::render('Auth/SsoLogin', [
            'oidcChallenge' => [
                'client_id' => 'lms-poltekmi-web',
                'redirect_uri' => url('/sso/callback'),
                'code_challenge_method' => 'S256',
                'code_challenge' => substr(hash('sha256', Str::random(24)), 0, 32),
                'state' => Str::random(16),
            ],
            'demoUsers' => $demoUsers,
        ]);
    }

    public function login(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'identifier' => ['required', 'string'],
            'password' => ['nullable', 'string'],
            'demo_user_id' => ['nullable', 'integer', 'exists:users,id'],
        ]);

        if (! empty($validated['demo_user_id'])) {
            $user = User::query()->findOrFail($validated['demo_user_id']);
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

        Auth::login($user, remember: true);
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

        if (! $user->privacy_accepted_at) {
            return redirect()->route('privacy.consent');
        }

        if ($user->must_change_password) {
            return redirect()->route('password.required');
        }

        return redirect()->intended(route('dashboard'));
    }

    public function showForcePasswordChange(Request $request): Response|RedirectResponse
    {
        $user = $request->user();
        if (! $user->must_change_password) {
            return redirect()->route('dashboard');
        }

        return Inertia::render('Auth/ForcePasswordChange', [
            'expiresAt' => $user->initial_password_expires_at?->toIso8601String(),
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

        return redirect()->route('dashboard')->with('success', 'Kata sandi pribadi berhasil disimpan. Selamat datang di LMS Poltekmi.');
    }

    public function showPrivacyConsent(Request $request): Response|RedirectResponse
    {
        $user = $request->user();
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

    public function keepAlive(Request $request): JsonResponse
    {
        $request->session()->put('sso_auth_time', now()->toIso8601String());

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

        return back()
            ->with('success', "Kode OTP 6 digit telah dikirim ke email {$issued['email']} (berlaku {$issued['expires_in_minutes']} menit).")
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
        ]);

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

    private function resolveActiveAccount(string $account): ?User
    {
        $clean = trim($account);

        return User::query()
            ->where('is_active', true)
            ->where(function ($q) use ($clean) {
                $q->where('email', $clean)->orWhere('identifier', $clean);
            })
            ->first();
    }
}
