<?php

namespace App\Http\Controllers;

use App\Models\AcademicEvent;
use App\Models\AcademicEventCategory;
use App\Models\AcademicPeriod;
use App\Models\AdvisingNote;
use App\Models\Assignment;
use App\Models\AttendanceRecord;
use App\Models\AttendanceSession;
use App\Models\CourseClass;
use App\Models\CourseSession;
use App\Models\Enrollment;
use App\Models\Grade;
use App\Models\GradeScale;
use App\Models\Material;
use App\Models\MaterialView;
use App\Models\Quiz;
use App\Models\SessionProgress;
use App\Models\Submission;
use App\Models\User;
use App\Models\UserNotification;
use App\Services\AuditLogger;
use App\Services\CsvExportHelper;
use App\Services\FileSecurityScanner;
use App\Services\GradeCalculator;
use App\Services\SimpleXlsxWriter;
use App\Services\TranscriptService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response as HttpResponse;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

class GradeAndAttendanceController extends Controller
{
    public function attendanceIndex(Request $request): Response
    {
        $user = $request->user();
        $canManageAttendance = $user->hasPermission('attendance.manage');
        $canExportAttendance = $user->hasPermission('attendance.export');
        $canCheckIn = $user->hasPermission('attendance.checkin');

        if ($this->isStudentScoped($user)) {
            $enrollments = $user->enrollments()
                ->with(['courseClass.course', 'courseClass.period:id,min_attendance_percent'])
                ->where('status', 'aktif')
                ->get();
            $classIds = $enrollments->pluck('class_id');

            $attSessions = AttendanceSession::query()
                ->with(['courseClass.course', 'courseClass.dosen:id,name', 'session:id,session_number,title'])
                ->whereIn('class_id', $classIds)
                ->latest('opened_at')
                ->get();

            $recordsByAtt = AttendanceRecord::query()
                ->whereIn('attendance_session_id', $attSessions->pluck('id'))
                ->where('student_id', $user->id)
                ->get()
                ->keyBy('attendance_session_id');

            $exposeDemoToken = app()->environment(['local', 'testing']) && (bool) config('app.demo_mode', false);
            $sessions = $attSessions->map(function (AttendanceSession $att) use ($recordsByAtt, $exposeDemoToken) {
                $rec = $recordsByAtt->get($att->id);

                return [
                    'id' => $att->id,
                    'class_id' => $att->class_id,
                    'class_code' => $att->courseClass->code,
                    'course_name' => $att->courseClass->course->name,
                    'dosen_name' => $att->courseClass->dosen?->name ?? '-',
                    'session_number' => $att->session->session_number,
                    'session_title' => $att->session->title,
                    'is_open' => $att->is_open && (! $att->closes_at || $att->closes_at->isFuture()),
                    'token_hint' => ($exposeDemoToken && $att->is_open && (! $att->closes_at || $att->closes_at->isFuture())) ? $att->token_code : null,
                    'opened_at' => $att->opened_at->toIso8601String(),
                    'closes_at' => $att->closes_at?->toIso8601String(),
                    'my_status' => $rec?->status,
                    'my_note' => $rec?->note,
                    'checked_in_at' => $rec?->checked_in_at?->toIso8601String(),
                ];
            });

            $attendanceSummary = $enrollments->map(function (Enrollment $enr) use ($attSessions, $recordsByAtt) {
                $cls = $enr->courseClass;
                $clsAtts = $attSessions->where('class_id', $cls->id);
                $total = $clsAtts->count();
                $hadir = 0;
                $izin = 0;
                $sakit = 0;
                $alpa = 0;

                foreach ($clsAtts as $att) {
                    $st = $recordsByAtt->get($att->id)?->status;
                    $effectivelyOpen = $att->is_open && (! $att->closes_at || $att->closes_at->isFuture());
                    if ($st === 'hadir') {
                        $hadir++;
                    } elseif ($st === 'izin') {
                        $izin++;
                    } elseif ($st === 'sakit') {
                        $sakit++;
                    } elseif (! $effectivelyOpen) {
                        $alpa++;
                    }
                }

                $pct = $total > 0 ? (int) round((($hadir + $izin + $sakit) / $total) * 100) : 100;
                $threshold = (int) ($cls->period?->min_attendance_percent ?? 75);

                return [
                    'class_id' => $cls->id,
                    'class_code' => $cls->code,
                    'course_name' => $cls->course->name,
                    'total_sessions' => $total,
                    'hadir' => $hadir,
                    'izin' => $izin,
                    'sakit' => $sakit,
                    'alpa' => $alpa,
                    'percentage' => $pct,
                    'min_attendance_percent' => $threshold,
                    'eligible_uas' => $pct >= $threshold,
                ];
            })->values();

            $openPendingCount = $sessions->filter(fn ($s) => $s['is_open'] && ! $s['my_status'])->count();
            $conductedSummary = $attendanceSummary->where('total_sessions', '>', 0);
            $avgPercentage = $conductedSummary->count() > 0 ? (int) round($conductedSummary->avg('percentage')) : 100;
            $eligibleCount = $attendanceSummary->where('eligible_uas', true)->count();
            $minAttendancePercent = (int) ($attendanceSummary->first()['min_attendance_percent'] ?? 75);

            return Inertia::render('Attendance/Index', [
                'role' => $user->role,
                'sessions' => $sessions,
                'attendanceSummary' => $attendanceSummary,
                'attendanceStats' => [
                    'avg_percentage' => $avgPercentage,
                    'open_pending' => $openPendingCount,
                    'hadir_total' => $attendanceSummary->sum('hadir'),
                    'sessions_total' => $attendanceSummary->sum('total_sessions'),
                    'eligible_classes' => $eligibleCount,
                    'total_classes' => $attendanceSummary->count(),
                    'min_attendance_percent' => $minAttendancePercent,
                ],
                'classes' => [],
                'canManageAttendance' => false,
                'canExportAttendance' => false,
                'canCheckIn' => $canCheckIn,
            ]);
        }

        $classQuery = $this->scopeClassQueryForUser(
            CourseClass::query()
                ->with([
                    'course',
                    'sessions:id,class_id,session_number,title',
                    'enrollments' => fn ($q) => $q->where('status', 'aktif')->with('student:id,name,identifier'),
                ])
                ->where('is_active', true),
            $user
        );

        $classes = $classQuery->get();
        $classesById = $classes->keyBy('id');
        $classIdList = $classes->pluck('id');
        $activitySince = now()->subHours(48);

        $activeViewersByClass = $classIdList->isNotEmpty()
            ? MaterialView::query()
                ->join('materials', 'materials.id', '=', 'material_views.material_id')
                ->join('course_sessions', 'course_sessions.id', '=', 'materials.course_session_id')
                ->whereIn('course_sessions.class_id', $classIdList)
                ->where('material_views.last_viewed_at', '>=', $activitySince)
                ->get(['course_sessions.class_id', 'material_views.user_id'])
                ->groupBy('class_id')
                ->map(fn ($rows) => $rows->pluck('user_id')->unique()->values()->all())
            : collect();

        $activeProgressByClass = $classIdList->isNotEmpty()
            ? SessionProgress::query()
                ->join('course_sessions', 'course_sessions.id', '=', 'session_progress.course_session_id')
                ->whereIn('course_sessions.class_id', $classIdList)
                ->where('session_progress.updated_at', '>=', $activitySince)
                ->get(['course_sessions.class_id', 'session_progress.student_id'])
                ->groupBy('class_id')
                ->map(fn ($rows) => $rows->pluck('student_id')->unique()->values()->all())
            : collect();

        $activeSubByClass = $classIdList->isNotEmpty()
            ? Submission::query()
                ->join('assignments', 'assignments.id', '=', 'submissions.assignment_id')
                ->whereIn('assignments.class_id', $classIdList)
                ->where('submissions.submitted_at', '>=', $activitySince)
                ->get(['assignments.class_id', 'submissions.student_id'])
                ->groupBy('class_id')
                ->map(fn ($rows) => $rows->pluck('student_id')->unique()->values()->all())
            : collect();

        $sessions = AttendanceSession::query()
            ->with(['courseClass.course', 'session:id,session_number,title', 'records.student:id,name,identifier'])
            ->whereIn('class_id', $classIdList)
            ->latest('opened_at')
            ->get()
            ->map(function (AttendanceSession $att) use ($classesById, $activeViewersByClass, $activeProgressByClass, $activeSubByClass) {
                $enrolled = $classesById->get($att->class_id)?->enrollments ?? collect();

                $recordsByStudent = $att->records->keyBy('student_id');
                $counts = ['hadir' => 0, 'izin' => 0, 'sakit' => 0, 'alpa' => 0];
                $roster = $enrolled->map(function (Enrollment $e) use ($recordsByStudent, &$counts) {
                    $rec = $recordsByStudent->get($e->student_id);
                    $st = $rec?->status ?? 'alpa';
                    if (isset($counts[$st])) {
                        $counts[$st]++;
                    }

                    return [
                        'student_id' => $e->student_id,
                        'identifier' => $e->student->identifier,
                        'name' => $e->student->name,
                        'status' => $st,
                        'note' => $rec?->note,
                        'checked_in_at' => $rec?->checked_in_at?->toIso8601String(),
                    ];
                })->values();

                $suggestedPresentIds = collect($activeViewersByClass->get($att->class_id, []))
                    ->merge($activeProgressByClass->get($att->class_id, []))
                    ->merge($activeSubByClass->get($att->class_id, []))
                    ->unique()
                    ->intersect($enrolled->pluck('student_id'))
                    ->values()
                    ->all();

                return array_merge($att->toArray(), [
                    'roster' => $roster,
                    'counts' => $counts,
                    'suggested_present_ids' => $suggestedPresentIds,
                ]);
            });

        $presensiAvgByClass = Grade::query()
            ->whereIn('class_id', $classes->pluck('id'))
            ->selectRaw('class_id, AVG(presensi_score) as avg_presensi')
            ->groupBy('class_id')
            ->pluck('avg_presensi', 'class_id');

        $classSummary = $classes->map(function (CourseClass $cls) use ($sessions, $presensiAvgByClass) {
            $clsSessions = $sessions->where('class_id', $cls->id);
            $gradesAvg = $presensiAvgByClass->get($cls->id);

            return [
                'class_id' => $cls->id,
                'class_code' => $cls->code,
                'course_name' => $cls->course->name,
                'students_count' => $cls->enrollments->count(),
                'sessions_count' => $clsSessions->count(),
                'avg_attendance' => $gradesAvg !== null ? (int) round((float) $gradesAvg) : 100,
            ];
        })->values();

        return Inertia::render('Attendance/Index', [
            'role' => $user->role,
            'sessions' => $sessions,
            'classSummary' => $classSummary,
            'attendanceStats' => [
                'total_sessions' => $sessions->count(),
                'open_sessions' => $sessions->where('is_open', true)->count(),
                'total_classes' => $classes->count(),
                'avg_attendance' => $classSummary->count() > 0 ? (int) round($classSummary->avg('avg_attendance')) : 100,
            ],
            'classes' => $classes,
            'canManageAttendance' => $canManageAttendance,
            'canExportAttendance' => $canExportAttendance,
            'canCheckIn' => false,
        ]);
    }

