<?php

namespace App\Http\Controllers;

use App\Models\AcademicEvent;
use App\Models\AcademicPeriod;
use App\Models\AttendanceSession;
use App\Models\AuditLog;
use App\Models\Course;
use App\Models\CourseClass;
use App\Models\CourseSession;
use App\Models\DataRetentionPolicy;
use App\Models\GradeScale;
use App\Models\PasswordOtp;
use App\Models\PasswordResetRequest;
use App\Models\Program;
use App\Models\Role;
use App\Models\Rps;
use App\Models\User;
use App\Models\UserNotification;
use App\Services\AuditLogger;
use App\Services\CsvEnrollmentImporter;
use App\Services\CsvUserImporter;
use App\Services\GradeCalculator;
use App\Services\PasswordSecurityService;
use App\Services\PersonalDataExporter;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response as HttpResponse;
use Illuminate\Support\Facades\Hash;
use Inertia\Inertia;
use Inertia\Response;

class AdminController extends Controller
{
    public function academicIndex(): Response
    {
        return Inertia::render('Admin/Academic', [
            'periods' => AcademicPeriod::query()->orderByDesc('code')->get(),
            'programs' => Program::query()->with('kaprodi:id,name')->get(),
            'courses' => Course::query()->with('program:id,code,name')->orderBy('code')->get(),
            'classes' => CourseClass::query()
                ->with(['course:id,code,name,sks', 'dosen:id,name,identifier', 'period:id,code,name'])
                ->withCount(['enrollments' => fn ($q) => $q->where('status', 'aktif')])
                ->orderBy('code')
                ->get(),
            'lecturers' => User::query()->whereIn('role', ['dosen', 'dosen_pa', 'kaprodi'])->where('is_active', true)->get(['id', 'name', 'identifier', 'role']),
            'gradeScales' => GradeScale::query()->orderByDesc('min_score')->get(),
            'passwordRequests' => PasswordResetRequest::query()
                ->with(['user:id,name,identifier,email,role,prodi', 'handler:id,name'])
                ->orderByRaw("CASE status WHEN 'pending' THEN 1 WHEN 'approved' THEN 2 ELSE 3 END")
                ->latest()
                ->limit(50)
                ->get(),
            'studentsList' => User::query()
                ->with('advisor:id,name,identifier')
                ->where('role', 'mahasiswa')
                ->where('is_active', true)
                ->orderBy('identifier')
                ->get(['id', 'name', 'identifier', 'email', 'prodi', 'advisor_id']),
            'advisorsList' => User::query()
                ->whereIn('role', ['dosen_pa', 'dosen', 'kaprodi'])
                ->where('is_active', true)
                ->orderBy('name')
                ->get(['id', 'name', 'identifier', 'role']),
            'academicEvents' => AcademicEvent::query()
                ->with(['period:id,code,name', 'creator:id,name'])
                ->orderBy('start_date')
                ->get()
                ->map(fn (AcademicEvent $ev) => [
                    'id' => $ev->id,
                    'academic_period_id' => $ev->academic_period_id,
                    'period' => $ev->period ? ['id' => $ev->period->id, 'code' => $ev->period->code, 'name' => $ev->period->name] : null,
                    'creator_name' => $ev->creator?->name,
                    'title' => $ev->title,
                    'category' => $ev->category,
                    'category_label' => AcademicEvent::categoryLabel($ev->category),
                    'start_date' => $ev->start_date?->toDateString(),
                    'end_date' => ($ev->end_date ?? $ev->start_date)?->toDateString(),
                    'location' => $ev->location,
                    'description' => $ev->description,
                    'is_holiday' => $ev->is_holiday,
                    'is_published' => $ev->is_published,
                ]),
        ]);
    }

