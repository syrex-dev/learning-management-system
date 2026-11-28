<?php

namespace App\Http\Controllers;

use App\Models\AcademicEvent;
use App\Models\AdvisingNote;
use App\Models\Assignment;
use App\Models\AttendanceRecord;
use App\Models\AttendanceSession;
use App\Models\CourseClass;
use App\Models\CourseSession;
use App\Models\Enrollment;
use App\Models\Grade;
use App\Models\GradeScale;
use App\Models\Quiz;
use App\Models\User;
use App\Models\UserNotification;
use App\Services\AuditLogger;
use App\Services\GradeCalculator;
use App\Services\SimpleXlsxWriter;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response as HttpResponse;
use Illuminate\Support\Str;
use Inertia\Inertia;
use Inertia\Response;

class GradeAndAttendanceController extends Controller
{
    public function attendanceIndex(Request $request): Response
    {
        $user = $request->user();

        if ($user->role === 'mahasiswa') {
            $enrollments = $user->enrollments()
                ->with('courseClass.course')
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

            $sessions = $attSessions->map(function (AttendanceSession $att) use ($recordsByAtt) {
                $rec = $recordsByAtt->get($att->id);

                return [
                    'id' => $att->id,
                    'class_id' => $att->class_id,
                    'class_code' => $att->courseClass->code,
                    'course_name' => $att->courseClass->course->name,
                    'dosen_name' => $att->courseClass->dosen?->name ?? '-',
                    'session_number' => $att->session->session_number,
                    'session_title' => $att->session->title,
                    'is_open' => $att->is_open,
                    'token_hint' => $att->is_open ? $att->token_code : null,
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
                    if ($st === 'hadir') {
                        $hadir++;
                    } elseif ($st === 'izin') {
                        $izin++;
                    } elseif ($st === 'sakit') {
                        $sakit++;
                    } elseif (! $att->is_open) {
                        $alpa++;
                    }
                }

                $pct = $total > 0 ? (int) round((($hadir + $izin + $sakit) / $total) * 100) : 100;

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
                    'eligible_uas' => $pct >= 75,
                ];
            })->values();

            $openPendingCount = $sessions->filter(fn ($s) => $s['is_open'] && ! $s['my_status'])->count();
            $avgPercentage = $attendanceSummary->count() > 0 ? (int) round($attendanceSummary->avg('percentage')) : 100;
            $eligibleCount = $attendanceSummary->where('eligible_uas', true)->count();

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
                ],
                'classes' => [],
            ]);
        }

        $classQuery = CourseClass::query()
            ->with([
                'course',
                'sessions:id,class_id,session_number,title',
                'enrollments' => fn ($q) => $q->where('status', 'aktif')->with('student:id,name,identifier'),
            ])
            ->where('is_active', true);

        if (in_array($user->role, ['dosen', 'dosen_pa'], true)) {
            $classQuery->where('dosen_id', $user->id);
        }

        $classes = $classQuery->get();

        $sessions = AttendanceSession::query()
            ->with(['courseClass.course', 'session:id,session_number,title', 'records.student:id,name,identifier'])
            ->whereIn('class_id', $classes->pluck('id'))
            ->latest('opened_at')
            ->get()
            ->map(function (AttendanceSession $att) {
                $enrolled = Enrollment::query()
                    ->with('student:id,name,identifier')
                    ->where('class_id', $att->class_id)
                    ->where('status', 'aktif')
                    ->get();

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

                return array_merge($att->toArray(), [
                    'roster' => $roster,
                    'counts' => $counts,
                ]);
            });

        $classSummary = $classes->map(function (CourseClass $cls) use ($sessions) {
            $clsSessions = $sessions->where('class_id', $cls->id);
            $gradesAvg = Grade::query()->where('class_id', $cls->id)->avg('presensi_score');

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
        ]);
    }

    public function updateAttendanceRecords(Request $request, AttendanceSession $attendanceSession): RedirectResponse
    {
        $validated = $request->validate([
            'records' => ['required', 'array'],
            'records.*.student_id' => ['required', 'integer', 'exists:users,id'],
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

        GradeCalculator::recalculateClass($attendanceSession->courseClass);

        return back()->with('success', 'Daftar hadir mahasiswa diperbarui dan persentase presensi dihitung ulang.');
    }

    public function exportAttendance(Request $request, CourseClass $courseClass): HttpResponse
    {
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

        foreach ($enrollments as $enr) {
            $line = [$enr->student->identifier, $enr->student->name];
            $hadirCount = 0;

            foreach ($attSessions as $as) {
                $rec = AttendanceRecord::query()
                    ->where('attendance_session_id', $as->id)
                    ->where('student_id', $enr->student_id)
                    ->first();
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
            $stream = fopen('php://temp', 'r+');
            fwrite($stream, "\xEF\xBB\xBF");
            foreach ($rows as $r) {
                fputcsv($stream, $r);
            }
            rewind($stream);
            $csv = stream_get_contents($stream) ?: '';
            fclose($stream);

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
        $classQuery = CourseClass::query()->with(['course', 'dosen:id,name'])->where('is_active', true);

        if ($user->role === 'mahasiswa') {
            $classQuery->whereIn('id', $user->enrollments()->where('status', 'aktif')->pluck('class_id'));
        } elseif (in_array($user->role, ['dosen', 'dosen_pa'], true)) {
            $classQuery->where('dosen_id', $user->id);
        }

        $classes = $classQuery->get();
        $classIds = $classes->pluck('id');

        $assignments = Assignment::query()
            ->with('courseClass.course')
            ->whereIn('class_id', $classIds)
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
                'title' => "Pertemuan {$s->session_number}: {$s->title}",
                'class_code' => $s->courseClass->code,
                'course_name' => $s->courseClass->course->name,
                'date_at' => $s->session_date?->toDateString(),
                'url' => "/classes/{$s->class_id}",
            ]);

        $academicEvents = AcademicEvent::query()
            ->with('period:id,code,name')
            ->where('is_published', true)
            ->orderBy('start_date')
            ->get()
            ->map(fn (AcademicEvent $ev) => [
                'id' => $ev->id,
                'kind' => 'akademik',
                'category' => $ev->category,
                'category_label' => AcademicEvent::categoryLabel($ev->category),
                'title' => $ev->title,
                'class_code' => $ev->period?->code ? "KAL · {$ev->period->code}" : 'KALENDER',
                'course_name' => collect([$ev->location, $ev->description])->filter()->implode(' — ') ?: 'Agenda Kalender Akademik Kampus',
                'date_at' => $ev->start_date->toDateString(),
                'end_date' => ($ev->end_date ?? $ev->start_date)->toDateString(),
                'is_holiday' => $ev->is_holiday,
                'url' => $user->hasPermission('academic.manage') ? '/admin/academic?tab=kalender' : '/calendar',
            ]);

        $events = collect()
            ->concat($academicEvents->all())
            ->concat($assignments->all())
            ->concat($quizzes->all())
            ->concat($upcomingSessions->all())
            ->sortBy('date_at')
            ->values();

        return Inertia::render('Calendar/Index', [
            'classes' => $classes,
            'events' => $events,
            'canManageCalendar' => $user->hasPermission('academic.manage'),
        ]);
    }

    public function exportCalendarIcs(Request $request): HttpResponse
    {
        $user = $request->user();
        $classQuery = CourseClass::query()->with('course')->where('is_active', true);

        if ($user->role === 'mahasiswa') {
            $classQuery->whereIn('id', $user->enrollments()->where('status', 'aktif')->pluck('class_id'));
        } elseif (in_array($user->role, ['dosen', 'dosen_pa'], true)) {
            $classQuery->where('dosen_id', $user->id);
        }

        $classIds = $classQuery->pluck('id');
        $lines = [
            'BEGIN:VCALENDAR',
            'VERSION:2.0',
            'PRODID:-//Politeknik Mardira Indonesia//LMS Poltekmi//ID',
            'CALSCALE:GREGORIAN',
            'X-WR-CALNAME:LMS Politeknik Mardira Indonesia',
        ];

        $escapeIcs = static fn (string $txt): string => str_replace(["\r\n", "\n", ',', ';'], ['\n', '\n', '\,', '\;'], $txt);

        Assignment::query()->with('courseClass')->whereIn('class_id', $classIds)->get()->each(function (Assignment $a) use (&$lines, $escapeIcs) {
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

        Quiz::query()->with('courseClass')->whereIn('class_id', $classIds)->whereNotNull('closes_at')->get()->each(function (Quiz $q) use (&$lines, $escapeIcs) {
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

        AcademicEvent::query()->with('period')->where('is_published', true)->orderBy('start_date')->get()->each(function (AcademicEvent $ev) use (&$lines, $escapeIcs) {
            $startDay = $ev->start_date->format('Ymd');
            $endExclusive = ($ev->end_date ?? $ev->start_date)->copy()->addDay()->format('Ymd');
            $lines[] = 'BEGIN:VEVENT';
            $lines[] = "UID:acad-{$ev->id}@lms.poltekmi.ac.id";
            $lines[] = 'DTSTAMP:'.now()->utc()->format('Ymd\THis\Z');
            $lines[] = "DTSTART;VALUE=DATE:{$startDay}";
            $lines[] = "DTEND;VALUE=DATE:{$endExclusive}";
            $lines[] = 'SUMMARY:'.$escapeIcs('[Kalender Akademik] '.$ev->title);
            $lines[] = 'CATEGORIES:'.$escapeIcs(AcademicEvent::categoryLabel($ev->category));
            if ($ev->location) {
                $lines[] = 'LOCATION:'.$escapeIcs($ev->location);
            }
            if ($ev->description) {
                $lines[] = 'DESCRIPTION:'.$escapeIcs($ev->description);
            }
            $lines[] = 'END:VEVENT';
        });

        $lines[] = 'END:VCALENDAR';

        return response(implode("\r\n", $lines)."\r\n", 200, [
            'Content-Type' => 'text/calendar; charset=UTF-8',
            'Content-Disposition' => 'attachment; filename="kalender_lms_poltekmi.ics"',
        ]);
    }

    public function openAttendanceSession(Request $request, CourseClass $courseClass): RedirectResponse
    {
        $validated = $request->validate([
            'course_session_id' => ['required', 'integer', 'exists:course_sessions,id'],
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

    public function closeAttendanceSession(AttendanceSession $attendanceSession): RedirectResponse
    {
        $attendanceSession->update(['is_open' => false, 'closes_at' => now()]);
        GradeCalculator::recalculateClass($attendanceSession->courseClass);

        return back()->with('success', 'Sesi presensi ditutup dan persentase kehadiran diperbarui.');
    }

    public function checkIn(Request $request, AttendanceSession $attendanceSession): RedirectResponse
    {
        if (! $attendanceSession->is_open) {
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
        if (! $attendanceSession->is_open) {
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

        if ($user->role === 'mahasiswa') {
            $grades = Grade::query()
                ->with(['courseClass.course', 'courseClass.dosen:id,name', 'courseClass.rps:id,class_id,weights'])
                ->where('student_id', $user->id)
                ->get();

            $scaleMap = $scales->keyBy('letter');
            $totalSks = 0;
            $weightedPoints = 0.0;
            $publishedCount = 0;

            foreach ($grades as $g) {
                $sks = (int) ($g->courseClass?->course?->sks ?? 0);
                $gp = (float) ($scaleMap->get($g->letter_grade)?->grade_point ?? 0);
                $totalSks += $sks;
                $weightedPoints += $gp * $sks;
                if ($g->is_published) {
                    $publishedCount++;
                }
            }

            $ips = $totalSks > 0 ? round($weightedPoints / $totalSks, 2) : 0.00;
            $obeSummary = [
                'avg_presensi' => $grades->count() > 0 ? round((float) $grades->avg('presensi_score'), 1) : 0,
                'avg_tugas' => $grades->count() > 0 ? round((float) $grades->avg('tugas_score'), 1) : 0,
                'avg_kuis' => $grades->count() > 0 ? round((float) $grades->avg('kuis_score'), 1) : 0,
                'avg_uts' => $grades->count() > 0 ? round((float) $grades->avg('uts_score'), 1) : 0,
                'avg_uas' => $grades->count() > 0 ? round((float) $grades->avg('uas_score'), 1) : 0,
            ];

            return Inertia::render('Grades/Index', [
                'role' => $user->role,
                'studentGrades' => $grades,
                'ipsSummary' => [
                    'ips' => $ips,
                    'total_sks' => $totalSks,
                    'published_count' => $publishedCount,
                    'total_courses' => $grades->count(),
                ],
                'obeSummary' => $obeSummary,
                'classStats' => null,
                'classes' => [],
                'selectedClass' => null,
                'classGrades' => [],
                'scales' => $scales,
                'canUpdateGrades' => false,
                'canExportGrades' => false,
            ]);
        }

        $classQuery = CourseClass::query()
            ->with(['course', 'rps', 'dosen:id,name'])
            ->where('is_active', true);

        if (in_array($user->role, ['dosen', 'dosen_pa'], true)) {
            $classQuery->where('dosen_id', $user->id);
        }

        $classes = $classQuery->get();
        $selectedClassId = (int) ($request->query('class_id') ?: ($classes->first()?->id ?? 0));
        $selectedClass = $classes->firstWhere('id', $selectedClassId) ?? $classes->first();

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
        ] : null;

        return Inertia::render('Grades/Index', [
            'role' => $user->role,
            'studentGrades' => [],
            'ipsSummary' => null,
            'obeSummary' => null,
            'classStats' => $classStats,
            'classes' => $classes,
            'selectedClass' => $selectedClass,
            'classGrades' => $classGrades,
            'scales' => $scales,
            'canUpdateGrades' => $user->hasPermission('grades.update'),
            'canExportGrades' => $user->hasPermission('grades.export'),
        ]);
    }

    public function updateClassGrades(Request $request, CourseClass $courseClass): RedirectResponse
    {
        $validated = $request->validate([
            'rows' => ['required', 'array'],
            'rows.*.id' => ['required', 'integer', 'exists:grades,id'],
            'rows.*.uts_score' => ['required', 'numeric', 'min:0', 'max:100'],
            'rows.*.uas_score' => ['required', 'numeric', 'min:0', 'max:100'],
            'publish' => ['boolean'],
        ]);

        $publish = (bool) ($validated['publish'] ?? false);

        foreach ($validated['rows'] as $row) {
            $grade = Grade::query()->where('id', $row['id'])->where('class_id', $courseClass->id)->first();
            if ($grade) {
                $grade->update([
                    'uts_score' => $row['uts_score'],
                    'uas_score' => $row['uas_score'],
                    'is_published' => $publish ? true : $grade->is_published,
                    'published_at' => $publish ? ($grade->published_at ?? now()) : $grade->published_at,
                ]);
            }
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

        return back()->with('success', $publish ? 'Buku Nilai berhasil dihitung ulang dan dipublikasikan.' : 'Perubahan nilai UTS/UAS tersimpan.');
    }

    public function exportGrades(Request $request, CourseClass $courseClass): HttpResponse
    {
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
            $stream = fopen('php://temp', 'r+');
            fwrite($stream, "\xEF\xBB\xBF");
            foreach ($rows as $row) {
                fputcsv($stream, $row);
            }
            rewind($stream);
            $csv = stream_get_contents($stream) ?: '';
            fclose($stream);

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

    public function advisingIndex(Request $request): Response
    {
        $user = $request->user();
        $advisees = User::query()
            ->where('role', 'mahasiswa')
            ->when($user->role === 'dosen_pa', fn ($q) => $q->where('advisor_id', $user->id))
            ->get()
            ->map(function (User $student) {
                $grades = Grade::query()
                    ->with(['courseClass.course:id,code,name,sks'])
                    ->where('student_id', $student->id)
                    ->get();
                $notes = AdvisingNote::query()
                    ->with('advisor:id,name')
                    ->where('student_id', $student->id)
                    ->latest()
                    ->get();

                $courseGrades = $grades->map(fn (Grade $g) => [
                    'id' => $g->id,
                    'class_id' => $g->class_id,
                    'class_code' => $g->courseClass?->code ?? '-',
                    'course_name' => $g->courseClass?->course?->name ?? '-',
                    'sks' => $g->courseClass?->course?->sks ?? 0,
                    'presensi_score' => (float) $g->presensi_score,
                    'final_score' => (float) $g->final_score,
                    'letter_grade' => $g->letter_grade,
                    'is_published' => (bool) $g->is_published,
                ])->values();

                return [
                    'id' => $student->id,
                    'identifier' => $student->identifier,
                    'name' => $student->name,
                    'prodi' => $student->prodi,
                    'semester' => $student->semester,
                    'avg_score' => $grades->count() > 0 ? round((float) $grades->avg('final_score'), 1) : 0,
                    'avg_attendance' => $grades->count() > 0 ? round((float) $grades->avg('presensi_score'), 0) : 100,
                    'course_grades' => $courseGrades,
                    'notes' => $notes,
                ];
            });

        return Inertia::render('Advising/Index', [
            'advisees' => $advisees,
        ]);
    }

    public function storeAdvisingNote(Request $request, User $student): RedirectResponse
    {
        $validated = $request->validate([
            'topic' => ['required', 'string', 'max:180'],
            'note' => ['required', 'string'],
            'risk_level' => ['required', 'in:normal,pantau,prioritas'],
        ]);

        AdvisingNote::query()->create([
            'advisor_id' => $request->user()->id,
            'student_id' => $student->id,
            'topic' => $validated['topic'],
            'note' => $validated['note'],
            'risk_level' => $validated['risk_level'],
        ]);

        return back()->with('success', "Catatan perwalian untuk {$student->name} disimpan.");
    }
}