    public function updateAttendanceRecords(Request $request, AttendanceSession $attendanceSession): RedirectResponse
    {
        $attendanceSession->loadMissing('courseClass');
        if ($attendanceSession->courseClass) {
            $this->authorizeClassManagement($request->user(), $attendanceSession->courseClass, 'Anda tidak berwenang mengelola presensi kelas ini.');
        }

        $validated = $request->validate([
            'records' => ['required', 'array'],
            'records.*.student_id' => [
                'required',
                'integer',
                Rule::exists('enrollments', 'student_id')
                    ->where('class_id', $attendanceSession->class_id)
                    ->where('status', 'aktif'),
            ],
            'records.*.status' => ['required', 'in:hadir,izin,sakit,alpa'],
        ]);

        foreach ($validated['records'] as $row) {
            AttendanceRecord::query()->updateOrCreate(
                ['attendance_session_id' => $attendanceSession->id, 'student_id' => $row['student_id']],
                [
                    'status' => $row['status'],
                    'checked_in_at' => $row['status'] === 'hadir' ? now() : null,
                ]
            );
        }

        if ($attendanceSession->courseClass) {
            GradeCalculator::recalculateClass($attendanceSession->courseClass);
            $this->notifyLowAttendanceStudents($attendanceSession->courseClass);
        }

        return back()->with('success', 'Daftar hadir mahasiswa diperbarui dan persentase presensi dihitung ulang.');
    }

    public function exportAttendance(Request $request, CourseClass $courseClass): HttpResponse
    {
        $this->authorizeClassManagement($request->user(), $courseClass, 'Anda tidak berwenang mengekspor presensi kelas ini.');
        $format = strtolower((string) $request->query('format', 'xlsx'));
        $courseClass->load('course');

        $attSessions = AttendanceSession::query()
            ->with('session:id,session_number')
            ->where('class_id', $courseClass->id)
            ->orderBy('opened_at')
            ->get();

        $enrollments = Enrollment::query()
            ->with('student:id,name,identifier')
            ->where('class_id', $courseClass->id)
            ->where('status', 'aktif')
            ->get();

        $header = ['NIM', 'Nama Mahasiswa'];
        foreach ($attSessions as $as) {
            $header[] = 'Sesi '.$as->session->session_number;
        }
        $header[] = 'Persentase Hadir (%)';

        $rows = [$header];
        $totalSessions = max(1, $attSessions->count());

        $recordsBySessionStudent = $attSessions->isNotEmpty()
            ? AttendanceRecord::query()
                ->whereIn('attendance_session_id', $attSessions->pluck('id'))
                ->get()
                ->keyBy(fn (AttendanceRecord $r) => $r->attendance_session_id.'_'.$r->student_id)
            : collect();

        foreach ($enrollments as $enr) {
            $line = [$enr->student->identifier, $enr->student->name];
            $hadirCount = 0;

            foreach ($attSessions as $as) {
                $rec = $recordsBySessionStudent->get($as->id.'_'.$enr->student_id);
                $st = $rec?->status ?? 'alpa';
                if (in_array($st, ['hadir', 'izin', 'sakit'], true)) {
                    $hadirCount++;
                }
                $line[] = strtoupper($st);
            }

            $line[] = round(($hadirCount / $totalSessions) * 100, 1);
            $rows[] = $line;
        }

        $baseName = 'Rekap_Presensi_'.$courseClass->code.'_'.now()->format('Ymd');

        if ($format === 'csv') {
            $headersRow = array_shift($rows) ?: [];
            $csv = CsvExportHelper::build($headersRow, $rows);

            return response($csv, 200, [
                'Content-Type' => 'text/csv; charset=UTF-8',
                'Content-Disposition' => "attachment; filename=\"{$baseName}.csv\"",
            ]);
        }

        return response(SimpleXlsxWriter::build('Presensi '.$courseClass->code, $rows), 200, [
            'Content-Type' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'Content-Disposition' => "attachment; filename=\"{$baseName}.xlsx\"",
        ]);
    }

