<?php

namespace App\Http\Middleware;

use App\Services\AuditLogger;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Auth;
use Symfony\Component\HttpFoundation\Response;

class EnforceOidcSessionLifetime
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        if ($user && ! $user->is_active) {
            Auth::logout();
            $request->session()->invalidate();
            $request->session()->regenerateToken();

            return redirect()
                ->route('sso.authorize')
                ->withErrors([
                    'identifier' => 'Akun Anda sedang dinonaktifkan sementara oleh Admin.',
                ]);
        }

        $authTimeRaw = $request->session()->get('sso_auth_time');

        if ($user && is_string($authTimeRaw) && $authTimeRaw !== '') {
            $maxHours = max(1, (int) config('services.oidc.max_session_hours', 8));

            try {
                $authenticatedAt = Carbon::parse($authTimeRaw);
                if ($authenticatedAt->addHours($maxHours)->isPast()) {
                    AuditLogger::log(
                        'SSO_SESSION_EXPIRED',
                        "Sesi SSO {$user->identifier} berakhir otomatis setelah melewati batas {$maxHours} jam.",
                        $user,
                        'User',
                        $user->id,
                        ['max_session_hours' => $maxHours],
                        $request
                    );

                    Auth::logout();
                    $request->session()->invalidate();
                    $request->session()->regenerateToken();

                    return redirect()
                        ->route('sso.authorize')
                        ->withErrors([
                            'identifier' => "Sesi SSO Anda telah berakhir (maksimum {$maxHours} jam). Silakan masuk kembali.",
                        ]);
                }
            } catch (\Throwable) {
                $request->session()->put('sso_auth_time', now()->toIso8601String());
            }
        }

        return $next($request);
    }
}
