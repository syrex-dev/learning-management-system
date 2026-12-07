<?php

namespace App\Http\Middleware;

use App\Models\AcademicPeriod;
use App\Models\Assignment;
use App\Models\CourseClass;
use App\Models\PasswordResetRequest;
use App\Models\Quiz;
use App\Models\Rps;
use App\Models\User;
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
        $activePeriods = AcademicPeriod::query()
            ->where('is_active', true)
            ->orderByDesc('code')
            ->get(['id', 'code', 'name']);
        $activePeriod = $activePeriods->first();
        $activePeriodsCount = $activePeriods->count();

        $notifications = [];
        $unreadCount = 0;
        $quickClasses = [];
        $quickDeadlines = [];
        $sidebarStats = [];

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

            if ($user->hasPermission('rbac.view')) {
                $sidebarStats = [
                    'total_users' => User::query()->where('is_active', true)->count(),
                    'locked_accounts' => User::query()->whereNotNull('locked_until')->where('locked_until', '>', now())->count(),
                    'privacy_accepted' => User::query()->whereNotNull('privacy_accepted_at')->count(),
                    'pending_password_requests' => PasswordResetRequest::query()->where('status', 'pending')->count(),
                ];
            } elseif ($user->hasPermission('academic.manage') || $user->hasPermission('academic.view')) {
                $sidebarStats = [
                    'active_students' => User::query()->where('role', 'mahasiswa')->where('is_active', true)->count(),
                    'active_classes' => CourseClass::query()->where('is_active', true)->count(),
                    'pending_password_requests' => PasswordResetRequest::query()->where('status', 'pending')->count(),
                ];
            } else {
                $clsQuery = CourseClass::query()
                    ->with('course:id,code,name,program_id')
                    ->where('is_active', true)
                    ->whereHas('period', fn ($q) => $q->where('is_active', true));

                $ledPrograms = ($user->role === 'kaprodi' || $user->hasPermission('rps.approve'))
                    ? $user->ledPrograms()->get(['id', 'code', 'name'])
                    : collect();
                $ledProgramIds = $ledPrograms->pluck('id');

                if ($ledProgramIds->isNotEmpty() || $user->hasPermission('rps.approve')) {
                    if ($ledProgramIds->isNotEmpty()) {
                        $clsQuery->whereHas('course', fn ($q) => $q->whereIn('program_id', $ledProgramIds));
                    } else {
                        $clsQuery->where('dosen_id', $user->id);
                    }
                } elseif ($user->hasPermission('classes.update') || $user->hasPermission('grades.update')) {
                    $clsQuery->where('dosen_id', $user->id);
                } else {
                    $clsQuery->whereIn('id', $user->enrollments()->where('status', 'aktif')->pluck('class_id'));
                }

                $clsList = $clsQuery->limit(8)->get();
                $clsIds = $clsList->pluck('id');

                $quickClasses = $clsList->map(fn (CourseClass $c) => [
                    'id' => $c->id,
                    'code' => $c->code,
                    'name' => $c->course->name,
                ]);

                if ($user->hasPermission('rps.approve')) {
                    $ledProgram = $ledPrograms->first();
                    $pendingRpsCount = $ledProgramIds->isNotEmpty()
                        ? Rps::query()
                            ->where('status', 'diajukan')
                            ->whereHas('courseClass.course', fn ($cq) => $cq->whereIn('program_id', $ledProgramIds))
                            ->count()
                        : 0;
                    $sidebarStats = [
                        'managed_program_code' => $ledProgram?->code,
                        'managed_program_name' => $ledProgram?->name,
                        'pending_rps' => $pendingRpsCount,
                    ];
                } elseif ($user->hasPermission('advising.view')) {
                    $sidebarStats = [
                        'taught_classes' => $clsList->count(),
                        'advisees_count' => User::query()->where('role', 'mahasiswa')->where('advisor_id', $user->id)->where('is_active', true)->count(),
                    ];
                } elseif ($user->hasPermission('classes.update')) {
                    $sidebarStats = [
                        'taught_classes' => $clsList->count(),
                    ];
                } else {
                    $sidebarStats = [
                        'enrolled_classes' => $clsList->count(),
                    ];
                }

                if ($clsIds->isNotEmpty() && ! $user->hasPermission('rps.approve')) {
                    $asgItems = Assignment::query()
                        ->with('courseClass:id,code')
                        ->whereIn('class_id', $clsIds)
                        ->where('is_published', true)
                        ->where(fn ($q) => $q->whereNull('due_at')->orWhere('due_at', '>=', now()))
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
                        ->where(fn ($q) => $q->whereNull('closes_at')->orWhere('closes_at', '>=', now()))
                        ->orderBy('closes_at')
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
        }

        return [
            ...parent::share($request),
            'auth' => [
                'user' => $user ? [
                    'id' => $user->id,
                    'name' => $user->name,
                    'email' => $user->email,
                    'personal_email' => $user->personal_email,
                    'personal_email_verified_at' => $user->personal_email_verified_at?->toIso8601String(),
                    'pending_personal_email' => $user->pending_personal_email,
                    'avatar_url' => $user->avatar_url,
                    'identifier' => $user->identifier,
                    'role' => $user->role,
                    'role_label' => $user->roleLabel(),
                    'role_level' => $user->roleLevel(),
                    'permissions' => RbacService::permissionsForUser($user),
                    'prodi' => $user->prodi,
                    'semester' => $user->semester,
                    'cohort_year' => $user->cohort_year,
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
            'activePeriods' => $activePeriods->map(fn (AcademicPeriod $p) => [
                'id' => $p->id,
                'code' => $p->code,
                'name' => $p->name,
            ])->values()->all(),
            'activePeriodsCount' => $activePeriodsCount,
            'quickClasses' => $quickClasses,
            'quickDeadlines' => $quickDeadlines,
            'sidebarStats' => $sidebarStats,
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