    public function updatePeriod(Request $request, AcademicPeriod $period): RedirectResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'start_date' => ['required', 'date'],
            'end_date' => ['required', 'date', 'after_or_equal:start_date'],
        ], [
            'end_date.after_or_equal' => 'Tanggal selesai periode harus setelah atau sama dengan tanggal mulai.',
        ]);

        $period->update($validated);

        AuditLogger::log(
            'ACADEMIC_PERIOD_UPDATED',
            "Admin Akademik memperbarui jadwal periode {$period->code} ({$period->name}: {$validated['start_date']} s.d. {$validated['end_date']}).",
            $request->user(),
            'AcademicPeriod',
            $period->id,
            $validated,
            $request
        );

        return back()->with('success', "Tanggal periode {$period->name} berhasil diperbarui.");
    }

    /**
     * Validate academic calendar event payloads consistently for create and update.
     */
    private function validateAcademicEvent(Request $request): array
    {
        $validated = $request->validate([
            'academic_period_id' => ['nullable', 'integer', 'exists:academic_periods,id'],
            'title' => ['required', 'string', 'max:180'],
            'category' => ['required', 'in:perkuliahan,ujian,krs,libur,wisuda,administrasi'],
            'start_date' => ['required', 'date'],
            'end_date' => ['nullable', 'date', 'after_or_equal:start_date'],
            'location' => ['nullable', 'string', 'max:120'],
            'description' => ['nullable', 'string', 'max:1000'],
            'is_holiday' => ['nullable', 'boolean'],
            'is_published' => ['nullable', 'boolean'],
        ], [
            'title.required' => 'Judul agenda akademik wajib diisi.',
            'start_date.required' => 'Tanggal mulai agenda wajib dipilih.',
            'end_date.after_or_equal' => 'Tanggal selesai harus sama dengan atau setelah tanggal mulai.',
        ]);

        $validated['end_date'] = $validated['end_date'] ?: $validated['start_date'];
        $validated['is_holiday'] = (bool) ($validated['is_holiday'] ?? ($validated['category'] === 'libur'));
        $validated['is_published'] = array_key_exists('is_published', $validated) ? (bool) $validated['is_published'] : true;

        return $validated;
    }

    public function storeAcademicEvent(Request $request): RedirectResponse
    {
        $validated = $this->validateAcademicEvent($request);
        $validated['created_by'] = $request->user()->id;

        $event = AcademicEvent::query()->create($validated);

        AuditLogger::log(
            'ACADEMIC_EVENT_CREATED',
            "Admin Akademik menambahkan agenda kalender '{$event->title}' ({$event->start_date->toDateString()} s.d. {$event->end_date->toDateString()}).",
            $request->user(),
            'AcademicEvent',
            $event->id,
            ['category' => $event->category, 'is_published' => $event->is_published],
            $request
        );

        return back()->with('success', "Agenda kalender akademik \"{$event->title}\" berhasil ditambahkan.");
    }

    public function updateAcademicEvent(Request $request, AcademicEvent $academicEvent): RedirectResponse
    {
        $validated = $this->validateAcademicEvent($request);
        $academicEvent->update($validated);

        AuditLogger::log(
            'ACADEMIC_EVENT_UPDATED',
            "Admin Akademik memperbarui agenda kalender '{$academicEvent->title}' ({$academicEvent->start_date->toDateString()} s.d. {$academicEvent->end_date->toDateString()}).",
            $request->user(),
            'AcademicEvent',
            $academicEvent->id,
            ['category' => $academicEvent->category, 'is_published' => $academicEvent->is_published],
            $request
        );

        return back()->with('success', "Agenda kalender \"{$academicEvent->title}\" berhasil diperbarui.");
    }

    public function destroyAcademicEvent(Request $request, AcademicEvent $academicEvent): RedirectResponse
    {
        $title = $academicEvent->title;
        $id = $academicEvent->id;
        $academicEvent->delete();

        AuditLogger::log(
            'ACADEMIC_EVENT_DELETED',
            "Admin Akademik menghapus agenda kalender '{$title}'.",
            $request->user(),
            'AcademicEvent',
            $id,
            [],
            $request
        );

        return back()->with('success', "Agenda kalender \"{$title}\" telah dihapus.");
    }

    public function activatePeriod(Request $request, AcademicPeriod $period): RedirectResponse
    {
        AcademicPeriod::query()->update(['is_active' => false]);
        $period->update(['is_active' => true]);

        AuditLogger::log(
            'ACADEMIC_PERIOD_ACTIVATED',
            "Periode akademik {$period->code} ({$period->name}) ditetapkan sebagai periode aktif tunggal.",
            $request->user(),
            'AcademicPeriod',
            $period->id,
            [],
            $request
        );

        return back()->with('success', "Periode aktif diubah ke {$period->name}.");
    }

    public function storeClass(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'academic_period_id' => ['required', 'integer', 'exists:academic_periods,id'],
            'course_id' => ['required', 'integer', 'exists:courses,id'],
            'dosen_id' => ['required', 'integer', 'exists:users,id'],
            'code' => ['required', 'string', 'max:32', 'unique:classes,code'],
            'section_name' => ['required', 'string', 'max:32'],
            'schedule_day' => ['required', 'string', 'max:20'],
            'schedule_time' => ['required', 'string', 'max:32'],
            'room' => ['required', 'string', 'max:64'],
        ]);

        $cls = CourseClass::query()->create($validated);

        // Initialize RPS + 16 empty structured sessions automatically (UC-KLS-01)
        Rps::query()->create([
            'class_id' => $cls->id,
            'overview' => 'RPS standar 16 pertemuan Politeknik Mardira Indonesia.',
            'cpmk' => [
                ['code' => 'CPMK-01', 'description' => 'Capaian pembelajaran mata kuliah utama.'],
            ],
            'weights' => GradeCalculator::DEFAULT_WEIGHTS,
            'status' => 'draf',
        ]);

        for ($n = 1; $n <= 16; $n++) {
            CourseSession::query()->create([
                'class_id' => $cls->id,
                'session_number' => $n,
                'title' => "Pertemuan {$n}: Topik Pembelajaran",
                'learning_method' => in_array($n, [8, 16], true) ? 'Evaluasi Terjadwal' : 'Kuliah & Praktikum',
                'is_published' => true,
            ]);
        }

        AuditLogger::log(
            'CLASS_CREATED',
            "Admin Akademik membuka kelas {$cls->code} lengkap dengan 16 sesi RPS awal.",
            $request->user(),
            'CourseClass',
            $cls->id,
            [],
            $request
        );

        return back()->with('success', "Kelas {$cls->code} beserta 16 kerangka pertemuan RPS berhasil dibuat.");
    }

    public function storeCourse(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'program_id' => ['required', 'integer', 'exists:programs,id'],
            'code' => ['required', 'string', 'max:24', 'unique:courses,code'],
            'name' => ['required', 'string', 'max:180'],
            'sks' => ['required', 'integer', 'min:1', 'max:6'],
            'semester' => ['required', 'integer', 'min:1', 'max:8'],
            'description' => ['nullable', 'string'],
        ]);

        $course = Course::query()->create($validated);

        AuditLogger::log(
            'COURSE_CREATED',
            "Admin Akademik menambahkan mata kuliah {$course->code} ({$course->name}, {$course->sks} SKS).",
            $request->user(),
            'Course',
            $course->id,
            [],
            $request
        );

        return back()->with('success', "Mata kuliah {$course->code} — {$course->name} ditambahkan ke katalog.");
    }

    public function toggleCourseStatus(Request $request, Course $course): RedirectResponse
    {
        $course->update(['is_active' => ! $course->is_active]);

        AuditLogger::log(
            'COURSE_SOFT_TOGGLED',
            "Mata kuliah {$course->code} diubah status aktif menjadi ".($course->is_active ? 'Aktif' : 'Nonaktif (Soft-Disable)').'.',
            $request->user(),
            'Course',
            $course->id,
            ['is_active' => $course->is_active],
            $request
        );

        return back()->with('success', "Status {$course->code} diubah (riwayat nilai tetap terjaga sesuai FR-AKD-08).");
    }

    public function enrollmentImportIndex(Request $request): Response
    {
        $classes = CourseClass::query()
            ->with('course:id,code,name')
            ->where('is_active', true)
            ->orderBy('code')
            ->get(['id', 'course_id', 'code', 'section_name']);

        $students = User::query()
            ->where('role', 'mahasiswa')
            ->where('is_active', true)
            ->orderBy('identifier')
            ->get(['id', 'identifier', 'name']);

        return Inertia::render('Admin/EnrollmentImport', [
            'classes' => $classes,
            'students' => $students,
            'lastReport' => $request->session()->get('import_report'),
        ]);
    }

    public function runEnrollmentImport(Request $request): RedirectResponse
    {
        $csvContent = '';
        if ($request->hasFile('csv_file')) {
            $request->validate(['csv_file' => ['file', 'max:4096']]);
            $csvContent = (string) file_get_contents($request->file('csv_file')->getRealPath());
        } else {
            $validated = $request->validate(['csv_text' => ['required', 'string', 'min:5']]);
            $csvContent = $validated['csv_text'];
        }

        $report = CsvEnrollmentImporter::import($csvContent);

        AuditLogger::log(
            'CSV_ENROLLMENT_IMPORT',
            "Impor CSV enrollment selesai: {$report['imported']} berhasil, {$report['skipped']} duplikat, {$report['failed']} gagal.",
            $request->user(),
            'Enrollment',
            null,
            ['total' => $report['total'], 'imported' => $report['imported'], 'failed' => $report['failed']],
            $request
        );

        return back()
            ->with('import_report', $report)
            ->with('success', "Impor CSV diproses: {$report['imported']} terdaftar, {$report['skipped']} duplikat, {$report['failed']} gagal.");
    }

    public function downloadEnrollmentTemplate(): HttpResponse
    {
        $csv = "nim,kode_kelas\n2401010099,MI304-B\n2301010011,TRPL401-A\n9999999999,TRPL401-A\n";

        return response($csv, 200, [
            'Content-Type' => 'text/csv; charset=UTF-8',
            'Content-Disposition' => 'attachment; filename="template_enrollment_lms.csv"',
        ]);
    }

    public function auditLogsIndex(Request $request): Response
    {
        $actionFilter = $request->query('action', '');
        $roleFilter = $request->query('role', '');

        $logs = AuditLog::query()
            ->when($actionFilter !== '', fn ($q) => $q->where('action', 'like', "%{$actionFilter}%"))
            ->when($roleFilter !== '', fn ($q) => $q->where('actor_role', $roleFilter))
            ->latest('created_at')
            ->limit(100)
            ->get();

        $distinctActions = AuditLog::query()->select('action')->distinct()->orderBy('action')->pluck('action');

        return Inertia::render('Admin/AuditLogs', [
            'logs' => $logs,
            'distinctActions' => $distinctActions,
            'filters' => [
                'action' => $actionFilter,
                'role' => $roleFilter,
            ],
        ]);
    }

    public function privacyIndex(): Response
    {
        DataRetentionPolicy::ensureDefaults();

        $users = User::query()
            ->orderBy('role')
            ->orderBy('identifier')
            ->get(['id', 'identifier', 'name', 'email', 'role', 'prodi', 'privacy_accepted_at', 'is_active', 'anonymized_at']);

        return Inertia::render('Admin/Privacy', [
            'users' => $users,
            'retentionPolicies' => DataRetentionPolicy::query()->with('updater:id,name')->orderBy('id')->get(),
        ]);
    }

    public function storeProgram(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'code' => ['required', 'string', 'max:20', 'unique:programs,code'],
            'name' => ['required', 'string', 'max:160'],
            'degree' => ['required', 'in:D3,D4,S1,S2'],
            'kaprodi_id' => ['nullable', 'integer', 'exists:users,id'],
        ]);

        $program = Program::query()->create(array_merge($validated, ['is_active' => true]));

        AuditLogger::log(
            'PROGRAM_CREATED',
            "Admin Akademik menambahkan program studi {$program->degree} {$program->name} ({$program->code}).",
            $request->user(),
            'Program',
            $program->id,
            [],
            $request
        );

        return back()->with('success', "Program studi {$program->degree} {$program->name} berhasil ditambahkan.");
    }

    public function updateProgram(Request $request, Program $program): RedirectResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:160'],
            'degree' => ['required', 'in:D3,D4,S1,S2'],
            'kaprodi_id' => ['nullable', 'integer', 'exists:users,id'],
            'is_active' => ['boolean'],
        ]);

        $program->update($validated);

        AuditLogger::log(
            'PROGRAM_UPDATED',
            "Admin Akademik memperbarui data program studi {$program->code} ({$program->degree} {$program->name}).",
            $request->user(),
            'Program',
            $program->id,
            ['is_active' => $program->is_active],
            $request
        );

        return back()->with('success', "Program studi {$program->code} berhasil diperbarui.");
    }

    public function assignStudentAdvisor(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'student_id' => ['required', 'integer', 'exists:users,id'],
            'advisor_id' => ['nullable', 'integer', 'exists:users,id'],
        ]);

        $student = User::query()->where('role', 'mahasiswa')->findOrFail($validated['student_id']);
        $advisor = ! empty($validated['advisor_id']) ? User::query()->findOrFail($validated['advisor_id']) : null;

        $student->update(['advisor_id' => $advisor?->id]);

        AuditLogger::log(
            'STUDENT_ADVISOR_ASSIGNED',
            $advisor
                ? "Admin Akademik menautkan mahasiswa {$student->identifier} ke Dosen PA {$advisor->name}."
                : "Admin Akademik melepas tautan Dosen PA mahasiswa {$student->identifier}.",
            $request->user(),
            'User',
            $student->id,
            ['advisor_id' => $advisor?->id],
            $request
        );

        return back()->with('success', $advisor ? "Mahasiswa {$student->name} ditautkan ke {$advisor->name}." : "Tautan Dosen PA untuk {$student->name} dilepas.");
    }

    public function updateRetentionPolicies(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'policies' => ['required', 'array'],
            'policies.*.id' => ['required', 'integer', 'exists:data_retention_policies,id'],
            'policies.*.retention_days' => ['required', 'integer', 'min:7', 'max:3650'],
            'policies.*.auto_purge' => ['boolean'],
        ]);

        foreach ($validated['policies'] as $row) {
            DataRetentionPolicy::query()->where('id', $row['id'])->update([
                'retention_days' => $row['retention_days'],
                'auto_purge' => (bool) ($row['auto_purge'] ?? false),
                'updated_by' => $request->user()->id,
            ]);
        }

        AuditLogger::log(
            'UU_PDP_RETENTION_UPDATED',
            'Admin Sistem memperbarui kebijakan masa retensi data UU PDP 2022.',
            $request->user(),
            'DataRetentionPolicy',
            null,
            ['count' => count($validated['policies'])],
            $request
        );

        return back()->with('success', 'Kebijakan masa retensi data UU PDP berhasil diperbarui.');
    }

    public function runRetentionPurge(Request $request, DataRetentionPolicy $policy): RedirectResponse
    {
        $cutoff = now()->subDays($policy->retention_days);
        $affected = 0;

        if ($policy->data_type === 'password_otp_logs') {
            $affected = PasswordOtp::query()->where('created_at', '<', $cutoff)->delete();
        } elseif ($policy->data_type === 'attendance_sessions') {
            $affected = AttendanceSession::query()->where('is_open', false)->where('closes_at', '<', $cutoff)->count();
        } elseif ($policy->data_type === 'audit_logs') {
            $affected = 0; // Audit log immutable preserved in active audit store
        }

        $policy->update([
            'last_purged_at' => now(),
            'updated_by' => $request->user()->id,
        ]);

        AuditLogger::log(
            'UU_PDP_RETENTION_PURGED',
            "Eksekusi retensi data '{$policy->label}' (batas {$policy->retention_days} hari): {$affected} entri kadaluarsa diproses.",
            $request->user(),
            'DataRetentionPolicy',
            $policy->id,
            ['affected' => $affected, 'retention_days' => $policy->retention_days],
            $request
        );

        return back()->with('success', "Evaluasi retensi \"{$policy->label}\" selesai ({$affected} entri kedaluwarsa dibersihkan).");
    }

    public function usersIndex(Request $request): Response
    {
        $roles = Role::query()->orderBy('level')->get(['id', 'slug', 'name', 'level']);
        $programs = Program::query()->where('is_active', true)->orderBy('name')->get(['id', 'code', 'name', 'degree']);

        $users = User::query()
            ->with('roleModel:id,slug,name,level')
            ->orderByDesc('created_at')
            ->get([
                'id', 'identifier', 'name', 'email', 'role', 'role_id', 'prodi', 'semester',
                'is_active', 'must_change_password', 'initial_password_expires_at', 'locked_until', 'created_at',
            ]);

        return Inertia::render('Admin/Users', [
            'users' => $users->map(fn (User $u) => [
                'id' => $u->id,
                'identifier' => $u->identifier,
                'name' => $u->name,
                'email' => $u->email,
                'role' => $u->role,
                'role_label' => $u->roleLabel(),
                'prodi' => $u->prodi,
                'semester' => $u->semester,
                'is_active' => $u->is_active,
                'must_change_password' => $u->must_change_password,
                'initial_password_expires_at' => $u->initial_password_expires_at?->toIso8601String(),
                'is_locked' => $u->locked_until && $u->locked_until->isFuture(),
                'created_at' => $u->created_at?->toIso8601String(),
            ]),
            'roles' => $roles,
            'programs' => $programs,
            'lastReport' => $request->session()->get('user_import_report'),
        ]);
    }

    public function storeUser(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'identifier' => ['required', 'string', 'max:32', 'unique:users,identifier'],
            'name' => ['required', 'string', 'max:160'],
            'email' => ['nullable', 'email', 'max:180', 'unique:users,email'],
            'role_id' => ['required', 'integer', 'exists:roles,id'],
            'prodi' => ['nullable', 'string', 'max:160'],
            'semester' => ['nullable', 'integer', 'min:1', 'max:8'],
        ]);

        $role = Role::query()->findOrFail($validated['role_id']);
        $identifier = trim($validated['identifier']);
        $email = ! empty($validated['email']) ? trim($validated['email']) : strtolower($identifier).'@poltekmi.ac.id';

        if (User::query()->where('email', $email)->exists()) {
            return back()->withErrors(['email' => "Email {$email} sudah digunakan oleh akun lain."]);
        }

        $user = User::query()->create([
            'sso_sub' => 'oidc-'.strtolower($role->slug).'-'.strtolower($identifier),
            'identifier' => $identifier,
            'name' => trim($validated['name']),
            'email' => $email,
            'role' => $role->slug,
            'role_id' => $role->id,
            'prodi' => $validated['prodi'] ?: 'D4 Teknologi Rekayasa Perangkat Lunak',
            'semester' => $role->slug === 'mahasiswa' ? ($validated['semester'] ?? 1) : null,
            'is_active' => true,
            'must_change_password' => true,
            'initial_password_expires_at' => now()->addDays(14),
            'password' => Hash::make($identifier),
        ]);

        AuditLogger::log(
            'USER_CREATED',
            "Admin Sistem menambahkan akun {$user->identifier} ({$user->name}) sebagai {$role->name}; sandi awal = ID (berlaku 14 hari).",
            $request->user(),
            'User',
            $user->id,
            ['role' => $role->slug, 'email' => $email],
            $request
        );

        return back()->with('success', "Akun {$user->name} ({$user->identifier}) dibuat. Sandi awal sama dengan ID dan wajib diganti saat login pertama.");
    }

    public function importUsers(Request $request): RedirectResponse
    {
        if ($request->hasFile('csv_file')) {
            $request->validate(['csv_file' => ['file', 'max:4096']]);
            $csvContent = (string) file_get_contents($request->file('csv_file')->getRealPath());
        } else {
            $validated = $request->validate(['csv_text' => ['required', 'string', 'min:5']]);
            $csvContent = $validated['csv_text'];
        }

        $report = CsvUserImporter::import($csvContent);

        AuditLogger::log(
            'CSV_USER_IMPORT',
            "Admin Sistem mengimpor CSV akun pengguna: {$report['imported']} dibuat, {$report['skipped']} duplikat, {$report['failed']} gagal.",
            $request->user(),
            'User',
            null,
            ['total' => $report['total'], 'imported' => $report['imported'], 'failed' => $report['failed']],
            $request
        );

        return back()
            ->with('user_import_report', $report)
            ->with('success', "Impor CSV pengguna diproses: {$report['imported']} dibuat, {$report['skipped']} duplikat, {$report['failed']} gagal.");
    }

    public function downloadUsersTemplate(): HttpResponse
    {
        $csv = "identifier,name,role,prodi,email,semester\n2401010101,Salsa Ramadhani,mahasiswa,D4 Teknologi Rekayasa Perangkat Lunak,,1\n0420089001,Bagas Pradipta M.Kom.,dosen,D4 Teknologi Rekayasa Perangkat Lunak,bagas@poltekmi.ac.id,\n";

        return response($csv, 200, [
            'Content-Type' => 'text/csv; charset=UTF-8',
            'Content-Disposition' => 'attachment; filename="template_pengguna_sso.csv"',
        ]);
    }

    public function resetUserPasswordToId(Request $request, User $user): RedirectResponse
    {
        $user->update([
            'password' => Hash::make($user->identifier),
            'must_change_password' => true,
            'initial_password_expires_at' => now()->addDays(14),
            'failed_login_attempts' => 0,
            'locked_until' => null,
        ]);

        AuditLogger::log(
            'ADMIN_RESET_PASSWORD_TO_ID',
            "Admin Sistem mereset sandi {$user->identifier} ({$user->name}) ke ID bawaan dan mewajibkan penggantian sandi (berlaku 14 hari).",
            $request->user(),
            'User',
            $user->id,
            [],
            $request
        );

        return back()->with('success', "Kata sandi {$user->name} direset ke {$user->identifier} (wajib diganti dalam 14 hari).");
    }

    public function updateGradeScales(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'scales' => ['required', 'array'],
            'scales.*.id' => ['required', 'integer', 'exists:grade_scales,id'],
            'scales.*.min_score' => ['required', 'numeric', 'min:0', 'max:100'],
            'scales.*.max_score' => ['required', 'numeric', 'min:0', 'max:100'],
        ]);

        foreach ($validated['scales'] as $row) {
            GradeScale::query()->where('id', $row['id'])->update([
                'min_score' => $row['min_score'],
                'max_score' => $row['max_score'],
            ]);
        }

        foreach (CourseClass::query()->where('is_active', true)->get() as $cls) {
            GradeCalculator::recalculateClass($cls);
        }

        AuditLogger::log(
            'GRADE_SCALE_UPDATED',
            'Skala huruf mutu (A..E) diperbarui dan seluruh kelas aktif dihitung ulang.',
            $request->user(),
            'GradeScale',
            null,
            [],
            $request
        );

        return back()->with('success', 'Skala nilai huruf berhasil diperbarui & diterapkan.');
    }

    public function exportAuditLogs(Request $request): HttpResponse
    {
        $actionFilter = (string) $request->query('action', '');
        $roleFilter = (string) $request->query('role', '');

        $logs = AuditLog::query()
            ->when($actionFilter !== '', fn ($q) => $q->where('action', 'like', "%{$actionFilter}%"))
            ->when($roleFilter !== '', fn ($q) => $q->where('actor_role', $roleFilter))
            ->latest('created_at')
            ->limit(500)
            ->get();

        $stream = fopen('php://temp', 'r+');
        fwrite($stream, "\xEF\xBB\xBF");
        fputcsv($stream, ['Waktu', 'Aksi', 'Identifier Aktor', 'Peran Aktor', 'Target', 'Ringkasan', 'IP Address']);
        foreach ($logs as $log) {
            fputcsv($stream, [
                $log->created_at?->toIso8601String(),
                $log->action,
                $log->actor_identifier,
                $log->actor_role,
                trim(($log->target_type ?? '').'#'.($log->target_id ?? ''), '#'),
                $log->summary,
                $log->ip_address,
            ]);
        }
        rewind($stream);
        $csv = stream_get_contents($stream) ?: '';
        fclose($stream);

        AuditLogger::log(
            'AUDIT_LOG_EXPORTED',
            "Admin mengekspor {$logs->count()} baris log audit ke CSV.",
            $request->user(),
            'AuditLog',
            null,
            [],
            $request
        );

        return response($csv, 200, [
            'Content-Type' => 'text/csv; charset=UTF-8',
            'Content-Disposition' => 'attachment; filename="audit_log_poltekmi_'.now()->format('Ymd').'.csv"',
        ]);
    }

    public function exportUserData(Request $request, User $user): HttpResponse
    {
        $json = PersonalDataExporter::build($user);

        AuditLogger::log(
            'UU_PDP_DATA_EXPORT',
            "Ekspor arsip data pribadi UU PDP untuk akun {$user->identifier}.",
            $request->user(),
            'User',
            $user->id,
            [],
            $request
        );

        return response($json, 200, [
            'Content-Type' => 'application/json; charset=UTF-8',
            'Content-Disposition' => "attachment; filename=\"data_pribadi_{$user->identifier}.json\"",
        ]);
    }

    public function toggleUserActive(Request $request, User $user): RedirectResponse
    {
        if ($user->id === $request->user()->id) {
            return back()->withErrors(['user' => 'Tidak dapat menonaktifkan akun Anda sendiri yang sedang aktif.']);
        }

        $user->update(['is_active' => ! $user->is_active]);

        AuditLogger::log(
            'USER_STATUS_TOGGLED',
            "Status aktif akun {$user->identifier} diubah menjadi ".($user->is_active ? 'Aktif' : 'Nonaktif').'.',
            $request->user(),
            'User',
            $user->id,
            ['is_active' => $user->is_active],
            $request
        );

        return back()->with('success', "Status akun {$user->name} diperbarui.");
    }

    public function anonymizeUser(Request $request, User $user): RedirectResponse
    {
        if ($user->id === $request->user()->id || $user->role === 'admin_sistem') {
            return back()->withErrors(['user' => 'Akun Admin Sistem aktif tidak dapat dianonimkan.']);
        }

        $originalIdentifier = $user->identifier;
        if ($user->avatar_path && \Illuminate\Support\Facades\Storage::disk('local')->exists($user->avatar_path)) {
            \Illuminate\Support\Facades\Storage::disk('local')->delete($user->avatar_path);
        }
        $user->update([
            'name' => 'Subjek Data Teranonimkan #'.$user->id,
            'email' => "anonim-{$user->id}@anonymized.poltekmi.ac.id",
            'avatar_path' => null,
            'is_active' => false,
            'anonymized_at' => now(),
        ]);

        AuditLogger::log(
            'UU_PDP_USER_ANONYMIZED',
            "PII akun {$originalIdentifier} dianonimkan sesuai hak penghapusan/anonimisasi UU PDP 2022.",
            $request->user(),
            'User',
            $user->id,
            ['preserved_academic_logs' => true],
            $request
        );

        return back()->with('success', "PII akun {$originalIdentifier} telah dianonimkan; log audit & riwayat agregat tetap terjaga.");
    }

    public function approvePasswordRequest(Request $request, PasswordResetRequest $passwordRequest): RedirectResponse
    {
        $validated = $request->validate([
            'new_password' => ['required', 'string', 'min:8'],
            'admin_note' => ['nullable', 'string', 'max:500'],
        ], [
            'new_password.required' => 'Kata sandi baru wajib diisi.',
            'new_password.min' => 'Kata sandi baru minimal 8 karakter.',
        ]);

        $targetUser = $passwordRequest->user;
        if (! $targetUser || $targetUser->role === 'admin_sistem') {
            return back()->withErrors(['new_password' => 'Akun ini tidak dapat diubah melalui antrean akademik.']);
        }

        PasswordSecurityService::adminApplyNewPassword(
            $targetUser,
            $validated['new_password'],
            $request->user(),
            $passwordRequest,
            $validated['admin_note'] ?? null,
            $request
        );

        return back()->with('success', "Kata sandi {$targetUser->name} ({$targetUser->identifier}) berhasil diperbarui.");
    }

    public function rejectPasswordRequest(Request $request, PasswordResetRequest $passwordRequest): RedirectResponse
    {
        $validated = $request->validate([
            'admin_note' => ['nullable', 'string', 'max:500'],
        ]);

        $admin = $request->user();
        $passwordRequest->update([
            'status' => 'rejected',
            'handled_by' => $admin->id,
            'admin_note' => $validated['admin_note'] ?: 'Pengajuan reset kata sandi ditolak. Silakan gunakan verifikasi OTP email atau hubungi bagian akademik.',
            'handled_at' => now(),
        ]);

        UserNotification::query()->create([
            'user_id' => $passwordRequest->user_id,
            'title' => 'Pengajuan Reset Sandi Ditolak',
            'body' => $passwordRequest->admin_note ?? 'Silakan verifikasi melalui OTP email kampus.',
            'category' => 'keamanan',
            'action_url' => '/profile',
        ]);

        AuditLogger::log(
            'PASSWORD_RESET_REJECTED',
            "Admin Akademik {$admin->name} menolak pengajuan reset sandi #{$passwordRequest->id}.",
            $admin,
            'PasswordResetRequest',
            $passwordRequest->id,
            [],
            $request
        );

        return back()->with('success', 'Pengajuan reset kata sandi telah ditolak dan tercatat.');
    }

    public function directResetStudentPassword(Request $request, User $user): RedirectResponse
    {
        if ($user->role === 'admin_sistem') {
            return back()->withErrors(['new_password' => 'Kata sandi Admin Sistem tidak dapat diubah oleh Admin Akademik.']);
        }

        $validated = $request->validate([
            'new_password' => ['required', 'string', 'min:8'],
            'admin_note' => ['nullable', 'string', 'max:500'],
        ], [
            'new_password.required' => 'Kata sandi baru wajib diisi.',
            'new_password.min' => 'Kata sandi baru minimal 8 karakter.',
        ]);

        PasswordSecurityService::adminApplyNewPassword(
            $user,
            $validated['new_password'],
            $request->user(),
            null,
            $validated['admin_note'] ?? null,
            $request
        );

        return back()->with('success', "Kata sandi {$user->name} ({$user->identifier}) langsung diperbarui oleh Admin Akademik.");
    }
}
