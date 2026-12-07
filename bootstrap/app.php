<?php

use App\Http\Middleware\EnforceOidcSessionLifetime;
use App\Http\Middleware\EnsurePasswordChanged;
use App\Http\Middleware\EnsurePermission;
use App\Http\Middleware\EnsurePrivacyAccepted;
use App\Http\Middleware\EnsureRole;
use App\Http\Middleware\HandleInertiaRequests;
use App\Http\Middleware\SecurityHeadersMiddleware;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Symfony\Component\HttpFoundation\Response;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->redirectGuestsTo(fn () => route('sso.authorize'));

        $middleware->validateCsrfTokens(except: [
            'sso/backchannel-logout',
        ]);

        $middleware->append(SecurityHeadersMiddleware::class);

        $middleware->web(append: [
            HandleInertiaRequests::class,
        ]);

        $middleware->alias([
            'role' => EnsureRole::class,
            'permission' => EnsurePermission::class,
            'privacy' => EnsurePrivacyAccepted::class,
            'password.changed' => EnsurePasswordChanged::class,
            'sso.lifetime' => EnforceOidcSessionLifetime::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );

        $exceptions->respond(function (Response $response, Throwable $exception, Request $request) {
            $status = $response->getStatusCode();

            if ($status === 419 && ! ($request->expectsJson() && ! $request->header('X-Inertia'))) {
                return back(303, [], route('sso.authorize'))
                    ->with('error', 'Sesi keamanan halaman telah diperbarui. Silakan ulangi tindakan Anda.');
            }

            if (
                in_array($status, [403, 404, 429, 500, 503], true)
                && ! $request->is('api/*')
                && ! ($request->expectsJson() && ! $request->header('X-Inertia'))
                && (! app()->hasDebugModeEnabled() || in_array($status, [403, 404, 429], true))
            ) {
                $customMessage = in_array($status, [403, 404], true) && trim($exception->getMessage()) !== ''
                    ? $exception->getMessage()
                    : null;

                return Inertia::render('Error', [
                    'status' => $status,
                    'message' => $customMessage,
                ])->toResponse($request)->setStatusCode($status);
            }

            return $response;
        });
    })->create();
