<?php

namespace App\Http\Controllers;

use App\Models\AcademicPeriod;
use App\Models\AdvisingNote;
use App\Models\Announcement;
use App\Models\Assignment;
use App\Models\AssignmentOverride;
use App\Models\AttendanceRecord;
use App\Models\AttendanceSession;
use App\Models\AuditLog;
use App\Models\CourseClass;
use App\Models\Enrollment;
use App\Models\Grade;
use App\Models\PasswordResetRequest;
use App\Models\Permission;
use App\Models\Program;
use App\Models\QuarantinedFile;
use App\Models\Quiz;
use App\Models\QuizAttempt;
use App\Models\Role;
use App\Models\Rps;
use App\Models\SessionProgress;
use App\Models\Submission;
use App\Models\UsabilitySurvey;
use App\Models\User;
use App\Models\UserNotification;
use App\Services\RbacService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class DashboardController extends Controller
{
    public function index(Request $request): Response
    {
        $user = $request->user();
        $role = $user->role;

        $isStudent = $this->isStudentScoped($user);

        $userProgramIds = collect();
        if (! $this->isClassAdminActor($user)) {
            if ($isStudent) {
                if ($user->prodi) {
                    $matchedProdiId = Program::query()->where('name', $user->prodi)->value('id');
                    if ($matchedProdiId) {
                        $userProgramIds->push($matchedProdiId);
                    }
                }
                $enrolledProgIds = CourseClass::query()
                    ->whereIn('classes.id', $user->enrollments()->where('status', 'aktif')->pluck('class_id'))
                    ->join('courses', 'courses.id', '=', 'classes.course_id')
                    ->pluck('courses.program_id');
                $userProgramIds = $userProgramIds->merge($enrolledProgIds)->filter()->unique()->values();
            } else {
                $ledIds = $user->ledPrograms()->pluck('id');
                $taughtProgIds = CourseClass::query()
                    ->where('dosen_id', $user->id)
                    ->join('courses', 'courses.id', '=', 'classes.course_id')
                    ->pluck('courses.program_id');
                $userProgramIds = $userProgramIds->merge($ledIds)->merge($taughtProgIds)->filter()->unique()->values();
            }
        }

        $announcements = Announcement::query()
            ->with(['author:id,name,role', 'courseClass:id,code,course_id', 'courseClass.course:id,name', 'program:id,code,name'])
            ->when($isStudent, fn ($q) => $q->where(fn ($sq) => $sq->whereNull('published_at')->orWhere('published_at', '<=', now())))
            ->where(function ($q) use ($user, $isStudent, $userProgramIds) {
                $q->where(function ($campusQ) use ($user, $userProgramIds) {
                    $campusQ->whereNull('class_id');
                    if (! $this->isClassAdminActor($user)) {
                        $campusQ->where(function ($progQ) use ($user, $userProgramIds) {
                            $progQ->whereNull('program_id')
                                ->orWhere('author_id', $user->id);
                            if ($userProgramIds->isNotEmpty()) {
                                $progQ->orWhereIn('program_id', $userProgramIds);
                            }
                        });
                    }
                });
                if ($isStudent) {
                    $classIds = $user->enrollments()->where('status', 'aktif')->pluck('class_id');
                    $q->orWhereIn('class_id', $classIds);
                } elseif (! $this->isClassAdminActor($user) && ! $user->hasPermission('rps.approve')) {
                    $classIds = $user->taughtClasses()->pluck('id');
                    $q->orWhereIn('class_id', $classIds);
                } else {
                    $q->orWhereNotNull('class_id');
                }
            })
            ->latest()
            ->limit(8)
            ->get();

        $effectiveView = match (true) {
            $role === 'mahasiswa' => 'mahasiswa',
            $role === 'dosen' => 'dosen',
            $role === 'kaprodi' => 'kaprodi',
            $role === 'dosen_pa' => 'dosen_pa',
            $role === 'admin_akademik' => 'admin_akademik',
            $role === 'admin_sistem' => 'admin_sistem',
            $user->hasPermission('rbac.view') => 'admin_sistem',
            $user->hasPermission('academic.manage') => 'admin_akademik',
            $user->hasPermission('rps.approve') => 'kaprodi',
            $user->hasPermission('advising.view') => 'dosen_pa',
            $user->hasPermission('classes.update') => 'dosen',
            $isStudent && $user->hasPermission('classes.view') => 'mahasiswa',
            default => 'custom',
        };

        $payload = [
            'role' => $effectiveView,
            'announcements' => $announcements,
            'programs' => $user->hasPermission('announcements.create')
                ? Program::query()->where('is_active', true)->orderBy('name')->get(['id', 'code', 'name', 'degree'])
                : [],
            'stats' => [],
            'classes' => [],
            'deadlines' => [],
            'openAttendance' => [],
            'gradingQueue' => [],
            'essayQueue' => [],
            'rpsQueue' => [],
            'advisees' => [],
            'auditLogs' => [],
            'passwordResetQueue' => [],
            'activePeriods' => [],
            'quarantinePendingCount' => 0,
            'pdpSummary' => null,
        ];

        if ($effectiveView === 'mahasiswa') {
            $enrolledClassIds = $user->enrollments()->where('status', 'aktif')->pluck('class_id');
            $classCollection = CourseClass::query()
                ->with(['course.program', 'dosen:id,name', 'rps:id,class_id,status'])
                ->withCount('sessions')
                ->whereIn('id', $enrolledClassIds)
                ->where('is_active', true)
                ->get();

            $progressByClass = SessionProgress::query()
                ->join('course_sessions', 'course_sessions.id', '=', 'session_progress.course_session_id')
                ->where('session_progress.student_id', $user->id)
                ->whereIn('course_sessions.class_id', $classCollection->pluck('id'))
                ->selectRaw('course_sessions.class_id as class_id, COUNT(*) as cnt')
                ->groupBy('course_sessions.class_id')
                ->pluck('cnt', 'class_id');

            $classes = $classCollection->map(function (CourseClass $cls) use ($progressByClass) {
                $doneCount = (int) ($progressByClass[$cls->id] ?? 0);
                $total = max(1, $cls->sessions_count ?: 16);

                return [
                    'id' => $cls->id,
                    'code' => $cls->code,
                    'course_name' => $cls->course->name,
                    'course_code' => $cls->course->code,
                    'sks' => $cls->course->sks,
                    'dosen_name' => $cls->dosen->name,
                    'schedule' => "{$cls->schedule_day}, {$cls->schedule_time}",
                    'room' => $cls->room,
                    'completed_sessions' => $doneCount,
                    'total_sessions' => $total,
                    'progress_percent' => (int) round(($doneCount / $total) * 100),
                ];
            });

            $assignmentRows = Assignment::query()
                ->with(['courseClass:id,code,course_id', 'courseClass.course:id,name'])
                ->whereIn('class_id', $enrolledClassIds)
                ->where('is_published', true)
                ->orderBy('due_at')
                ->get();

            $submissionsByAsg = $assignmentRows->isNotEmpty()
                ? Submission::query()
                    ->where('student_id', $user->id)
                    ->whereIn('assignment_id', $assignmentRows->pluck('id'))
                    ->get()
                    ->keyBy('assignment_id')
                : collect();

            $overridesByAsg = $assignmentRows->isNotEmpty()
                ? AssignmentOverride::query()
                    ->where('student_id', $user->id)
                    ->whereIn('assignment_id', $assignmentRows->pluck('id'))
                    ->get()
                    ->keyBy('assignment_id')
                : collect();

            $assignments = $assignmentRows->map(function (Assignment $asg) use ($submissionsByAsg, $overridesByAsg) {
                $sub = $submissionsByAsg->get($asg->id);
                $effectiveDue = $overridesByAsg->get($asg->id)?->due_at ?? $asg->due_at;

                return [
                    'type' => 'tugas',
                    'id' => $asg->id,
                    'class_id' => $asg->class_id,
                    'class_code' => $asg->courseClass->code,
                    'course_name' => $asg->courseClass->course->name,
                    'title' => $asg->title,
                    'due_at' => $effectiveDue->toIso8601String(),
                    'status' => $sub?->status ?? ($effectiveDue->isPast() ? 'terlewat' : 'belum_kumpul'),
                    'score' => $sub?->score,
                    'url' => "/classes/{$asg->class_id}/assignments/{$asg->id}",
                ];
            });

            $quizRows = Quiz::query()
                ->with(['courseClass:id,code,course_id', 'courseClass.course:id,name'])
                ->whereIn('class_id', $enrolledClassIds)
                ->where('is_published', true)
                ->get();

            $attemptsByQuiz = $quizRows->isNotEmpty()
                ? QuizAttempt::query()
                    ->where('student_id', $user->id)
                    ->whereIn('quiz_id', $quizRows->pluck('id'))
                    ->orderByDesc('attempt_number')
                    ->get()
                    ->unique('quiz_id')
                    ->keyBy('quiz_id')
                : collect();

            $quizzes = $quizRows->map(function (Quiz $quiz) use ($attemptsByQuiz) {
                $attempt = $attemptsByQuiz->get($quiz->id);

                return [
                    'type' => 'kuis',
                    'id' => $quiz->id,
                    'class_id' => $quiz->class_id,
                    'class_code' => $quiz->courseClass->code,
                    'course_name' => $quiz->courseClass->course->name,
                    'title' => $quiz->title,
                    'due_at' => ($quiz->closes_at ?? now()->addDays(3))->toIso8601String(),
                    'status' => $attempt?->status ?? 'siap_dikerjakan',
                    'score' => $attempt?->submitted_at ? $attempt->total_score : null,
                    'url' => "/classes/{$quiz->class_id}/quizzes/{$quiz->id}",
                ];
            });

            $attendanceRows = AttendanceSession::query()
                ->with(['courseClass:id,code,course_id', 'courseClass.course:id,name', 'session:id,session_number,title'])
                ->whereIn('class_id', $enrolledClassIds)
                ->where('is_open', true)
                ->where(function ($q) {
                    $q->whereNull('closes_at')->orWhere('closes_at', '>', now());
                })
                ->get();

            $recordsByAtt = $attendanceRows->isNotEmpty()
                ? AttendanceRecord::query()
                    ->where('student_id', $user->id)
                    ->whereIn('attendance_session_id', $attendanceRows->pluck('id'))
                    ->get()
                    ->keyBy('attendance_session_id')
                : collect();

            $exposeDemoToken = app()->environment(['local', 'testing']) && (bool) config('app.demo_mode', false);
            $openAttendance = $attendanceRows->map(function (AttendanceSession $att) use ($recordsByAtt, $exposeDemoToken) {
                $rec = $recordsByAtt->get($att->id);

                return [
                    'id' => $att->id,
                    'class_id' => $att->class_id,
                    'class_code' => $att->courseClass->code,
                    'course_name' => $att->courseClass->course->name,
                    'session_number' => $att->session->session_number,
                    'session_title' => $att->session->title,
                    'token_hint' => $exposeDemoToken ? $att->token_code : null,
                    'checked_in' => $rec !== null,
                    'status' => $rec?->status,
                ];
            });

            $deadlines = collect()
                ->concat($assignments->all())
                ->concat($quizzes->all())
                ->sortBy('due_at')
                ->values();

            $avgProgress = $classes->count() > 0 ? (int) round($classes->avg('progress_percent')) : 0;
            $pendingItems = $deadlines->filter(fn ($i) => in_array($i['status'], ['belum_kumpul', 'siap_dikerjakan', 'sedang_mengerjakan'], true))->count();
            $avgGrade = Grade::query()->where('student_id', $user->id)->where('is_published', true)->avg('final_score');

            $payload['classes'] = $classes->values();
            $payload['deadlines'] = $deadlines;
            $payload['openAttendance'] = $openAttendance->values();
            $payload['stats'] = [
                ['label' => 'Kelas Aktif Semester Ini', 'value' => $classes->count(), 'sub' => 'Terhubung 1 kanal terpadu', 'tone' => 'default'],
                ['label' => 'Rata-rata Progres Sesi', 'value' => "{$avgProgress}%", 'sub' => 'Dari total 16 pertemuan RPS', 'tone' => 'info'],
                ['label' => 'Tugas & Kuis Menunggu', 'value' => $pendingItems, 'sub' => 'Perlu diselesaikan sebelum tenggat', 'tone' => $pendingItems > 0 ? 'warning' : 'success'],
                ['label' => 'Nilai Terbit (Rata-rata)', 'value' => $avgGrade ? number_format((float) $avgGrade, 1) : 'Belum Terbit', 'sub' => 'Sesuai bobot RPS disetujui', 'tone' => 'success'],
            ];
        } elseif ($effectiveView === 'dosen') {
            $classes = CourseClass::query()
                ->with(['course', 'rps:id,class_id,status'])
                ->withCount(['enrollments' => fn ($q) => $q->where('status', 'aktif')])
                ->where('dosen_id', $user->id)
                ->where('is_active', true)
                ->get()
                ->map(fn (CourseClass $cls) => [
                    'id' => $cls->id,
                    'code' => $cls->code,
                    'course_name' => $cls->course->name,
                    'course_code' => $cls->course->code,
                    'sks' => $cls->course->sks,
                    'student_count' => $cls->enrollments_count,
                    'schedule' => "{$cls->schedule_day}, {$cls->schedule_time}",
                    'room' => $cls->room,
                    'rps_status' => $cls->rps?->status ?? 'draf',
                ]);

            $classIds = $classes->pluck('id');
            $gradingQueue = Submission::query()
                ->with(['student:id,name,identifier', 'assignment:id,class_id,title', 'assignment.courseClass:id,code'])
                ->whereHas('assignment', fn ($q) => $q->whereIn('class_id', $classIds))
                ->whereNull('graded_at')
                ->latest('submitted_at')
                ->limit(8)
                ->get();

            $essayQueue = QuizAttempt::query()
                ->with(['student:id,name,identifier', 'quiz:id,class_id,title', 'quiz.courseClass:id,code'])
                ->whereHas('quiz', fn ($q) => $q->whereIn('class_id', $classIds))
                ->where('status', 'perlu_koreksi_esai')
                ->get();

            $approvedRpsCount = $classes->where('rps_status', 'disetujui')->count();

            $dosenOpenAttendance = AttendanceSession::query()
                ->with(['courseClass:id,code,course_id', 'courseClass.course:id,name', 'session:id,session_number,title'])
                ->withCount('records')
                ->whereIn('class_id', $classIds)
                ->where('is_open', true)
                ->where(function ($q) {
                    $q->whereNull('closes_at')->orWhere('closes_at', '>', now());
                })
                ->get()
                ->map(fn (AttendanceSession $att) => [
                    'id' => $att->id,
                    'class_id' => $att->class_id,
                    'class_code' => $att->courseClass->code,
                    'course_name' => $att->courseClass->course->name,
                    'session_number' => $att->session->session_number,
                    'session_title' => $att->session->title,
                    'token_code' => $att->token_code,
                    'records_count' => $att->records_count,
                ]);

            $payload['classes'] = $classes->values();
            $payload['openAttendance'] = $dosenOpenAttendance->values();
            $payload['gradingQueue'] = $gradingQueue;
            $payload['essayQueue'] = $essayQueue;
            $payload['stats'] = [
                ['label' => 'Kelas Diampu', 'value' => $classes->count(), 'sub' => 'Periode aktif berjalan', 'tone' => 'default'],
                ['label' => 'Antrean Nilai Tugas', 'value' => $gradingQueue->count(), 'sub' => 'Siap dinilai dengan rubrik', 'tone' => $gradingQueue->count() > 0 ? 'warning' : 'success'],
                ['label' => 'Esai Kuis Menunggu', 'value' => $essayQueue->count(), 'sub' => 'Perlu koreksi manual dosen', 'tone' => $essayQueue->count() > 0 ? 'info' : 'default'],
                ['label' => 'RPS Disetujui Kaprodi', 'value' => "{$approvedRpsCount}/{$classes->count()}", 'sub' => '16 pertemuan & bobot 100%', 'tone' => 'success'],
            ];
        } elseif ($effectiveView === 'kaprodi') {
            $ledProgramIds = $user->ledPrograms()->pluck('id');
            $rpsQueue = $ledProgramIds->isNotEmpty()
                ? Rps::query()
                    ->with(['courseClass.course', 'courseClass.dosen:id,name,identifier'])
                    ->whereHas('courseClass.course', fn ($cq) => $cq->whereIn('program_id', $ledProgramIds))
                    ->orderByRaw("CASE status WHEN 'diajukan' THEN 1 WHEN 'perlu_revisi' THEN 2 WHEN 'draf' THEN 3 ELSE 4 END")
                    ->get()
                : collect();

            $prodiClasses = CourseClass::query()
                ->with(['course', 'dosen:id,name', 'rps:id,class_id,status'])
                ->withCount(['enrollments' => fn ($q) => $q->where('status', 'aktif')])
                ->where('is_active', true)
                ->when(
                    $ledProgramIds->isNotEmpty(),
                    fn ($q) => $q->whereHas('course', fn ($cq) => $cq->whereIn('program_id', $ledProgramIds)),
                    fn ($q) => $q->where('dosen_id', $user->id)
                )
                ->orderBy('code')
                ->get()
                ->map(fn (CourseClass $cls) => [
                    'id' => $cls->id,
                    'code' => $cls->code,
                    'course_name' => $cls->course->name,
                    'sks' => $cls->course->sks,
                    'dosen_name' => $cls->dosen->name,
                    'student_count' => $cls->enrollments_count,
                    'schedule' => "{$cls->schedule_day}, {$cls->schedule_time}",
                    'room' => $cls->room,
                    'rps_status' => $cls->rps?->status ?? 'draf',
                ]);

            $pendingCount = $rpsQueue->where('status', 'diajukan')->count();
            $approvedCount = $rpsQueue->where('status', 'disetujui')->count();
            $totalProdiClasses = $prodiClasses->count();
            $totalProdiStudents = (int) $prodiClasses->sum('student_count');

            $payload['rpsQueue'] = $rpsQueue;
            $payload['classes'] = $prodiClasses->values();
            $payload['stats'] = [
                ['label' => 'RPS Menunggu Validasi', 'value' => $pendingCount, 'sub' => 'Antrean persetujuan Kaprodi', 'tone' => $pendingCount > 0 ? 'warning' : 'success'],
                ['label' => 'RPS Telah Disetujui', 'value' => "{$approvedCount}/{$totalProdiClasses}", 'sub' => 'Siap diakses mahasiswa', 'tone' => 'success'],
                ['label' => 'Total Kelas Prodi Aktif', 'value' => $totalProdiClasses, 'sub' => 'Semester berjalan', 'tone' => 'info'],
                ['label' => 'Mahasiswa Aktif Prodi', 'value' => $totalProdiStudents, 'sub' => 'Terdaftar di seluruh kelas', 'tone' => 'default'],
            ];
        } elseif ($effectiveView === 'dosen_pa') {
            $adviseeUsers = User::query()
                ->where('role', 'mahasiswa')
                ->where('advisor_id', $user->id)
                ->get();
            $adviseeIds = $adviseeUsers->pluck('id');
            $gradesByStudent = $adviseeIds->isNotEmpty()
                ? Grade::query()->whereIn('student_id', $adviseeIds)->get()->groupBy('student_id')
                : collect();
            $latestNotesByStudent = $adviseeIds->isNotEmpty()
                ? AdvisingNote::query()->whereIn('student_id', $adviseeIds)->latest()->get()->unique('student_id')->keyBy('student_id')
                : collect();

            $advisees = $adviseeUsers->map(function (User $student) use ($gradesByStudent, $latestNotesByStudent) {
                $grades = $gradesByStudent->get($student->id, collect());
                $avgScore = $grades->count() > 0 ? round((float) $grades->avg('final_score'), 1) : 0;
                $avgAtt = $grades->count() > 0 ? round((float) $grades->avg('presensi_score'), 0) : 100;
                $latestNote = $latestNotesByStudent->get($student->id);

                return [
                    'id' => $student->id,
                    'identifier' => $student->identifier,
                    'name' => $student->name,
                    'semester' => $student->semester,
                    'prodi' => $student->prodi,
                    'avg_score' => $avgScore,
                    'avg_attendance' => $avgAtt,
                    'risk_level' => $latestNote?->risk_level ?? ($avgAtt < 75 ? 'pantau' : 'normal'),
                    'latest_note' => $latestNote?->note,
                ];
            });

            $paClasses = CourseClass::query()
                ->with(['course', 'rps:id,class_id,status'])
                ->withCount(['enrollments' => fn ($q) => $q->where('status', 'aktif')])
                ->where('dosen_id', $user->id)
                ->where('is_active', true)
                ->get()
                ->map(fn (CourseClass $cls) => [
                    'id' => $cls->id,
                    'code' => $cls->code,
                    'course_name' => $cls->course->name,
                    'sks' => $cls->course->sks,
                    'student_count' => $cls->enrollments_count,
                    'schedule' => "{$cls->schedule_day}, {$cls->schedule_time}",
                    'room' => $cls->room,
                    'rps_status' => $cls->rps?->status ?? 'draf',
                ]);

            $watchCount = $advisees->whereIn('risk_level', ['pantau', 'prioritas'])->count();

            $payload['advisees'] = $advisees->values();
            $payload['classes'] = $paClasses->values();
            $payload['stats'] = [
                ['label' => 'Mahasiswa Bimbingan', 'value' => $advisees->count(), 'sub' => 'Mahasiswa perwalian aktif', 'tone' => 'default'],
                ['label' => 'Perlu Pemantauan', 'value' => $watchCount, 'sub' => 'Kehadiran < 75% atau skor rendah', 'tone' => $watchCount > 0 ? 'warning' : 'success'],
                ['label' => 'Catatan Perwalian', 'value' => AdvisingNote::query()->where('advisor_id', $user->id)->count(), 'sub' => 'Tercatat pada semester ini', 'tone' => 'info'],
                ['label' => 'Rata-rata Kehadiran', 'value' => ($advisees->count() > 0 ? round($advisees->avg('avg_attendance')) : 100).'%', 'sub' => 'Rekap lintas mata kuliah', 'tone' => 'success'],
            ];
        } elseif ($effectiveView === 'admin_akademik') {
            $activePeriods = AcademicPeriod::query()->withCount('classes')->where('is_active', true)->orderByDesc('code')->get();
            $activePeriod = $activePeriods->first();
            $activeCount = $activePeriods->count();
            $pendingPwRequests = PasswordResetRequest::query()->where('status', 'pending')->count();
            $passwordResetQueue = PasswordResetRequest::query()
                ->with('user:id,name,identifier,email,role')
                ->where('status', 'pending')
                ->latest()
                ->limit(6)
                ->get();
            $payload['auditLogs'] = AuditLog::query()->latest('created_at')->limit(6)->get();
            $payload['pendingPasswordRequests'] = $pendingPwRequests;
            $payload['passwordResetQueue'] = $passwordResetQueue;
            $payload['activePeriods'] = $activePeriods->map(fn (AcademicPeriod $p) => [
                'id' => $p->id,
                'code' => $p->code,
                'name' => $p->name,
                'classes_count' => $p->classes_count,
                'min_attendance_percent' => $p->min_attendance_percent,
            ])->values();
            $payload['stats'] = [
                [
                    'label' => 'Periode Akademik Aktif',
                    'value' => $activeCount > 1 ? "{$activeCount} Periode" : ($activePeriod?->code ?? '-'),
                    'sub' => $activeCount > 1
                        ? "Utama: {$activePeriod?->name} (+".($activeCount - 1).' aktif)'
                        : ($activePeriod?->name ?? 'Belum dipilih'),
                    'tone' => 'info',
                ],
                ['label' => 'Kelas Perkuliahan Aktif', 'value' => CourseClass::query()->where('is_active', true)->count(), 'sub' => 'Dengan jadwal & dosen pengampu', 'tone' => 'default'],
                ['label' => 'Enrollment Mahasiswa Aktif', 'value' => Enrollment::query()->where('status', 'aktif')->count(), 'sub' => 'Impor CSV & pemetaan kelas', 'tone' => 'success'],
                ['label' => 'Antrean Reset Sandi', 'value' => $pendingPwRequests, 'sub' => 'Pengajuan pembaruan sandi mahasiswa', 'tone' => $pendingPwRequests > 0 ? 'warning' : 'success'],
            ];
        } elseif ($effectiveView === 'admin_sistem') {
            $totalUsers = User::query()->count();
            $consented = User::query()->whereNotNull('privacy_accepted_at')->count();
            $payload['auditLogs'] = AuditLog::query()->latest('created_at')->limit(8)->get();
            $payload['quarantinePendingCount'] = QuarantinedFile::query()->where('status', 'quarantined')->count();
            $payload['pdpSummary'] = [
                'total_users' => $totalUsers,
                'consented' => $consented,
                'pending_consent' => $totalUsers - $consented,
            ];
            $susCount = UsabilitySurvey::query()->count();
            $susAvg = $susCount > 0 ? round((float) UsabilitySurvey::query()->avg('sus_score'), 1) : null;
            $payload['susStats'] = [
                'count' => $susCount,
                'avg_score' => $susAvg,
                'target' => 75,
            ];
            $payload['stats'] = [
                ['label' => 'Total Log Audit Immutable', 'value' => AuditLog::query()->count(), 'sub' => 'Append-only, anti-ubah', 'tone' => 'info'],
                ['label' => 'Kepatuhan Persetujuan UU PDP', 'value' => "{$consented}/{$totalUsers}", 'sub' => 'Pengguna setuju notice privasi', 'tone' => 'success'],
                ['label' => 'Peran RBAC Terkelola', 'value' => Role::query()->count(), 'sub' => Permission::query()->count().' izin modular aktif', 'tone' => 'default'],
                ['label' => 'Skor Kegunaan (SUS)', 'value' => $susAvg !== null ? "{$susAvg}" : 'Belum ada', 'sub' => $susCount > 0 ? "Target ≥ 75 ({$susCount} responden)" : 'Isi survei melalui Profil Saya', 'tone' => $susAvg !== null && $susAvg >= 75 ? 'success' : 'info'],
            ];
        } else {
            // Peran kustom dinamis dari matriks RBAC Admin Sistem
            $payload['stats'] = [
                ['label' => 'Peran Kustom Aktif', 'value' => $user->roleLabel(), 'sub' => 'Level otoritas '.$user->roleLevel(), 'tone' => 'info'],
                ['label' => 'Kelas Aktif Kampus', 'value' => CourseClass::query()->where('is_active', true)->count(), 'sub' => 'Ruang kuliah digital 16 sesi', 'tone' => 'default'],
                ['label' => 'Hak Akses Dimiliki', 'value' => count(RbacService::permissionsForUser($user)), 'sub' => 'Izin granular aktif', 'tone' => 'success'],
                ['label' => 'Status SSO OIDC', 'value' => 'Terhubung', 'sub' => 'Kepatuhan UU PDP tercatat', 'tone' => 'default'],
            ];
        }

        return Inertia::render('Dashboard', $payload);
    }

    public function markNotificationsRead(Request $request): RedirectResponse
    {
        UserNotification::query()
            ->where('user_id', $request->user()->id)
            ->whereNull('read_at')
            ->update(['read_at' => now()]);

        return back();
    }

    public function markSingleNotificationRead(Request $request, UserNotification $notification): RedirectResponse
    {
        abort_unless((int) $notification->user_id === (int) $request->user()->id, 403);

        if (! $notification->read_at) {
            $notification->update(['read_at' => now()]);
        }

        return back();
    }

    public function notificationsIndex(Request $request): Response
    {
        $user = $request->user();
        $status = (string) $request->query('status', 'all');
        $category = (string) $request->query('category', 'all');
        $search = trim((string) $request->query('search', ''));

        $baseQuery = UserNotification::query()->where('user_id', $user->id);

        $categories = (clone $baseQuery)
            ->whereNotNull('category')
            ->distinct()
            ->orderBy('category')
            ->pluck('category')
            ->values()
            ->all();

        $unreadCount = (clone $baseQuery)->whereNull('read_at')->count();
        $totalCount = (clone $baseQuery)->count();

        $paginator = (clone $baseQuery)
            ->when($status === 'unread', fn ($q) => $q->whereNull('read_at'))
            ->when($status === 'read', fn ($q) => $q->whereNotNull('read_at'))
            ->when($category !== '' && $category !== 'all', fn ($q) => $q->where('category', $category))
            ->when($search !== '', function ($q) use ($search) {
                $like = '%'.strtolower($search).'%';
                $q->where(fn ($sq) => $sq->whereRaw('LOWER(title) LIKE ?', [$like])
                    ->orWhereRaw("LOWER(COALESCE(body, '')) LIKE ?", [$like]));
            })
            ->latest()
            ->paginate(15)
            ->withQueryString();

        return Inertia::render('Notifications/Index', [
            'notifications' => $paginator,
            'categories' => $categories,
            'stats' => [
                'total' => $totalCount,
                'unread' => $unreadCount,
            ],
            'filters' => [
                'status' => $status,
                'category' => $category,
                'search' => $search,
            ],
        ]);
    }

    public function storeCampusAnnouncement(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'title' => ['required', 'string', 'max:180'],
            'body' => ['required', 'string', 'min:5'],
            'published_at' => ['nullable', 'date'],
            'program_id' => ['nullable', 'integer', 'exists:programs,id'],
        ]);

        Announcement::query()->create([
            'class_id' => null,
            'program_id' => $validated['program_id'] ?? null,
            'author_id' => $request->user()->id,
            'title' => $validated['title'],
            'body' => $validated['body'],
            'is_pinned' => true,
            'published_at' => $validated['published_at'] ?? now(),
        ]);

        $scopeText = ! empty($validated['program_id']) ? 'program studi terpilih' : 'seluruh civitas kampus';

        return back()->with(
            'success',
            ! empty($validated['published_at'])
                ? "Pengumuman terjadwal untuk {$scopeText} berhasil disimpan."
                : "Pengumuman resmi untuk {$scopeText} berhasil dipublikasikan."
        );
    }
}