    public function calendarIndex(Request $request): Response
    {
        $user = $request->user();
        $canManageCalendar = $user->hasPermission('academic.manage');
        $showCohortFilter = $canManageCalendar || in_array($user->role, ['kaprodi', 'dosen_pa'], true);

        $classQuery = $this->scopeClassQueryForUser(
            CourseClass::query()
                ->with([
                    'course.program:id,code,name',
                    'dosen:id,name',
                    'period:id,code,name,is_active',
                    ...(
                        $showCohortFilter
                            ? ['enrollments' => fn ($q) => $q->where('status', 'aktif')->with('student:id,identifier')]
                            : []
                    ),
                ])
                ->where('is_active', true),
            $user
        );

        $classModels = $classQuery->get();
        $classIds = $classModels->pluck('id');

        $classes = $classModels->map(function (CourseClass $cls) use ($showCohortFilter) {
            $cohorts = $showCohortFilter
                ? $cls->enrollments
                    ->map(function ($enr) {
                        $id = (string) ($enr->student?->identifier ?? '');
                        if (preg_match('/^(2[0-9])\d{8}$/', $id, $m)) {
                            return '20'.$m[1];
                        }

                        return null;
                    })
                    ->filter()
                    ->unique()
                    ->sort()
                    ->values()
                    ->all()
                : [];

            return [
                'id' => $cls->id,
                'code' => $cls->code,
                'section_name' => $cls->section_name,
                'schedule_day' => $cls->schedule_day,
                'schedule_time' => $cls->schedule_time,
                'room' => $cls->room,
                'period' => $cls->period ? [
                    'id' => $cls->period->id,
                    'code' => $cls->period->code,
                    'name' => $cls->period->name,
                    'is_active' => (bool) $cls->period->is_active,
                ] : null,
                'cohorts' => $cohorts,
                'course' => [
                    'name' => $cls->course->name,
                    'sks' => $cls->course->sks,
                    'semester' => $cls->course->semester,
                    'program' => $cls->course->program ? [
                        'id' => $cls->course->program->id,
                        'code' => $cls->course->program->code,
                        'name' => $cls->course->program->name,
                    ] : null,
                ],
                'dosen' => [
                    'name' => $cls->dosen->name,
                ],
            ];
        })->values();

        $isStudent = $this->isStudentScoped($user);

        $assignments = Assignment::query()
            ->with('courseClass.course')
            ->whereIn('class_id', $classIds)
            ->when($isStudent, fn ($q) => $q->where('is_published', true))
            ->orderBy('due_at')
            ->get()
            ->map(fn (Assignment $a) => [
                'kind' => 'tugas',
                'title' => $a->title,
                'class_code' => $a->courseClass->code,
                'course_name' => $a->courseClass->course->name,
                'date_at' => $a->due_at->toIso8601String(),
                'url' => "/classes/{$a->class_id}/assignments/{$a->id}",
            ]);

        $quizzes = Quiz::query()
            ->with('courseClass.course')
            ->whereIn('class_id', $classIds)
            ->when($isStudent, fn ($q) => $q->where('is_published', true))
            ->orderBy('closes_at')
            ->get()
            ->map(fn (Quiz $q) => [
                'kind' => 'kuis',
                'title' => $q->title,
                'class_code' => $q->courseClass->code,
                'course_name' => $q->courseClass->course->name,
                'date_at' => ($q->closes_at ?? now()->addDays(5))->toIso8601String(),
                'url' => "/classes/{$q->class_id}/quizzes/{$q->id}",
            ]);

        $upcomingSessions = CourseSession::query()
            ->with('courseClass.course')
            ->whereIn('class_id', $classIds)
            ->whereNotNull('session_date')
            ->orderBy('session_date')
            ->limit(24)
            ->get()
            ->map(fn (CourseSession $s) => [
                'kind' => 'kuliah',
                'title' => str_starts_with((string) $s->title, 'Pertemuan')
                    ? (string) $s->title
                    : "Pertemuan {$s->session_number}: {$s->title}",
                'class_code' => $s->courseClass->code,
                'course_name' => $s->courseClass->course->name,
                'date_at' => $s->session_date?->toDateString(),
                'url' => "/classes/{$s->class_id}",
            ]);

        $userPeriodIds = $classModels->pluck('academic_period_id')->filter()->unique()->values();
        $activePeriodIds = AcademicPeriod::query()->where('is_active', true)->pluck('id');
        $visibleEventPeriodIds = $userPeriodIds->merge($activePeriodIds)->unique()->values();

        $categoryLabels = AcademicEventCategory::labelMap();
        $academicEvents = AcademicEvent::query()
            ->with('period:id,code,name')
            ->where('is_published', true)
            ->when(! $canManageCalendar, function ($q) use ($visibleEventPeriodIds) {
                $q->where(function ($sub) use ($visibleEventPeriodIds) {
                    $sub->whereNull('academic_period_id');
                    if ($visibleEventPeriodIds->isNotEmpty()) {
                        $sub->orWhereIn('academic_period_id', $visibleEventPeriodIds);
                    }
                });
            })
            ->orderBy('start_date')
            ->get()
            ->map(fn (AcademicEvent $ev) => [
                'id' => $ev->id,
                'kind' => 'akademik',
                'category' => $ev->category,
                'category_label' => AcademicEvent::categoryLabel($ev->category, $categoryLabels),
                'title' => $ev->title,
                'class_code' => $ev->period?->code ? "KAL · {$ev->period->code}" : 'KALENDER',
                'course_name' => collect([$ev->location, $ev->description])->filter()->implode(' - ') ?: 'Agenda Kalender Akademik Kampus',
                'date_at' => $ev->start_date->toDateString(),
                'end_date' => ($ev->end_date ?? $ev->start_date)->toDateString(),
                'is_holiday' => $ev->is_holiday,
                'url' => $canManageCalendar ? '/admin/academic?tab=kalender' : '/calendar',
            ]);

        $events = collect()
            ->concat($academicEvents->all())
            ->concat($assignments->all())
            ->concat($quizzes->all())
            ->concat($upcomingSessions->all())
            ->sortBy('date_at')
            ->values();

        $periods = $canManageCalendar
            ? AcademicPeriod::query()->orderByDesc('code')->get(['id', 'code', 'name', 'is_active'])
            : $classModels
                ->pluck('period')
                ->filter()
                ->unique('id')
                ->sortByDesc('code')
                ->map(fn ($p) => [
                    'id' => $p->id,
                    'code' => $p->code,
                    'name' => $p->name,
                    'is_active' => (bool) $p->is_active,
                ])
                ->values();

        if (! $user->calendar_feed_token) {
            $user->forceFill(['calendar_feed_token' => Str::random(40)])->saveQuietly();
        }

        return Inertia::render('Calendar/Index', [
            'classes' => $classes,
            'events' => $events,
            'periods' => $periods,
            'canManageCalendar' => $canManageCalendar,
            'calendarFeedUrl' => route('calendar.feed', ['token' => $user->calendar_feed_token]),
        ]);
    }

    public function exportCalendarIcs(Request $request): HttpResponse
    {
        return $this->icsHttpResponse($this->buildIcsForUser($request->user()));
    }

    public function calendarFeedByToken(string $token): HttpResponse
    {
        $user = User::query()
            ->where('calendar_feed_token', $token)
            ->where('is_active', true)
            ->firstOrFail();

        return $this->icsHttpResponse($this->buildIcsForUser($user));
    }

    public function regenerateCalendarFeedToken(Request $request): RedirectResponse
    {
        $user = $request->user();
        $user->forceFill(['calendar_feed_token' => Str::random(40)])->save();

        AuditLogger::log(
            'CALENDAR_FEED_TOKEN_ROTATED',
            "{$user->name} memperbarui token langganan kalender privat (.ics).",
            $user,
            'User',
            $user->id,
            [],
            $request
        );

        return back()->with('success', 'Tautan langganan kalender (.ics) berhasil diperbarui. Tautan lama dinonaktifkan.');
    }

    private function icsHttpResponse(string $icsBody): HttpResponse
    {
        return response($icsBody, 200, [
            'Content-Type' => 'text/calendar; charset=UTF-8',
            'Content-Disposition' => 'inline; filename="kalender_lms_poltekmi.ics"',
            'Cache-Control' => 'private, max-age=300',
        ]);
    }

