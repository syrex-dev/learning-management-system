<?php

namespace App\Http\Middleware;

use App\Models\AcademicPeriod;
use App\Models\Assignment;
use App\Models\CourseClass;
use App\Models\Quiz;
use App\Models\UserNotification;
use App\Services\RbacService;
use Illuminate\Http\Request;
use Inertia\Middleware;

class HandleInertiaRequests extends Middleware
{
    protected $rootView = 'app';

    public function version(Request $request): ?string
    {
        return parent::version($request);
    }

    public function share(Request $request): array
    {
        $user = $request->user();
        $activePeriod = AcademicPeriod::query()->where('is_active', true)->first();

        $notifications = [];
        $unreadCount = 0;
        $quickClasses = [];
        $quickDeadlines = [];

        if ($user) {
            $unreadCount = UserNotification::query()
                ->where('user_id', $user->id)
                ->whereNull('read_at')
                ->count();

            $notifications = UserNotification::query()
                ->where('user_id', $user->id)
                ->latest()
                ->limit(8)
                ->get(['id', 'title', 'body', 'category', 'action_url', 'read_at', 'created_at']);

            $clsQuery = CourseClass::query()->with('course:id,code,name')->where('is_active', true);
            if ($user->role === 'mahasiswa') {
                $clsQuery->whereIn('id', $user->enrollments()->where('status', 'aktif')->pluck('class_id'));
            } elseif (in_array($user->role, ['dosen', 'dosen_pa'], true)) {
                $clsQuery->where('dosen_id', $user->id);
            }

            $clsList = $clsQuery->limit(8)->get();
            $clsIds = $clsList->pluck('id');

            $quickClasses = $clsList->map(fn (CourseClass $c) => [
                'id' => $c->id,
                'code' => $c->code,
                'name' => $c->course->name,
            ]);

            if ($clsIds->isNotEmpty() && $user->role !== 'admin_sistem') {
                $asgItems = Assignment::query()
                    ->with('courseClass:id,code')
                    ->whereIn('class_id', $clsIds)
                    ->where('is_published', true)
                    ->orderBy('due_at')
                    ->limit(5)
                    ->get()
                    ->map(fn (Assignment $a) => [
                        'id' => $a->id,
                        'kind' => 'tugas',
                        'class_code' => $a->courseClass->code,
                        'title' => $a->title,
                        'url' => "/classes/{$a->class_id}/assignments/{$a->id}",
                    ]);

                $quizItems = Quiz::query()
                    ->with('courseClass:id,code')
                    ->whereIn('class_id', $clsIds)
                    ->where('is_published', true)
                    ->limit(5)
                    ->get()
                    ->map(fn (Quiz $qz) => [
                        'id' => $qz->id,
                        'kind' => 'kuis',
                        'class_code' => $qz->courseClass->code,
                        'title' => $qz->title,
                        'url' => "/classes/{$qz->class_id}/quizzes/{$qz->id}",
                    ]);

                $quickDeadlines = collect()
                    ->concat($asgItems->all())
                    ->concat($quizItems->all())
                    ->take(8)
                    ->values()
                    ->all();
            }
        }

        return [
            ...parent::share($request),
            'auth' => [
                'user' => $user ? [
                    'id' => $user->id,
                    'name' => $user->name,
                    'email' => $user->email,
                    'avatar_url' => $user->avatar_url,
                    'identifier' => $user->identifier,
                    'role' => $user->role,
                    'role_label' => $user->roleLabel(),
                    'role_level' => $user->roleLevel(),
                    'permissions' => RbacService::permissionsForUser($user),
                    'prodi' => $user->prodi,
                    'semester' => $user->semester,
                    'sso_sub' => $user->sso_sub,
                    'privacy_accepted_at' => $user->privacy_accepted_at?->toIso8601String(),
                    'is_active' => (bool) $user->is_active,
                ] : null,
                'sso_session' => [
                    'provider' => 'SSO OIDC Poltekmi (PKCE S256)',
                    'client_id' => 'lms-poltekmi-web',
                    'auth_time' => $request->session()->get('sso_auth_time'),
                ],
            ],
            'activePeriod' => $activePeriod ? [
                'id' => $activePeriod->id,
                'code' => $activePeriod->code,
                'name' => $activePeriod->name,
            ] : null,
            'quickClasses' => $quickClasses,
            'quickDeadlines' => $quickDeadlines,
            'notifications' => [
                'unread_count' => $unreadCount,
                'items' => $notifications,
            ],
            'flash' => [
                'success' => fn () => $request->session()->get('success'),
                'error' => fn () => $request->session()->get('error'),
                'warning' => fn () => $request->session()->get('warning'),
                'dev_otp' => fn () => $request->session()->get('dev_otp'),
                'signed_url' => fn () => $request->session()->get('signed_url'),
                'signed_expires_at' => fn () => $request->session()->get('signed_expires_at'),
                'signed_label' => fn () => $request->session()->get('signed_label'),
            ],
        ];
    }
}
