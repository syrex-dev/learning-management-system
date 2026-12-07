<?php

namespace App\Http\Controllers;

use App\Models\AcademicEvent;
use App\Models\AcademicEventCategory;
use App\Models\AcademicPeriod;
use App\Models\AuditLog;
use App\Models\Course;
use App\Models\CourseClass;
use App\Models\CourseSession;
use App\Models\DataRetentionPolicy;
use App\Models\Enrollment;
use App\Models\Grade;
use App\Models\GradeScale;
use App\Models\Material;
use App\Models\PasswordResetRequest;
use App\Models\Program;
use App\Models\ProgramLo;
use App\Models\QuarantinedFile;
use App\Models\Role;
use App\Models\Rps;
use App\Models\User;
use App\Models\UserNotification;
use App\Services\AuditLogger;
use App\Services\CsvEnrollmentImporter;
use App\Services\CsvExportHelper;
use App\Services\CsvStudentImporter;
use App\Services\CsvUserImporter;
use App\Services\FileSecurityScanner;
use App\Services\GradeCalculator;
use App\Services\LmsStorage;
use App\Services\ObeCplService;
use App\Services\PasswordSecurityService;
use App\Services\PersonalDataExporter;
use App\Services\RetentionPurgeService;
use App\Services\SimpleXlsxWriter;
use App\Services\StudentExportService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response as HttpResponse;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