    private function buildIcsForUser(User $user): string
    {
        $canManageCalendar = $user->hasPermission('academic.manage');
        $classQuery = $this->scopeClassQueryForUser(
            CourseClass::query()->with('course')->where('is_active', true),
            $user
        );

        $classModels = $classQuery->get(['id', 'academic_period_id']);
        $classIds = $classModels->pluck('id');
        $lines = [
            'BEGIN:VCALENDAR',
            'VERSION:2.0',
            'PRODID:-//Politeknik Mardira Indonesia//LMS Poltekmi//ID',
            'CALSCALE:GREGORIAN',
            'X-WR-CALNAME:LMS Politeknik Mardira Indonesia',
        ];

        $escapeIcs = static fn (string $txt): string => str_replace(["\r\n", "\n", ',', ';'], ['\n', '\n', '\,', '\;'], $txt);
        $isStudentIcs = $this->isStudentScoped($user);

        Assignment::query()->with('courseClass')->whereIn('class_id', $classIds)->when($isStudentIcs, fn ($q) => $q->where('is_published', true))->get()->each(function (Assignment $a) use (&$lines, $escapeIcs) {
            $dt = $a->due_at->utc()->format('Ymd\THis\Z');
            $lines[] = 'BEGIN:VEVENT';
            $lines[] = "UID:asg-{$a->id}@lms.poltekmi.ac.id";
            $lines[] = "DTSTAMP:{$dt}";
            $lines[] = "DTSTART:{$dt}";
            $lines[] = "DTEND:{$dt}";
            $lines[] = 'SUMMARY:'.$escapeIcs("[Tenggat Tugas {$a->courseClass->code}] {$a->title}");
            $lines[] = 'DESCRIPTION:'.$escapeIcs(Str::limit($a->description, 200));
            $lines[] = 'END:VEVENT';
        });

        Quiz::query()->with('courseClass')->whereIn('class_id', $classIds)->whereNotNull('closes_at')->when($isStudentIcs, fn ($q) => $q->where('is_published', true))->get()->each(function (Quiz $q) use (&$lines, $escapeIcs) {
            $dt = $q->closes_at->utc()->format('Ymd\THis\Z');
            $lines[] = 'BEGIN:VEVENT';
            $lines[] = "UID:quiz-{$q->id}@lms.poltekmi.ac.id";
            $lines[] = "DTSTAMP:{$dt}";
            $lines[] = "DTSTART:{$dt}";
            $lines[] = "DTEND:{$dt}";
            $lines[] = 'SUMMARY:'.$escapeIcs("[Batas Kuis {$q->courseClass->code}] {$q->title}");
            $lines[] = 'END:VEVENT';
        });

        CourseSession::query()->with('courseClass')->whereIn('class_id', $classIds)->whereNotNull('session_date')->get()->each(function (CourseSession $s) use (&$lines, $escapeIcs) {
            $day = $s->session_date->format('Ymd');
            $lines[] = 'BEGIN:VEVENT';
            $lines[] = "UID:sesi-{$s->id}@lms.poltekmi.ac.id";
            $lines[] = 'DTSTAMP:'.now()->utc()->format('Ymd\THis\Z');
            $lines[] = "DTSTART;VALUE=DATE:{$day}";
            $lines[] = 'SUMMARY:'.$escapeIcs("[{$s->courseClass->code}] Sesi {$s->session_number}: {$s->title}");
            $lines[] = 'END:VEVENT';
        });

        $icsCategoryLabels = AcademicEventCategory::labelMap();
        $icsEventQuery = AcademicEvent::query()->with('period')->where('is_published', true)->orderBy('start_date');
        if (! $canManageCalendar) {
            $activePeriodIds = AcademicPeriod::query()->where('is_active', true)->pluck('id');
            $visibleEventPeriodIds = $classModels->pluck('academic_period_id')->filter()->merge($activePeriodIds)->unique()->values();
            $icsEventQuery->where(function ($q) use ($visibleEventPeriodIds) {
                $q->whereNull('academic_period_id');
                if ($visibleEventPeriodIds->isNotEmpty()) {
                    $q->orWhereIn('academic_period_id', $visibleEventPeriodIds);
                }
            });
        }

        $icsEventQuery->get()->each(function (AcademicEvent $ev) use (&$lines, $escapeIcs, $icsCategoryLabels) {
            $startDay = $ev->start_date->format('Ymd');
            $endExclusive = ($ev->end_date ?? $ev->start_date)->copy()->addDay()->format('Ymd');
            $lines[] = 'BEGIN:VEVENT';
            $lines[] = "UID:acad-{$ev->id}@lms.poltekmi.ac.id";
            $lines[] = 'DTSTAMP:'.now()->utc()->format('Ymd\THis\Z');
            $lines[] = "DTSTART;VALUE=DATE:{$startDay}";
            $lines[] = "DTEND;VALUE=DATE:{$endExclusive}";
            $lines[] = 'SUMMARY:'.$escapeIcs('[Kalender Akademik] '.$ev->title);
            $lines[] = 'CATEGORIES:'.$escapeIcs(AcademicEvent::categoryLabel($ev->category, $icsCategoryLabels));
            if ($ev->location) {
                $lines[] = 'LOCATION:'.$escapeIcs($ev->location);
            }
            if ($ev->description) {
                $lines[] = 'DESCRIPTION:'.$escapeIcs($ev->description);
            }
            $lines[] = 'END:VEVENT';
        });

        $lines[] = 'END:VCALENDAR';

        return implode("\r\n", $lines)."\r\n";
    }

    public function openAttendanceSession(Request $request, CourseClass $courseClass): RedirectResponse
    {
        $this->authorizeClassManagement($request->user(), $courseClass, 'Anda tidak berwenang membuka presensi kelas ini.');

        $validated = $request->validate([
            'course_session_id' => [
                'required',
                'integer',
                Rule::exists('course_sessions', 'id')->where('class_id', $courseClass->id),
            ],
            'token_code' => ['nullable', 'string', 'max:12'],
            'duration_minutes' => ['nullable', 'integer', 'min:15', 'max:480'],
        ]);

        $session = CourseSession::query()->findOrFail($validated['course_session_id']);
        $token = strtoupper(trim((string) ($validated['token_code'] ?: 'PMD-'.Str::upper(Str::random(4)))));
        $duration = (int) ($validated['duration_minutes'] ?? 240);

        $attSession = AttendanceSession::query()->create([
            'class_id' => $courseClass->id,
            'course_session_id' => $session->id,
            'token_code' => $token,
            'opened_at' => now(),
            'closes_at' => now()->addMinutes($duration),
            'is_open' => true,
        ]);

        AuditLogger::log(
            'ATTENDANCE_OPENED',
            "Dosen membuka presensi {$courseClass->code} Sesi {$session->session_number} (token: {$token}).",
            $request->user(),
            'AttendanceSession',
            $attSession->id,
            [],
            $request
        );

        return back()->with('success', "Presensi Sesi {$session->session_number} dibuka. Kode token: {$token}");
    }

    public function closeAttendanceSession(Request $request, AttendanceSession $attendanceSession): RedirectResponse
    {
        $attendanceSession->loadMissing('courseClass');
        if ($attendanceSession->courseClass) {
            $this->authorizeClassManagement($request->user(), $attendanceSession->courseClass, 'Anda tidak berwenang menutup presensi kelas ini.');
        }

        $attendanceSession->update(['is_open' => false, 'closes_at' => now()]);
        if ($attendanceSession->courseClass) {
            GradeCalculator::recalculateClass($attendanceSession->courseClass);
            $this->notifyLowAttendanceStudents($attendanceSession->courseClass);
        }

        return back()->with('success', 'Sesi presensi ditutup dan persentase kehadiran diperbarui.');
    }

    public function checkIn(Request $request, AttendanceSession $attendanceSession): RedirectResponse
    {
        $user = $request->user();
        $attendanceSession->loadMissing('courseClass');
        if ($attendanceSession->courseClass && ! $this->canManageCourseClass($user, $attendanceSession->courseClass)) {
            abort_unless(
                $attendanceSession->courseClass->enrollments()->where('student_id', $user->id)->where('status', 'aktif')->exists(),
                403,
                'Anda tidak terdaftar aktif pada kelas presensi ini.'
            );
        }

        if (! $attendanceSession->is_open || ($attendanceSession->closes_at && $attendanceSession->closes_at->isPast())) {
            return back()->withErrors(['token_code' => 'Sesi presensi sudah ditutup oleh dosen.']);
        }

        $validated = $request->validate([
            'token_code' => ['required', 'string'],
        ]);

        if (strcasecmp(trim($validated['token_code']), $attendanceSession->token_code) !== 0) {
            return back()->withErrors(['token_code' => 'Kode token presensi tidak sesuai.']);
        }

        AttendanceRecord::query()->updateOrCreate(
            ['attendance_session_id' => $attendanceSession->id, 'student_id' => $request->user()->id],
            ['status' => 'hadir', 'checked_in_at' => now()]
        );

        GradeCalculator::recalculateClass($attendanceSession->courseClass);

        return back()->with('success', 'Presensi berhasil dicatat sebagai Hadir.');
    }

    public function submitExcuse(Request $request, AttendanceSession $attendanceSession): RedirectResponse
    {
        $user = $request->user();
        $attendanceSession->loadMissing('courseClass');
        if ($attendanceSession->courseClass && ! $this->canManageCourseClass($user, $attendanceSession->courseClass)) {
            abort_unless(
                $attendanceSession->courseClass->enrollments()->where('student_id', $user->id)->where('status', 'aktif')->exists(),
                403,
                'Anda tidak terdaftar aktif pada kelas presensi ini.'
            );
        }

        if (! $attendanceSession->is_open || ($attendanceSession->closes_at && $attendanceSession->closes_at->isPast())) {
            return back()->withErrors(['note' => 'Sesi presensi sudah ditutup; hubungi dosen pengampu untuk pembaruan roster.']);
        }

        $validated = $request->validate([
            'status' => ['required', 'in:izin,sakit'],
            'note' => ['required', 'string', 'min:5', 'max:300'],
        ], [
            'note.required' => 'Alasan izin atau keterangan sakit wajib diisi.',
            'note.min' => 'Keterangan minimal 5 karakter.',
        ]);

        $user = $request->user();
        AttendanceRecord::query()->updateOrCreate(
            ['attendance_session_id' => $attendanceSession->id, 'student_id' => $user->id],
            [
                'status' => $validated['status'],
                'note' => trim($validated['note']),
                'checked_in_at' => now(),
            ]
        );

        $attendanceSession->load('courseClass', 'session');
        GradeCalculator::recalculateClass($attendanceSession->courseClass);

        UserNotification::query()->create([
            'user_id' => $attendanceSession->courseClass->dosen_id,
            'title' => 'Pengajuan '.ucfirst($validated['status']).": {$user->name}",
            'body' => "{$attendanceSession->courseClass->code} Sesi {$attendanceSession->session->session_number}: {$validated['note']}",
            'category' => 'presensi',
            'action_url' => '/attendance',
        ]);

        AuditLogger::log(
            'ATTENDANCE_EXCUSE_SUBMITTED',
            "{$user->name} mengajukan status {$validated['status']} pada {$attendanceSession->courseClass->code} Sesi {$attendanceSession->session->session_number}.",
            $user,
            'AttendanceSession',
            $attendanceSession->id,
            ['status' => $validated['status']],
            $request
        );

        return back()->with('success', 'Pengajuan '.ucfirst($validated['status']).' berhasil dikirim dan tercatat di daftar hadir.');
    }

