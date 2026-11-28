<?php

namespace App\Http\Controllers;

use App\Models\AuditLog;
use App\Models\Grade;
use App\Models\PasswordOtp;
use App\Models\PasswordResetRequest;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\PasswordSecurityService;
use App\Services\PersonalDataExporter;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response as HttpResponse;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

class ProfileController extends Controller
{
    public function show(Request $request): Response
    {
        $user = $request->user();
        $user->load('advisor:id,name,identifier,email');

        $recentActivity = AuditLog::query()
            ->where('actor_id', $user->id)
            ->latest('created_at')
            ->limit(10)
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

        return Inertia::render('Profile/Index', [
            'advisor' => $user->advisor,
            'stats' => [
                'enrolled_classes' => $user->enrollments()->where('status', 'aktif')->count(),
                'taught_classes' => $user->taughtClasses()->where('is_active', true)->count(),
                'published_grades' => Grade::query()->where('student_id', $user->id)->where('is_published', true)->count(),
                'audit_events' => AuditLog::query()->where('actor_id', $user->id)->count(),
            ],
            'recentActivity' => $recentActivity,
            'passwordRequests' => $passwordRequests,
            'hasActiveOtp' => $hasActiveOtp,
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
        ]);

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

    public function showAvatar(User $user): BinaryFileResponse|HttpResponse
    {
        if ($user->avatar_path && Storage::disk('local')->exists($user->avatar_path)) {
            return response()->file(Storage::disk('local')->path($user->avatar_path), [
                'Cache-Control' => 'public, max-age=3600',
            ]);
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
        if ($user->avatar_path && Storage::disk('local')->exists($user->avatar_path)) {
            Storage::disk('local')->delete($user->avatar_path);
        }

        $path = $request->file('avatar')->store('avatars', 'local');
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
        if ($user->avatar_path && Storage::disk('local')->exists($user->avatar_path)) {
            Storage::disk('local')->delete($user->avatar_path);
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
}