class AdminController extends Controller
{
    public function academicIndex(Request $request): Response
    {
        $actor = $request->user();
        $eventCategories = AcademicEventCategory::orderedList();
        $categoryUsage = AcademicEvent::query()
            ->selectRaw('category, COUNT(*) as total')
            ->groupBy('category')
            ->pluck('total', 'category');
        $categoryLabels = $eventCategories->pluck('name', 'slug')->all();

        $cohortCounts = [];
        foreach (['2023', '2024', '2025', '2026'] as $yr) {
            $prefix = substr($yr, 2, 2);
            $cohortCounts[] = [
                'year' => $yr,
                'count' => User::query()
                    ->where('role', 'mahasiswa')
                    ->where('is_active', true)
                    ->where('identifier', 'like', "{$prefix}%")
                    ->count(),
            ];
        }

        $lecturersList = User::query()
            ->whereIn('role', ['dosen', 'dosen_pa', 'kaprodi'])
            ->withCount(['taughtClasses', 'advisees', 'ledPrograms'])
            ->orderByDesc('is_active')
            ->orderBy('name')
            ->get(['id', 'identifier', 'name', 'email', 'role', 'role_id', 'prodi', 'is_active', 'must_change_password', 'created_at'])
            ->map(fn (User $u) => [
                'id' => $u->id,
                'identifier' => $u->identifier,
                'name' => $u->name,
                'email' => $u->email,
                'role' => $u->role,
                'role_label' => $u->roleLabel(),
                'prodi' => $u->prodi,
                'is_active' => (bool) $u->is_active,
                'must_change_password' => (bool) $u->must_change_password,
                'taught_classes_count' => (int) $u->taught_classes_count,
                'advisees_count' => (int) $u->advisees_count,
                'led_programs_count' => (int) $u->led_programs_count,
            ]);

        return Inertia::render('Admin/Academic', [
            'periods' => AcademicPeriod::query()->withCount(['classes', 'events'])->orderByDesc('code')->get(),
            'cohortStats' => $cohortCounts,
            'programs' => Program::query()->with(['kaprodi:id,name', 'los' => fn ($q) => $q->orderBy('code')])->withCount('courses')->orderBy('code')->get(),
            'courses' => Course::query()->with('program:id,code,name')->withCount('classes')->orderBy('code')->get(),
            'classes' => CourseClass::query()
                ->with(['course:id,code,name,sks', 'dosen:id,name,identifier', 'period:id,code,name'])
                ->withCount(['enrollments' => fn ($q) => $q->where('status', 'aktif')])
                ->orderBy('code')
                ->get(),
            'lecturers' => User::query()->whereIn('role', ['dosen', 'dosen_pa', 'kaprodi'])->where('is_active', true)->orderBy('name')->get(['id', 'name', 'identifier', 'role']),
            'lecturersList' => $lecturersList,
            'canManageAcademic' => $actor->hasPermission('academic.manage'),
            'canManageLecturers' => $actor->hasPermission('academic.lecturers'),
            'cplMatrix' => ObeCplService::buildProgramMatrix(),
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
            'eventCategories' => $eventCategories->map(fn (AcademicEventCategory $cat) => [
                'id' => $cat->id,
                'slug' => $cat->slug,
                'name' => $cat->name,
                'is_holiday_default' => $cat->is_holiday_default,
                'events_count' => (int) ($categoryUsage[$cat->slug] ?? 0),
            ]),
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
                    'category_label' => AcademicEvent::categoryLabel($ev->category, $categoryLabels),
                    'start_date' => $ev->start_date?->toDateString(),
                    'end_date' => ($ev->end_date ?? $ev->start_date)?->toDateString(),
                    'location' => $ev->location,
                    'description' => $ev->description,
                    'is_holiday' => $ev->is_holiday,
                    'is_published' => $ev->is_published,
                ]),
        ]);
    }

    /**
     * Validate period payloads consistently for both creation and editing.
     */
    private function validatePeriodPayload(Request $request, ?AcademicPeriod $ignorePeriod = null): array
    {
        $input = $request->all();
        if ($ignorePeriod && ! array_key_exists('code', $input)) {
            $input['code'] = $ignorePeriod->code;
        }
        if (isset($input['code'])) {
            $input['code'] = trim((string) $input['code']);
        }
        if (isset($input['name'])) {
            $input['name'] = trim((string) $input['name']);
        }

        return validator($input, [
            'code' => ['required', 'string', 'max:20', Rule::unique('academic_periods', 'code')->ignore($ignorePeriod?->id)],
            'name' => ['required', 'string', 'max:120'],
            'start_date' => ['required', 'date'],
            'end_date' => ['required', 'date', 'after_or_equal:start_date'],
            'is_active' => ['nullable', 'boolean'],
            'min_attendance_percent' => ['nullable', 'integer', 'min:50', 'max:100'],
        ], [
            'code.required' => 'Kode periode akademik wajib diisi.',
            'code.unique' => 'Kode periode tersebut sudah terdaftar.',
            'name.required' => 'Nama periode akademik wajib diisi.',
            'start_date.required' => 'Tanggal mulai periode wajib diisi.',
            'end_date.required' => 'Tanggal selesai periode wajib diisi.',
            'end_date.after_or_equal' => 'Tanggal selesai periode harus setelah atau sama dengan tanggal mulai.',
            'min_attendance_percent.min' => 'Ambang minimal kehadiran berada pada rentang 50% s.d. 100%.',
            'min_attendance_percent.max' => 'Ambang minimal kehadiran berada pada rentang 50% s.d. 100%.',
        ])->validate();
    }

    public function storePeriod(Request $request): RedirectResponse
    {
        $validated = $this->validatePeriodPayload($request);
        $makeActive = (bool) ($validated['is_active'] ?? false);

        $period = AcademicPeriod::query()->create([
            'code' => $validated['code'],
            'name' => $validated['name'],
            'start_date' => $validated['start_date'],
            'end_date' => $validated['end_date'],
            'is_active' => $makeActive,
            'min_attendance_percent' => (int) ($validated['min_attendance_percent'] ?? 75),
        ]);

        AuditLogger::log(
            'ACADEMIC_PERIOD_CREATED',
            "Admin Akademik menambahkan periode {$period->code} ({$period->name}: {$validated['start_date']} s.d. {$validated['end_date']})".($makeActive ? ' dan menetapkannya sebagai periode aktif.' : '.'),
            $request->user(),
            'AcademicPeriod',
            $period->id,
            ['code' => $period->code, 'is_active' => $makeActive],
            $request
        );

        return back()->with('success', "Periode akademik {$period->code} ({$period->name}) berhasil ditambahkan.");
    }

    public function updatePeriod(Request $request, AcademicPeriod $period): RedirectResponse
    {
        $validated = $this->validatePeriodPayload($request, $period);

        $period->update([
            'code' => $validated['code'],
            'name' => $validated['name'],
            'start_date' => $validated['start_date'],
            'end_date' => $validated['end_date'],
            'min_attendance_percent' => (int) ($validated['min_attendance_percent'] ?? $period->min_attendance_percent ?? 75),
        ]);

        AuditLogger::log(
            'ACADEMIC_PERIOD_UPDATED',
            "Admin Akademik memperbarui periode {$period->code} ({$period->name}: {$validated['start_date']} s.d. {$validated['end_date']}).",
            $request->user(),
            'AcademicPeriod',
            $period->id,
            $validated,
            $request
        );

        return back()->with('success', "Periode {$period->code} ({$period->name}) berhasil diperbarui.");
    }

    public function destroyPeriod(Request $request, AcademicPeriod $period): RedirectResponse
    {
        if ($period->is_active) {
            return back()->with('error', "Periode aktif {$period->code} ({$period->name}) tidak dapat dihapus. Aktifkan periode lain terlebih dahulu.");
        }

        $classesCount = $period->classes()->count();
        $eventsCount = $period->events()->count();
        if ($classesCount > 0 || $eventsCount > 0) {
            return back()->with(
                'error',
                "Periode {$period->code} ({$period->name}) tidak dapat dihapus karena masih terhubung dengan {$classesCount} kelas kuliah dan {$eventsCount} agenda kalender."
            );
        }

        $code = $period->code;
        $name = $period->name;
        $id = $period->id;
        $period->delete();

        AuditLogger::log(
            'ACADEMIC_PERIOD_DELETED',
            "Admin Akademik menghapus periode kosong {$code} ({$name}).",
            $request->user(),
            'AcademicPeriod',
            $id,
            ['code' => $code, 'name' => $name],
            $request
        );

        return back()->with('success', "Periode {$code} ({$name}) telah dihapus.");
    }

    /**
     * Validate academic calendar event payloads consistently for create and update.
     */
    private function validateAcademicEvent(Request $request): array
    {
        AcademicEventCategory::ensureDefaults();

        $validated = $request->validate([
            'academic_period_id' => ['nullable', 'integer', 'exists:academic_periods,id'],
            'title' => ['required', 'string', 'max:180'],
            'category' => ['required', 'string', 'max:32', Rule::exists('academic_event_categories', 'slug')],
            'start_date' => ['required', 'date'],
            'end_date' => ['nullable', 'date', 'after_or_equal:start_date'],
            'location' => ['nullable', 'string', 'max:120'],
            'description' => ['nullable', 'string', 'max:1000'],
            'is_holiday' => ['nullable', 'boolean'],
            'is_published' => ['nullable', 'boolean'],
        ], [
            'title.required' => 'Judul agenda akademik wajib diisi.',
            'category.exists' => 'Kategori agenda yang dipilih tidak terdaftar.',
            'start_date.required' => 'Tanggal mulai agenda wajib dipilih.',
            'end_date.after_or_equal' => 'Tanggal selesai harus sama dengan atau setelah tanggal mulai.',
        ]);

        $cat = AcademicEventCategory::query()->where('slug', $validated['category'])->first();
        $validated['end_date'] = ($validated['end_date'] ?? null) ?: $validated['start_date'];
        $validated['is_holiday'] = (bool) ($validated['is_holiday'] ?? ($cat?->is_holiday_default ?? false));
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

    public function storeAcademicEventCategory(Request $request): RedirectResponse
    {
        AcademicEventCategory::ensureDefaults();

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:80'],
            'slug' => ['nullable', 'string', 'max:32', 'alpha_dash', Rule::unique('academic_event_categories', 'slug')],
            'is_holiday_default' => ['nullable', 'boolean'],
        ], [
            'name.required' => 'Nama kategori agenda wajib diisi.',
            'slug.unique' => 'Kode slug kategori tersebut sudah digunakan.',
            'slug.alpha_dash' => 'Slug kategori hanya boleh huruf, angka, dan tanda hubung.',
        ]);

        $baseSlug = Str::slug(trim((string) (($validated['slug'] ?? null) ?: $validated['name'])), '-');
        if ($baseSlug === '') {
            $baseSlug = 'kategori';
        }
        $slug = Str::limit($baseSlug, 28, '');
        $suffix = 1;
        while (AcademicEventCategory::query()->where('slug', $slug)->exists()) {
            $suffix++;
            $slug = Str::limit($baseSlug, 24, '')."-{$suffix}";
        }

        $nextOrder = (int) AcademicEventCategory::query()->max('sort_order') + 1;

        $category = AcademicEventCategory::query()->create([
            'slug' => $slug,
            'name' => trim($validated['name']),
            'is_holiday_default' => (bool) ($validated['is_holiday_default'] ?? false),
            'sort_order' => $nextOrder,
        ]);

        AuditLogger::log(
            'ACADEMIC_EVENT_CATEGORY_CREATED',
            "Admin Akademik menambahkan kategori agenda '{$category->name}' ({$category->slug}).",
            $request->user(),
            'AcademicEventCategory',
            $category->id,
            ['slug' => $category->slug, 'is_holiday_default' => $category->is_holiday_default],
            $request
        );

        return back()->with('success', "Kategori agenda \"{$category->name}\" berhasil ditambahkan.");
    }

    public function updateAcademicEventCategory(Request $request, AcademicEventCategory $category): RedirectResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:80'],
            'is_holiday_default' => ['nullable', 'boolean'],
        ], [
            'name.required' => 'Nama kategori agenda wajib diisi.',
        ]);

        $category->update([
            'name' => trim($validated['name']),
            'is_holiday_default' => (bool) ($validated['is_holiday_default'] ?? false),
        ]);

        AuditLogger::log(
            'ACADEMIC_EVENT_CATEGORY_UPDATED',
            "Admin Akademik memperbarui kategori agenda '{$category->name}' ({$category->slug}).",
            $request->user(),
            'AcademicEventCategory',
            $category->id,
            ['name' => $category->name, 'is_holiday_default' => $category->is_holiday_default],
            $request
        );

        return back()->with('success', "Kategori agenda \"{$category->name}\" berhasil diperbarui.");
    }

    public function destroyAcademicEventCategory(Request $request, AcademicEventCategory $category): RedirectResponse
    {
        if (AcademicEventCategory::query()->count() <= 1) {
            return back()->with('error', 'Minimal harus tersisa 1 kategori agenda kalender akademik.');
        }

        $usedCount = AcademicEvent::query()->where('category', $category->slug)->count();
        if ($usedCount > 0) {
            return back()->with(
                'error',
                "Kategori \"{$category->name}\" tidak dapat dihapus karena masih digunakan oleh {$usedCount} agenda kalender."
            );
        }

        $name = $category->name;
        $slug = $category->slug;
        $id = $category->id;
        $category->delete();

        AuditLogger::log(
            'ACADEMIC_EVENT_CATEGORY_DELETED',
            "Admin Akademik menghapus kategori agenda '{$name}' ({$slug}).",
            $request->user(),
            'AcademicEventCategory',
            $id,
            ['slug' => $slug],
            $request
        );

        return back()->with('success', "Kategori agenda \"{$name}\" telah dihapus.");
    }

    public function activatePeriod(Request $request, AcademicPeriod $period): RedirectResponse
    {
        if ($period->is_active) {
            $activeCount = AcademicPeriod::query()->where('is_active', true)->count();
            if ($activeCount <= 1) {
                return back()->with('error', 'Minimal harus ada 1 periode akademik yang tetap aktif.');
            }

            $period->update(['is_active' => false]);

            AuditLogger::log(
                'ACADEMIC_PERIOD_DEACTIVATED',
                "Admin Akademik menonaktifkan periode {$period->code} ({$period->name}).",
                $request->user(),
                'AcademicPeriod',
                $period->id,
                [],
                $request
            );

            return back()->with('success', "Periode {$period->code} ({$period->name}) dinonaktifkan.");
        }

        $period->update(['is_active' => true]);

        AuditLogger::log(
            'ACADEMIC_PERIOD_ACTIVATED',
            "Periode akademik {$period->code} ({$period->name}) diaktifkan.",
            $request->user(),
            'AcademicPeriod',
            $period->id,
            [],
            $request
        );

        return back()->with('success', "Periode {$period->code} ({$period->name}) diaktifkan.");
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

    public function updateClass(Request $request, CourseClass $courseClass): RedirectResponse
    {
        $validated = $request->validate([
            'dosen_id' => ['required', 'integer', 'exists:users,id'],
            'section_name' => ['required', 'string', 'max:32'],
            'schedule_day' => ['required', 'string', 'max:20'],
            'schedule_time' => ['required', 'string', 'max:32'],
            'room' => ['required', 'string', 'max:64'],
            'is_active' => ['nullable', 'boolean'],
        ]);

        $courseClass->update([
            'dosen_id' => $validated['dosen_id'],
            'section_name' => trim($validated['section_name']),
            'schedule_day' => trim($validated['schedule_day']),
            'schedule_time' => trim($validated['schedule_time']),
            'room' => trim($validated['room']),
            'is_active' => array_key_exists('is_active', $validated) ? (bool) $validated['is_active'] : $courseClass->is_active,
        ]);

        AuditLogger::log(
            'CLASS_UPDATED',
            "Admin Akademik memperbarui jadwal/pengampu kelas {$courseClass->code}.",
            $request->user(),
            'CourseClass',
            $courseClass->id,
            [
                'dosen_id' => $courseClass->dosen_id,
                'section_name' => $courseClass->section_name,
                'schedule' => "{$courseClass->schedule_day}, {$courseClass->schedule_time}",
                'room' => $courseClass->room,
            ],
            $request
        );

        return back()->with('success', "Kelas {$courseClass->code} berhasil diperbarui.");
    }

    public function cloneClass(Request $request, CourseClass $courseClass): RedirectResponse
    {
        $validated = $request->validate([
            'academic_period_id' => ['required', 'integer', 'exists:academic_periods,id'],
            'code' => ['required', 'string', 'max:32', 'unique:classes,code'],
            'section_name' => ['required', 'string', 'max:32'],
            'dosen_id' => ['nullable', 'integer', 'exists:users,id'],
            'schedule_day' => ['nullable', 'string', 'max:20'],
            'schedule_time' => ['nullable', 'string', 'max:32'],
            'room' => ['nullable', 'string', 'max:64'],
            'include_materials' => ['boolean'],
        ]);

        $courseClass->load(['rps', 'sessions.materials']);
        $includeMaterials = array_key_exists('include_materials', $validated)
            ? (bool) $validated['include_materials']
            : true;

        $cloned = \DB::transaction(function () use ($courseClass, $validated, $includeMaterials) {
            $newClass = CourseClass::query()->create([
                'academic_period_id' => $validated['academic_period_id'],
                'course_id' => $courseClass->course_id,
                'dosen_id' => ($validated['dosen_id'] ?? null) ?: $courseClass->dosen_id,
                'code' => strtoupper(trim($validated['code'])),
                'section_name' => trim($validated['section_name']),
                'schedule_day' => ($validated['schedule_day'] ?? '') ?: $courseClass->schedule_day,
                'schedule_time' => ($validated['schedule_time'] ?? '') ?: $courseClass->schedule_time,
                'room' => ($validated['room'] ?? '') ?: $courseClass->room,
                'gamification_enabled' => (bool) $courseClass->gamification_enabled,
                'is_active' => true,
            ]);

            if ($courseClass->rps) {
                Rps::query()->create([
                    'class_id' => $newClass->id,
                    'overview' => $courseClass->rps->overview,
                    'cpmk' => $courseClass->rps->cpmk,
                    'weights' => $courseClass->rps->weights,
                    'status' => 'draf',
                ]);
            }

            foreach ($courseClass->sessions->sortBy('session_number') as $sess) {
                $newSession = CourseSession::query()->create([
                    'class_id' => $newClass->id,
                    'session_number' => $sess->session_number,
                    'title' => $sess->title,
                    'sub_cpmk' => $sess->sub_cpmk,
                    'learning_method' => $sess->learning_method,
                    'virtual_meet_url' => $sess->virtual_meet_url,
                    'is_published' => (bool) $sess->is_published,
                    'requires_previous' => (bool) $sess->requires_previous,
                ]);

                if ($includeMaterials) {
                    $disk = LmsStorage::disk();
                    foreach ($sess->materials as $mat) {
                        $clonedExternalUrl = $mat->external_url;
                        if (is_string($clonedExternalUrl) && str_starts_with($clonedExternalUrl, 'materials/') && $disk->exists($clonedExternalUrl)) {
                            $ext = pathinfo($clonedExternalUrl, PATHINFO_EXTENSION);
                            $copyPath = 'materials/clone_'.$newClass->id.'_'.Str::random(8).($ext !== '' ? ".{$ext}" : '');
                            if ($disk->copy($clonedExternalUrl, $copyPath)) {
                                $clonedExternalUrl = $copyPath;
                            }
                        }

                        Material::query()->create([
                            'course_session_id' => $newSession->id,
                            'title' => $mat->title,
                            'type' => $mat->type,
                            'description' => $mat->description,
                            'file_name' => $mat->file_name,
                            'file_size_kb' => $mat->file_size_kb,
                            'external_url' => $clonedExternalUrl,
                            'preview_content' => $mat->preview_content,
                            'status' => 'draf',
                        ]);
                    }
                }
            }

            return $newClass;
        });

        AuditLogger::log(
            'CLASS_CLONED',
            "Admin Akademik mengkloning kelas {$courseClass->code} menjadi {$cloned->code} (RPS & 16 sesi).",
            $request->user(),
            'CourseClass',
            $cloned->id,
            ['source_class_id' => $courseClass->id, 'include_materials' => $includeMaterials],
            $request
        );

        return back()->with('success', "Kelas {$courseClass->code} berhasil dikloning menjadi {$cloned->code} lengkap dengan RPS & 16 pertemuan.");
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

        return back()->with('success', "Mata kuliah {$course->code} - {$course->name} ditambahkan ke katalog.");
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

        return back()->with('success', "Status mata kuliah {$course->code} berhasil diperbarui (riwayat nilai tetap terjaga).");
    }

    public function updateCourse(Request $request, Course $course): RedirectResponse
    {
        $validated = $request->validate([
            'program_id' => ['required', 'integer', 'exists:programs,id'],
            'code' => ['required', 'string', 'max:24', Rule::unique('courses', 'code')->ignore($course->id)],
            'name' => ['required', 'string', 'max:180'],
            'sks' => ['required', 'integer', 'min:1', 'max:6'],
            'semester' => ['required', 'integer', 'min:1', 'max:8'],
            'description' => ['nullable', 'string'],
        ], [
            'code.unique' => 'Kode mata kuliah tersebut sudah digunakan.',
            'name.required' => 'Nama mata kuliah wajib diisi.',
        ]);

        $course->update([
            'program_id' => $validated['program_id'],
            'code' => strtoupper(trim($validated['code'])),
            'name' => trim($validated['name']),
            'sks' => $validated['sks'],
            'semester' => $validated['semester'],
            'description' => $validated['description'] ?? $course->description,
        ]);

        AuditLogger::log(
            'COURSE_UPDATED',
            "Admin Akademik memperbarui mata kuliah {$course->code} ({$course->name}, {$course->sks} SKS, Sem {$course->semester}).",
            $request->user(),
            'Course',
            $course->id,
            ['code' => $course->code, 'sks' => $course->sks, 'semester' => $course->semester],
            $request
        );

        return back()->with('success', "Mata kuliah {$course->code} - {$course->name} berhasil diperbarui.");
    }

    public function destroyCourse(Request $request, Course $course): RedirectResponse
    {
        $classesCount = $course->classes()->count();
        if ($classesCount > 0) {
            return back()->with(
                'error',
                "Mata kuliah {$course->code} tidak dapat dihapus karena masih memiliki {$classesCount} kelas kuliah. Gunakan Nonaktifkan agar riwayat nilai tetap terjaga."
            );
        }

        $code = $course->code;
        $name = $course->name;
        $id = $course->id;
        $course->delete();

        AuditLogger::log(
            'COURSE_DELETED',
            "Admin Akademik menghapus mata kuliah kosong {$code} ({$name}).",
            $request->user(),
            'Course',
            $id,
            ['code' => $code],
            $request
        );

        return back()->with('success', "Mata kuliah {$code} ({$name}) telah dihapus.");
    }

    public function enrollmentImportIndex(Request $request): Response
    {
        $classes = CourseClass::query()
            ->with(['course:id,code,name,program_id', 'period:id,code,name'])
            ->withCount(['enrollments as enrolled_count' => fn ($q) => $q->where('status', 'aktif')])
            ->where('is_active', true)
            ->orderBy('code')
            ->get(['id', 'academic_period_id', 'course_id', 'code', 'section_name']);

        $programs = Program::query()
            ->where('is_active', true)
            ->orderBy('name')
            ->get(['id', 'code', 'name', 'degree']);

        $filters = [
            'scope' => (string) $request->query('scope', 'all'),
            'prodi' => (string) $request->query('prodi', ''),
            'class_id' => (string) $request->query('class_id', ''),
            'gender' => (string) $request->query('gender', 'all'),
            'city' => (string) $request->query('city', 'all'),
            'district' => (string) $request->query('district', 'all'),
            'village' => (string) $request->query('village', 'all'),
            'address' => trim((string) $request->query('address', '')),
            'cohort_year' => (string) $request->query('cohort_year', 'all'),
            'semester' => (string) $request->query('semester', 'all'),
            'status' => (string) $request->query('status', 'all'),
            'search' => trim((string) $request->query('search', '')),
        ];
        $perPage = max(10, min(100, (int) $request->query('per_page', 12)));
        $refSearch = trim((string) $request->query('ref_search', ''));

        $filteredQuery = StudentExportService::filteredQuery($filters);
        $maleCount = (clone $filteredQuery)->where('gender', 'L')->count();
        $femaleCount = (clone $filteredQuery)->where('gender', 'P')->count();
        $uniqueCitiesCount = (clone $filteredQuery)->whereNotNull('city')->where('city', '!=', '')->distinct('city')->count('city');

        $paginator = $filteredQuery
            ->orderBy('identifier')
            ->paginate($perPage, [
                'id', 'identifier', 'name', 'email', 'prodi', 'semester', 'cohort_year',
                'gender', 'phone', 'city', 'district', 'village', 'address', 'advisor_id', 'is_active',
            ])
            ->withQueryString();

        $mappedStudents = collect($paginator->items())->map(function (User $s) {
            $activeEnrollments = $s->enrollments->filter(fn ($e) => $e->courseClass !== null);

            return [
                'id' => $s->id,
                'identifier' => $s->identifier,
                'name' => $s->name,
                'email' => $s->email,
                'prodi' => $s->prodi,
                'semester' => $s->semester,
                'cohort_year' => $s->cohort_year,
                'gender' => $s->gender,
                'phone' => $s->phone,
                'city' => $s->city,
                'district' => $s->district,
                'village' => $s->village,
                'address' => $s->address,
                'advisor_name' => $s->advisor?->name,
                'is_active' => $s->is_active,
                'class_ids' => $activeEnrollments->pluck('courseClass.id')->values()->all(),
                'class_codes' => $activeEnrollments->pluck('courseClass.code')->values()->all(),
            ];
        })->values();

        $refStudents = User::query()
            ->where('role', 'mahasiswa')
            ->where('is_active', true)
            ->when($refSearch !== '', function ($q) use ($refSearch) {
                $like = '%'.strtolower($refSearch).'%';
                $q->where(fn ($sub) => $sub->whereRaw('LOWER(identifier) LIKE ?', [$like])
                    ->orWhereRaw('LOWER(name) LIKE ?', [$like])
                    ->orWhereRaw("LOWER(COALESCE(prodi, '')) LIKE ?", [$like]));
            })
            ->orderBy('identifier')
            ->limit(60)
            ->get(['id', 'identifier', 'name', 'prodi', 'is_active']);

        $cities = User::query()->where('role', 'mahasiswa')->whereNotNull('city')->where('city', '!=', '')->distinct()->orderBy('city')->pluck('city')->values()->all();
        $districts = User::query()
            ->where('role', 'mahasiswa')
            ->whereNotNull('district')
            ->where('district', '!=', '')
            ->when($filters['city'] !== '' && $filters['city'] !== 'all', fn ($q) => $q->where('city', $filters['city']))
            ->distinct()
            ->orderBy('district')
            ->pluck('district')
            ->values()
            ->all();
        $villages = User::query()
            ->where('role', 'mahasiswa')
            ->whereNotNull('village')
            ->where('village', '!=', '')
            ->when($filters['city'] !== '' && $filters['city'] !== 'all', fn ($q) => $q->where('city', $filters['city']))
            ->when($filters['district'] !== '' && $filters['district'] !== 'all', fn ($q) => $q->where('district', $filters['district']))
            ->distinct()
            ->orderBy('village')
            ->pluck('village')
            ->values()
            ->all();
        $cohortStats = User::query()
            ->where('role', 'mahasiswa')
            ->whereNotNull('cohort_year')
            ->selectRaw('cohort_year, COUNT(*) as cnt')
            ->groupBy('cohort_year')
            ->orderByDesc('cohort_year')
            ->pluck('cnt', 'cohort_year')
            ->all();
        $cohorts = array_map('intval', array_keys($cohortStats));

        $rosterClassId = (int) $request->query('roster_class_id', $classes->first()?->id ?? 0);
        $classEnrollments = $rosterClassId > 0
            ? Enrollment::query()
                ->with('student:id,identifier,name,prodi')
                ->where('class_id', $rosterClassId)
                ->orderByRaw("CASE status WHEN 'aktif' THEN 1 ELSE 2 END")
                ->orderByDesc('enrolled_at')
                ->get()
                ->map(fn (Enrollment $e) => [
                    'id' => $e->id,
                    'class_id' => $e->class_id,
                    'student_id' => $e->student_id,
                    'student_identifier' => $e->student?->identifier ?? '-',
                    'student_name' => $e->student?->name ?? '-',
                    'student_prodi' => $e->student?->prodi ?? '-',
                    'status' => $e->status,
                    'source' => $e->source ?? 'csv_import',
                    'enrolled_at' => $e->enrolled_at?->toIso8601String(),
                ])
                ->values()
            : collect();

        return Inertia::render('Admin/EnrollmentImport', [
            'classes' => $classes,
            'rosterClassId' => $rosterClassId,
            'classEnrollments' => $classEnrollments,
            'programs' => $programs,
            'students' => $mappedStudents,
            'studentsPagination' => [
                'current_page' => $paginator->currentPage(),
                'last_page' => $paginator->lastPage(),
                'per_page' => $paginator->perPage(),
                'total' => $paginator->total(),
            ],
            'refStudents' => $refStudents,
            'directoryStats' => [
                'total_all' => User::query()->where('role', 'mahasiswa')->count(),
                'filtered_total' => $paginator->total(),
                'male' => $maleCount,
                'female' => $femaleCount,
                'unique_cities' => $uniqueCitiesCount,
            ],
            'cohortStats' => $cohortStats,
            'filters' => array_merge($filters, [
                'per_page' => $perPage,
                'ref_search' => $refSearch,
                'tab' => (string) $request->query('tab', ''),
            ]),
            'cities' => $cities,
            'districts' => $districts,
            'villages' => $villages,
            'cohorts' => $cohorts,
            'exportColumns' => StudentExportService::availableColumns(),
            'canImportStudents' => $request->user()?->hasPermission('enrollment.import') ?? false,
            'canExportStudents' => $request->user()?->hasPermission('students.export') ?? false,
            'lastReport' => $request->session()->get('import_report'),
            'lastStudentReport' => $request->session()->get('student_import_report'),
        ]);
    }

    public function runEnrollmentImport(Request $request): RedirectResponse
    {
        $csvContent = '';
        if ($request->hasFile('csv_file')) {
            $request->validate(['csv_file' => ['file', 'mimes:csv,txt', 'max:4096']]);
            $scanError = FileSecurityScanner::scan($request->file('csv_file'), ['csv', 'txt'], $request->user(), $request);
            if ($scanError !== null) {
                return back()->withErrors(['csv_file' => $scanError]);
            }
            $csvContent = (string) file_get_contents($request->file('csv_file')->getRealPath());
        } else {
            $validated = $request->validate(['csv_text' => ['required', 'string', 'min:5']]);
            $csvContent = $validated['csv_text'];
        }

        $defaultClassCode = (string) $request->input('default_class_code', '');
        $report = CsvEnrollmentImporter::import($csvContent, $defaultClassCode);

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
            ->with('success', "Impor CSV peserta kelas diproses: {$report['imported']} terdaftar, {$report['skipped']} duplikat, {$report['failed']} gagal.");
    }

    public function storeManualEnrollment(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'class_id' => ['required', 'integer', 'exists:classes,id'],
            'student_id' => ['required', 'integer', 'exists:users,id'],
        ]);

        $courseClass = CourseClass::query()->findOrFail($validated['class_id']);
        $student = User::query()->where('role', 'mahasiswa')->find($validated['student_id']);
        if (! $student) {
            return back()->withErrors(['student_id' => 'Pengguna yang dipilih bukan akun mahasiswa.']);
        }

        $existing = Enrollment::query()
            ->where('class_id', $courseClass->id)
            ->where('student_id', $student->id)
            ->first();

        if ($existing) {
            if ($existing->status === 'aktif') {
                return back()->withErrors(['student_id' => "{$student->name} ({$student->identifier}) sudah terdaftar aktif pada kelas {$courseClass->code}."]);
            }
            if ($existing->source === 'siakad') {
                return back()->withErrors(['student_id' => 'Data pendaftaran dari sinkronisasi SIAKAD bersifat hanya-baca dan hanya dapat diubah melalui sistem SIAKAD.']);
            }
            $existing->update([
                'status' => 'aktif',
                'enrolled_at' => now(),
            ]);
            $enrollment = $existing;
        } else {
            $enrollment = Enrollment::query()->create([
                'class_id' => $courseClass->id,
                'student_id' => $student->id,
                'status' => 'aktif',
                'source' => 'manual',
                'enrolled_at' => now(),
            ]);
        }

        Grade::query()->firstOrCreate(
            ['class_id' => $courseClass->id, 'student_id' => $student->id],
            [
                'presensi_score' => 100,
                'tugas_score' => 0,
                'kuis_score' => 0,
                'uts_score' => 0,
                'uas_score' => 0,
                'final_score' => 0,
                'letter_grade' => 'E',
            ]
        );

        GradeCalculator::recalculateClass($courseClass);

        AuditLogger::log(
            'ENROLLMENT_MANUAL_ADDED',
            "Admin mendaftarkan {$student->name} ({$student->identifier}) secara manual ke kelas {$courseClass->code}.",
            $request->user(),
            'Enrollment',
            $enrollment->id,
            ['class_id' => $courseClass->id, 'student_id' => $student->id],
            $request
        );

        return back()->with('success', "{$student->name} ({$student->identifier}) berhasil didaftarkan ke kelas {$courseClass->code}.");
    }

    public function toggleEnrollmentStatus(Request $request, Enrollment $enrollment): RedirectResponse
    {
        if ($enrollment->source === 'siakad') {
            return back()->withErrors([
                'enrollment' => 'Data peserta hasil sinkronisasi SIAKAD bersifat hanya-baca dan hanya dapat diubah melalui sistem SIAKAD.',
            ]);
        }

        $enrollment->loadMissing(['student:id,name,identifier', 'courseClass:id,code']);
        $nextStatus = $enrollment->status === 'aktif' ? 'nonaktif' : 'aktif';
        $enrollment->update(['status' => $nextStatus]);

        if ($nextStatus === 'aktif' && $enrollment->courseClass) {
            GradeCalculator::recalculateClass($enrollment->courseClass);
        }

        AuditLogger::log(
            'ENROLLMENT_STATUS_UPDATED',
            "Status kepesertaan {$enrollment->student?->name} ({$enrollment->student?->identifier}) di kelas {$enrollment->courseClass?->code} diubah menjadi {$nextStatus} (riwayat nilai & presensi tetap terjaga).",
            $request->user(),
            'Enrollment',
            $enrollment->id,
            ['status' => $nextStatus, 'source' => $enrollment->source],
            $request
        );

        return back()->with(
            'success',
            $nextStatus === 'nonaktif'
                ? "Kepesertaan {$enrollment->student?->name} di kelas {$enrollment->courseClass?->code} dibatalkan (riwayat nilai & presensi tetap aman)."
                : "Kepesertaan {$enrollment->student?->name} di kelas {$enrollment->courseClass?->code} diaktifkan kembali."
        );
    }

    public function downloadEnrollmentTemplate(): HttpResponse
    {
        $csv = "nim,kode_kelas\n2401010099,TRM401-A\n2301010011,TRPL401-A\n9999999999,TRPL401-A\n";

        return response($csv, 200, [
            'Content-Type' => 'text/csv; charset=UTF-8',
            'Content-Disposition' => 'attachment; filename="template_enrollment_lms.csv"',
        ]);
    }

    public function runStudentImport(Request $request): RedirectResponse
    {
        $csvContent = '';
        if ($request->hasFile('csv_file')) {
            $request->validate(['csv_file' => ['file', 'mimes:csv,txt', 'max:4096']]);
            $scanError = FileSecurityScanner::scan($request->file('csv_file'), ['csv', 'txt'], $request->user(), $request);
            if ($scanError !== null) {
                return back()->withErrors(['csv_file' => $scanError]);
            }
            $csvContent = (string) file_get_contents($request->file('csv_file')->getRealPath());
        } else {
            $validated = $request->validate(['csv_text' => ['required', 'string', 'min:5']]);
            $csvContent = $validated['csv_text'];
        }

        $updateExisting = $request->boolean('update_existing');
        $defaultClassCode = (string) $request->input('default_class_code', '');
        $report = CsvStudentImporter::import($csvContent, $updateExisting, $defaultClassCode);

        AuditLogger::log(
            'CSV_STUDENT_IMPORT',
            "Impor CSV data mahasiswa selesai: {$report['imported']} baru, {$report['updated']} diperbarui, {$report['skipped']} duplikat, {$report['failed']} gagal.",
            $request->user(),
            'User',
            null,
            [
                'total' => $report['total'],
                'imported' => $report['imported'],
                'updated' => $report['updated'],
                'failed' => $report['failed'],
                'enrolled' => $report['enrolled'],
            ],
            $request
        );

        return back()
            ->with('student_import_report', $report)
            ->with('success', "Impor mahasiswa selesai: {$report['imported']} dibuat, {$report['updated']} diperbarui, {$report['enrolled']} masuk kelas, {$report['failed']} gagal.");
    }

    public function downloadStudentTemplate(): HttpResponse
    {
        $csv = "\xEF\xBB\xBF"."nim,nama,prodi,angkatan,semester,jenis_kelamin,kota,kecamatan,desa,alamat,no_hp,email,kode_kelas\n"
            ."2601010051,Naufal Hakim,TRPL,2026,1,L,Bandung,Coblong,Dago,\"Jl. Ganesha No. 12, Dago, Coblong, Bandung\",081234560051,,TRPL101-A\n"
            ."2602010052,Zahra Puspita,TRM,2026,1,P,Cimahi,Cimahi Utara,Cibabat,\"Jl. Kolonel Masturi No. 45, Cibabat, Cimahi Utara\",081234560052,zahra.puspita@poltekmi.ac.id,TRM101-A\n";

        return response($csv, 200, [
            'Content-Type' => 'text/csv; charset=UTF-8',
            'Content-Disposition' => 'attachment; filename="template_impor_mahasiswa_poltekmi.csv"',
        ]);
    }

    public function quickStoreStudent(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'identifier' => ['required', 'string', 'max:32', 'unique:users,identifier'],
            'name' => ['required', 'string', 'max:160'],
            'prodi' => ['required', 'string', 'max:160'],
            'cohort_year' => ['required', 'integer', 'min:2000', 'max:2100'],
            'semester' => ['required', 'integer', 'min:1', 'max:8'],
            'gender' => ['required', Rule::in(['L', 'P'])],
            'city' => ['nullable', 'string', 'max:100'],
            'district' => ['nullable', 'string', 'max:100'],
            'village' => ['nullable', 'string', 'max:100'],
            'address' => ['nullable', 'string', 'max:500'],
            'phone' => ['nullable', 'string', 'max:32'],
            'email' => ['nullable', 'email', 'max:180', 'unique:users,email'],
            'class_code' => ['nullable', 'string', 'max:32'],
        ]);

        $nim = trim($validated['identifier']);
        $email = ! empty($validated['email']) ? trim($validated['email']) : strtolower($nim).'@poltekmi.ac.id';
        if (User::query()->where('email', $email)->exists()) {
            return back()->withErrors(['email' => "Email {$email} sudah digunakan oleh akun lain."]);
        }

        $roleMhs = Role::query()->where('slug', 'mahasiswa')->first();
        $student = User::query()->create([
            'sso_sub' => 'oidc-mhs-'.strtolower($nim),
            'identifier' => $nim,
            'name' => trim($validated['name']),
            'email' => $email,
            'role' => 'mahasiswa',
            'role_id' => $roleMhs?->id,
            'prodi' => $validated['prodi'],
            'semester' => (int) $validated['semester'],
            'cohort_year' => (int) $validated['cohort_year'],
            'gender' => $validated['gender'],
            'city' => isset($validated['city']) && trim($validated['city']) !== '' ? trim($validated['city']) : null,
            'district' => isset($validated['district']) && trim($validated['district']) !== '' ? trim($validated['district']) : null,
            'village' => isset($validated['village']) && trim($validated['village']) !== '' ? trim($validated['village']) : null,
            'address' => isset($validated['address']) && trim($validated['address']) !== '' ? trim($validated['address']) : null,
            'phone' => isset($validated['phone']) && trim($validated['phone']) !== '' ? trim($validated['phone']) : null,
            'is_active' => true,
            'must_change_password' => true,
            'initial_password_expires_at' => now()->addDays(14),
            'password' => Hash::make($nim),
        ]);

        $enrolledText = '';
        if (! empty($validated['class_code'])) {
            $cls = CourseClass::query()->where('code', trim($validated['class_code']))->where('is_active', true)->first();
            if ($cls) {
                Enrollment::query()->updateOrCreate(
                    ['class_id' => $cls->id, 'student_id' => $student->id],
                    ['status' => 'aktif', 'source' => 'manual_admin', 'enrolled_at' => now()]
                );
                Grade::query()->firstOrCreate(
                    ['class_id' => $cls->id, 'student_id' => $student->id],
                    ['presensi_score' => 100, 'final_score' => 0, 'letter_grade' => 'E']
                );
                GradeCalculator::recalculateClass($cls);
                $enrolledText = " & didaftarkan ke kelas {$cls->code}";
            }
        }

        AuditLogger::log(
            'STUDENT_CREATED',
            "Admin menambahkan mahasiswa {$student->identifier} ({$student->name}){$enrolledText}.",
            $request->user(),
            'User',
            $student->id,
            ['prodi' => $student->prodi, 'gender' => $student->gender, 'city' => $student->city],
            $request
        );

        return back()->with('success', "Mahasiswa {$student->name} ({$student->identifier}) berhasil ditambahkan{$enrolledText}.");
    }

    public function exportStudents(Request $request): HttpResponse
    {
        $format = strtolower((string) $request->query('format', 'xlsx')) === 'csv' ? 'csv' : 'xlsx';
        $filters = $request->only([
            'scope', 'prodi', 'class_id', 'gender', 'city', 'district', 'village', 'address',
            'cohort_year', 'semester', 'status', 'search',
        ]);

        $rawCols = $request->query('columns');
        $requestedColumns = null;
        if (is_string($rawCols) && trim($rawCols) !== '') {
            $requestedColumns = array_map('trim', explode(',', $rawCols));
        } elseif (is_array($rawCols)) {
            $requestedColumns = $rawCols;
        }

        $dataset = StudentExportService::buildDataset($filters, $requestedColumns);

        $scopeSuffix = 'semua';
        if (($filters['scope'] ?? '') === 'class' && ! empty($filters['class_id'])) {
            $cls = CourseClass::query()->find((int) $filters['class_id']);
            $scopeSuffix = $cls ? 'kelas_'.Str::slug($cls->code, '_') : 'kelas';
        } elseif (($filters['scope'] ?? '') === 'prodi' && ! empty($filters['prodi'])) {
            $scopeSuffix = 'prodi_'.Str::slug((string) $filters['prodi'], '_');
        } elseif (($filters['scope'] ?? '') === 'cohort' && ! empty($filters['cohort_year'])) {
            $scopeSuffix = 'angkatan_'.preg_replace('/[^0-9]/', '', (string) $filters['cohort_year']);
        }

        $stamp = now()->format('Ymd_His');
        $filename = "data_mahasiswa_{$scopeSuffix}_{$stamp}.{$format}";

        AuditLogger::log(
            'STUDENT_DATA_EXPORTED',
            "Ekspor {$dataset['count']} data mahasiswa ({$format}) dengan filter cakupan {$scopeSuffix}.",
            $request->user(),
            'User',
            null,
            array_merge($filters, ['format' => $format, 'count' => $dataset['count']]),
            $request
        );

        if ($format === 'csv') {
            $csv = StudentExportService::toCsv($dataset['headers'], $dataset['rows']);

            return response($csv, 200, [
                'Content-Type' => 'text/csv; charset=UTF-8',
                'Content-Disposition' => "attachment; filename=\"{$filename}\"",
            ]);
        }

        $xlsx = SimpleXlsxWriter::build('Data Mahasiswa', array_merge([$dataset['headers']], $dataset['rows']));

        return response($xlsx, 200, [
            'Content-Type' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'Content-Disposition' => "attachment; filename=\"{$filename}\"",
        ]);
    }

    public function auditLogsIndex(Request $request): Response
    {
        $actionFilter = (string) $request->query('action', '');
        $roleFilter = (string) $request->query('role', '');
        $searchFilter = trim((string) $request->query('search', ''));
        $perPage = max(10, min(100, (int) $request->query('per_page', 15)));

        $paginator = AuditLog::query()
            ->when($actionFilter !== '', fn ($q) => $q->whereRaw('LOWER(action) LIKE ?', ['%'.strtolower($actionFilter).'%']))
            ->when($roleFilter !== '', fn ($q) => $q->where('actor_role', $roleFilter))
            ->when($searchFilter !== '', function ($q) use ($searchFilter) {
                $like = '%'.strtolower($searchFilter).'%';
                $q->where(function ($sub) use ($like) {
                    $sub->whereRaw("LOWER(COALESCE(actor_identifier, '')) LIKE ?", [$like])
                        ->orWhereRaw("LOWER(COALESCE(summary, '')) LIKE ?", [$like])
                        ->orWhereRaw("LOWER(COALESCE(action, '')) LIKE ?", [$like])
                        ->orWhereRaw("LOWER(COALESCE(ip_address, '')) LIKE ?", [$like]);
                });
            })
            ->latest('created_at')
            ->paginate($perPage)
            ->withQueryString();

        $distinctActions = AuditLog::query()->select('action')->distinct()->orderBy('action')->pluck('action');

        return Inertia::render('Admin/AuditLogs', [
            'logs' => $paginator->items(),
            'logsPagination' => [
                'current_page' => $paginator->currentPage(),
                'last_page' => $paginator->lastPage(),
                'per_page' => $paginator->perPage(),
                'total' => $paginator->total(),
            ],
            'distinctActions' => $distinctActions,
            'canExportAuditLogs' => $request->user()?->hasPermission('audit.export') ?? false,
            'filters' => [
                'action' => $actionFilter,
                'role' => $roleFilter,
                'search' => $searchFilter,
                'per_page' => $perPage,
            ],
        ]);
    }

    public function privacyIndex(Request $request): Response
    {
        DataRetentionPolicy::ensureDefaults();

        $search = trim((string) $request->query('search', ''));
        $filter = (string) $request->query('filter', 'all');
        $perPage = max(10, min(100, (int) $request->query('per_page', 12)));

        $paginator = User::query()
            ->when($filter === 'pending_pdp', fn ($q) => $q->whereNull('privacy_accepted_at'))
            ->when($filter === 'inactive', fn ($q) => $q->where('is_active', false))
            ->when($search !== '', function ($q) use ($search) {
                $like = '%'.strtolower($search).'%';
                $q->where(function ($sub) use ($like) {
                    $sub->whereRaw('LOWER(identifier) LIKE ?', [$like])
                        ->orWhereRaw('LOWER(name) LIKE ?', [$like])
                        ->orWhereRaw('LOWER(email) LIKE ?', [$like])
                        ->orWhereRaw('LOWER(role) LIKE ?', [$like]);
                });
            })
            ->orderBy('role')
            ->orderBy('identifier')
            ->paginate($perPage, ['id', 'identifier', 'name', 'email', 'role', 'prodi', 'privacy_accepted_at', 'is_active', 'anonymized_at'])
            ->withQueryString();

        return Inertia::render('Admin/Privacy', [
            'users' => $paginator->items(),
            'privacyPagination' => [
                'current_page' => $paginator->currentPage(),
                'last_page' => $paginator->lastPage(),
                'per_page' => $paginator->perPage(),
                'total' => $paginator->total(),
            ],
            'privacyStats' => [
                'total' => User::query()->count(),
                'pending_pdp' => User::query()->whereNull('privacy_accepted_at')->count(),
                'inactive' => User::query()->where('is_active', false)->count(),
            ],
            'filters' => [
                'search' => $search,
                'filter' => $filter,
                'per_page' => $perPage,
            ],
            'retentionPolicies' => DataRetentionPolicy::query()->with('updater:id,name')->orderBy('id')->get(),
            'quarantinedFiles' => QuarantinedFile::query()
                ->with(['uploader:id,name,identifier', 'reviewer:id,name'])
                ->latest()
                ->limit(100)
                ->get(),
            'canManagePrivacy' => $request->user()?->hasPermission('privacy.manage') ?? false,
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
            'code' => ['nullable', 'string', 'max:20', Rule::unique('programs', 'code')->ignore($program->id)],
            'name' => ['required', 'string', 'max:160'],
            'degree' => ['required', 'in:D3,D4,S1,S2'],
            'kaprodi_id' => ['nullable', 'integer', 'exists:users,id'],
            'is_active' => ['boolean'],
        ]);

        $program->update([
            'code' => strtoupper(trim((string) (($validated['code'] ?? null) ?: $program->code))),
            'name' => trim($validated['name']),
            'degree' => $validated['degree'],
            'kaprodi_id' => $validated['kaprodi_id'] ?? null,
            'is_active' => array_key_exists('is_active', $validated) ? (bool) $validated['is_active'] : $program->is_active,
        ]);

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

    public function destroyProgram(Request $request, Program $program): RedirectResponse
    {
        $coursesCount = $program->courses()->count();
        if ($coursesCount > 0) {
            return back()->with(
                'error',
                "Program studi {$program->code} tidak dapat dihapus karena masih memiliki {$coursesCount} mata kuliah."
            );
        }

        $code = $program->code;
        $name = $program->name;
        $id = $program->id;
        $program->delete();

        AuditLogger::log(
            'PROGRAM_DELETED',
            "Admin Akademik menghapus program studi kosong {$code} ({$name}).",
            $request->user(),
            'Program',
            $id,
            ['code' => $code],
            $request
        );

        return back()->with('success', "Program studi {$code} ({$name}) telah dihapus.");
    }

    public function storeProgramLo(Request $request, Program $program): RedirectResponse
    {
        $validated = $request->validate([
            'code' => ['required', 'string', 'max:24'],
            'description' => ['required', 'string', 'min:5', 'max:1000'],
        ]);

        $code = strtoupper(trim($validated['code']));
        $exists = $program->los()->where('code', $code)->exists();
        if ($exists) {
            return back()->withErrors([
                'code' => "Kode CPL {$code} sudah terdaftar pada prodi {$program->code}.",
            ]);
        }

        $lo = $program->los()->create([
            'code' => $code,
            'description' => trim($validated['description']),
        ]);

        AuditLogger::log(
            'PROGRAM_LO_CREATED',
            "Menambahkan CPL {$lo->code} pada program studi {$program->code}.",
            $request->user(),
            'ProgramLo',
            $lo->id,
            ['program_id' => $program->id, 'code' => $lo->code],
            $request
        );

        return back()->with('success', "CPL {$lo->code} berhasil ditambahkan ke {$program->code}.");
    }

    public function destroyProgramLo(Request $request, ProgramLo $programLo): RedirectResponse
    {
        $code = $programLo->code;
        $id = $programLo->id;
        $programId = $programLo->program_id;
        $programLo->delete();

        AuditLogger::log(
            'PROGRAM_LO_DELETED',
            "Menghapus CPL {$code} dari program studi.",
            $request->user(),
            'ProgramLo',
            $id,
            ['program_id' => $programId, 'code' => $code],
            $request
        );

        return back()->with('success', "CPL {$code} berhasil dihapus.");
    }

    public function storeLecturer(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'identifier' => ['required', 'string', 'max:32', 'unique:users,identifier'],
            'name' => ['required', 'string', 'max:160'],
            'email' => ['nullable', 'email', 'max:180', 'unique:users,email'],
            'role' => ['required', 'in:dosen,dosen_pa,kaprodi'],
            'prodi' => ['required', 'string', 'max:160'],
        ], [
            'identifier.required' => 'NIDN / ID Dosen wajib diisi.',
            'identifier.unique' => 'NIDN / ID Dosen tersebut sudah terdaftar.',
            'name.required' => 'Nama lengkap dosen wajib diisi.',
            'email.unique' => 'Email kampus tersebut sudah digunakan akun lain.',
            'role.in' => 'Peran hanya boleh Dosen Pengampu, Dosen PA, atau Kaprodi.',
        ]);

        $identifier = trim($validated['identifier']);
        $email = ! empty($validated['email']) ? trim($validated['email']) : strtolower($identifier).'@poltekmi.ac.id';

        if (User::query()->where('email', $email)->exists()) {
            return back()->withErrors(['email' => "Email {$email} sudah digunakan oleh akun lain."]);
        }

        $roleModel = Role::query()->where('slug', $validated['role'])->first();

        $lecturer = User::query()->create([
            'sso_sub' => 'oidc-'.strtolower($validated['role']).'-'.strtolower($identifier),
            'identifier' => $identifier,
            'name' => trim($validated['name']),
            'email' => $email,
            'role' => $validated['role'],
            'role_id' => $roleModel?->id,
            'prodi' => trim($validated['prodi']),
            'is_active' => true,
            'must_change_password' => true,
            'initial_password_expires_at' => now()->addDays(14),
            'password' => Hash::make($identifier),
        ]);

        AuditLogger::log(
            'LECTURER_CREATED',
            "Admin Akademik menambahkan dosen {$lecturer->identifier} ({$lecturer->name}) sebagai {$lecturer->roleLabel()}.",
            $request->user(),
            'User',
            $lecturer->id,
            ['role' => $lecturer->role, 'prodi' => $lecturer->prodi],
            $request
        );

        return back()->with('success', "Dosen {$lecturer->name} ({$lecturer->identifier}) ditambahkan. Sandi awal = ID dan berlaku 14 hari.");
    }

    public function updateLecturer(Request $request, User $user): RedirectResponse
    {
        abort_unless(in_array($user->role, ['dosen', 'dosen_pa', 'kaprodi'], true), 403);
        $actor = $request->user();
        if ($actor->roleLevel() !== 1 && $user->roleLevel() <= $actor->roleLevel()) {
            abort(403, 'Anti-eskalasi: Anda tidak berwenang mengubah akun dosen pada level otoritas ini.');
        }

        $validated = $request->validate([
            'identifier' => ['required', 'string', 'max:32', Rule::unique('users', 'identifier')->ignore($user->id)],
            'name' => ['required', 'string', 'max:160'],
            'email' => ['required', 'email', 'max:180', Rule::unique('users', 'email')->ignore($user->id)],
            'role' => ['required', 'in:dosen,dosen_pa,kaprodi'],
            'prodi' => ['required', 'string', 'max:160'],
        ], [
            'identifier.unique' => 'NIDN / ID Dosen tersebut sudah dipakai akun lain.',
            'email.unique' => 'Email tersebut sudah dipakai akun lain.',
            'role.in' => 'Peran hanya boleh Dosen Pengampu, Dosen PA, atau Kaprodi.',
        ]);

        $roleModel = Role::query()->where('slug', $validated['role'])->first();

        $user->update([
            'identifier' => trim($validated['identifier']),
            'name' => trim($validated['name']),
            'email' => trim($validated['email']),
            'role' => $validated['role'],
            'role_id' => $roleModel?->id,
            'prodi' => trim($validated['prodi']),
        ]);

        AuditLogger::log(
            'LECTURER_UPDATED',
            "Admin Akademik memperbarui data dosen {$user->identifier} ({$user->name} · {$user->roleLabel()}).",
            $request->user(),
            'User',
            $user->id,
            ['role' => $user->role, 'prodi' => $user->prodi],
            $request
        );

        return back()->with('success', "Data dosen {$user->name} berhasil diperbarui.");
    }

    public function toggleLecturerActive(Request $request, User $user): RedirectResponse
    {
        abort_unless(in_array($user->role, ['dosen', 'dosen_pa', 'kaprodi'], true), 403);
        $actor = $request->user();
        if ($user->id === $actor->id || ($actor->roleLevel() !== 1 && $user->roleLevel() <= $actor->roleLevel())) {
            abort(403, 'Anti-eskalasi: Anda tidak berwenang mengubah status aktif akun ini.');
        }

        $user->update(['is_active' => ! $user->is_active]);
        if (! $user->is_active && config('session.driver') === 'database') {
            DB::table(config('session.table', 'sessions'))->where('user_id', $user->id)->delete();
        }

        AuditLogger::log(
            'LECTURER_STATUS_TOGGLED',
            "Status dosen {$user->identifier} ({$user->name}) diubah menjadi ".($user->is_active ? 'Aktif' : 'Nonaktif').'.',
            $request->user(),
            'User',
            $user->id,
            ['is_active' => $user->is_active],
            $request
        );

        return back()->with('success', "Status {$user->name} diubah menjadi ".($user->is_active ? 'Aktif' : 'Nonaktif').'.');
    }

    public function destroyLecturer(Request $request, User $user): RedirectResponse
    {
        abort_unless(in_array($user->role, ['dosen', 'dosen_pa', 'kaprodi'], true), 403);
        $actor = $request->user();
        if ($user->id === $actor->id || ($actor->roleLevel() !== 1 && $user->roleLevel() <= $actor->roleLevel())) {
            abort(403, 'Anti-eskalasi: Anda tidak berwenang menghapus akun dosen pada level otoritas ini.');
        }

        $taught = $user->taughtClasses()->count();
        $advised = $user->advisees()->count();
        $led = $user->ledPrograms()->count();

        if ($taught > 0 || $advised > 0 || $led > 0) {
            return back()->with(
                'error',
                "Dosen {$user->name} tidak dapat dihapus karena masih terhubung dengan {$taught} kelas, {$advised} mahasiswa bimbingan, dan {$led} prodi. Gunakan Nonaktifkan jika sudah tidak bertugas."
            );
        }

        $name = $user->name;
        $identifier = $user->identifier;
        $id = $user->id;
        $user->delete();

        AuditLogger::log(
            'LECTURER_DELETED',
            "Admin Akademik menghapus data dosen kosong {$identifier} ({$name}).",
            $request->user(),
            'User',
            $id,
            ['identifier' => $identifier],
            $request
        );

        return back()->with('success', "Data dosen {$name} ({$identifier}) telah dihapus.");
    }

    public function assignStudentAdvisor(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'student_id' => ['required', 'integer', 'exists:users,id'],
            'advisor_id' => ['nullable', 'integer', 'exists:users,id'],
        ]);

        $student = User::query()->where('role', 'mahasiswa')->findOrFail($validated['student_id']);
        $advisor = ! empty($validated['advisor_id'])
            ? User::query()->whereIn('role', ['dosen', 'dosen_pa', 'kaprodi'])->where('is_active', true)->findOrFail($validated['advisor_id'])
            : null;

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
        $affected = RetentionPurgeService::execute($policy, $request->user(), $request);

        return back()->with('success', "Evaluasi retensi \"{$policy->label}\" selesai ({$affected} entri kedaluwarsa dibersihkan).");
    }

    public function destroyQuarantinedFile(Request $request, QuarantinedFile $quarantinedFile): RedirectResponse
    {
        if ($quarantinedFile->quarantine_path && LmsStorage::disk()->exists($quarantinedFile->quarantine_path)) {
            LmsStorage::disk()->delete($quarantinedFile->quarantine_path);
        }

        $quarantinedFile->update([
            'status' => 'deleted',
            'quarantine_path' => null,
            'reviewed_by' => $request->user()->id,
            'reviewed_at' => now(),
        ]);

        AuditLogger::log(
            'SECURITY_QUARANTINE_PURGED',
            "Admin Sistem memusnahkan berkas karantina '{$quarantinedFile->original_filename}' secara permanen.",
            $request->user(),
            'QuarantinedFile',
            $quarantinedFile->id,
            ['reason' => $quarantinedFile->reason],
            $request
        );

        return back()->with('success', "Berkas karantina \"{$quarantinedFile->original_filename}\" telah dimusnahkan permanen.");
    }

    public function usersIndex(Request $request): Response
    {
        $roles = Role::query()->orderBy('level')->get(['id', 'slug', 'name', 'level']);
        $programs = Program::query()->where('is_active', true)->orderBy('name')->get(['id', 'code', 'name', 'degree']);

        $search = trim((string) $request->query('search', ''));
        $roleFilter = (string) $request->query('role', 'all');
        $prodiFilter = (string) $request->query('prodi', 'all');
        $angkatanFilter = (string) $request->query('angkatan', 'all');
        $statusFilter = (string) $request->query('status', 'all');
        $perPage = max(10, min(100, (int) $request->query('per_page', 12)));

        $paginator = User::query()
            ->with('roleModel:id,slug,name,level')
            ->when($roleFilter !== 'all' && $roleFilter !== '', fn ($q) => $q->where('role', $roleFilter))
            ->when($prodiFilter !== 'all' && $prodiFilter !== '', fn ($q) => $q->where('prodi', $prodiFilter))
            ->when($statusFilter === 'locked', fn ($q) => $q->whereNotNull('locked_until')->where('locked_until', '>', now()))
            ->when($statusFilter === 'must_change_password', fn ($q) => $q->where('must_change_password', true))
            ->when($statusFilter === 'inactive', fn ($q) => $q->where('is_active', false))
            ->when(
                preg_match('/^20(\d{2})$/', $angkatanFilter, $m) === 1,
                fn ($q) => $q->where('role', 'mahasiswa')->where('identifier', 'like', $m[1].'%')
            )
            ->when($search !== '', function ($q) use ($search) {
                $like = '%'.strtolower($search).'%';
                $q->where(function ($sub) use ($like) {
                    $sub->whereRaw('LOWER(identifier) LIKE ?', [$like])
                        ->orWhereRaw('LOWER(name) LIKE ?', [$like])
                        ->orWhereRaw('LOWER(email) LIKE ?', [$like])
                        ->orWhereRaw("LOWER(COALESCE(prodi, '')) LIKE ?", [$like]);
                });
            })
            ->orderByDesc('created_at')
            ->paginate($perPage, [
                'id', 'identifier', 'name', 'email', 'role', 'role_id', 'prodi', 'semester',
                'is_active', 'must_change_password', 'initial_password_expires_at', 'locked_until', 'created_at',
            ])
            ->withQueryString();

        return Inertia::render('Admin/Users', [
            'users' => collect($paginator->items())->map(fn (User $u) => [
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
            ])->values()->all(),
            'usersPagination' => [
                'current_page' => $paginator->currentPage(),
                'last_page' => $paginator->lastPage(),
                'per_page' => $paginator->perPage(),
                'total' => $paginator->total(),
            ],
            'totalAllUsers' => User::query()->count(),
            'filters' => [
                'search' => $search,
                'role' => $roleFilter,
                'prodi' => $prodiFilter,
                'angkatan' => $angkatanFilter,
                'status' => $statusFilter,
                'per_page' => $perPage,
            ],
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
        $actor = $request->user();
        $actorLevel = $actor->roleLevel();
        if ($actorLevel !== 1 && ($role->slug === 'admin_sistem' || $role->level <= $actorLevel)) {
            abort(403, 'Anti-eskalasi: Anda tidak berwenang membuat akun pada level peran tersebut.');
        }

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
            $request->validate(['csv_file' => ['file', 'mimes:csv,txt', 'max:4096']]);
            $scanError = FileSecurityScanner::scan($request->file('csv_file'), ['csv', 'txt'], $request->user(), $request);
            if ($scanError !== null) {
                return back()->withErrors(['csv_file' => $scanError]);
            }
            $csvContent = (string) file_get_contents($request->file('csv_file')->getRealPath());
        } else {
            $validated = $request->validate(['csv_text' => ['required', 'string', 'min:5']]);
            $csvContent = $validated['csv_text'];
        }

        $report = CsvUserImporter::import($csvContent, $request->user());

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
        $actor = $request->user();
        $actorLevel = $actor->roleLevel();
        if ($actorLevel !== 1 && ($user->role === 'admin_sistem' || $user->roleLevel() <= $actorLevel)) {
            abort(403, 'Anti-eskalasi: Anda tidak berwenang mereset kata sandi akun pada level ini.');
        }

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

    public function unlockUser(Request $request, User $user): RedirectResponse
    {
        $actor = $request->user();
        $actorLevel = $actor->roleLevel();
        if ($actorLevel !== 1 && ($user->role === 'admin_sistem' || $user->roleLevel() <= $actorLevel)) {
            abort(403, 'Anti-eskalasi: Anda tidak berwenang membuka kunci akun pada level ini.');
        }

        $user->update([
            'failed_login_attempts' => 0,
            'locked_until' => null,
        ]);

        AuditLogger::log(
            'USER_UNLOCKED',
            "Admin membuka kunci akun {$user->identifier} ({$user->name}) tanpa mengubah kata sandi.",
            $actor,
            'User',
            $user->id,
            [],
            $request
        );

        return back()->with('success', "Kunci akun {$user->name} ({$user->identifier}) telah dibuka.");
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
        $searchFilter = trim((string) $request->query('search', ''));
        $format = strtolower((string) $request->query('format', 'csv'));

        $logs = AuditLog::query()
            ->when($actionFilter !== '', fn ($q) => $q->whereRaw('LOWER(action) LIKE ?', ['%'.strtolower($actionFilter).'%']))
            ->when($roleFilter !== '', fn ($q) => $q->where('actor_role', $roleFilter))
            ->when($searchFilter !== '', function ($q) use ($searchFilter) {
                $like = '%'.strtolower($searchFilter).'%';
                $q->where(function ($sub) use ($like) {
                    $sub->whereRaw("LOWER(COALESCE(actor_identifier, '')) LIKE ?", [$like])
                        ->orWhereRaw("LOWER(COALESCE(summary, '')) LIKE ?", [$like])
                        ->orWhereRaw("LOWER(COALESCE(action, '')) LIKE ?", [$like])
                        ->orWhereRaw("LOWER(COALESCE(ip_address, '')) LIKE ?", [$like]);
                });
            })
            ->latest('created_at')
            ->limit(5000)
            ->get();

        $headersRow = ['Waktu', 'Aksi', 'Identifier Aktor', 'Peran Aktor', 'Target', 'Ringkasan', 'IP Address'];
        $rows = $logs->map(fn (AuditLog $log) => [
            $log->created_at?->toIso8601String(),
            $log->action,
            $log->actor_identifier,
            $log->actor_role,
            trim(($log->target_type ?? '').'#'.($log->target_id ?? ''), '#'),
            $log->summary,
            $log->ip_address,
        ])->all();

        AuditLogger::log(
            'AUDIT_LOG_EXPORTED',
            "Admin mengekspor {$logs->count()} baris log audit ke ".strtoupper($format).'.',
            $request->user(),
            'AuditLog',
            null,
            ['format' => $format],
            $request
        );

        $dateStr = now()->format('Ymd');
        if ($format === 'xlsx') {
            $xlsxBinary = SimpleXlsxWriter::build('AuditLog', array_merge([$headersRow], $rows));

            return response($xlsxBinary, 200, [
                'Content-Type' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                'Content-Disposition' => "attachment; filename=\"audit_log_poltekmi_{$dateStr}.xlsx\"",
            ]);
        }

        $csv = CsvExportHelper::build($headersRow, $rows);

        return response($csv, 200, [
            'Content-Type' => 'text/csv; charset=UTF-8',
            'Content-Disposition' => "attachment; filename=\"audit_log_poltekmi_{$dateStr}.csv\"",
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
        $actor = $request->user();
        if ($user->id === $actor->id) {
            return back()->withErrors(['user' => 'Tidak dapat menonaktifkan akun Anda sendiri yang sedang aktif.']);
        }
        if ($user->role === 'admin_sistem' || ($actor->roleLevel() !== 1 && $user->roleLevel() <= $actor->roleLevel())) {
            return back()->withErrors(['user' => 'Tidak dapat mengubah status aktif akun pada level otoritas ini.']);
        }

        $user->update(['is_active' => ! $user->is_active]);
        if (! $user->is_active && config('session.driver') === 'database') {
            DB::table(config('session.table', 'sessions'))->where('user_id', $user->id)->delete();
        }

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
        $actor = $request->user();
        if ($user->id === $actor->id || $user->role === 'admin_sistem' || ($actor->roleLevel() !== 1 && $user->roleLevel() <= $actor->roleLevel())) {
            return back()->withErrors(['user' => 'Akun otoritas sistem tidak dapat dianonimkan.']);
        }
        if ($user->anonymized_at) {
            return back()->withErrors(['user' => 'Data pribadi akun ini sudah dianonimkan sebelumnya.']);
        }

        $originalIdentifier = $user->identifier;
        if ($user->avatar_path && LmsStorage::disk()->exists($user->avatar_path)) {
            LmsStorage::disk()->delete($user->avatar_path);
        }
        $user->forceFill([
            'sso_sub' => "anon-{$user->id}-".Str::random(8),
            'identifier' => "ANON-{$user->id}",
            'name' => 'Subjek Data Teranonimkan #'.$user->id,
            'email' => "anonim-{$user->id}@anonymized.poltekmi.ac.id",
            'personal_email' => null,
            'personal_email_verified_at' => null,
            'pending_personal_email' => null,
            'phone' => null,
            'city' => null,
            'district' => null,
            'village' => null,
            'address' => null,
            'avatar_path' => null,
            'two_factor_secret' => null,
            'two_factor_confirmed_at' => null,
            'two_factor_recovery_codes' => null,
            'calendar_feed_token' => null,
            'is_active' => false,
            'anonymized_at' => now(),
        ])->save();

        if (config('session.driver') === 'database') {
            DB::table(config('session.table', 'sessions'))->where('user_id', $user->id)->delete();
        }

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
        if ($passwordRequest->status !== 'pending') {
            return back()->withErrors(['new_password' => 'Permintaan reset kata sandi ini sudah diproses sebelumnya.']);
        }

        $validated = $request->validate([
            'new_password' => ['required', 'string', 'min:8'],
            'admin_note' => ['nullable', 'string', 'max:500'],
        ], [
            'new_password.required' => 'Kata sandi baru wajib diisi.',
            'new_password.min' => 'Kata sandi baru minimal 8 karakter.',
        ]);

        $targetUser = $passwordRequest->user;
        $actor = $request->user();
        if (! $targetUser || $targetUser->role === 'admin_sistem' || ($actor->roleLevel() !== 1 && $targetUser->roleLevel() <= $actor->roleLevel())) {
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
        if ($passwordRequest->status !== 'pending') {
            return back()->withErrors(['admin_note' => 'Permintaan reset kata sandi ini sudah diproses sebelumnya.']);
        }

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
        $actor = $request->user();
        if ($user->role !== 'mahasiswa' && ($actor->roleLevel() !== 1 && $user->roleLevel() <= $actor->roleLevel())) {
            return back()->withErrors(['new_password' => 'Reset sandi langsung melalui modul akademik hanya berlaku untuk akun mahasiswa.']);
        }
        if ($user->role === 'admin_sistem' || $user->role !== 'mahasiswa') {
            return back()->withErrors(['new_password' => 'Reset sandi melalui formulir ini hanya diizinkan untuk akun mahasiswa.']);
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