    public function gradesIndex(Request $request): Response
    {
        $user = $request->user();
        $scales = GradeScale::query()->orderByDesc('min_score')->get();

        if ($this->isStudentScoped($user)) {
            $portfolio = TranscriptService::buildStudentPortfolio($user, $scales);

            return Inertia::render('Grades/Index', [
                'role' => $user->role,
                ...$portfolio,
                'classStats' => null,
                'classes' => [],
                'selectedClass' => null,
                'classGrades' => [],
                'scales' => $scales,
                'canUpdateGrades' => false,
                'canExportGrades' => false,
            ]);
        }

        $classQuery = $this->scopeClassQueryForUser(
            CourseClass::query()
                ->with(['course', 'period:id,code,name,min_attendance_percent', 'rps', 'dosen:id,name'])
                ->where('is_active', true),
            $user
        );

        $classes = $classQuery->get();
        $selectedClassId = (int) ($request->query('class_id') ?: ($classes->first()?->id ?? 0));
        $selectedClass = $classes->firstWhere('id', $selectedClassId) ?? $classes->first();
        $selectedThreshold = (int) ($selectedClass?->period?->min_attendance_percent ?? 75);

        $classGrades = $selectedClass
            ? Grade::query()
                ->with('student:id,name,identifier,email')
                ->where('class_id', $selectedClass->id)
                ->orderBy('student_id')
                ->get()
            : collect();

        $classStats = $classGrades->count() > 0 ? [
            'avg_score' => round((float) $classGrades->avg('final_score'), 1),
            'max_score' => round((float) $classGrades->max('final_score'), 1),
            'min_score' => round((float) $classGrades->min('final_score'), 1),
            'passing_count' => $classGrades->filter(fn (Grade $g) => (float) $g->final_score >= 55)->count(),
            'published_count' => $classGrades->where('is_published', true)->count(),
            'total_students' => $classGrades->count(),
            'min_attendance_percent' => $selectedThreshold,
        ] : null;

        $mappedClassGrades = $classGrades->map(function (Grade $g) use ($selectedThreshold) {
            $row = $g->toArray();
            $row['min_attendance_percent'] = $selectedThreshold;
            $row['eligible_uas'] = (float) $g->presensi_score >= $selectedThreshold;

            return $row;
        })->values();

        return Inertia::render('Grades/Index', [
            'role' => $user->role,
            'studentGrades' => [],
            'ipsSummary' => null,
            'obeSummary' => null,
            'cplAttainment' => [],
            'classStats' => $classStats,
            'classes' => $classes,
            'selectedClass' => $selectedClass,
            'classGrades' => $mappedClassGrades,
            'scales' => $scales,
            'canUpdateGrades' => $user->hasPermission('grades.update'),
            'canExportGrades' => $user->hasPermission('grades.export'),
        ]);
    }

    public function updateClassGrades(Request $request, CourseClass $courseClass): RedirectResponse
    {
        $this->authorizeClassManagement($request->user(), $courseClass, 'Anda tidak berwenang memperbarui nilai kelas ini.');

        $validated = $request->validate([
            'rows' => ['required', 'array'],
            'rows.*.id' => ['required', 'integer', 'exists:grades,id'],
            'rows.*.uts_score' => ['required', 'numeric', 'min:0', 'max:100'],
            'rows.*.uas_score' => ['required', 'numeric', 'min:0', 'max:100'],
            'publish' => ['boolean'],
        ]);

        $publish = (bool) ($validated['publish'] ?? false);

        $locked = DB::transaction(function () use ($validated, $courseClass, $publish, $request): bool {
            foreach ($validated['rows'] as $row) {
                $grade = Grade::query()
                    ->where('id', $row['id'])
                    ->where('class_id', $courseClass->id)
                    ->lockForUpdate()
                    ->first();

                if (! $grade) {
                    continue;
                }

                if ($grade->is_locked) {
                    return true;
                }

                $grade->update([
                    'uts_score' => $row['uts_score'],
                    'uas_score' => $row['uas_score'],
                    'is_published' => $publish ? true : $grade->is_published,
                    'published_at' => $publish ? ($grade->published_at ?? now()) : $grade->published_at,
                ]);
            }

            GradeCalculator::recalculateClass($courseClass);

            if ($publish) {
                AuditLogger::log(
                    'GRADEBOOK_PUBLISHED',
                    "Buku Nilai kelas {$courseClass->code} dipublikasikan kepada mahasiswa.",
                    $request->user(),
                    'CourseClass',
                    $courseClass->id,
                    [],
                    $request
                );
            }

            return false;
        });

        if ($locked) {
            return back()->withErrors([
                'rows' => 'Buku nilai kelas sedang dikunci final. Buka kunci terlebih dahulu untuk mengubah nilai.',
            ]);
        }

        if ($publish) {
            $studentIds = Enrollment::query()
                ->where('class_id', $courseClass->id)
                ->where('status', 'aktif')
                ->pluck('student_id');

            foreach ($studentIds as $studentId) {
                UserNotification::query()->create([
                    'user_id' => $studentId,
                    'category' => 'nilai',
                    'title' => "Nilai {$courseClass->code} Dipublikasikan",
                    'body' => "Nilai akhir dan huruf mutu mata kuliah {$courseClass->code} telah diterbitkan oleh dosen.",
                    'action_url' => '/grades',
                ]);
            }
        }

        return back()->with('success', $publish ? 'Buku Nilai berhasil dihitung ulang dan dipublikasikan.' : 'Perubahan nilai UTS/UAS tersimpan.');
    }

    public function toggleGradeLock(Request $request, CourseClass $courseClass): RedirectResponse
    {
        $this->authorizeClassManagement($request->user(), $courseClass, 'Anda tidak berwenang mengunci nilai kelas ini.');

        $nextLocked = DB::transaction(function () use ($courseClass, $request): bool {
            $currentlyLocked = Grade::query()
                ->where('class_id', $courseClass->id)
                ->where('is_locked', true)
                ->lockForUpdate()
                ->exists();

            $next = ! $currentlyLocked;

            Grade::query()
                ->where('class_id', $courseClass->id)
                ->update([
                    'is_locked' => $next,
                    'locked_at' => $next ? now() : null,
                    'locked_by' => $next ? $request->user()->id : null,
                ]);

            AuditLogger::log(
                $next ? 'GRADEBOOK_LOCKED' : 'GRADEBOOK_UNLOCKED',
                $next
                    ? "Buku Nilai kelas {$courseClass->code} dikunci permanen oleh {$request->user()->name}."
                    : "Kunci Buku Nilai kelas {$courseClass->code} dibuka oleh {$request->user()->name}.",
                $request->user(),
                'CourseClass',
                $courseClass->id,
                ['is_locked' => $next],
                $request
            );

            return $next;
        });

        return back()->with('success', $nextLocked ? 'Buku Nilai dikunci final; nilai tidak akan berubah otomatis.' : 'Kunci Buku Nilai dibuka kembali.');
    }

    public function downloadGradeTemplate(Request $request, CourseClass $courseClass): HttpResponse
    {
        $this->authorizeClassManagement($request->user(), $courseClass, 'Anda tidak berwenang mengunduh templat nilai kelas ini.');

        $grades = Grade::query()
            ->with('student:id,identifier,name')
            ->where('class_id', $courseClass->id)
            ->orderBy('student_id')
            ->get();

        $rows = [];
        foreach ($grades as $g) {
            $rows[] = [
                (string) ($g->student?->identifier ?? ''),
                (string) ($g->student?->name ?? ''),
                (string) ($g->uts_score ?? 0),
                (string) ($g->uas_score ?? 0),
            ];
        }

        $filename = 'template_nilai_'.Str::slug($courseClass->code).'.csv';
        $csv = CsvExportHelper::build(['nim', 'nama', 'uts', 'uas'], $rows);

        return response($csv, 200, [
            'Content-Type' => 'text/csv; charset=UTF-8',
            'Content-Disposition' => "attachment; filename=\"{$filename}\"",
        ]);
    }

