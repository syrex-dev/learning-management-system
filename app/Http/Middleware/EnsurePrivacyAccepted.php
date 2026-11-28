<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsurePrivacyAccepted
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        if ($user && ! $user->privacy_accepted_at && ! $request->routeIs('privacy.consent*')) {
            return redirect()->route('privacy.consent');
        }

        return $next($request);
    }
}
