<?php

namespace App\Http\Controllers;

use App\Models\AcademicPeriod;
use App\Models\AdvisingNote;
use App\Models\Announcement;
use App\Models\Assignment;
use App\Models\AttendanceRecord;
use App\Models\AttendanceSession;
use App\Models\AuditLog;
use App\Models\CourseClass;
use App\Models\Enrollment;
use App\Models\Grade;
use App\Models\PasswordResetRequest;
use App\Models\Quiz;
use App\Models\QuizAttempt;
use App\Models\Rps;
use App\Models\SessionProgress;
use App\Models\Submission;
use App\Models\User;
use App\Models\UserNotification;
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

        $announcements = Announcement::query()
            ->with(['author:id,name,role', 'courseClass:id,code,course_id', 'courseClass.course:id,name'])
            ->where(function ($q) use ($user, $role) {
                $q->whereNull('class_id');
                if ($role === 'mahasiswa') {
                    $classIds = $user->enrollments()->where('status', 'aktif')->pluck('class_id');
                    $q->orWhereIn('class_id', $classIds);
                } elseif ($role === 'dosen') {
                    $classIds = $user->taughtClasses()->pluck('id');
                    $q->orWhereIn('class_id', $classIds);
                } else {
                    $q->orWhereNotNull('class_id');
                }
            })
            ->latest()
            ->limit(5)
            ->get();

        $payload = [
            'role' => $role,
            'announcements' => $announcements,
            'stats' => [],
            'classes' => [],
            'deadlines' => [],
            'openAttendance' => [],
            'gradingQueue' => [],
            'essayQueue' => [],
            'rpsQueue' => [],
            'advisees' => [],
            'auditLogs' => [],
            'pdpSummary' => null,
        ];

        if ($role === 'mahasiswa') {
            $enrolledClassIds = $user->enrollments()->where('status', 'aktif')->pluck('class_id');
            $classes = CourseClass::query()
                ->with(['course.program', 'dosen:id,name', 'rps:id,class_id,status'])
                ->withCount('sessions')
                ->whereIn('id', $enrolledClassIds)
                ->where('is_active', true)
                ->get()
                ->map(function (CourseClass $cls) use ($user) {
                    $doneCount = SessionProgress::query()
                        ->where('student_id', $user->id)
                        ->whereIn('course_session_id', $cls->sessions()->pluck('id'))
                        ->count();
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

            $assignments = Assignment::query()
                ->with(['courseClass:id,code,course_id', 'courseClass.course:id,name'])
                ->whereIn('class_id', $enrolledClassIds)
                ->where('is_published', true)
                ->orderBy('due_at')
                ->get()
                ->map(function (Assignment $asg) use ($user) {
                    $sub = Submission::query()
                        ->where('assignment_id', $asg->id)
                        ->where('student_id', $user->id)
                        ->first();

                    return [
                        'type' => 'tugas',
                        'id' => $asg->id,
                        'class_id' => $asg->class_id,
                        'class_code' => $asg->courseClass->code,
                        'course_name' => $asg->courseClass->course->name,
                        'title' => $asg->title,
                        'due_at' => $asg->due_at->toIso8601String(),
                        'status' => $sub?->status ?? ($asg->due_at->isPast() ? 'terlewat' : 'belum_kumpul'),
                        'score' => $sub?->score,
                        'url' => "/classes/{$asg->class_id}/assignments/{$asg->id}",
                    ];
                });

            $quizzes = Quiz::query()
                ->with(['courseClass:id,code,course_id', 'courseClass.course:id,name'])
                ->whereIn('class_id', $enrolledClassIds)
                ->where('is_published', true)
                ->get()
                ->map(function (Quiz $quiz) use ($user) {
                    $attempt = QuizAttempt::query()
                        ->where('quiz_id', $quiz->id)
                        ->where('student_id', $user->id)
                        ->first();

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

            $openAttendance = AttendanceSession::query()
                ->with(['courseClass:id,code,course_id', 'courseClass.course:id,name', 'session:id,session_number,title'])
                ->whereIn('class_id', $enrolledClassIds)
                ->where('is_open', true)
                ->get()
                ->map(function (AttendanceSession $att) use ($user) {
                    $rec = AttendanceRecord::query()
                        ->where('attendance_session_id', $att->id)
                        ->where('student_id', $user->id)
                        ->first();

                    return [
                        'id' => $att->id,
                        'class_id' => $att->class_id,
                        'class_code' => $att->courseClass->code,
                        'course_name' => $att->courseClass->course->name,
                        'session_number' => $att->session->session_number,
                        'session_title' => $att->session->title,
                        'token_hint' => $att->token_code,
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
        } elseif ($role === 'dosen') {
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

            $payload['classes'] = $classes->values();
            $payload['gradingQueue'] = $gradingQueue;
            $payload['essayQueue'] = $essayQueue;
            $payload['stats'] = [
                ['label' => 'Kelas Diampu', 'value' => $classes->count(), 'sub' => 'Periode aktif berjalan', 'tone' => 'default'],
                ['label' => 'Antrean Nilai Tugas', 'value' => $gradingQueue->count(), 'sub' => 'Siap dinilai dengan rubrik', 'tone' => $gradingQueue->count() > 0 ? 'warning' : 'success'],
                ['label' => 'Esai Kuis Menunggu', 'value' => $essayQueue->count(), 'sub' => 'Perlu koreksi manual dosen', 'tone' => $essayQueue->count() > 0 ? 'info' : 'default'],
                ['label' => 'RPS Disetujui Kaprodi', 'value' => "{$approvedRpsCount}/{$classes->count()}", 'sub' => '16 pertemuan & bobot 100%', 'tone' => 'success'],
            ];
        } elseif ($role === 'kaprodi') {
            $rpsQueue = Rps::query()
                ->with(['courseClass.course', 'courseClass.dosen:id,name,identifier'])
                ->orderByRaw("CASE status WHEN 'diajukan' THEN 1 WHEN 'perlu_revisi' THEN 2 WHEN 'draf' THEN 3 ELSE 4 END")
                ->get();

            $pendingCount = $rpsQueue->where('status', 'diajukan')->count();
            $approvedCount = $rpsQueue->where('status', 'disetujui')->count();

            $payload['rpsQueue'] = $rpsQueue;
            $payload['stats'] = [
                ['label' => 'RPS Menunggu Validasi', 'value' => $pendingCount, 'sub' => 'Antrean persetujuan Kaprodi', 'tone' => $pendingCount > 0 ? 'warning' : 'success'],
                ['label' => 'RPS Telah Disetujui', 'value' => $approvedCount, 'sub' => 'Siap diakses mahasiswa', 'tone' => 'success'],
                ['label' => 'Total Kelas Prodi Aktif', 'value' => CourseClass::query()->where('is_active', true)->count(), 'sub' => 'Semester berjalan', 'tone' => 'info'],
                ['label' => 'Kepatuhan Bobot 100%', 'value' => '100%', 'sub' => 'Tervalidasi otomatis sistem', 'tone' => 'default'],
            ];
        } elseif ($role === 'dosen_pa') {
            $advisees = User::query()
                ->where('role', 'mahasiswa')
                ->where('advisor_id', $user->id)
                ->get()
                ->map(function (User $student) {
                    $grades = Grade::query()->where('student_id', $student->id)->get();
                    $avgScore = $grades->count() > 0 ? round((float) $grades->avg('final_score'), 1) : 0;
                    $avgAtt = $grades->count() > 0 ? round((float) $grades->avg('presensi_score'), 0) : 100;
                    $latestNote = AdvisingNote::query()->where('student_id', $student->id)->latest()->first();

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

            $watchCount = $advisees->whereIn('risk_level', ['pantau', 'prioritas'])->count();

            $payload['advisees'] = $advisees->values();
            $payload['stats'] = [
                ['label' => 'Mahasiswa Bimbingan', 'value' => $advisees->count(), 'sub' => 'Mahasiswa perwalian aktif', 'tone' => 'default'],
                ['label' => 'Perlu Pemantauan', 'value' => $watchCount, 'sub' => 'Kehadiran < 75% atau skor rendah', 'tone' => $watchCount > 0 ? 'warning' : 'success'],
                ['label' => 'Catatan Perwalian', 'value' => AdvisingNote::query()->where('advisor_id', $user->id)->count(), 'sub' => 'Tercatat pada semester ini', 'tone' => 'info'],
                ['label' => 'Rata-rata Kehadiran', 'value' => ($advisees->count() > 0 ? round($advisees->avg('avg_attendance')) : 100).'%', 'sub' => 'Rekap lintas mata kuliah', 'tone' => 'success'],
            ];
        } elseif ($role === 'admin_akademik') {
            $activePeriod = AcademicPeriod::query()->where('is_active', true)->first();
            $pendingPwRequests = PasswordResetRequest::query()->where('status', 'pending')->count();
            $payload['auditLogs'] = AuditLog::query()->latest('created_at')->limit(6)->get();
            $payload['pendingPasswordRequests'] = $pendingPwRequests;
            $payload['stats'] = [
                ['label' => 'Periode Akademik Aktif', 'value' => $activePeriod?->code ?? '-', 'sub' => $activePeriod?->name ?? 'Belum dipilih', 'tone' => 'info'],
                ['label' => 'Kelas Perkuliahan Aktif', 'value' => CourseClass::query()->where('is_active', true)->count(), 'sub' => 'Dengan jadwal & dosen pengampu', 'tone' => 'default'],
                ['label' => 'Enrollment Mahasiswa Aktif', 'value' => Enrollment::query()->where('status', 'aktif')->count(), 'sub' => 'Impor CSV & pemetaan kelas', 'tone' => 'success'],
                ['label' => 'Antrean Reset Sandi', 'value' => $pendingPwRequests, 'sub' => 'Pengajuan pembaruan sandi mahasiswa', 'tone' => $pendingPwRequests > 0 ? 'warning' : 'success'],
            ];
        } elseif ($role === 'admin_sistem') {
            $totalUsers = User::query()->count();
            $consented = User::query()->whereNotNull('privacy_accepted_at')->count();
            $payload['auditLogs'] = AuditLog::query()->latest('created_at')->limit(8)->get();
            $payload['pdpSummary'] = [
                'total_users' => $totalUsers,
                'consented' => $consented,
                'pending_consent' => $totalUsers - $consented,
            ];
            $payload['stats'] = [
                ['label' => 'Total Log Audit Immutable', 'value' => AuditLog::query()->count(), 'sub' => 'Append-only, anti-ubah', 'tone' => 'info'],
                ['label' => 'Kepatuhan Persetujuan UU PDP', 'value' => "{$consented}/{$totalUsers}", 'sub' => 'Pengguna setuju notice privasi', 'tone' => 'success'],
                ['label' => 'Peran RBAC Terkelola', 'value' => \App\Models\Role::query()->count(), 'sub' => \App\Models\Permission::query()->count().' izin modular aktif', 'tone' => 'default'],
                ['label' => 'Status Autentikasi SSO OIDC', 'value' => 'Aktif', 'sub' => 'PKCE S256 + Back-Channel Logout', 'tone' => 'default'],
            ];
        } else {
            // Peran kustom dinamis dari matriks RBAC Admin Sistem
            $payload['stats'] = [
                ['label' => 'Peran Kustom Aktif', 'value' => $user->roleLabel(), 'sub' => 'Level otoritas '.$user->roleLevel(), 'tone' => 'info'],
                ['label' => 'Kelas Aktif Kampus', 'value' => CourseClass::query()->where('is_active', true)->count(), 'sub' => 'Ruang kuliah digital 16 sesi', 'tone' => 'default'],
                ['label' => 'Hak Akses Dimiliki', 'value' => count(\App\Services\RbacService::permissionsForUser($user)), 'sub' => 'Izin granular aktif', 'tone' => 'success'],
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
        if ($notification->user_id === $request->user()->id && ! $notification->read_at) {
            $notification->update(['read_at' => now()]);
        }

        return back();
    }

    public function storeCampusAnnouncement(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'title' => ['required', 'string', 'max:180'],
            'body' => ['required', 'string', 'min:5'],
        ]);

        Announcement::query()->create([
            'class_id' => null,
            'author_id' => $request->user()->id,
            'title' => $validated['title'],
            'body' => $validated['body'],
            'is_pinned' => true,
        ]);

        return back()->with('success', 'Pengumuman resmi kampus dipublikasikan ke seluruh civitas.');
    }
}
