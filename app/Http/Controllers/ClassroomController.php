<?php

namespace App\Http\Controllers;

use App\Jobs\ProcessMaterialSecurityScanJob;
use App\Models\Announcement;
use App\Models\AttendanceRecord;
use App\Models\AttendanceSession;
use App\Models\CourseClass;
use App\Models\CourseEvaluation;
use App\Models\CourseSession;
use App\Models\ForumReply;
use App\Models\ForumThread;
use App\Models\Grade;
use App\Models\Material;
use App\Models\MaterialView;
use App\Models\QuizAttempt;
use App\Models\RubricTemplate;
use App\Models\SessionNote;
use App\Models\SessionPoll;
use App\Models\SessionPollVote;
use App\Models\SessionProgress;
use App\Models\Submission;
use App\Models\User;
use App\Models\UserNotification;
use App\Services\AuditLogger;
use App\Services\DocumentPreviewService;
use App\Services\FileSecurityScanner;
use App\Services\GamificationService;
use App\Services\GradeCalculator;
use App\Services\LmsStorage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response as HttpResponse;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\URL;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ClassroomController extends Controller
{
    public function index(Request $request): Response
    {
        $user = $request->user();
        $isStudent = $this->isStudentScoped($user);
        $query = $this->scopeClassQueryForUser(
            CourseClass::query()
                ->with(['course.program', 'dosen:id,name,identifier', 'rps:id,class_id,status', 'period:id,code,name,is_active'])
                ->withCount([
                    'enrollments' => fn ($q) => $q->where('status', 'aktif'),
                    'sessions',
                    'assignments',
                    'quizzes',
                ])
                ->where('is_active', true)
                ->whereHas('period', fn ($q) => $q->where('is_active', true)),
            $user
        );

        $classRows = $query->get();
        $classIds = $classRows->pluck('id');

        $progressByClass = ($isStudent && $classRows->isNotEmpty())
            ? SessionProgress::query()
                ->join('course_sessions', 'course_sessions.id', '=', 'session_progress.course_session_id')
                ->where('session_progress.student_id', $user->id)
                ->whereIn('course_sessions.class_id', $classIds)
                ->selectRaw('course_sessions.class_id as class_id, COUNT(*) as cnt')
                ->groupBy('course_sessions.class_id')
                ->pluck('cnt', 'class_id')
            : collect();

        $materialsByClass = (! $isStudent && $classRows->isNotEmpty())
            ? Material::query()
                ->join('course_sessions', 'course_sessions.id', '=', 'materials.course_session_id')
                ->whereIn('course_sessions.class_id', $classIds)
                ->selectRaw('course_sessions.class_id as class_id, COUNT(*) as cnt')
                ->groupBy('course_sessions.class_id')
                ->pluck('cnt', 'class_id')
            : collect();

        $ungradedByClass = (! $isStudent && $classRows->isNotEmpty())
            ? Submission::query()
                ->join('assignments', 'assignments.id', '=', 'submissions.assignment_id')
                ->whereIn('assignments.class_id', $classIds)
                ->where('submissions.status', '!=', 'dinilai')
                ->selectRaw('assignments.class_id as class_id, COUNT(*) as cnt')
                ->groupBy('assignments.class_id')
                ->pluck('cnt', 'class_id')
            : collect();

        $pendingEssaysByClass = (! $isStudent && $classRows->isNotEmpty())
            ? QuizAttempt::query()
                ->join('quizzes', 'quizzes.id', '=', 'quiz_attempts.quiz_id')
                ->whereIn('quizzes.class_id', $classIds)
                ->where('quiz_attempts.status', 'perlu_koreksi_esai')
                ->selectRaw('quizzes.class_id as class_id, COUNT(*) as cnt')
                ->groupBy('quizzes.class_id')
                ->pluck('cnt', 'class_id')
            : collect();

        $openAttendanceByClass = (! $isStudent && $classRows->isNotEmpty())
            ? AttendanceSession::query()
                ->whereIn('class_id', $classIds)
                ->where('is_open', true)
                ->selectRaw('class_id, COUNT(*) as cnt')
                ->groupBy('class_id')
                ->pluck('cnt', 'class_id')
            : collect();

        $classes = $classRows->map(function (CourseClass $cls) use (
            $isStudent,
            $progressByClass,
            $materialsByClass,
            $ungradedByClass,
            $pendingEssaysByClass,
            $openAttendanceByClass
        ) {
            $completed = $isStudent ? (int) ($progressByClass[$cls->id] ?? 0) : 0;

            return [
                'id' => $cls->id,
                'code' => $cls->code,
                'section_name' => $cls->section_name,
                'course_code' => $cls->course->code,
                'course_name' => $cls->course->name,
                'sks' => $cls->course->sks,
                'prodi' => $cls->course->program->name,
                'dosen_name' => $cls->dosen->name,
                'schedule' => "{$cls->schedule_day}, {$cls->schedule_time}",
                'room' => $cls->room,
                'students_count' => $cls->enrollments_count,
                'rps_status' => $cls->rps?->status ?? 'draf',
                'completed_sessions' => $completed,
                'total_sessions' => max(1, $cls->sessions_count ?: 16),
                'assignments_count' => (int) ($cls->assignments_count ?? 0),
                'quizzes_count' => (int) ($cls->quizzes_count ?? 0),
                'materials_count' => (int) ($materialsByClass[$cls->id] ?? 0),
                'ungraded_submissions_count' => (int) ($ungradedByClass[$cls->id] ?? 0),
                'pending_essays_count' => (int) ($pendingEssaysByClass[$cls->id] ?? 0),
                'open_attendance_count' => (int) ($openAttendanceByClass[$cls->id] ?? 0),
            ];
        });

        return Inertia::render('Classes/Index', [
            'classes' => $classes,
        ]);
    }

    public function show(Request $request, CourseClass $courseClass): Response
    {
        $user = $request->user();
        $this->authorizeClassAccess($user, $courseClass);

        $canManageClass = $this->canManageCourseClass($user, $courseClass);
        $isStudentView = ! $canManageClass && ! $user->hasPermission('academic.view');

        $courseClass->load([
            'course.program',
            'dosen:id,name,identifier,email,avatar_path,updated_at',
            'period',
            'rps.reviewer:id,name',
            'sessions.materials',
            'sessions.polls.votes',
            'assignments.submissions' => fn ($q) => $q->when($isStudentView || ! $user->hasPermission('assignments.grade'), fn ($sq) => $sq->where('student_id', $user->id)),
            'quizzes.questions',
            'quizzes.attempts' => fn ($q) => $q->when($isStudentView || ! $user->hasPermission('quizzes.grade'), fn ($sq) => $sq->where('student_id', $user->id)),
            'announcements' => fn ($q) => $q->orderByDesc('is_pinned')->latest(),
            'announcements.author:id,name,role,avatar_path,updated_at',
            'forumThreads' => fn ($q) => $q->orderByDesc('is_pinned')->latest(),
            'forumThreads.author:id,name,role,avatar_path,updated_at',
            'forumThreads.replies.author:id,name,role,avatar_path,updated_at',
        ]);

        if ($isStudentView) {
            $courseClass->sessions->each(function (CourseSession $session) {
                $session->setRelation(
                    'materials',
                    $session->materials->filter(fn (Material $m) => $m->isVisibleToStudent())->values()
                );
            });
            $courseClass->setRelation(
                'assignments',
                $courseClass->assignments->where('is_published', true)->map(function ($asg) {
                    $asg->submissions->each(function (Submission $sub) {
                        if ($sub->status === 'dinilai' && ! $sub->is_grade_published) {
                            $sub->score = null;
                            $sub->rubric_scores = null;
                            $sub->feedback = null;
                            $sub->status = 'menunggu_rilis';
                        }
                    });

                    return $asg;
                })->values()
            );
            $courseClass->setRelation(
                'quizzes',
                $courseClass->quizzes->where('is_published', true)->values()
            );
            $courseClass->setRelation(
                'announcements',
                $courseClass->announcements->filter(fn (Announcement $a) => ! $a->published_at || $a->published_at->isPast())->values()
            );
        }

        $materialIdsAll = $courseClass->sessions->flatMap(fn (CourseSession $s) => $s->materials->pluck('id'))->values();
        $myViewedMaterialIds = $materialIdsAll->isNotEmpty()
            ? MaterialView::query()
                ->where('user_id', $user->id)
                ->whereIn('material_id', $materialIdsAll)
                ->pluck('material_id')
                ->all()
            : [];
        $materialViewCounts = ($canManageClass || $user->hasPermission('academic.view')) && $materialIdsAll->isNotEmpty()
            ? MaterialView::query()
                ->whereIn('material_id', $materialIdsAll)
                ->selectRaw('material_id, COUNT(*) as viewers')
                ->groupBy('material_id')
                ->pluck('viewers', 'material_id')
                ->all()
            : [];

        $completedSessionIds = $isStudentView
            ? SessionProgress::query()
                ->where('student_id', $user->id)
                ->whereIn('course_session_id', $courseClass->sessions->pluck('id'))
                ->pluck('course_session_id')
                ->all()
            : [];

        $openAttendance = AttendanceSession::query()
            ->with('session:id,session_number,title')
            ->where('class_id', $courseClass->id)
            ->where('is_open', true)
            ->first();

        $studentCheckedIn = false;
        if ($openAttendance && $isStudentView) {
            $studentCheckedIn = AttendanceRecord::query()
                ->where('attendance_session_id', $openAttendance->id)
                ->where('student_id', $user->id)
                ->exists();
        }

        $grades = Grade::query()->where('class_id', $courseClass->id)->get();
        $distribution = ['A' => 0, 'AB' => 0, 'B' => 0, 'BC' => 0, 'C' => 0, 'D' => 0, 'E' => 0];
        foreach ($grades as $g) {
            if (isset($distribution[$g->letter_grade])) {
                $distribution[$g->letter_grade]++;
            }
        }

        $canViewRosterAnalytics = ($canManageClass || $user->hasPermission('academic.view')) && $user->role !== 'mahasiswa';
        $rosterAnalytics = [];
        if ($canViewRosterAnalytics) {
            $sessionIds = $courseClass->sessions->pluck('id');
            $assignmentIds = $courseClass->assignments->pluck('id');
            $totalSessionsCount = max(1, $sessionIds->count());
            $totalAssignmentsCount = $assignmentIds->count();

            $enrollments = $courseClass->enrollments()
                ->with('student:id,name,identifier,email,avatar_path,updated_at')
                ->where('status', 'aktif')
                ->get();

            $progressCounts = SessionProgress::query()
                ->whereIn('course_session_id', $sessionIds)
                ->selectRaw('student_id, COUNT(*) as cnt')
                ->groupBy('student_id')
                ->pluck('cnt', 'student_id');

            $submissionCounts = $assignmentIds->isNotEmpty()
                ? Submission::query()
                    ->whereIn('assignment_id', $assignmentIds)
                    ->selectRaw('student_id, COUNT(DISTINCT assignment_id) as cnt')
                    ->groupBy('student_id')
                    ->pluck('cnt', 'student_id')
                : collect();

            $gradeByStudent = $grades->keyBy('student_id');

            $rosterAnalytics = $enrollments
                ->map(function ($enr) use ($progressCounts, $submissionCounts, $gradeByStudent, $totalSessionsCount, $totalAssignmentsCount) {
                    $st = $enr->student;
                    if (! $st) {
                        return null;
                    }
                    $done = (int) ($progressCounts[$st->id] ?? 0);
                    $pct = (int) round(($done / $totalSessionsCount) * 100);
                    $subDone = (int) ($submissionCounts[$st->id] ?? 0);
                    $g = $gradeByStudent->get($st->id);
                    $attPct = $g ? (int) round((float) $g->presensi_score) : 100;

                    return [
                        'id' => $st->id,
                        'identifier' => $st->identifier,
                        'name' => $st->name,
                        'email' => $st->email,
                        'avatar_url' => $st->avatar_url,
                        'sessions_done' => $done,
                        'total_sessions' => $totalSessionsCount,
                        'progress_percent' => $pct,
                        'submissions_count' => $subDone,
                        'total_assignments' => $totalAssignmentsCount,
                        'attendance_percent' => $attPct,
                        'final_score' => $g ? (float) $g->final_score : 0,
                        'letter_grade' => $g?->letter_grade ?? '-',
                        'needs_attention' => $pct < 50 || $attPct < 75,
                    ];
                })
                ->filter()
                ->sortBy('identifier')
                ->values()
                ->all();
        }

        $sessionIdsAll = $courseClass->sessions->pluck('id');

        $myNotes = SessionNote::query()
            ->whereIn('course_session_id', $sessionIdsAll)
            ->where('user_id', $user->id)
            ->get()
            ->keyBy('course_session_id')
            ->map(fn (SessionNote $n) => [
                'reaction' => $n->reaction,
                'note' => $n->note,
                'updated_at' => $n->updated_at?->toIso8601String(),
            ]);

        $sessionPolls = [];
        foreach ($courseClass->sessions as $sess) {
            $sessionPolls[$sess->id] = $sess->polls->map(function (SessionPoll $poll) use ($user) {
                $opts = is_array($poll->options) ? $poll->options : [];
                $counts = array_fill(0, count($opts), 0);
                $myVote = null;

                foreach ($poll->votes as $v) {
                    if (isset($counts[$v->option_index])) {
                        $counts[$v->option_index]++;
                    }
                    if ($v->user_id === $user->id) {
                        $myVote = $v->option_index;
                    }
                }

                return [
                    'id' => $poll->id,
                    'question' => $poll->question,
                    'options' => $opts,
                    'is_active' => $poll->is_active,
                    'total_votes' => $poll->votes->count(),
                    'counts' => $counts,
                    'my_vote' => $myVote,
                ];
            })->values()->all();
        }

        $canViewEdomSummary = $canManageClass || $user->hasPermission('academic.view') || $user->hasPermission('rps.approve');
        $evalRows = ($isStudentView || $canViewEdomSummary)
            ? CourseEvaluation::query()->where('class_id', $courseClass->id)->latest()->get()
            : collect();
        $myEvaluation = $isStudentView ? $evalRows->firstWhere('student_id', $user->id) : null;
        $enrolledCountForEdom = $courseClass->enrollments()->where('status', 'aktif')->count();
        $edomDistribution = [5 => 0, 4 => 0, 3 => 0, 2 => 0, 1 => 0];
        foreach ($evalRows as $ev) {
            $bucket = (int) min(5, max(1, round((float) $ev->average_score)));
            $edomDistribution[$bucket]++;
        }
        $edomSummary = $canViewEdomSummary ? [
            'count' => $evalRows->count(),
            'enrolled_count' => $enrolledCountForEdom,
            'response_rate' => $enrolledCountForEdom > 0 ? min(100, (int) round(($evalRows->count() / $enrolledCountForEdom) * 100)) : 0,
            'overall_avg' => $evalRows->count() > 0 ? round((float) $evalRows->avg('average_score'), 2) : 0,
            'clarity_avg' => $evalRows->count() > 0 ? round((float) $evalRows->avg('clarity_score'), 2) : 0,
            'discipline_avg' => $evalRows->count() > 0 ? round((float) $evalRows->avg('discipline_score'), 2) : 0,
            'interaction_avg' => $evalRows->count() > 0 ? round((float) $evalRows->avg('interaction_score'), 2) : 0,
            'fairness_avg' => $evalRows->count() > 0 ? round((float) $evalRows->avg('fairness_score'), 2) : 0,
            'distribution' => $edomDistribution,
            'comments' => $evalRows
                ->filter(fn (CourseEvaluation $ev) => trim((string) $ev->comment) !== '')
                ->map(fn (CourseEvaluation $ev) => [
                    'id' => $ev->id,
                    'average_score' => $ev->average_score,
                    'comment' => $ev->comment,
                    'created_at' => $ev->created_at?->toIso8601String(),
                ])
                ->values()
                ->all(),
        ] : null;

        $canReviewRps = $this->canReviewCourseRps($user, $courseClass);
        $isSupervisorView = $canReviewRps
            && (int) $courseClass->dosen_id !== (int) $user->id
            && ! $this->isClassAdminActor($user);

        return Inertia::render('Classes/Show', [
            'courseClass' => $courseClass,
            'completedSessionIds' => $completedSessionIds,
            'myViewedMaterialIds' => $myViewedMaterialIds,
            'materialViewCounts' => $materialViewCounts,
            'programLos' => $courseClass->course?->program
                ? $courseClass->course->program->los()->orderBy('code')->get(['id', 'code', 'description'])
                : [],
            'sessionPolls' => $sessionPolls,
            'mySessionNotes' => $myNotes,
            'openAttendance' => $openAttendance ? [
                'id' => $openAttendance->id,
                'session_number' => $openAttendance->session->session_number,
                'session_title' => $openAttendance->session->title,
                'token_code' => (! $isStudentView || (app()->environment(['local', 'testing']) && (bool) config('app.demo_mode', false)))
                    ? $openAttendance->token_code
                    : null,
                'checked_in' => $studentCheckedIn,
            ] : null,
            'classAnalytics' => [
                'enrolled_count' => $enrolledCountForEdom,
                'avg_score' => $grades->count() > 0 ? round((float) $grades->avg('final_score'), 1) : 0,
                'avg_attendance' => $grades->count() > 0 ? round((float) $grades->avg('presensi_score'), 0) : 100,
                'distribution' => $distribution,
                'materials_count' => (int) $courseClass->sessions->sum(fn ($s) => $s->materials->count()),
                'sessions_with_materials' => (int) $courseClass->sessions->filter(fn ($s) => $s->materials->isNotEmpty())->count(),
                'ungraded_submissions_count' => $canViewRosterAnalytics
                    ? (int) $courseClass->assignments->sum(fn ($a) => $a->submissions->where('status', '!=', 'dinilai')->count())
                    : 0,
                'pending_essays_count' => $canViewRosterAnalytics
                    ? (int) $courseClass->quizzes->sum(fn ($q) => $q->attempts->where('status', 'perlu_koreksi_esai')->count())
                    : 0,
                'attention_count' => $canViewRosterAnalytics
                    ? collect($rosterAnalytics)->where('needs_attention', true)->count()
                    : 0,
            ],
            'rosterAnalytics' => $rosterAnalytics,
            'gamification' => GamificationService::buildClassBoard($courseClass, $user->id),
            'edomData' => [
                'can_submit' => $isStudentView,
                'can_view_summary' => $canViewEdomSummary,
                'my_evaluation' => $myEvaluation ? [
                    'clarity_score' => $myEvaluation->clarity_score,
                    'discipline_score' => $myEvaluation->discipline_score,
                    'interaction_score' => $myEvaluation->interaction_score,
                    'fairness_score' => $myEvaluation->fairness_score,
                    'average_score' => $myEvaluation->average_score,
                    'comment' => $myEvaluation->comment,
                    'updated_at' => $myEvaluation->updated_at?->toIso8601String(),
                ] : null,
                'summary' => $edomSummary,
            ],
            'canEditClass' => $user->hasPermission('classes.update') && $canManageClass && ! $isSupervisorView,
            'canUpdateRps' => $canReviewRps
                ? ($user->hasPermission('rps.update') && ((int) $courseClass->dosen_id === (int) $user->id || $this->isClassAdminActor($user)))
                : ($user->hasPermission('rps.update') && $canManageClass),
            'canReviewRps' => $canReviewRps,
            'isSupervisorView' => $isSupervisorView,
            'canCreateAssignment' => $user->hasPermission('assignments.create') && $canManageClass && ! $isSupervisorView,
            'canCreateQuiz' => $user->hasPermission('quizzes.create') && $canManageClass && ! $isSupervisorView,
            'canCreateAnnouncement' => $user->hasPermission('announcements.create') && $canManageClass,
            'canParticipateForum' => $user->hasPermission('forum.participate'),
            'canCheckInAttendance' => $user->hasPermission('attendance.checkin') && $isStudentView,
            'canViewRosterAnalytics' => $canViewRosterAnalytics,
            'isStudentView' => $isStudentView,
            'initialTab' => $request->query('tab', 'sesi'),
            'rubricTemplates' => $canManageClass
                ? RubricTemplate::query()
                    ->where(fn ($q) => $q->where('user_id', $user->id)->orWhere('is_shared', true))
                    ->orderBy('name')
                    ->get(['id', 'user_id', 'name', 'criteria', 'is_shared'])
                : [],
        ]);
    }

    public function toggleSessionProgress(Request $request, CourseSession $session): RedirectResponse
    {
        $user = $request->user();
        $session->loadMissing('courseClass');
        if ($session->courseClass) {
            $this->authorizeClassAccess($user, $session->courseClass);
        }
        $existing = SessionProgress::query()
            ->where('course_session_id', $session->id)
            ->where('student_id', $user->id)
            ->first();

        if ($existing) {
            $existing->delete();
            $msg = "Pertemuan {$session->session_number} ditandai belum selesai.";
        } else {
            if ($session->requires_previous && $session->session_number > 1) {
                $prevSession = CourseSession::query()
                    ->where('class_id', $session->class_id)
                    ->where('session_number', $session->session_number - 1)
                    ->first();

                $prevDone = $prevSession && SessionProgress::query()
                    ->where('course_session_id', $prevSession->id)
                    ->where('student_id', $user->id)
                    ->exists();

                if (! $prevDone) {
                    return back()->with('error', 'Prasyarat aktif: Selesaikan Pertemuan '.($session->session_number - 1).' terlebih dahulu.');
                }
            }

            SessionProgress::query()->create([
                'course_session_id' => $session->id,
                'student_id' => $user->id,
                'completed_at' => now(),
            ]);
            $msg = "Pertemuan {$session->session_number} ditandai selesai.";
        }

        return back()->with('success', $msg);
    }

    public function updateRps(Request $request, CourseClass $courseClass): RedirectResponse
    {
        $this->authorizeClassManagement($request->user(), $courseClass, 'Anda tidak berwenang memperbarui RPS kelas ini.');
        abort_unless($courseClass->rps !== null, 404, 'Dokumen RPS kelas tidak ditemukan.');

        $validated = $request->validate([
            'overview' => ['required', 'string', 'min:10'],
            'cpmk' => ['required', 'array', 'min:1'],
            'cpmk.*.code' => ['required', 'string', 'max:20'],
            'cpmk.*.description' => ['required', 'string'],
            'cpmk.*.cpl_codes' => ['nullable', 'array'],
            'cpmk.*.cpl_codes.*' => ['string', 'max:24'],
            'weights' => ['required', 'array'],
            'weights.presensi' => ['required', 'integer', 'min:0', 'max:100'],
            'weights.tugas' => ['required', 'integer', 'min:0', 'max:100'],
            'weights.kuis' => ['required', 'integer', 'min:0', 'max:100'],
            'weights.uts' => ['required', 'integer', 'min:0', 'max:100'],
            'weights.uas' => ['required', 'integer', 'min:0', 'max:100'],
            'submit_for_review' => ['boolean'],
        ]);

        if (! GradeCalculator::validateWeights($validated['weights'])) {
            return back()->withErrors([
                'weights' => 'Total kumulatif bobot (Presensi + Tugas + Kuis + UTS + UAS) wajib tepat 100%.',
            ]);
        }

        $cpmkList = collect($validated['cpmk'])->map(fn (array $item) => [
            'code' => trim((string) $item['code']),
            'description' => trim((string) $item['description']),
            'cpl_codes' => array_values(array_unique(array_filter(array_map('strval', $item['cpl_codes'] ?? [])))),
        ])->all();

        $rps = $courseClass->rps;
        $submit = (bool) ($validated['submit_for_review'] ?? false);
        $canKeepApproved = $this->canReviewCourseRps($request->user(), $courseClass);

        $rps->update([
            'overview' => $validated['overview'],
            'cpmk' => $cpmkList,
            'weights' => $validated['weights'],
            'status' => $submit ? 'diajukan' : ($canKeepApproved && $rps->status === 'disetujui' ? 'disetujui' : 'draf'),
            'submitted_at' => $submit ? now() : $rps->submitted_at,
        ]);

        GradeCalculator::recalculateClass($courseClass);

        if ($submit) {
            AuditLogger::log(
                'RPS_SUBMITTED',
                "Dosen mengajukan RPS kelas {$courseClass->code} ke Kaprodi untuk validasi.",
                $request->user(),
                'Rps',
                $rps->id,
                ['weights' => $validated['weights']],
                $request
            );
        }

        return back()->with('success', $submit ? 'RPS diajukan ke Kaprodi untuk validasi.' : 'Perubahan RPS & bobot 100% tersimpan.');
    }

    public function reviewRps(Request $request, CourseClass $courseClass): RedirectResponse
    {
        abort_unless(
            $this->canReviewCourseRps($request->user(), $courseClass),
            403,
            'Anda hanya berwenang memvalidasi RPS kelas pada program studi Anda.'
        );
        abort_unless($courseClass->rps !== null, 404, 'Dokumen RPS kelas tidak ditemukan.');

        $validated = $request->validate([
            'decision' => ['required', 'in:disetujui,perlu_revisi'],
            'reviewer_notes' => ['nullable', 'string'],
        ]);

        if ($validated['decision'] === 'perlu_revisi' && trim((string) ($validated['reviewer_notes'] ?? '')) === '') {
            return back()->withErrors([
                'reviewer_notes' => 'Catatan revisi wajib diisi saat mengembalikan RPS ke dosen pengampu.',
            ]);
        }

        $rps = $courseClass->rps;
        $rps->update([
            'status' => $validated['decision'],
            'reviewer_notes' => $validated['reviewer_notes'] ?: 'Disetujui oleh Kaprodi: lengkap 16 sesi dan bobot 100%.',
            'reviewed_by' => $request->user()->id,
            'approved_at' => $validated['decision'] === 'disetujui' ? now() : null,
        ]);

        UserNotification::query()->create([
            'user_id' => $courseClass->dosen_id,
            'title' => $validated['decision'] === 'disetujui'
                ? "RPS {$courseClass->code} Disetujui"
                : "RPS {$courseClass->code} Perlu Revisi",
            'body' => $rps->reviewer_notes,
            'category' => 'rps',
            'action_url' => "/classes/{$courseClass->id}?tab=rps",
        ]);

        AuditLogger::log(
            $validated['decision'] === 'disetujui' ? 'RPS_APPROVED' : 'RPS_REJECTED',
            "Kaprodi menetapkan status RPS {$courseClass->code}: {$validated['decision']}.",
            $request->user(),
            'Rps',
            $rps->id,
            ['notes' => $rps->reviewer_notes],
            $request
        );

        return back()->with('success', $validated['decision'] === 'disetujui' ? 'RPS kelas berhasil disetujui.' : 'RPS dikembalikan ke dosen dengan catatan revisi.');
    }

    public function updateSession(Request $request, CourseSession $session): RedirectResponse
    {
        $session->loadMissing('courseClass');
        if ($session->courseClass) {
            $this->authorizeClassManagement($request->user(), $session->courseClass);
        }

        $validated = $request->validate([
            'title' => ['required', 'string', 'max:200'],
            'sub_cpmk' => ['nullable', 'string', 'max:255'],
            'learning_method' => ['required', 'string', 'max:80'],
            'virtual_meet_url' => ['nullable', 'url', 'regex:/^https?:\/\//i', 'max:255'],
            'is_published' => ['boolean'],
            'requires_previous' => ['boolean'],
        ]);

        $session->update($validated);

        return back()->with('success', "Pertemuan {$session->session_number} diperbarui.");
    }

    public function storeMaterial(Request $request, CourseSession $session): RedirectResponse
    {
        $session->loadMissing('courseClass');
        if ($session->courseClass) {
            $this->authorizeClassManagement($request->user(), $session->courseClass);
        }

        $validated = $request->validate([
            'title' => ['required', 'string', 'max:200'],
            'type' => ['required', 'in:pdf,doc,slide,video,audio,link'],
            'description' => ['nullable', 'string'],
            'external_url' => ['nullable', 'url', 'regex:/^https?:\/\//i', 'max:500'],
            'file' => ['nullable', 'file', 'max:102400'],
            'status' => ['nullable', 'in:draf,terjadwal,terbit'],
            'published_at' => ['nullable', 'date'],
        ], [
            'external_url.url' => 'Tautan eksternal harus berupa URL yang valid (diawali http:// atau https://).',
            'external_url.regex' => 'Tautan eksternal hanya boleh menggunakan protokol http:// atau https://.',
        ]);

        $uploaded = $request->file('file');
        if ($uploaded) {
            $scanError = FileSecurityScanner::scan(
                $uploaded,
                ['pdf', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx', 'txt', 'csv', 'zip', 'png', 'jpg', 'jpeg', 'webp', 'mp4', 'webm', 'ogg', 'mp3', 'wav', 'm4a'],
                $request->user(),
                $request
            );
            if ($scanError !== null) {
                return back()->withErrors(['file' => $scanError]);
            }
        }

        $status = $validated['status'] ?? 'terbit';
        $publishedAt = match ($status) {
            'terbit' => now(),
            'terjadwal' => $validated['published_at'] ?? now()->addDay(),
            default => null,
        };

        $storedPath = null;
        $fileName = null;
        $fileSizeKb = rand(450, 2400);

        if ($uploaded) {
            $fileName = FileSecurityScanner::sanitizeFilename($uploaded->getClientOriginalName(), $validated['title']);
            $storedPath = $uploaded->storeAs('materials', now()->format('YmdHis').'_'.str()->random(6).'_'.$fileName, LmsStorage::diskName());
            $fileSizeKb = max(1, (int) round($uploaded->getSize() / 1024));
        } elseif (! empty($validated['external_url'])) {
            $fileName = $validated['type'] === 'video' ? 'YouTube / Video Stream' : 'Tautan Referensi';
            $fileSizeKb = 0;
        } elseif (in_array($validated['type'], ['pdf', 'doc', 'slide'], true)) {
            $defaultExt = match ($validated['type']) {
                'doc' => 'docx',
                'slide' => 'pptx',
                default => 'pdf',
            };
            $fileName = str()->slug($validated['title']).'.'.$defaultExt;
        }

        $material = Material::query()->create([
            'course_session_id' => $session->id,
            'title' => $validated['title'],
            'type' => $validated['type'],
            'description' => ($validated['description'] ?? null) ?: 'Materi pembelajaran resmi pertemuan '.$session->session_number,
            'file_name' => $fileName,
            'file_size_kb' => $fileSizeKb,
            'external_url' => $storedPath ?: (($validated['external_url'] ?? null) ?: null),
            'preview_content' => ($validated['description'] ?? null) ?: "Materi {$validated['title']} (Pertemuan {$session->session_number}). Disajikan melalui tautan Signed URL sementara 5 menit.",
            'status' => $status,
            'published_at' => $publishedAt,
        ]);

        if ($storedPath && ($fileSizeKb > 5120 || (bool) config('services.security.clamav_enabled', false))) {
            ProcessMaterialSecurityScanJob::dispatch($material->id, $request->user()?->id);
        }

        $statusLabel = $status === 'terbit' ? 'diterbitkan' : ($status === 'terjadwal' ? 'dijadwalkan rilis' : 'disimpan sebagai draf');

        return back()->with('success', "Materi baru {$statusLabel} pada pertemuan {$session->session_number}.");
    }

    public function updateMaterialStatus(Request $request, Material $material): RedirectResponse
    {
        $material->loadMissing('session.courseClass');
        if ($material->session?->courseClass) {
            $this->authorizeClassManagement($request->user(), $material->session->courseClass);
        }

        $validated = $request->validate([
            'status' => ['required', 'in:draf,terjadwal,terbit'],
            'published_at' => ['nullable', 'date'],
        ]);

        $status = $validated['status'];
        $publishedAt = match ($status) {
            'terbit' => now(),
            'terjadwal' => $validated['published_at'] ?? ($material->published_at ?? now()->addDay()),
            default => null,
        };

        $material->update([
            'status' => $status,
            'published_at' => $publishedAt,
        ]);

        return back()->with('success', "Status rilis materi \"{$material->title}\" diubah menjadi {$status}.");
    }

    public function destroyMaterial(Request $request, Material $material): RedirectResponse
    {
        $user = $request->user();
        $session = $material->session;
        $courseClass = $session?->courseClass;

        if ($courseClass) {
            $this->authorizeClassManagement($user, $courseClass, 'Anda tidak berwenang menghapus materi pada kelas ini.');
        }

        $title = $material->title;
        if ($material->external_url && str_starts_with($material->external_url, 'materials/')) {
            LmsStorage::disk()->delete($material->external_url);
        }

        $material->delete();

        AuditLogger::log(
            'MATERIAL_DELETED',
            "{$user->name} menghapus materi \"{$title}\" dari pertemuan {$session?->session_number}.",
            $user,
            'Material',
            null,
            ['title' => $title],
            $request
        );

        return back()->with('success', "Materi \"{$title}\" berhasil dihapus.");
    }

    private function authorizeMaterialAccess(Request $request, Material $material): void
    {
        $user = $request->user();
        abort_unless($user !== null, 403, 'Autentikasi diperlukan untuk mengakses materi.');

        $material->loadMissing('session.courseClass.course');
        $courseClass = $material->session?->courseClass;
        abort_unless($courseClass !== null, 404, 'Kelas perkuliahan materi tidak ditemukan.');

        $this->authorizeClassAccess($user, $courseClass);

        if (! $this->canManageCourseClass($user, $courseClass) && ! $user->hasPermission('academic.view') && ! $material->isVisibleToStudent()) {
            abort(403, 'Materi ini masih berstatus draf atau terjadwal.');
        }
    }

    public function issueSignedLink(Request $request, Material $material, DocumentPreviewService $previewService): JsonResponse
    {
        $this->authorizeMaterialAccess($request, $material);
        $expiresAt = now()->addMinutes(5);
        $signedUrl = URL::temporarySignedRoute('materials.preview', $expiresAt, [
            'material' => $material->id,
        ]);
        $viewerUrl = URL::temporarySignedRoute('materials.viewer', $expiresAt, [
            'material' => $material->id,
        ]);
        $hasStoredFile = $material->external_url && LmsStorage::disk()->exists($material->external_url);
        $ext = $previewService->detectExtension($material);
        $canStream = $hasStoredFile || $ext === 'pdf';
        $downloadUrl = $canStream
            ? URL::temporarySignedRoute('materials.download', $expiresAt, ['material' => $material->id])
            : null;
        $inlineUrl = $canStream
            ? URL::temporarySignedRoute('materials.inline', $expiresAt, ['material' => $material->id])
            : null;

        AuditLogger::log(
            'SIGNED_URL_ISSUED',
            "Signed URL 5 menit diterbitkan untuk materi {$material->title}.",
            $request->user(),
            'Material',
            $material->id,
            ['expires_at' => $expiresAt->toIso8601String()],
            $request
        );

        return response()->json([
            'url' => $signedUrl,
            'viewer_url' => $viewerUrl,
            'inline_url' => $inlineUrl,
            'download_url' => $downloadUrl,
            'expires_at' => $expiresAt->toIso8601String(),
            'ttl_seconds' => 300,
            'label' => $material->title,
        ]);
    }

    public function viewerMaterial(Request $request, Material $material, DocumentPreviewService $previewService): JsonResponse
    {
        $this->authorizeMaterialAccess($request, $material);
        $material->increment('download_count');
        $this->recordMaterialView($request->user(), $material);

        return response()->json(
            $this->buildMaterialViewerPayload($material, $previewService, (int) $request->query('expires'))
        );
    }

    public function previewMaterial(Request $request, Material $material, DocumentPreviewService $previewService): Response
    {
        $this->authorizeMaterialAccess($request, $material);
        $material->increment('download_count');
        $this->recordMaterialView($request->user(), $material);

        return Inertia::render('Classes/MaterialPreview', [
            ...$this->buildMaterialViewerPayload($material, $previewService, (int) $request->query('expires')),
            'verifiedSignature' => true,
        ]);
    }

    private function recordMaterialView(?User $user, Material $material): void
    {
        if (! $user) {
            return;
        }

        $view = MaterialView::query()->firstOrNew([
            'material_id' => $material->id,
            'user_id' => $user->id,
        ]);

        if ($view->exists) {
            $view->increment('view_count');
            $view->update(['last_viewed_at' => now()]);
        } else {
            $view->view_count = 1;
            $view->first_viewed_at = now();
            $view->last_viewed_at = now();
            $view->save();
        }
    }

    public function inlineMaterial(Request $request, Material $material, DocumentPreviewService $previewService): StreamedResponse|BinaryFileResponse|HttpResponse
    {
        $this->authorizeMaterialAccess($request, $material);
        $hasStoredFile = $material->external_url && LmsStorage::disk()->exists($material->external_url);
        $ext = $previewService->detectExtension($material);
        $safeName = addslashes($material->file_name ?: (str()->slug($material->title).'.'.$ext));

        if ($hasStoredFile) {
            $headers = [];
            if ($ext === 'pdf') {
                $headers['Content-Type'] = 'application/pdf';
            }

            return LmsStorage::streamInline(
                $material->external_url,
                $material->file_name ?: (str()->slug($material->title).'.'.$ext),
                $headers
            );
        }

        if ($ext === 'pdf') {
            $material->loadMissing('session.courseClass.course');

            return response($previewService->buildSyntheticPdf($material), 200, [
                'Content-Type' => 'application/pdf',
                'Content-Disposition' => "inline; filename=\"{$safeName}\"",
            ]);
        }

        abort(404, 'Berkas fisik tidak ditemukan.');
    }

    public function downloadMaterial(Request $request, Material $material, DocumentPreviewService $previewService): StreamedResponse|BinaryFileResponse|HttpResponse
    {
        $this->authorizeMaterialAccess($request, $material);
        if ($material->external_url && LmsStorage::disk()->exists($material->external_url)) {
            return LmsStorage::streamDownload(
                $material->external_url,
                $material->file_name ?: basename($material->external_url)
            );
        }

        if ($previewService->detectExtension($material) === 'pdf') {
            $material->loadMissing('session.courseClass.course');
            $safeName = addslashes($material->file_name ?: (str()->slug($material->title).'.pdf'));

            return response($previewService->buildSyntheticPdf($material), 200, [
                'Content-Type' => 'application/pdf',
                'Content-Disposition' => "attachment; filename=\"{$safeName}\"",
            ]);
        }

        abort(404, 'Berkas fisik tidak ditemukan di object storage.');
    }

    /**
     * @return array<string, mixed>
     */
    private function buildMaterialViewerPayload(Material $material, DocumentPreviewService $previewService, ?int $expiresTimestamp = null): array
    {
        $material->loadMissing('session.courseClass.course');
        $hasStoredFile = $material->external_url && LmsStorage::disk()->exists($material->external_url);
        $extension = $previewService->detectExtension($material);
        $documentPreview = LmsStorage::inspectWithPreview(
            $previewService,
            $hasStoredFile ? $material->external_url : null,
            $extension,
            $material->preview_content ?: $material->description
        );
        $canStream = $hasStoredFile || $extension === 'pdf';
        $linkExpiry = ($expiresTimestamp && $expiresTimestamp > time())
            ? Carbon::createFromTimestamp($expiresTimestamp)
            : now()->addMinutes(5);

        return [
            'material' => $material,
            'expiresTimestamp' => $linkExpiry->timestamp,
            'previewUrl' => URL::temporarySignedRoute('materials.preview', $linkExpiry, ['material' => $material->id]),
            'downloadUrl' => $canStream
                ? URL::temporarySignedRoute('materials.download', $linkExpiry, ['material' => $material->id])
                : null,
            'inlineFileUrl' => $canStream
                ? URL::temporarySignedRoute('materials.inline', $linkExpiry, ['material' => $material->id])
                : null,
            'documentPreview' => $documentPreview,
        ];
    }

    public function storeAnnouncement(Request $request, CourseClass $courseClass): RedirectResponse
    {
        $this->authorizeClassManagement($request->user(), $courseClass);

        $validated = $request->validate([
            'title' => ['required', 'string', 'max:180'],
            'body' => ['required', 'string'],
            'published_at' => ['nullable', 'date'],
            'attachment' => ['nullable', 'file', 'max:10240'],
        ]);

        $attachmentPath = null;
        $attachmentName = null;
        if ($file = $request->file('attachment')) {
            $scanError = FileSecurityScanner::scan($file, null, $request->user(), $request);
            if ($scanError !== null) {
                return back()->withErrors(['attachment' => $scanError]);
            }
            $attachmentName = FileSecurityScanner::sanitizeFilename($file->getClientOriginalName(), 'lampiran-pengumuman');
            $attachmentPath = $file->storeAs('announcements', now()->format('YmdHis').'_'.$attachmentName, LmsStorage::diskName());
        }

        Announcement::query()->create([
            'class_id' => $courseClass->id,
            'author_id' => $request->user()->id,
            'title' => $validated['title'],
            'body' => $validated['body'],
            'is_pinned' => false,
            'published_at' => $validated['published_at'] ?? now(),
            'attachment_path' => $attachmentPath,
            'attachment_name' => $attachmentName,
        ]);

        return back()->with('success', ! empty($validated['published_at']) ? 'Pengumuman kelas terjadwal disimpan.' : 'Pengumuman kelas berhasil dipublikasikan.');
    }

    public function updateAnnouncement(Request $request, Announcement $announcement): RedirectResponse
    {
        $announcement->loadMissing('courseClass');
        if ($announcement->courseClass) {
            $this->authorizeClassManagement($request->user(), $announcement->courseClass);
        } else {
            abort_unless($request->user()->hasPermission('academic.manage') || $request->user()->roleLevel() <= 2, 403);
        }

        $validated = $request->validate([
            'title' => ['required', 'string', 'max:180'],
            'body' => ['required', 'string'],
            'published_at' => ['nullable', 'date'],
            'attachment' => ['nullable', 'file', 'max:10240'],
            'remove_attachment' => ['nullable', 'boolean'],
        ]);

        $attachmentPath = $announcement->attachment_path;
        $attachmentName = $announcement->attachment_name;

        if ($file = $request->file('attachment')) {
            $scanError = FileSecurityScanner::scan($file, null, $request->user(), $request);
            if ($scanError !== null) {
                return back()->withErrors(['attachment' => $scanError]);
            }
            if ($attachmentPath && LmsStorage::disk()->exists($attachmentPath)) {
                LmsStorage::disk()->delete($attachmentPath);
            }
            $attachmentName = FileSecurityScanner::sanitizeFilename($file->getClientOriginalName(), 'lampiran-pengumuman');
            $attachmentPath = $file->storeAs('announcements', now()->format('YmdHis').'_'.$attachmentName, LmsStorage::diskName());
        } elseif (! empty($validated['remove_attachment'])) {
            if ($attachmentPath && LmsStorage::disk()->exists($attachmentPath)) {
                LmsStorage::disk()->delete($attachmentPath);
            }
            $attachmentPath = null;
            $attachmentName = null;
        }

        $announcement->update([
            'title' => $validated['title'],
            'body' => $validated['body'],
            'published_at' => array_key_exists('published_at', $validated) && $validated['published_at']
                ? $validated['published_at']
                : $announcement->published_at,
            'attachment_path' => $attachmentPath,
            'attachment_name' => $attachmentName,
        ]);

        AuditLogger::log(
            'ANNOUNCEMENT_UPDATED',
            "{$request->user()->name} memperbarui pengumuman \"{$announcement->title}\".",
            $request->user(),
            'Announcement',
            $announcement->id,
            ['class_id' => $announcement->class_id],
            $request
        );

        return back()->with('success', "Pengumuman \"{$announcement->title}\" berhasil diperbarui.");
    }

    public function downloadAnnouncementAttachment(Request $request, Announcement $announcement): BinaryFileResponse|StreamedResponse
    {
        $announcement->loadMissing('courseClass');
        if ($announcement->courseClass) {
            $this->authorizeClassAccess($request->user(), $announcement->courseClass);
            if (
                $this->isStudentScoped($request->user())
                && $announcement->published_at
                && $announcement->published_at->isFuture()
            ) {
                abort(403, 'Pengumuman terjadwal belum waktunya diterbitkan.');
            }
        }

        abort_unless(
            $announcement->attachment_path && LmsStorage::disk()->exists($announcement->attachment_path),
            404,
            'Lampiran pengumuman tidak ditemukan.'
        );

        return LmsStorage::streamDownload(
            $announcement->attachment_path,
            $announcement->attachment_name ?: basename($announcement->attachment_path)
        );
    }

    public function togglePinAnnouncement(Request $request, Announcement $announcement): RedirectResponse
    {
        $announcement->loadMissing('courseClass');
        if ($announcement->courseClass) {
            $this->authorizeClassManagement($request->user(), $announcement->courseClass);
        } else {
            abort_unless($request->user()->hasPermission('academic.manage') || $request->user()->roleLevel() <= 2, 403);
        }

        $announcement->update(['is_pinned' => ! $announcement->is_pinned]);

        return back()->with('success', $announcement->is_pinned ? 'Pengumuman disematkan di atas.' : 'Semat pengumuman dilepas.');
    }

    public function destroyAnnouncement(Request $request, Announcement $announcement): RedirectResponse
    {
        $announcement->loadMissing('courseClass');
        if ($announcement->courseClass) {
            $this->authorizeClassManagement($request->user(), $announcement->courseClass);
        } else {
            abort_unless($request->user()->hasPermission('academic.manage') || $request->user()->roleLevel() <= 2, 403);
        }

        if ($announcement->attachment_path && LmsStorage::disk()->exists($announcement->attachment_path)) {
            LmsStorage::disk()->delete($announcement->attachment_path);
        }

        $title = $announcement->title;
        $classId = $announcement->class_id;
        $announcementId = $announcement->id;
        $announcement->delete();

        AuditLogger::log(
            'ANNOUNCEMENT_DELETED',
            "{$request->user()->name} menghapus pengumuman \"{$title}\".",
            $request->user(),
            'Announcement',
            $announcementId,
            ['class_id' => $classId],
            $request
        );

        return back()->with('success', "Pengumuman \"{$title}\" telah dihapus.");
    }

    public function storeThread(Request $request, CourseClass $courseClass): RedirectResponse
    {
        $this->authorizeClassAccess($request->user(), $courseClass);

        $validated = $request->validate([
            'title' => ['required', 'string', 'max:180'],
            'body' => ['required', 'string'],
        ]);

        ForumThread::query()->create([
            'class_id' => $courseClass->id,
            'author_id' => $request->user()->id,
            'title' => $validated['title'],
            'body' => $validated['body'],
        ]);

        return back()->with('success', 'Topik diskusi baru dibuka.');
    }

    public function replyThread(Request $request, ForumThread $thread): RedirectResponse
    {
        $thread->loadMissing('courseClass');
        if ($thread->courseClass) {
            $this->authorizeClassAccess($request->user(), $thread->courseClass);
        }

        if ($thread->is_locked) {
            return back()->withErrors(['body' => 'Utas diskusi ini telah dikunci oleh dosen pengampu.']);
        }

        $validated = $request->validate([
            'body' => ['required', 'string', 'max:5000'],
            'parent_id' => ['nullable', 'integer', 'exists:forum_replies,id'],
            'code_snippet' => ['nullable', 'string', 'max:4000'],
            'attachment' => ['nullable', 'file', 'max:5120'],
        ]);

        $parentReply = null;
        if (! empty($validated['parent_id'])) {
            $parentReply = ForumReply::query()
                ->where('id', $validated['parent_id'])
                ->where('forum_thread_id', $thread->id)
                ->first();
            if (! $parentReply) {
                return back()->withErrors(['parent_id' => 'Balasan rujukan tidak ditemukan pada utas diskusi ini.']);
            }
        }

        $actor = $request->user();
        $attachmentPath = null;
        $attachmentName = null;
        if ($file = $request->file('attachment')) {
            $scanError = FileSecurityScanner::scan($file, ['png', 'jpg', 'jpeg', 'webp'], $actor, $request);
            if ($scanError !== null) {
                return back()->withErrors(['attachment' => $scanError]);
            }
            $attachmentName = FileSecurityScanner::sanitizeFilename($file->getClientOriginalName(), 'lampiran-diskusi');
            $attachmentPath = $file->storeAs("forum_replies/{$thread->id}", now()->format('YmdHis').'_'.str()->random(6).'_'.$attachmentName, LmsStorage::diskName());
        }

        ForumReply::query()->create([
            'forum_thread_id' => $thread->id,
            'parent_id' => $parentReply?->id,
            'author_id' => $actor->id,
            'body' => $validated['body'],
            'attachment_path' => $attachmentPath,
            'attachment_name' => $attachmentName,
            'code_snippet' => trim((string) ($validated['code_snippet'] ?? '')) !== '' ? $validated['code_snippet'] : null,
        ]);

        $recipientIds = collect([$thread->author_id, $thread->courseClass?->dosen_id, $parentReply?->author_id])
            ->filter(fn ($id) => $id && (int) $id !== (int) $actor->id)
            ->unique();

        foreach ($recipientIds as $recipientId) {
            UserNotification::query()->create([
                'user_id' => $recipientId,
                'title' => "Balasan Diskusi: {$thread->title}",
                'body' => "{$actor->name} membalas utas diskusi di {$thread->courseClass?->code}.",
                'category' => 'forum',
                'action_url' => "/classes/{$thread->class_id}?tab=forum",
            ]);
        }

        return back()->with('success', 'Balasan diskusi dikirim.');
    }

    public function downloadReplyAttachment(Request $request, ForumReply $reply): BinaryFileResponse|StreamedResponse
    {
        $reply->loadMissing('thread.courseClass');
        if ($reply->thread?->courseClass) {
            $this->authorizeClassAccess($request->user(), $reply->thread->courseClass);
        }

        abort_unless(
            $reply->attachment_path && LmsStorage::disk()->exists($reply->attachment_path),
            404,
            'Lampiran gambar diskusi tidak ditemukan.'
        );

        return LmsStorage::streamInline(
            $reply->attachment_path,
            $reply->attachment_name ?: basename($reply->attachment_path)
        );
    }

    public function destroyThread(Request $request, ForumThread $thread): RedirectResponse
    {
        $user = $request->user();
        $thread->loadMissing(['courseClass', 'replies']);
        $canManage = $thread->courseClass && $this->canManageCourseClass($user, $thread->courseClass);
        abort_unless($canManage || (int) $thread->author_id === (int) $user->id, 403, 'Anda tidak berwenang menghapus topik diskusi ini.');

        foreach ($thread->replies as $rep) {
            if ($rep->attachment_path && LmsStorage::disk()->exists($rep->attachment_path)) {
                LmsStorage::disk()->delete($rep->attachment_path);
            }
        }

        $title = $thread->title;
        $classId = $thread->class_id;
        $threadId = $thread->id;
        $thread->delete();

        AuditLogger::log(
            'FORUM_THREAD_DELETED',
            "{$user->name} menghapus topik diskusi \"{$title}\".",
            $user,
            'ForumThread',
            $threadId,
            ['class_id' => $classId],
            $request
        );

        return back()->with('success', "Topik diskusi \"{$title}\" telah dihapus.");
    }

    public function destroyReply(Request $request, ForumReply $reply): RedirectResponse
    {
        $user = $request->user();
        $reply->loadMissing(['thread.courseClass', 'children']);
        $canManage = $reply->thread?->courseClass && $this->canManageCourseClass($user, $reply->thread->courseClass);
        abort_unless($canManage || (int) $reply->author_id === (int) $user->id, 403, 'Anda tidak berwenang menghapus balasan diskusi ini.');

        if ($reply->attachment_path && LmsStorage::disk()->exists($reply->attachment_path)) {
            LmsStorage::disk()->delete($reply->attachment_path);
        }
        foreach ($reply->children as $child) {
            if ($child->attachment_path && LmsStorage::disk()->exists($child->attachment_path)) {
                LmsStorage::disk()->delete($child->attachment_path);
            }
        }

        $replyId = $reply->id;
        $threadId = $reply->forum_thread_id;
        $reply->delete();

        AuditLogger::log(
            'FORUM_REPLY_DELETED',
            "{$user->name} menghapus balasan diskusi pada utas #{$threadId}.",
            $user,
            'ForumReply',
            $replyId,
            ['forum_thread_id' => $threadId],
            $request
        );

        return back()->with('success', 'Balasan diskusi telah dihapus.');
    }

    public function toggleLockThread(Request $request, ForumThread $thread): RedirectResponse
    {
        $thread->loadMissing('courseClass');
        if ($thread->courseClass) {
            $this->authorizeClassManagement($request->user(), $thread->courseClass);
        }

        $thread->update(['is_locked' => ! $thread->is_locked]);

        return back()->with('success', $thread->is_locked ? 'Utas diskusi dikunci; tidak ada balasan baru yang diterima.' : 'Kunci utas diskusi dibuka kembali.');
    }

    public function togglePinThread(Request $request, ForumThread $thread): RedirectResponse
    {
        $thread->loadMissing('courseClass');
        if ($thread->courseClass) {
            $this->authorizeClassManagement($request->user(), $thread->courseClass);
        }

        $thread->update(['is_pinned' => ! $thread->is_pinned]);

        return back()->with('success', $thread->is_pinned ? 'Topik diskusi disematkan di urutan teratas.' : 'Semat topik diskusi dilepas.');
    }

    public function toggleVerifyReply(Request $request, ForumReply $reply): RedirectResponse
    {
        $reply->loadMissing('thread.courseClass');
        if ($reply->thread?->courseClass) {
            $this->authorizeClassManagement($request->user(), $reply->thread->courseClass);
        }

        $reply->update(['is_verified_answer' => ! $reply->is_verified_answer]);

        return back()->with('success', $reply->is_verified_answer ? 'Balasan ditandai sebagai Jawaban Terverifikasi Dosen.' : 'Tanda verifikasi balasan dilepas.');
    }

    public function storePoll(Request $request, CourseSession $session): RedirectResponse
    {
        $session->loadMissing('courseClass');
        if ($session->courseClass) {
            $this->authorizeClassManagement($request->user(), $session->courseClass);
        }

        $validated = $request->validate([
            'question' => ['required', 'string', 'min:5', 'max:255'],
            'options' => ['required', 'array', 'min:2', 'max:5'],
            'options.*' => ['required', 'string', 'max:140'],
        ]);

        SessionPoll::query()->create([
            'course_session_id' => $session->id,
            'created_by' => $request->user()->id,
            'question' => trim($validated['question']),
            'options' => collect($validated['options'])->map(fn ($o) => trim((string) $o))->values()->all(),
            'is_active' => true,
        ]);

        return back()->with('success', "Polling interaktif ditambahkan ke Pertemuan {$session->session_number}.");
    }

    public function destroyPoll(Request $request, SessionPoll $poll): RedirectResponse
    {
        $poll->loadMissing('session.courseClass');
        if ($poll->session?->courseClass) {
            $this->authorizeClassManagement($request->user(), $poll->session->courseClass);
        }

        $poll->delete();

        return back()->with('success', 'Polling interaktif dihapus.');
    }

    public function votePoll(Request $request, SessionPoll $poll): RedirectResponse
    {
        $poll->loadMissing('session.courseClass');
        if ($poll->session?->courseClass) {
            $this->authorizeClassAccess($request->user(), $poll->session->courseClass);
        }
        if (! $poll->is_active) {
            return back()->withErrors(['option_index' => 'Polling ini sudah ditutup.']);
        }
        $options = is_array($poll->options) ? $poll->options : [];
        $maxIdx = max(0, count($options) - 1);

        $validated = $request->validate([
            'option_index' => ['required', 'integer', 'min:0', "max:{$maxIdx}"],
        ]);

        SessionPollVote::query()->updateOrCreate(
            ['session_poll_id' => $poll->id, 'user_id' => $request->user()->id],
            ['option_index' => $validated['option_index']]
        );

        return back()->with('success', 'Suara polling Anda tercatat!');
    }

    public function saveSessionNote(Request $request, CourseSession $session): RedirectResponse
    {
        $session->loadMissing('courseClass');
        if ($session->courseClass) {
            $this->authorizeClassAccess($request->user(), $session->courseClass);
        }

        $validated = $request->validate([
            'reaction' => ['nullable', 'in:paham,seru,butuh_penjelasan'],
            'note' => ['nullable', 'string', 'max:1500'],
        ]);

        SessionNote::query()->updateOrCreate(
            ['course_session_id' => $session->id, 'user_id' => $request->user()->id],
            [
                'reaction' => $validated['reaction'] ?? null,
                'note' => $validated['note'] ?? null,
            ]
        );

        return back()->with('success', "Catatan & refleksi belajar Pertemuan {$session->session_number} tersimpan.");
    }

    public function exportSessionNotes(Request $request, CourseClass $courseClass): HttpResponse
    {
        $user = $request->user();
        $this->authorizeClassAccess($user, $courseClass);
        $courseClass->load(['course', 'sessions' => fn ($q) => $q->orderBy('session_number')]);

        $notes = SessionNote::query()
            ->where('user_id', $user->id)
            ->whereIn('course_session_id', $courseClass->sessions->pluck('id'))
            ->get()
            ->keyBy('course_session_id');

        $lines = [
            "# Catatan Refleksi Belajar - {$courseClass->code} ({$courseClass->course?->name})",
            "Mahasiswa: {$user->name} ({$user->identifier})",
            'Diekspor pada: '.now()->format('d M Y H:i'),
            '',
        ];

        $hasAny = false;
        foreach ($courseClass->sessions as $sess) {
            $n = $notes->get($sess->id);
            if (! $n || (trim((string) $n->note) === '' && ! $n->reaction)) {
                continue;
            }
            $hasAny = true;
            $lines[] = "## Pertemuan {$sess->session_number}: {$sess->title}";
            if ($n->reaction) {
                $lines[] = '- Reaksi: `'.$n->reaction.'`';
            }
            if (trim((string) $n->note) !== '') {
                $lines[] = '';
                $lines[] = trim((string) $n->note);
            }
            $lines[] = '';
        }

        if (! $hasAny) {
            $lines[] = '_Belum ada catatan atau reaksi pembelajaran yang disimpan pada kelas ini._';
        }

        $markdown = implode("\n", $lines)."\n";
        $filename = 'Catatan_Belajar_'.str()->slug($courseClass->code).'.md';

        return response($markdown, 200, [
            'Content-Type' => 'text/markdown; charset=UTF-8',
            'Content-Disposition' => "attachment; filename=\"{$filename}\"",
        ]);
    }

    public function toggleGamification(Request $request, CourseClass $courseClass): RedirectResponse
    {
        $this->authorizeClassManagement($request->user(), $courseClass, 'Anda tidak berwenang mengubah pengaturan gamifikasi kelas ini.');

        $courseClass->update([
            'gamification_enabled' => ! $courseClass->gamification_enabled,
        ]);

        AuditLogger::log(
            'CLASS_GAMIFICATION_TOGGLED',
            'Pengajar '.($courseClass->gamification_enabled ? 'mengaktifkan' : 'menonaktifkan')." gamifikasi & papan peringkat kelas {$courseClass->code}.",
            $request->user(),
            'CourseClass',
            $courseClass->id,
            ['gamification_enabled' => (bool) $courseClass->gamification_enabled],
            $request
        );

        return back()->with(
            'success',
            $courseClass->gamification_enabled
                ? 'Gamifikasi XP, Lencana & Papan Peringkat kelas diaktifkan.'
                : 'Gamifikasi & Papan Peringkat kelas dinonaktifkan.'
        );
    }

    public function storeEvaluation(Request $request, CourseClass $courseClass): RedirectResponse
    {
        $user = $request->user();
        $this->authorizeClassAccess($user, $courseClass);
        abort_unless($this->isStudentScoped($user), 403, 'Hanya mahasiswa terdaftar pada kelas ini yang dapat mengisi EDOM.');

        $validated = $request->validate([
            'clarity_score' => ['required', 'integer', 'min:1', 'max:5'],
            'discipline_score' => ['required', 'integer', 'min:1', 'max:5'],
            'interaction_score' => ['required', 'integer', 'min:1', 'max:5'],
            'fairness_score' => ['required', 'integer', 'min:1', 'max:5'],
            'comment' => ['nullable', 'string', 'max:1000'],
        ]);

        $avg = round((
            $validated['clarity_score'] +
            $validated['discipline_score'] +
            $validated['interaction_score'] +
            $validated['fairness_score']
        ) / 4, 2);

        CourseEvaluation::query()->updateOrCreate(
            ['class_id' => $courseClass->id, 'student_id' => $user->id],
            [
                'clarity_score' => $validated['clarity_score'],
                'discipline_score' => $validated['discipline_score'],
                'interaction_score' => $validated['interaction_score'],
                'fairness_score' => $validated['fairness_score'],
                'average_score' => $avg,
                'comment' => $validated['comment'] ?? null,
            ]
        );

        AuditLogger::log(
            'EDOM_EVALUATION_SUBMITTED',
            "Evaluasi EDOM anonim pada kelas {$courseClass->code} telah dicatat.",
            null,
            'CourseClass',
            $courseClass->id,
            ['anonymous' => true],
            $request
        );

        return back()->with('success', "Evaluasi perkuliahan (EDOM) untuk {$courseClass->code} berhasil disimpan secara anonim.");
    }
}
