<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsurePermission
{
    public function handle(Request $request, Closure $next, string ...$permissions): Response
    {
        $user = $request->user();

        if (! $user) {
            return redirect()->route('sso.authorize');
        }

        if (! $user->is_active) {
            auth()->logout();
            $request->session()->invalidate();
            $request->session()->regenerateToken();

            return redirect()->route('sso.authorize')->with('error', 'Akun Anda dinonaktifkan sementara oleh Admin.');
        }

        if ($permissions === []) {
            return $next($request);
        }

        foreach ($permissions as $permGroup) {
            foreach (explode('|', $permGroup) as $perm) {
                if ($user->hasPermission(trim($perm))) {
                    return $next($request);
                }
            }
        }

        abort(403, 'Akses ditolak: peran Anda tidak memiliki izin pada tindakan ini.');
    }
}