    public function importClassGrades(Request $request, CourseClass $courseClass): RedirectResponse
    {
        $this->authorizeClassManagement($request->user(), $courseClass, 'Anda tidak berwenang mengimpor nilai kelas ini.');

        $request->validate([
            'csv_file' => ['required', 'file', 'mimes:csv,txt', 'max:4096'],
        ]);

        $file = $request->file('csv_file');
        $scanError = FileSecurityScanner::scan($file, ['csv', 'txt'], $request->user(), $request);
        if ($scanError !== null) {
            return back()->withErrors(['csv_file' => $scanError]);
        }

        $raw = (string) file_get_contents($file->getRealPath());
        $raw = preg_replace('/^\xEF\xBB\xBF/', '', $raw) ?? $raw;
        $lines = preg_split('/\r\n|\r|\n/', trim($raw)) ?: [];
        if (count($lines) < 2) {
            return back()->withErrors(['csv_file' => 'Berkas CSV kosong atau tidak memiliki baris data nilai.']);
        }

        $delimiter = str_contains($lines[0], ';') && ! str_contains($lines[0], ',') ? ';' : ',';
        $headers = array_map(fn ($h) => strtolower(trim((string) $h)), str_getcsv(array_shift($lines), $delimiter));
        $nimIdx = array_search('nim', $headers, true);
        if ($nimIdx === false) {
            $nimIdx = array_search('identifier', $headers, true);
        }
        $utsIdx = array_search('uts', $headers, true);
        $uasIdx = array_search('uas', $headers, true);

        if ($nimIdx === false || ($utsIdx === false && $uasIdx === false)) {
            return back()->withErrors(['csv_file' => 'Header CSV wajib memuat kolom `nim` dan minimal salah satu dari `uts` atau `uas`.']);
        }

        $parsed = [];
        foreach ($lines as $line) {
            if (trim($line) === '') {
                continue;
            }
            $cols = str_getcsv($line, $delimiter);
            $nim = trim((string) ($cols[$nimIdx] ?? ''));
            if ($nim === '') {
                continue;
            }
            $parsed[$nim] = [
                'uts' => $utsIdx !== false && isset($cols[$utsIdx]) && trim((string) $cols[$utsIdx]) !== '' ? (float) str_replace(',', '.', trim((string) $cols[$utsIdx])) : null,
                'uas' => $uasIdx !== false && isset($cols[$uasIdx]) && trim((string) $cols[$uasIdx]) !== '' ? (float) str_replace(',', '.', trim((string) $cols[$uasIdx])) : null,
            ];
        }

        if ($parsed === []) {
            return back()->withErrors(['csv_file' => 'Tidak ada baris nilai valid yang ditemukan dalam berkas CSV.']);
        }

        $result = DB::transaction(function () use ($courseClass, $parsed): array {
            $grades = Grade::query()
                ->with('student:id,identifier')
                ->where('class_id', $courseClass->id)
                ->lockForUpdate()
                ->get();

            if ($grades->contains(fn (Grade $g) => (bool) $g->is_locked)) {
                return ['locked' => true, 'updated' => 0, 'skipped' => 0];
            }

            $byNim = $grades->keyBy(fn (Grade $g) => (string) ($g->student?->identifier ?? ''));
            $updated = 0;
            $skipped = 0;

            foreach ($parsed as $nim => $vals) {
                /** @var Grade|null $grade */
                $grade = $byNim->get($nim);
                if (! $grade) {
                    $skipped++;

                    continue;
                }

                $updates = [];
                if ($vals['uts'] !== null && $vals['uts'] >= 0 && $vals['uts'] <= 100) {
                    $updates['uts_score'] = round($vals['uts'], 2);
                }
                if ($vals['uas'] !== null && $vals['uas'] >= 0 && $vals['uas'] <= 100) {
                    $updates['uas_score'] = round($vals['uas'], 2);
                }

                if ($updates !== []) {
                    $grade->update($updates);
                    $updated++;
                } else {
                    $skipped++;
                }
            }

            if ($updated > 0) {
                GradeCalculator::recalculateClass($courseClass);
            }

            return ['locked' => false, 'updated' => $updated, 'skipped' => $skipped];
        });

        if ($result['locked']) {
            return back()->withErrors(['csv_file' => 'Buku nilai kelas sedang dikunci final. Buka kunci terlebih dahulu untuk mengimpor nilai.']);
        }

        AuditLogger::log(
            'GRADES_CSV_IMPORTED',
            "Dosen mengimpor nilai UTS/UAS via CSV untuk kelas {$courseClass->code} ({$result['updated']} diperbarui, {$result['skipped']} dilewati).",
            $request->user(),
            'CourseClass',
            $courseClass->id,
            $result,
            $request
        );

        return back()->with('success', "Impor CSV nilai selesai: {$result['updated']} mahasiswa diperbarui, {$result['skipped']} baris dilewati.");
    }

    public function exportGrades(Request $request, CourseClass $courseClass): HttpResponse
    {
        $this->authorizeClassManagement($request->user(), $courseClass, 'Anda tidak berwenang mengekspor nilai kelas ini.');
        $format = strtolower((string) $request->query('format', 'xlsx'));
        $courseClass->load('course', 'period', 'dosen');

        $grades = Grade::query()
            ->with('student:id,name,identifier')
            ->where('class_id', $courseClass->id)
            ->orderBy('student_id')
            ->get();

        $rows = [[
            'Kode Kelas',
            'Mata Kuliah',
            'Periode',
            'NIM',
            'Nama Mahasiswa',
            'Presensi (%)',
            'Tugas',
            'Kuis',
            'UTS',
            'UAS',
            'Nilai Akhir',
            'Huruf Mutu',
            'Status Publikasi',
        ]];

        foreach ($grades as $g) {
            $rows[] = [
                $courseClass->code,
                $courseClass->course->name,
                $courseClass->period->name,
                $g->student->identifier,
                $g->student->name,
                (float) $g->presensi_score,
                (float) $g->tugas_score,
                (float) $g->kuis_score,
                (float) $g->uts_score,
                (float) $g->uas_score,
                (float) $g->final_score,
                $g->letter_grade,
                $g->is_published ? 'Terbit' : 'Draf',
            ];
        }

        AuditLogger::log(
            'GRADEBOOK_EXPORTED',
            "Ekspor Buku Nilai {$courseClass->code} format ".strtoupper($format)." ({$grades->count()} mahasiswa).",
            $request->user(),
            'CourseClass',
            $courseClass->id,
            ['format' => $format],
            $request
        );

        $baseName = 'Buku_Nilai_'.$courseClass->code.'_'.now()->format('Ymd');

        if ($format === 'csv') {
            $headersRow = array_shift($rows) ?: [];
            $csv = CsvExportHelper::build($headersRow, $rows);

            return response($csv, 200, [
                'Content-Type' => 'text/csv; charset=UTF-8',
                'Content-Disposition' => "attachment; filename=\"{$baseName}.csv\"",
            ]);
        }

        $xlsxBinary = SimpleXlsxWriter::build($courseClass->code, $rows);

        return response($xlsxBinary, 200, [
            'Content-Type' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'Content-Disposition' => "attachment; filename=\"{$baseName}.xlsx\"",
        ]);
    }

    public function verifyTranscript(Request $request, User $user, string $checksum): JsonResponse
    {
        $actor = $request->user();
        if ($this->isStudentScoped($actor) && $actor->id !== $user->id) {
            abort(403, 'Anda hanya dapat memverifikasi keaslian transkrip milik sendiri.');
        }

        $scales = GradeScale::query()->orderByDesc('min_score')->get();
        $portfolio = TranscriptService::buildStudentPortfolio($user, $scales);
        $expected = strtoupper((string) $portfolio['documentChecksum']);
        $given = strtoupper(str_replace('PMD-', '', trim($checksum)));
        $valid = $expected !== '' && hash_equals($expected, $given);

        return response()->json([
            'valid' => $valid,
            'verification_code' => "PMD-{$expected}",
            'student_name' => $user->name,
            'identifier' => $user->identifier,
            'program' => $user->prodi,
            'ipk' => (float) ($portfolio['cumulativeSummary']['ipk'] ?? 0),
            'total_sks' => (int) ($portfolio['cumulativeSummary']['total_sks'] ?? 0),
            'courses_count' => count($portfolio['transcriptRows'] ?? []),
        ]);
    }

