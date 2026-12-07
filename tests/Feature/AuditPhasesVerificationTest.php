<?php

namespace Tests\Feature;

use App\Models\Announcement;
use App\Models\Assignment;
use App\Models\AttendanceSession;
use App\Models\CourseClass;
use App\Models\Enrollment;
use App\Models\ForumReply;
use App\Models\ForumThread;
use App\Models\Grade;
use App\Models\Material;
use App\Models\Program;
use App\Models\Quiz;
use App\Models\QuizAttempt;
use App\Models\Submission;
use App\Models\User;
use App\Models\UserNotification;
use App\Services\FileSecurityScanner;
use App\Services\PersonalDataExporter;
use App\Services\TotpService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;
use Tests\TestCase;

class AuditPhasesVerificationTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed();
    }

    public function test_demo_login_bypass_blocked_when_demo_mode_disabled(): void
    {
        Config::set('app.demo_mode', false);

        $mhs = User::query()->where('role', 'mahasiswa')->firstOrFail();

        $this->post('/sso/login', [
            'demo_user_id' => $mhs->id,
        ])->assertSessionHasErrors('identifier');

        $this->assertGuest();
    }

    public function test_draft_grade_masking_and_grade_lock_workflow(): void
    {
        $dosen = User::query()->where('role', 'dosen')->firstOrFail();
        $mhs = User::query()->where('role', 'mahasiswa')->firstOrFail();
        $cls = CourseClass::query()->where('dosen_id', $dosen->id)->firstOrFail();

        $grade = Grade::query()
            ->where('class_id', $cls->id)
            ->where('student_id', $mhs->id)
            ->firstOrFail();

        $grade->update([
            'uts_score' => 88,
            'uas_score' => 92,
            'final_score' => 90,
            'letter_grade' => 'A',
            'is_published' => false,
            'is_locked' => false,
        ]);

        // Unpublished numeric scores must be masked for students
        $mhsProps = $this->actingAs($mhs)->get('/grades')->original->getData()['page']['props'];
        $targetRow = collect($mhsProps['studentGrades'])->firstWhere('class_id', $cls->id);
        $this->assertNotNull($targetRow);
        $this->assertFalse($targetRow['is_published']);
        $this->assertNull($targetRow['uts_score']);
        $this->assertNull($targetRow['uas_score']);
        $this->assertNull($targetRow['final_score']);
        $this->assertSame('-', $targetRow['letter_grade']);

        // Lock class grades -> further grade edits must be rejected
        $this->actingAs($dosen)->post("/classes/{$cls->id}/grades/toggle-lock")
            ->assertRedirect()
            ->assertSessionHas('success');

        $this->actingAs($dosen)->post("/classes/{$cls->id}/grades", [
            'publish' => true,
            'rows' => [
                ['id' => $grade->id, 'uts_score' => 50, 'uas_score' => 50],
            ],
        ])->assertRedirect()->assertSessionHasErrors();

        $grade->refresh();
        $this->assertEquals(88.0, (float) $grade->uts_score);
        $this->assertTrue($grade->is_locked);
    }

    public function test_material_view_tracking_and_forum_lock_and_scheduled_announcement(): void
    {
        $dosen = User::query()->where('role', 'dosen')->firstOrFail();
        $mhs = User::query()->where('role', 'mahasiswa')->firstOrFail();
        $cls = CourseClass::query()->where('dosen_id', $dosen->id)->firstOrFail();
        $session1 = $cls->sessions()->where('session_number', 1)->firstOrFail();

        $material = Material::query()->create([
            'course_session_id' => $session1->id,
            'title' => 'Modul Terlacak',
            'type' => 'pdf',
            'preview_content' => 'Konten materi untuk tracking.',
            'status' => 'terbit',
        ]);

        $signedUrl = URL::temporarySignedRoute('materials.viewer', now()->addMinutes(5), ['material' => $material->id]);
        $this->actingAs($mhs)->get($signedUrl)->assertOk();
        $this->assertDatabaseHas('material_views', [
            'material_id' => $material->id,
            'user_id' => $mhs->id,
            'view_count' => 1,
        ]);

        // Forum lock blocks replies
        $thread = ForumThread::query()->where('class_id', $cls->id)->firstOrFail();
        $this->actingAs($dosen)->post("/threads/{$thread->id}/toggle-lock")->assertRedirect();
        $this->actingAs($mhs)->post("/threads/{$thread->id}/replies", ['body' => 'Balasan saat terkunci'])
            ->assertRedirect()
            ->assertSessionHasErrors('body');

        // Future scheduled announcement hidden from student
        $this->actingAs($dosen)->post("/classes/{$cls->id}/announcements", [
            'title' => 'Pengumuman Minggu Depan',
            'body' => 'Rilis terjadwal',
            'published_at' => now()->addDays(3)->toDateTimeString(),
        ])->assertRedirect()->assertSessionHasNoErrors();

        $mhsClassProps = $this->actingAs($mhs)->get("/classes/{$cls->id}")->original->getData()['page']['props'];
        $titles = collect($mhsClassProps['courseClass']['announcements'])->pluck('title')->all();
        $this->assertNotContains('Pengumuman Minggu Depan', $titles);
    }

    public function test_cpl_master_and_cpl_cpmk_mapping_and_class_cloning(): void
    {
        $adminAkademik = User::query()->where('role', 'admin_akademik')->firstOrFail();
        $dosen = User::query()->where('role', 'dosen')->firstOrFail();
        $program = Program::query()->firstOrFail();
        $cls = CourseClass::query()->where('dosen_id', $dosen->id)->firstOrFail();

        $this->actingAs($adminAkademik)->post("/admin/programs/{$program->id}/los", [
            'code' => 'CPL-99',
            'description' => 'Mampu merancang arsitektur sistem terdistribusi aman.',
        ])->assertRedirect()->assertSessionHasNoErrors();

        $this->assertDatabaseHas('program_los', ['program_id' => $program->id, 'code' => 'CPL-99']);

        // Map CPL-99 to CPMK in RPS
        $this->actingAs($dosen)->post("/classes/{$cls->id}/rps", [
            'overview' => 'RPS dengan pemetaan CPL-CPMK lengkap untuk pengujian.',
            'cpmk' => [
                ['code' => 'CPMK-01', 'description' => 'Analisis Arsitektur', 'cpl_codes' => ['CPL-99']],
            ],
            'weights' => ['presensi' => 10, 'tugas' => 30, 'kuis' => 20, 'uts' => 20, 'uas' => 20],
            'submit_for_review' => false,
        ])->assertRedirect()->assertSessionHasNoErrors();

        $cls->refresh();
        $this->assertSame(['CPL-99'], $cls->rps->cpmk[0]['cpl_codes']);

        // Clone class to active period
        $this->actingAs($adminAkademik)->post("/admin/classes/{$cls->id}/clone", [
            'academic_period_id' => $cls->academic_period_id,
            'code' => 'CLONE-901',
            'section_name' => 'Z',
            'include_materials' => true,
        ])->assertRedirect()->assertSessionHasNoErrors();

        $cloned = CourseClass::query()->where('code', 'CLONE-901')->firstOrFail();
        $this->assertSame('draf', $cloned->rps->status);
        $this->assertSame(['CPL-99'], $cloned->rps->cpmk[0]['cpl_codes']);
        $this->assertSame(16, $cloned->sessions()->count());
    }

    public function test_quiz_pin_aiken_bank_and_hidden_answers_and_normalized_scores(): void
    {
        $dosen = User::query()->where('role', 'dosen')->firstOrFail();
        $mhs = User::query()->where('role', 'mahasiswa')->firstOrFail();
        $cls = CourseClass::query()->where('dosen_id', $dosen->id)->firstOrFail();

        $this->actingAs($dosen)->post("/classes/{$cls->id}/quizzes", [
            'title' => 'Kuis PIN & Bank',
            'duration_minutes' => 30,
            'max_attempts' => 2,
            'show_answers_after_submit' => false,
            'access_code' => 'RAHASIA1',
        ])->assertRedirect();

        $quiz = Quiz::query()->where('title', 'Kuis PIN & Bank')->firstOrFail();

        $aiken = <<<'TXT'
Port HTTPS standar adalah?
A. 443
B. 21
ANSWER: A
TXT;
        $this->actingAs($dosen)->post("/quizzes/{$quiz->id}/import-questions", [
            'raw_text' => $aiken,
            'default_points' => 50,
            'save_to_bank' => true,
        ])->assertRedirect()->assertSessionHas('success');

        $this->assertDatabaseHas('course_question_bank', ['course_id' => $cls->course_id, 'prompt' => 'Port HTTPS standar adalah?']);

        // Wrong PIN rejected
        $this->actingAs($mhs)->post("/classes/{$cls->id}/quizzes/{$quiz->id}/start", ['access_code' => 'SALAH'])
            ->assertRedirect()
            ->assertSessionHasErrors('access_code');

        // Right PIN starts attempt
        $this->actingAs($mhs)->post("/classes/{$cls->id}/quizzes/{$quiz->id}/start", ['access_code' => 'RAHASIA1'])
            ->assertRedirect();

        $attempt = QuizAttempt::query()->where('quiz_id', $quiz->id)->where('student_id', $mhs->id)->firstOrFail();
        $question = $quiz->questions()->firstOrFail();

        $this->actingAs($mhs)->post("/quiz-attempts/{$attempt->id}/submit", [
            'answers' => [(string) $question->id => '443'],
        ])->assertRedirect();

        $attempt->refresh();
        // Normalized to 0..100 scale!
        $this->assertEquals(100.0, (float) $attempt->auto_score);

        // show_answers_after_submit=false masks correct_answer on student review
        $runnerProps = $this->actingAs($mhs)->get("/classes/{$cls->id}/quizzes/{$quiz->id}")->original->getData()['page']['props'];
        $this->assertNull($runnerProps['quiz']['questions'][0]['correct_answer']);
        $this->assertTrue($runnerProps['canRetry']);
    }

    public function test_group_assignment_sync_deadline_override_versions_gamification_and_sessions(): void
    {
        Storage::fake('local');

        $dosen = User::query()->where('role', 'dosen')->firstOrFail();
        $cls = CourseClass::query()->where('dosen_id', $dosen->id)->firstOrFail();
        $students = User::query()
            ->whereHas('enrollments', fn ($q) => $q->where('class_id', $cls->id)->where('status', 'aktif'))
            ->take(2)
            ->get();
        $this->assertGreaterThanOrEqual(1, $students->count());
        $st1 = $students[0];
        $st1->update(['must_change_password' => false, 'privacy_accepted_at' => now()]);

        // Create hard-deadline group assignment
        $this->actingAs($dosen)->post("/classes/{$cls->id}/assignments", [
            'title' => 'Proyek Kelompok Sprint',
            'description' => 'Kerjakan bersama tim.',
            'due_at' => now()->subHour()->toDateTimeString(),
            'allow_late' => false,
            'allow_reupload' => true,
            'is_group_assignment' => true,
        ])->assertRedirect();

        $asg = Assignment::query()->where('title', 'Proyek Kelompok Sprint')->firstOrFail();

        // Grant individual override so st1 can submit after global deadline
        $this->actingAs($dosen)->post("/classes/{$cls->id}/assignments/{$asg->id}/overrides", [
            'student_id' => $st1->id,
            'due_at' => now()->addDay()->toDateTimeString(),
            'reason' => 'Dispensasi lomba nasional',
        ])->assertRedirect()->assertSessionHasNoErrors();

        if ($students->count() >= 2) {
            $this->actingAs($dosen)->post("/classes/{$cls->id}/assignments/{$asg->id}/groups", [
                'name' => 'Tim Alpha',
                'member_ids' => $students->pluck('id')->all(),
            ])->assertRedirect();
        }

        // Upload valid PDF + second version -> preserves submission_versions v1 & v2
        $pdf1 = UploadedFile::fake()->createWithContent('v1.pdf', "%PDF-1.4\n1 0 obj\n<<>>\nendobj");
        $this->actingAs($st1)->post("/classes/{$cls->id}/assignments/{$asg->id}/submit", [
            'text_answer' => 'Pengumpulan versi pertama lengkap untuk tugas kelompok.',
            'file' => $pdf1,
        ])->assertRedirect()->assertSessionHas('success');

        $pdf2 = UploadedFile::fake()->createWithContent('v2.pdf', "%PDF-1.4\n2 0 obj\n<<>>\nendobj");
        $this->actingAs($st1)->post("/classes/{$cls->id}/assignments/{$asg->id}/submit", [
            'text_answer' => 'Pengumpulan revisi kedua lengkap untuk tugas kelompok.',
            'file' => $pdf2,
        ])->assertRedirect()->assertSessionHas('success');

        $sub1 = Submission::query()->where('assignment_id', $asg->id)->where('student_id', $st1->id)->firstOrFail();
        $this->assertSame(2, $sub1->versions()->count());

        if ($students->count() >= 2) {
            $st2 = $students[1];
            $this->assertDatabaseHas('submissions', ['assignment_id' => $asg->id, 'student_id' => $st2->id]);
        }

        // Toggle Gamification ON and verify leaderboard prop
        $this->actingAs($dosen)->post("/classes/{$cls->id}/toggle-gamification")->assertRedirect();
        $clsProps = $this->actingAs($st1)->get("/classes/{$cls->id}")->assertOk()->original->getData()['page']['props'];
        $this->assertTrue($clsProps['gamification']['enabled']);
        $this->assertNotEmpty($clsProps['gamification']['leaderboard']);

        // Profile sessions logout-others endpoint returns success cleanly
        $this->actingAs($st1)->post('/profile/sessions/logout-others')
            ->assertRedirect()
            ->assertSessionHas('success');

        // Verify expired attendance session gets marked EXPIRED
        $att = AttendanceSession::query()->where('class_id', $cls->id)->first();
        if ($att) {
            $att->update(['is_open' => true, 'closes_at' => now()->subMinute()]);
            $mhsAtt = $this->actingAs($st1)->get('/attendance')->original->getData()['page']['props'];
            $row = collect($mhsAtt['sessions'])->firstWhere('id', $att->id);
            $this->assertFalse($row['is_open']);
        }
    }

    public function test_audit_security_and_srs_remediation_fixes(): void
    {
        Storage::fake('local');

        // 1. Back-channel logout rejects requests when external OIDC mode is disabled
        Config::set('services.oidc.mode', 'mock');
        $this->post('/sso/backchannel-logout', ['logout_token' => 'fake.jwt.token'])
            ->assertStatus(403);

        // 2. Deactivated user is immediately kicked out across all auth routes (/dashboard, /profile)
        $mhs = User::query()->where('role', 'mahasiswa')->firstOrFail();
        $mhs->update(['is_active' => false]);
        $this->actingAs($mhs)->get('/dashboard')->assertRedirect(route('sso.authorize'));
        $this->assertGuest();
        $mhs->update(['is_active' => true]);

        // 3. 2FA failed TOTP increments failed_login_attempts & locks account on 5th failure
        $secret = TotpService::generateSecret();
        $mhs->update([
            'two_factor_secret' => $secret,
            'two_factor_confirmed_at' => now(),
            'failed_login_attempts' => 0,
            'locked_until' => null,
        ]);
        for ($i = 0; $i < 5; $i++) {
            $this->post('/sso/login', [
                'identifier' => $mhs->identifier,
                'password' => 'poltekmi2026',
                'totp_code' => '000000',
            ])->assertSessionHasErrors('totp_code');
        }
        $mhs->refresh();
        $this->assertNotNull($mhs->locked_until);
        $mhs->update([
            'failed_login_attempts' => 0,
            'locked_until' => null,
            'two_factor_secret' => null,
            'two_factor_confirmed_at' => null,
        ]);

        // 4. UU PDP PersonalDataExporter masks unpublished grades
        $grade = Grade::query()->where('student_id', $mhs->id)->with('courseClass:id,code')->first();
        if ($grade) {
            $grade->update([
                'uts_score' => 88,
                'uas_score' => 90,
                'final_score' => 89,
                'letter_grade' => 'A',
                'is_published' => false,
            ]);
            $bundle = json_decode(PersonalDataExporter::build($mhs), true);
            $exported = collect($bundle['grades'])->firstWhere('class_code', $grade->courseClass?->code);
            $this->assertNotNull($exported);
            $this->assertNull($exported['uts_score']);
            $this->assertNull($exported['final_score']);
            $this->assertSame('Belum Terbit', $exported['letter_grade']);
        }

        // 5. Audio MP3 accepted by FileSecurityScanner & javascript: URL rejected on material upload
        $mp3 = UploadedFile::fake()->create('kuliah-01.mp3', 10, 'audio/mpeg');
        $scan = FileSecurityScanner::scan($mp3, ['mp3', 'wav', 'm4a']);
        $this->assertNull($scan);

        $cls = CourseClass::query()->where('code', 'TRPL401-A')->firstOrFail();
        $dosen = User::query()->findOrFail($cls->dosen_id);
        $session = $cls->sessions()->firstOrFail();

        $this->actingAs($dosen)->post("/sessions/{$session->id}/materials", [
            'title' => 'Tautan Berbahaya',
            'type' => 'link',
            'external_url' => 'javascript:alert(1)',
        ])->assertSessionHasErrors('external_url');

        // 6. Anonymize user clears all PII & security tokens
        $admin = User::query()->where('role', 'admin_sistem')->firstOrFail();
        $target = User::query()->where('role', 'mahasiswa')->where('id', '!=', $mhs->id)->firstOrFail();
        $target->update([
            'personal_email' => 'pribadi@example.com',
            'personal_email_verified_at' => now(),
            'two_factor_secret' => TotpService::generateSecret(),
            'calendar_feed_token' => 'secret-feed-token-123',
        ]);
        $this->actingAs($admin)->post("/admin/privacy/users/{$target->id}/anonymize")->assertRedirect();
        $target->refresh();
        $this->assertFalse($target->is_active);
        $this->assertNull($target->personal_email);
        $this->assertNull($target->two_factor_secret);
        $this->assertNull($target->calendar_feed_token);
        $this->assertStringStartsWith('anon-', (string) $target->sso_sub);

        // 7. Backup command writes manifest + encrypted db artifact when sqlite file exists, & daily digest succeeds
        $tmpSqlite = tempnam(sys_get_temp_dir(), 'lms_bkp_').'.sqlite';
        file_put_contents($tmpSqlite, 'SQLite test payload');
        $prevDb = config('database.connections.sqlite.database');
        Config::set('database.connections.sqlite.database', $tmpSqlite);
        $beforeDirs = is_dir(storage_path('app/backups')) ? glob(storage_path('app/backups/*'), GLOB_ONLYDIR) : [];
        try {
            $this->assertSame(0, Artisan::call('lms:backup'));
            $afterDirs = is_dir(storage_path('app/backups')) ? glob(storage_path('app/backups/*'), GLOB_ONLYDIR) : [];
            $createdDirs = array_values(array_diff($afterDirs ?: [], $beforeDirs ?: []));
            $this->assertNotEmpty($createdDirs);
            $this->assertFileExists($createdDirs[0].'/database.sqlite.gz.enc');
            $this->assertFileExists($createdDirs[0].'/manifest.json');
            foreach ($createdDirs as $dir) {
                File::deleteDirectory($dir);
            }
        } finally {
            Config::set('database.connections.sqlite.database', $prevDb);
            @unlink($tmpSqlite);
        }

        $this->assertSame(0, Artisan::call('lms:send-daily-digest'));
    }

    public function test_stage1_security_csp_pwa_error_page_and_virtual_meet_validation(): void
    {
        // 1. PWA service worker & icon exist on disk
        $this->assertFileExists(public_path('sw.js'));
        $this->assertFileExists(public_path('icon.svg'));
        $this->assertFileExists(public_path('manifest.webmanifest'));

        // 2. CSP allows YouTube embed frame-src & thumbnail img-src
        $resp = $this->get('/sso/authorize')->assertOk();
        $csp = (string) $resp->headers->get('Content-Security-Policy');
        $this->assertStringContainsString('https://www.youtube.com', $csp);
        $this->assertStringContainsString('https://www.youtube-nocookie.com', $csp);
        $this->assertStringContainsString('https://i.ytimg.com', $csp);

        // 3. Branded Inertia Error page preserves 404 status
        $mhs = User::query()->where('role', 'mahasiswa')->firstOrFail();
        $this->actingAs($mhs)->get('/halaman-tidak-ditemukan-xyz')->assertNotFound();

        // 4. virtual_meet_url rejects non-http/https schemes
        $cls = CourseClass::query()->where('code', 'TRPL401-A')->firstOrFail();
        $dosen = User::query()->findOrFail($cls->dosen_id);
        $session = $cls->sessions()->firstOrFail();

        $this->actingAs($dosen)->post("/sessions/{$session->id}/update", [
            'title' => $session->title,
            'learning_method' => $session->learning_method,
            'virtual_meet_url' => 'javascript:alert(1)',
        ])->assertSessionHasErrors('virtual_meet_url');

        $this->actingAs($dosen)->post("/sessions/{$session->id}/update", [
            'title' => $session->title,
            'learning_method' => $session->learning_method,
            'virtual_meet_url' => 'https://meet.google.com/abc-defg-hij',
        ])->assertRedirect()->assertSessionHas('success');
    }

    public function test_stage2_srs_enrollment_announcements_forum_and_assignments(): void
    {
        Storage::fake('local');

        $adminAkademik = User::query()->where('role', 'admin_akademik')->firstOrFail();
        $cls = CourseClass::query()->where('code', 'TRPL401-A')->firstOrFail();
        $dosen = User::query()->findOrFail($cls->dosen_id);
        $enrolledStudent = User::query()
            ->whereHas('enrollments', fn ($q) => $q->where('class_id', $cls->id)->where('status', 'aktif'))
            ->firstOrFail();
        $otherStudent = User::query()
            ->where('role', 'mahasiswa')
            ->whereDoesntHave('enrollments', fn ($q) => $q->where('class_id', $cls->id))
            ->first();

        // 1. Manual enrollment + safe drop preserves Grade & SIAKAD read-only guard
        if ($otherStudent) {
            $this->actingAs($adminAkademik)->post('/admin/enrollments/manual', [
                'class_id' => $cls->id,
                'student_id' => $otherStudent->id,
            ])->assertRedirect()->assertSessionHas('success');

            $manualEnr = Enrollment::query()
                ->where('class_id', $cls->id)
                ->where('student_id', $otherStudent->id)
                ->firstOrFail();
            $this->assertSame('manual', $manualEnr->source);
            $this->assertSame('aktif', $manualEnr->status);
            $this->assertTrue(Grade::query()->where('class_id', $cls->id)->where('student_id', $otherStudent->id)->exists());

            // Safe drop keeps Grade row intact
            $this->actingAs($adminAkademik)->post("/admin/enrollments/{$manualEnr->id}/toggle-status")
                ->assertRedirect()
                ->assertSessionHas('success');
            $manualEnr->refresh();
            $this->assertSame('nonaktif', $manualEnr->status);
            $this->assertTrue(Grade::query()->where('class_id', $cls->id)->where('student_id', $otherStudent->id)->exists());

            // SIAKAD-sourced enrollment cannot be modified in LMS
            $manualEnr->update(['source' => 'siakad']);
            $this->actingAs($adminAkademik)->post("/admin/enrollments/{$manualEnr->id}/toggle-status")
                ->assertSessionHasErrors('enrollment');
        }

        // 2. Edit class announcement & prodi-targeted campus announcement
        $this->actingAs($dosen)->post("/classes/{$cls->id}/announcements", [
            'title' => 'Pengumuman Awal',
            'body' => 'Isi awal pengumuman kelas.',
        ])->assertRedirect()->assertSessionHas('success');

        $ann = Announcement::query()->where('class_id', $cls->id)->where('title', 'Pengumuman Awal')->firstOrFail();
        $this->actingAs($dosen)->post("/announcements/{$ann->id}/update", [
            'title' => 'Pengumuman Diperbarui',
            'body' => 'Isi pengumuman kelas telah diperbarui.',
        ])->assertRedirect()->assertSessionHas('success');
        $this->assertSame('Pengumuman Diperbarui', $ann->fresh()->title);

        $program = Program::query()->firstOrFail();
        $this->actingAs($adminAkademik)->post('/announcements', [
            'title' => 'Pengumuman Khusus Prodi',
            'body' => 'Jadwal seminar prodi dimulai pekan depan.',
            'program_id' => $program->id,
        ])->assertRedirect()->assertSessionHas('success');
        $this->assertDatabaseHas('announcements', [
            'title' => 'Pengumuman Khusus Prodi',
            'program_id' => $program->id,
        ]);

        // 3. Nested forum reply + image attachment + code snippet + delete moderation
        $thread = ForumThread::query()->create([
            'class_id' => $cls->id,
            'author_id' => $enrolledStudent->id,
            'title' => 'Diskusi Struktur SQL',
            'body' => 'Bagaimana optimasi indeks komposit?',
        ]);

        $pngBytes = base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==');
        $imgFile = UploadedFile::fake()->createWithContent('diagram.png', $pngBytes);

        $this->actingAs($dosen)->post("/threads/{$thread->id}/replies", [
            'body' => 'Gunakan indeks komposit dengan kolom paling selektif di depan.',
            'code_snippet' => 'CREATE INDEX idx_student_status ON enrollments(student_id, status);',
            'attachment' => $imgFile,
        ])->assertRedirect()->assertSessionHas('success');

        $parentReply = ForumReply::query()->where('forum_thread_id', $thread->id)->firstOrFail();
        $this->assertNotNull($parentReply->code_snippet);
        $this->assertNotNull($parentReply->attachment_path);

        // Download inline image attachment
        $this->actingAs($enrolledStudent)->get("/replies/{$parentReply->id}/attachment")->assertOk();

        // Nested child reply
        $this->actingAs($enrolledStudent)->post("/threads/{$thread->id}/replies", [
            'body' => 'Terima kasih Pak, sangat jelas!',
            'parent_id' => $parentReply->id,
        ])->assertRedirect()->assertSessionHas('success');

        $childReply = ForumReply::query()->where('parent_id', $parentReply->id)->firstOrFail();
        $this->assertSame($parentReply->id, $childReply->parent_id);

        // Delete moderation on reply and thread
        $this->actingAs($dosen)->delete("/replies/{$childReply->id}")->assertRedirect()->assertSessionHas('success');
        $this->assertDatabaseMissing('forum_replies', ['id' => $childReply->id]);
        $this->actingAs($dosen)->delete("/threads/{$thread->id}")->assertRedirect()->assertSessionHas('success');
        $this->assertDatabaseMissing('forum_threads', ['id' => $thread->id]);

        // 4. Assignment teacher attachment + custom max_score + draft/release grade visibility
        $pdfContent = "%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF";
        $briefFile = UploadedFile::fake()->createWithContent('panduan-tugas.pdf', $pdfContent);

        $this->actingAs($dosen)->post("/classes/{$cls->id}/assignments", [
            'title' => 'Tugas Proyek Skala 200',
            'description' => 'Kerjakan studi kasus sesuai panduan PDF terlampir.',
            'due_at' => now()->addDays(5)->format('Y-m-d\TH:i'),
            'max_score' => 200,
            'attachment' => $briefFile,
            'rubric' => [
                ['criteria' => 'Analisis', 'weight' => 50],
                ['criteria' => 'Implementasi', 'weight' => 50],
            ],
        ])->assertRedirect()->assertSessionHas('success');

        $asg = Assignment::query()->where('title', 'Tugas Proyek Skala 200')->firstOrFail();
        $this->assertSame(200, (int) $asg->max_score);
        $this->assertNotNull($asg->attachment_path);

        $this->actingAs($enrolledStudent)->get("/assignments/{$asg->id}/attachment")->assertOk();

        // Student submits a PDF
        $studentPdf = UploadedFile::fake()->createWithContent('jawaban-mhs.pdf', $pdfContent);
        $this->actingAs($enrolledStudent)->post("/classes/{$cls->id}/assignments/{$asg->id}/submit", [
            'text_answer' => 'Berikut adalah hasil pekerjaan proyek skala 200.',
            'file' => $studentPdf,
        ])->assertRedirect()->assertSessionHas('success');

        $sub = Submission::query()->where('assignment_id', $asg->id)->where('student_id', $enrolledStudent->id)->firstOrFail();

        // Lecturer saves grade as DRAFT (publish_grade = false) -> 90% of 200 = 180
        $this->actingAs($dosen)->post("/submissions/{$sub->id}/grade", [
            'rubric_scores' => [90, 90],
            'feedback' => 'Draf penilaian sementara.',
            'publish_grade' => false,
        ])->assertRedirect()->assertSessionHas('success');

        $sub->refresh();
        $this->assertSame(180.0, (float) $sub->score);
        $this->assertFalse($sub->is_grade_published);

        // Student view masks unpublished draft score
        $this->actingAs($enrolledStudent)
            ->get("/classes/{$cls->id}/assignments/{$asg->id}")
            ->assertOk()
            ->assertInertia(fn ($page) => $page
                ->where('mySubmission.status', 'menunggu_rilis')
                ->where('mySubmission.score', null)
            );

        // Release draft grades -> student now sees 180
        $this->actingAs($dosen)
            ->post("/classes/{$cls->id}/assignments/{$asg->id}/release-grades")
            ->assertRedirect()
            ->assertSessionHas('success');
        $this->assertTrue($sub->fresh()->is_grade_published);

        $this->actingAs($enrolledStudent)
            ->get("/classes/{$cls->id}/assignments/{$asg->id}")
            ->assertOk()
            ->assertInertia(fn ($page) => $page
                ->where('mySubmission.status', 'dinilai')
                ->where('mySubmission.score', 180)
            );

        // Bulk ZIP download of submissions succeeds with application/zip
        $zipResp = $this->actingAs($dosen)
            ->get("/classes/{$cls->id}/assignments/{$asg->id}/submissions-zip");
        $zipResp->assertOk();
        $this->assertStringContainsString('application/zip', (string) $zipResp->headers->get('Content-Type'));
    }

    public function test_stage3_beyond_srs_class_edit_csv_grades_unlock_and_notifications(): void
    {
        $adminAkademik = User::query()->where('role', 'admin_akademik')->firstOrFail();
        $adminSistem = User::query()->where('role', 'admin_sistem')->firstOrFail();
        $cls = CourseClass::query()->where('code', 'TRPL401-A')->firstOrFail();
        $dosen = User::query()->findOrFail($cls->dosen_id);

        // 1. Admin Akademik edits class schedule & room
        $this->actingAs($adminAkademik)->post("/admin/classes/{$cls->id}/update", [
            'dosen_id' => $cls->dosen_id,
            'section_name' => 'A-Rev',
            'schedule_day' => 'Rabu',
            'schedule_time' => '13:00 - 15:30',
            'room' => 'Lab RPL 2',
        ])->assertRedirect()->assertSessionHas('success');
        $cls->refresh();
        $this->assertSame('Rabu', $cls->schedule_day);
        $this->assertSame('Lab RPL 2', $cls->room);

        // 2. Grade CSV template download & UTS/UAS bulk import
        $tplResp = $this->actingAs($dosen)->get("/classes/{$cls->id}/grades/template");
        $tplResp->assertOk();
        $this->assertStringContainsString('nim,nama,uts,uas', $tplResp->getContent());

        $grade = Grade::query()->where('class_id', $cls->id)->with('student')->firstOrFail();
        $grade->update(['is_locked' => false]);
        $csvFile = UploadedFile::fake()->createWithContent(
            'nilai_uts_uas.csv',
            "nim,nama,uts,uas\n{$grade->student->identifier},{$grade->student->name},87,93\n"
        );
        $this->actingAs($dosen)->post("/classes/{$cls->id}/grades/import", [
            'csv_file' => $csvFile,
        ])->assertRedirect()->assertSessionHas('success');
        $grade->refresh();
        $this->assertSame(87.0, (float) $grade->uts_score);
        $this->assertSame(93.0, (float) $grade->uas_score);

        // 3. Instant account unlock without resetting password
        $mhs = User::query()->where('role', 'mahasiswa')->firstOrFail();
        $originalPasswordHash = $mhs->password;
        $mhs->update([
            'failed_login_attempts' => 5,
            'locked_until' => now()->addMinutes(15),
        ]);
        $this->actingAs($adminSistem)->post("/admin/users/{$mhs->id}/unlock")
            ->assertRedirect()
            ->assertSessionHas('success');
        $mhs->refresh();
        $this->assertSame(0, (int) $mhs->failed_login_attempts);
        $this->assertNull($mhs->locked_until);
        $this->assertSame($originalPasswordHash, $mhs->password);

        // 4. Dedicated notifications archive page with filters
        UserNotification::query()->create([
            'user_id' => $mhs->id,
            'title' => 'Pengingat Uji Arsip Notifikasi',
            'body' => 'Pesan uji filter arsip notifikasi.',
            'category' => 'tugas',
            'action_url' => '/classes',
        ]);
        $this->actingAs($mhs)
            ->get('/notifications?status=unread&category=tugas&search=Arsip')
            ->assertOk()
            ->assertInertia(fn ($page) => $page
                ->component('Notifications/Index')
                ->where('stats.unread', fn ($v) => $v >= 1)
            );

        // 5. Advising export respects cohort_year & semester filters
        $kaprodi = User::query()->where('role', 'kaprodi')->firstOrFail();
        $advExport = $this->actingAs($kaprodi)
            ->get('/advising/export?format=csv&cohort_year=2024&semester=4')
            ->assertOk();
        $this->assertStringContainsString('Angkatan', (string) $advExport->getContent());
        $this->assertStringNotContainsString(',2023,', (string) $advExport->getContent());
    }
}