    /**
     * Build scoped advisee summaries with batched academic, attendance, and assignment metrics.
     */
    private function buildAdvisingPayload(User $user)
    {
        $isAdmin = $this->isClassAdminActor($user);
        $isKaprodi = $user->role === 'kaprodi' || (! $isAdmin && $user->ledPrograms()->exists());

        $students = User::query()
            ->with('advisor:id,name')
            ->where('role', 'mahasiswa')
            ->when($isKaprodi, function ($q) use ($user) {
                $prodiLabels = $user->ledPrograms()->get()->map(fn ($p) => "{$p->degree} {$p->name}")->all();
                $q->whereIn('prodi', $prodiLabels);
            })
            ->when(! $isAdmin && ! $isKaprodi, fn ($q) => $q->where('advisor_id', $user->id))
            ->orderBy('name')
            ->get();

        $studentIds = $students->pluck('id');
        $scaleMap = GradeScale::query()->orderByDesc('min_score')->get()->keyBy('letter');

        $gradesByStudent = $studentIds->isNotEmpty()
            ? Grade::query()
                ->with(['courseClass.course:id,code,name,sks', 'courseClass.dosen:id,name'])
                ->whereIn('student_id', $studentIds)
                ->get()
                ->groupBy('student_id')
            : collect();

        $notesByStudent = $studentIds->isNotEmpty()
            ? AdvisingNote::query()
                ->with('advisor:id,name')
                ->whereIn('student_id', $studentIds)
                ->latest()
                ->get()
                ->groupBy('student_id')
            : collect();

        $attendanceByStudent = $studentIds->isNotEmpty()
            ? AttendanceRecord::query()
                ->whereIn('student_id', $studentIds)
                ->get(['student_id', 'status'])
                ->groupBy('student_id')
            : collect();

        $enrollmentsByStudent = $studentIds->isNotEmpty()
            ? Enrollment::query()
                ->whereIn('student_id', $studentIds)
                ->where('status', 'aktif')
                ->get(['student_id', 'class_id'])
                ->groupBy('student_id')
            : collect();

        $allClassIds = $enrollmentsByStudent->flatten()->pluck('class_id')->unique()->values();
        $overdueAssignmentsByClass = $allClassIds->isNotEmpty()
            ? Assignment::query()
                ->whereIn('class_id', $allClassIds)
                ->where('is_published', true)
                ->whereNotNull('due_at')
                ->where('due_at', '<', now())
                ->get(['id', 'class_id'])
                ->groupBy('class_id')
            : collect();

        $allOverdueAssignmentIds = $overdueAssignmentsByClass->flatten()->pluck('id')->unique()->values();
        $submissionsByStudent = ($studentIds->isNotEmpty() && $allOverdueAssignmentIds->isNotEmpty())
            ? Submission::query()
                ->whereIn('student_id', $studentIds)
                ->whereIn('assignment_id', $allOverdueAssignmentIds)
                ->get(['student_id', 'assignment_id'])
                ->groupBy('student_id')
                ->map(fn ($items) => $items->pluck('assignment_id')->flip())
            : collect();

        $publishedMaterialsByClass = $allClassIds->isNotEmpty()
            ? Material::query()
                ->join('course_sessions', 'course_sessions.id', '=', 'materials.course_session_id')
                ->whereIn('course_sessions.class_id', $allClassIds)
                ->where('materials.status', 'terbit')
                ->get(['materials.id as id', 'course_sessions.class_id as class_id'])
                ->groupBy('class_id')
                ->map(fn ($rows) => $rows->pluck('id'))
            : collect();

        $allPublishedMaterialIds = $publishedMaterialsByClass->flatten()->unique()->values();
        $viewedMaterialsByStudent = ($studentIds->isNotEmpty() && $allPublishedMaterialIds->isNotEmpty())
            ? MaterialView::query()
                ->whereIn('user_id', $studentIds)
                ->whereIn('material_id', $allPublishedMaterialIds)
                ->get(['user_id', 'material_id'])
                ->groupBy('user_id')
                ->map(fn ($items) => $items->pluck('material_id')->flip())
            : collect();

        return $students->map(function (User $student) use (
            $gradesByStudent,
            $notesByStudent,
            $attendanceByStudent,
            $enrollmentsByStudent,
            $overdueAssignmentsByClass,
            $submissionsByStudent,
            $publishedMaterialsByClass,
            $viewedMaterialsByStudent,
            $scaleMap
        ) {
            $grades = $gradesByStudent->get($student->id, collect());
            $notes = $notesByStudent->get($student->id, collect());
            $attRecords = $attendanceByStudent->get($student->id, collect());

            $totalSks = 0;
            $weightedPoints = 0.0;
            $lowAttCourses = 0;
            $lowScoreCourses = 0;

            $courseGrades = $grades->map(function (Grade $g) use (&$totalSks, &$weightedPoints, &$lowAttCourses, &$lowScoreCourses, $scaleMap) {
                $sks = (int) ($g->courseClass?->course?->sks ?? 0);
                $totalSks += $sks;
                $gp = (float) ($scaleMap->get($g->letter_grade)?->grade_point ?? 0);
                $weightedPoints += $gp * $sks;

                if ((float) $g->presensi_score < 75) {
                    $lowAttCourses++;
                }
                if ((float) $g->final_score > 0 && (float) $g->final_score < 60) {
                    $lowScoreCourses++;
                }

                return [
                    'id' => $g->id,
                    'class_id' => $g->class_id,
                    'class_code' => $g->courseClass?->code ?? '-',
                    'course_name' => $g->courseClass?->course?->name ?? '-',
                    'dosen_name' => $g->courseClass?->dosen?->name ?? '-',
                    'sks' => $sks,
                    'presensi_score' => (float) $g->presensi_score,
                    'tugas_score' => (float) $g->tugas_score,
                    'kuis_score' => (float) $g->kuis_score,
                    'uts_score' => (float) $g->uts_score,
                    'uas_score' => (float) $g->uas_score,
                    'final_score' => (float) $g->final_score,
                    'letter_grade' => $g->letter_grade,
                    'is_published' => (bool) $g->is_published,
                ];
            })->values();

            $studentClassIds = $enrollmentsByStudent->get($student->id, collect())->pluck('class_id');
            $submittedMap = $submissionsByStudent->get($student->id, collect());
            $missingAssignments = 0;
            $viewedMap = $viewedMaterialsByStudent->get($student->id, collect());
            $totalPublishedMaterials = 0;
            $viewedPublishedMaterials = 0;
            foreach ($studentClassIds as $cid) {
                foreach ($overdueAssignmentsByClass->get($cid, collect()) as $asg) {
                    if (! $submittedMap->has($asg->id)) {
                        $missingAssignments++;
                    }
                }
                foreach ($publishedMaterialsByClass->get($cid, collect()) as $mid) {
                    $totalPublishedMaterials++;
                    if ($viewedMap->has($mid)) {
                        $viewedPublishedMaterials++;
                    }
                }
            }
            $engagementPercent = $totalPublishedMaterials > 0
                ? (int) round(($viewedPublishedMaterials / $totalPublishedMaterials) * 100)
                : 100;

            $avgScore = $grades->count() > 0 ? round((float) $grades->avg('final_score'), 1) : 0;
            $avgAtt = $grades->count() > 0 ? round((float) $grades->avg('presensi_score'), 0) : 100;
            $estimatedIps = $totalSks > 0 ? round($weightedPoints / $totalSks, 2) : 0.00;
            $latestNote = $notes->first();
            $riskStatus = $latestNote?->risk_level ?? ($avgAtt < 75 || $lowAttCourses > 0 ? 'pantau' : 'normal');

            $attBreakdown = [
                'hadir' => $attRecords->where('status', 'hadir')->count(),
                'izin' => $attRecords->where('status', 'izin')->count(),
                'sakit' => $attRecords->where('status', 'sakit')->count(),
                'alpha' => $attRecords->whereIn('status', ['alpa', 'alpha'])->count(),
            ];

            return [
                'id' => $student->id,
                'identifier' => $student->identifier,
                'name' => $student->name,
                'email' => $student->email,
                'avatar_url' => $student->avatar_url,
                'prodi' => $student->prodi,
                'semester' => $student->semester,
                'cohort_year' => $student->cohort_year,
                'advisor_name' => $student->advisor?->name,
                'total_sks' => $totalSks,
                'estimated_ips' => $estimatedIps,
                'avg_score' => $avgScore,
                'avg_attendance' => $avgAtt,
                'low_attendance_courses' => $lowAttCourses,
                'low_score_courses' => $lowScoreCourses,
                'missing_assignments_count' => $missingAssignments,
                'material_views_count' => $viewedPublishedMaterials,
                'total_published_materials' => $totalPublishedMaterials,
                'engagement_percent' => $engagementPercent,
                'attendance_breakdown' => $attBreakdown,
                'risk_status' => $riskStatus,
                'course_grades' => $courseGrades,
                'notes' => $notes->values(),
            ];
        })->values();
    }

    public function advisingIndex(Request $request): Response
    {
        $user = $request->user();
        $advisees = $this->buildAdvisingPayload($user);
        $documentChecksum = strtoupper(substr(hash_hmac(
            'sha256',
            "PERWALIAN|{$user->id}|{$user->identifier}|{$advisees->count()}",
            (string) config('app.key', 'poltekmi-lms-key')
        ), 0, 12));

        return Inertia::render('Advising/Index', [
            'advisees' => $advisees,
            'documentChecksum' => $documentChecksum,
            'canManageAdvising' => $user->hasPermission('advising.manage'),
            'currentUserId' => $user->id,
            'isAcademicLeader' => $this->isClassAdminActor($user) || $user->role === 'kaprodi' || $user->ledPrograms()->exists(),
        ]);
    }

    public function exportAdvisingCsv(Request $request): HttpResponse
    {
        $user = $request->user();
        $format = strtolower((string) $request->query('format', 'csv'));
        $cohortFilter = $request->query('cohort_year');
        $semesterFilter = $request->query('semester');
        $prodiFilter = trim((string) $request->query('prodi', ''));

        $advisees = $this->buildAdvisingPayload($user)
            ->when($cohortFilter !== null && $cohortFilter !== '' && $cohortFilter !== 'all', function ($collection) use ($cohortFilter) {
                $targetYear = (int) $cohortFilter;

                return $collection->filter(function (array $item) use ($targetYear): bool {
                    $year = $item['cohort_year'] ? (int) $item['cohort_year'] : null;
                    if (! $year && preg_match('/^(2[0-9])/', (string) ($item['identifier'] ?? ''), $m)) {
                        $year = 2000 + (int) $m[1];
                    }

                    return $year === $targetYear;
                })->values();
            })
            ->when($semesterFilter !== null && $semesterFilter !== '' && $semesterFilter !== 'all', function ($collection) use ($semesterFilter) {
                return $collection->filter(fn (array $item): bool => (int) ($item['semester'] ?? 0) === (int) $semesterFilter)->values();
            })
            ->when($prodiFilter !== '' && $prodiFilter !== 'all', function ($collection) use ($prodiFilter) {
                return $collection->filter(fn (array $item): bool => (string) ($item['prodi'] ?? '') === $prodiFilter)->values();
            });

        $headersRow = ['NIM', 'Nama Mahasiswa', 'Prodi', 'Angkatan', 'Semester', 'Dosen PA', 'Total SKS', 'Estimasi IPS', 'Rata-rata Skor', 'Rata-rata Hadir (%)', 'Tugas Tertunggak', 'Status Risiko', 'Catatan Terakhir'];
        $rows = [];

        foreach ($advisees as $item) {
            $latestNote = $item['notes']->first();
            $cohortLabel = $item['cohort_year']
                ? (string) $item['cohort_year']
                : (preg_match('/^(2[0-9])/', (string) ($item['identifier'] ?? ''), $m) ? (string) (2000 + (int) $m[1]) : '-');
            $rows[] = [
                $item['identifier'],
                $item['name'],
                $item['prodi'],
                $cohortLabel,
                (string) $item['semester'],
                $item['advisor_name'] ?? '-',
                (string) $item['total_sks'],
                number_format((float) $item['estimated_ips'], 2),
                number_format((float) $item['avg_score'], 1),
                (string) $item['avg_attendance'],
                (string) $item['missing_assignments_count'],
                strtoupper((string) $item['risk_status']),
                $latestNote ? "{$latestNote->topic}: {$latestNote->note}" : '-',
            ];
        }

        AuditLogger::log(
            'ADVISING_EXPORTED',
            "{$user->name} mengekspor rekap pemantauan perwalian format ".strtoupper($format)." ({$advisees->count()} mahasiswa).",
            $user,
            'AdvisingNote',
            null,
            ['count' => $advisees->count(), 'format' => $format],
            $request
        );

        $stamp = now()->format('Ymd-His');
        if ($format === 'xlsx') {
            $xlsxBinary = SimpleXlsxWriter::build('Perwalian PA', array_merge([$headersRow], $rows));

            return response($xlsxBinary, 200, [
                'Content-Type' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                'Content-Disposition' => "attachment; filename=\"rekap-perwalian-{$stamp}.xlsx\"",
            ]);
        }

        $csv = CsvExportHelper::build($headersRow, $rows);

        return response($csv, 200, [
            'Content-Type' => 'text/csv; charset=UTF-8',
            'Content-Disposition' => "attachment; filename=\"rekap-perwalian-{$stamp}.csv\"",
        ]);
    }

    public function storeAdvisingNote(Request $request, User $student): RedirectResponse
    {
        abort_unless($student->role === 'mahasiswa', 422, 'Target bimbingan harus berupa akun mahasiswa.');

        $user = $request->user();
        if (! $this->isClassAdminActor($user)) {
            $isAdvisor = (int) $student->advisor_id === (int) $user->id;
            $isKaprodiOfStudent = $user->ledPrograms()
                ->get()
                ->map(fn ($p) => "{$p->degree} {$p->name}")
                ->contains($student->prodi);
            abort_unless($isAdvisor || $isKaprodiOfStudent, 403, 'Anda hanya berwenang mencatat perwalian mahasiswa bimbingan/prodi Anda.');
        }

        $validated = $request->validate([
            'topic' => ['required', 'string', 'max:180'],
            'note' => ['required', 'string'],
            'risk_level' => ['required', 'in:normal,pantau,prioritas'],
        ]);

        $created = AdvisingNote::query()->create([
            'advisor_id' => $user->id,
            'student_id' => $student->id,
            'topic' => $validated['topic'],
            'note' => $validated['note'],
            'risk_level' => $validated['risk_level'],
        ]);

        UserNotification::query()->create([
            'user_id' => $student->id,
            'title' => "Catatan Perwalian PA: {$validated['topic']}",
            'body' => Str::limit($validated['note'], 140),
            'category' => 'perwalian',
            'action_url' => '/dashboard',
        ]);

        AuditLogger::log(
            'ADVISING_NOTE_CREATED',
            "{$user->name} mencatat perwalian ({$validated['risk_level']}) untuk {$student->name}: {$validated['topic']}.",
            $user,
            'AdvisingNote',
            $created->id,
            ['student_id' => $student->id, 'risk_level' => $validated['risk_level']],
            $request
        );

        return back()->with('success', "Catatan perwalian untuk {$student->name} disimpan.");
    }

    public function destroyAdvisingNote(Request $request, AdvisingNote $advisingNote): RedirectResponse
    {
        $user = $request->user();
        $student = $advisingNote->student;

        if (! $this->isClassAdminActor($user)) {
            $isAuthor = (int) $advisingNote->advisor_id === (int) $user->id;
            $isKaprodiOfStudent = $student && $user->ledPrograms()
                ->get()
                ->map(fn ($p) => "{$p->degree} {$p->name}")
                ->contains($student->prodi);
            abort_unless($isAuthor || $isKaprodiOfStudent, 403, 'Anda hanya dapat menghapus catatan perwalian yang Anda buat.');
        }

        $topic = $advisingNote->topic;
        $studentName = $student?->name ?? 'Mahasiswa';
        $noteId = $advisingNote->id;
        $advisingNote->delete();

        AuditLogger::log(
            'ADVISING_NOTE_DELETED',
            "{$user->name} menghapus catatan perwalian \"{$topic}\" milik {$studentName}.",
            $user,
            'AdvisingNote',
            $noteId,
            ['student_id' => $student?->id],
            $request
        );

        return back()->with('success', 'Catatan perwalian berhasil dihapus.');
    }

    /**
     * Issue deduplicated low-attendance alerts when a student drops below the period's minimum threshold (FR-PRS-06).
     */
    private function notifyLowAttendanceStudents(CourseClass $courseClass): void
    {
        $courseClass->loadMissing(['period:id,min_attendance_percent', 'course:id,name']);
        $threshold = (int) ($courseClass->period?->min_attendance_percent ?? 75);
        $cutoff = now()->subHours(24);

        $lowGrades = Grade::query()
            ->where('class_id', $courseClass->id)
            ->where('presensi_score', '<', $threshold)
            ->get(['student_id', 'presensi_score']);

        if ($lowGrades->isEmpty()) {
            return;
        }

        $title = "Peringatan Presensi (< {$threshold}%): {$courseClass->code}";
        $alreadyNotified = UserNotification::query()
            ->whereIn('user_id', $lowGrades->pluck('student_id'))
            ->where('title', $title)
            ->where('created_at', '>=', $cutoff)
            ->pluck('user_id')
            ->all();

        foreach ($lowGrades as $row) {
            if (in_array($row->student_id, $alreadyNotified, true)) {
                continue;
            }
            $pct = (int) round((float) $row->presensi_score);
            UserNotification::query()->create([
                'user_id' => $row->student_id,
                'title' => $title,
                'body' => "Kehadiran Anda pada {$courseClass->course?->name} ({$courseClass->code}) saat ini {$pct}%, di bawah ambang minimal {$threshold}% untuk kelayakan UAS.",
                'category' => 'presensi',
                'action_url' => '/attendance',
            ]);
        }
    }
}
