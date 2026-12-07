<?php

namespace Tests\Feature;

use App\Mail\LmsNotificationMail;
use App\Mail\PasswordOtpMail;
use App\Models\AcademicEvent;
use App\Models\AcademicEventCategory;
use App\Models\AcademicPeriod;
use App\Models\AdvisingNote;
use App\Models\Announcement;
use App\Models\Assignment;
use App\Models\AttendanceSession;
use App\Models\AuditLog;
use App\Models\Course;
use App\Models\CourseClass;
use App\Models\DataRetentionPolicy;
use App\Models\ForumReply;
use App\Models\ForumThread;
use App\Models\Material;
use App\Models\MaterialView;
use App\Models\PasswordResetRequest;
use App\Models\Permission;
use App\Models\Program;
use App\Models\QuarantinedFile;
use App\Models\Quiz;
use App\Models\QuizAttempt;
use App\Models\QuizQuestion;
use App\Models\Role;
use App\Models\RoleLevel;
use App\Models\RubricTemplate;
use App\Models\SessionPoll;
use App\Models\SessionProgress;
use App\Models\Submission;
use App\Models\User;
use App\Models\UserNotification;
use App\Services\LmsStorage;
use App\Services\RbacService;
use App\Services\RetentionPurgeService;
use App\Services\TotpService;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class LmsCoreWorkflowTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(DatabaseSeeder::class);
    }

    public function test_sso_login_enforces_uu_pdp_consent_for_first_time_user(): void
    {
        $freshStudent = User::query()->where('identifier', '2401010099')->firstOrFail();

        // First-login account provisioned by Admin must change initial password BEFORE privacy consent & dashboard
        $this->post('/sso/login', [
            'identifier' => $freshStudent->identifier,
            'demo_user_id' => $freshStudent->id,
        ])->assertRedirect('/password-required');

        $this->actingAs($freshStudent)
            ->get('/dashboard')
            ->assertRedirect('/password-required');

        $this->actingAs($freshStudent)
            ->get('/privacy-consent')
            ->assertRedirect('/password-required');

        $this->actingAs($freshStudent)
            ->post('/password-required', [
                'password' => 'NadiaBaru2026!',
                'password_confirmation' => 'NadiaBaru2026!',
            ])
            ->assertRedirect('/privacy-consent');

        $freshStudent->refresh();
        $this->assertFalse($freshStudent->must_change_password);

        $this->actingAs($freshStudent)
            ->get('/dashboard')
            ->assertRedirect('/privacy-consent');

        $this->actingAs($freshStudent)
            ->post('/privacy-consent', ['agree_pdp' => true])
            ->assertRedirect('/dashboard');

        $this->assertNotNull($freshStudent->fresh()->privacy_accepted_at);
    }

    public function test_rbac_prevents_mahasiswa_from_accessing_kaprodi_or_admin_endpoints(): void
    {
        $student = User::query()->where('identifier', '2301010011')->firstOrFail();
        $cls = CourseClass::query()->where('code', 'TRPL403-A')->firstOrFail();

        $this->actingAs($student)->get('/admin/audit-logs')->assertStatus(403);
        $this->actingAs($student)->post("/classes/{$cls->id}/rps/review", ['decision' => 'disetujui'])->assertStatus(403);
    }

    public function test_rps_weight_validation_and_kaprodi_approval_flow(): void
    {
        $dosen = User::query()->where('identifier', '0411098203')->firstOrFail();
        $kaprodi = User::query()->where('identifier', '0402037902')->firstOrFail();
        $cls = CourseClass::query()->where('code', 'TRPL403-A')->firstOrFail();

        // Invalid weights != 100% rejected
        $this->actingAs($dosen)->post("/classes/{$cls->id}/rps", [
            'overview' => 'RPS diperbarui untuk uji validasi.',
            'cpmk' => [['code' => 'CPMK-01', 'description' => 'Memahami basis data']],
            'weights' => ['presensi' => 10, 'tugas' => 10, 'kuis' => 10, 'uts' => 10, 'uas' => 10],
            'submit_for_review' => true,
        ])->assertSessionHasErrors('weights');

        // Valid 100% weights accepted
        $this->actingAs($dosen)->post("/classes/{$cls->id}/rps", [
            'overview' => 'RPS lengkap 16 pertemuan dengan bobot 100%.',
            'cpmk' => [['code' => 'CPMK-01', 'description' => 'Memahami basis data']],
            'weights' => ['presensi' => 10, 'tugas' => 25, 'kuis' => 15, 'uts' => 25, 'uas' => 25],
            'submit_for_review' => true,
        ])->assertSessionHasNoErrors();

        // Kaprodi rejection without notes blocked
        $this->actingAs($kaprodi)->post("/classes/{$cls->id}/rps/review", [
            'decision' => 'perlu_revisi',
            'reviewer_notes' => '',
        ])->assertSessionHasErrors('reviewer_notes');

        // Kaprodi approval succeeds and writes AuditLog
        $this->actingAs($kaprodi)->post("/classes/{$cls->id}/rps/review", [
            'decision' => 'disetujui',
            'reviewer_notes' => 'Disetujui sesuai standar prodi.',
        ])->assertSessionHasNoErrors();

        $this->assertEquals('disetujui', $cls->rps->fresh()->status);
        $this->assertTrue(AuditLog::query()->where('action', 'RPS_APPROVED')->where('target_id', (string) $cls->rps->id)->exists());
    }

    public function test_signed_url_five_minutes_validates_and_rejects_tampered_signature(): void
    {
        $student = User::query()->where('identifier', '2301010011')->firstOrFail();
        $material = Material::query()->firstOrFail();

        $res = $this->actingAs($student)->postJson("/materials/{$material->id}/signed-link");
        $res->assertOk()->assertJsonPath('ttl_seconds', 300);

        $signedUrl = $res->json('url');
        $this->actingAs($student)->get($signedUrl)->assertOk();

        // Tampered signature must return 403
        $tampered = URL::temporarySignedRoute('materials.preview', now()->subMinute(), ['material' => $material->id]);
        $this->actingAs($student)->get($tampered)->assertStatus(403);
    }

    public function test_assignment_reupload_before_deadline_and_quiz_autosave_grading(): void
    {
        $student = User::query()->where('identifier', '2301010011')->firstOrFail();
        $cls = CourseClass::query()->where('code', 'TRPL401-A')->firstOrFail();
        $openAssignment = Assignment::query()->where('class_id', $cls->id)->where('due_at', '>', now())->firstOrFail();

        $this->actingAs($student)->post("/classes/{$cls->id}/assignments/{$openAssignment->id}/submit", [
            'text_answer' => 'Revisi pengumpulan tugas sebelum tenggat berakhir.',
            'file_name_fallback' => 'MoSCoW_Rev2.pdf',
        ])->assertSessionHasNoErrors();

        $quiz = Quiz::query()->where('class_id', $cls->id)->firstOrFail();
        $this->actingAs($student)->post("/classes/{$cls->id}/quizzes/{$quiz->id}/start")->assertSessionHasNoErrors();

        $attempt = QuizAttempt::query()->where('quiz_id', $quiz->id)->where('student_id', $student->id)->firstOrFail();
        $q1 = $quiz->questions()->where('order_number', 1)->firstOrFail();

        $this->actingAs($student)->postJson("/quiz-attempts/{$attempt->id}/autosave", [
            'answers' => [(string) $q1->id => $q1->correct_answer],
        ])->assertOk()->assertJsonPath('already_submitted', false);

        $this->actingAs($student)->post("/quiz-attempts/{$attempt->id}/submit", [
            'answers' => [(string) $q1->id => $q1->correct_answer],
        ])->assertSessionHasNoErrors();

        $this->assertGreaterThan(0, $attempt->fresh()->auto_score);
    }

    public function test_grade_export_xlsx_csv_and_csv_enrollment_importer(): void
    {
        $dosen = User::query()->where('identifier', '0415088501')->firstOrFail();
        $admin = User::query()->where('identifier', 'ADM-AKD-01')->firstOrFail();
        $cls = CourseClass::query()->where('code', 'TRPL401-A')->firstOrFail();

        $csvRes = $this->actingAs($dosen)->get("/classes/{$cls->id}/grades/export?format=csv");
        $csvRes->assertOk()->assertHeader('Content-Type', 'text/csv; charset=UTF-8');

        $xlsxRes = $this->actingAs($dosen)->get("/classes/{$cls->id}/grades/export?format=xlsx");
        $xlsxRes->assertOk()->assertHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        $this->assertStringStartsWith('PK', $xlsxRes->getContent());

        $importRes = $this->actingAs($admin)->post('/admin/enrollment-import', [
            'csv_text' => "nim,kode_kelas\n2401010099,TRM401-A\n2301010011,TRPL401-A\n000000,TRPL401-A",
        ]);
        $importRes->assertSessionHas('import_report');
        $report = session('import_report');
        $this->assertEquals(1, $report['imported']);
        $this->assertEquals(1, $report['skipped']);
        $this->assertEquals(1, $report['failed']);
    }

    public function test_all_six_roles_and_modules_render_with_http_200(): void
    {
        $identifiers = ['2301010011', '0415088501', '0402037902', '0411098203', 'ADM-AKD-01', 'ADM-SYS-01'];

        foreach ($identifiers as $id) {
            $user = User::query()->where('identifier', $id)->firstOrFail();
            $this->actingAs($user)->get('/dashboard')->assertOk();
            $this->actingAs($user)->get('/classes')->assertOk();
            $this->actingAs($user)->get('/calendar')->assertOk();
            $this->actingAs($user)->get('/profile')->assertOk();
        }

        $cls = CourseClass::query()->where('code', 'TRPL401-A')->firstOrFail();
        $asg = Assignment::query()->where('class_id', $cls->id)->firstOrFail();
        $quiz = Quiz::query()->where('class_id', $cls->id)->firstOrFail();

        $mhs = User::query()->where('identifier', '2301010011')->firstOrFail();
        $this->actingAs($mhs)->get("/classes/{$cls->id}")->assertOk();
        $this->actingAs($mhs)->get('/calendar')->assertOk();
        $this->actingAs($mhs)->get('/profile')->assertOk();
        $this->actingAs($mhs)->get('/profile/export-my-data')->assertOk()->assertHeader('Content-Type', 'application/json; charset=UTF-8');
        $this->actingAs($mhs)->get("/classes/{$cls->id}/assignments/{$asg->id}")->assertOk();
        $this->actingAs($mhs)->get("/classes/{$cls->id}/quizzes/{$quiz->id}")->assertOk();
        $this->actingAs($mhs)->get('/attendance')->assertOk();
        $this->actingAs($mhs)->get('/grades')->assertOk();

        $dosen = User::query()->where('identifier', '0415088501')->firstOrFail();
        $this->actingAs($dosen)->get("/classes/{$cls->id}/attendance/export?format=xlsx")->assertOk();
        $this->actingAs($dosen)->post("/classes/{$cls->id}/quizzes", [
            'title' => 'Kuis Evaluasi Lanjutan',
            'duration_minutes' => 20,
        ])->assertRedirect();

        $createdQuiz = Quiz::query()->where('title', 'Kuis Evaluasi Lanjutan')->firstOrFail();
        $this->actingAs($dosen)->post("/quizzes/{$createdQuiz->id}/questions", [
            'type' => 'bs',
            'prompt' => 'LMS mendukung ekspor XLSX dan CSV baku.',
            'correct_answer' => 'Benar',
            'points' => 50,
        ])->assertSessionHasNoErrors();

        $pa = User::query()->where('identifier', '0411098203')->firstOrFail();
        $this->actingAs($pa)->get('/advising')->assertOk();

        $admAkd = User::query()->where('identifier', 'ADM-AKD-01')->firstOrFail();
        $this->actingAs($admAkd)->get('/admin/academic')->assertOk();
        $this->actingAs($admAkd)->get('/admin/enrollment-import')->assertOk();

        $admSys = User::query()->where('identifier', 'ADM-SYS-01')->firstOrFail();
        $this->actingAs($admSys)->get('/admin/audit-logs')->assertOk();
        $auditSearchProps = $this->actingAs($admSys)->get('/admin/audit-logs?search=RPS')->assertOk()->original->getData()['page']['props'];
        $this->assertEquals('RPS', $auditSearchProps['filters']['search']);
        $this->actingAs($admSys)->get('/admin/audit-logs/export?search=RPS')->assertOk()->assertHeader('Content-Type', 'text/csv; charset=UTF-8');
        $this->actingAs($admSys)->get('/admin/privacy')->assertOk();
        $this->actingAs($admSys)->get('/admin/rbac')->assertOk();
        $this->actingAs($admSys)->get("/admin/privacy/users/{$mhs->id}/export")->assertOk();

        // Admin Akademik tidak boleh mengelola RBAC (Separation of Duties)
        $this->actingAs($admAkd)->get('/admin/rbac')->assertStatus(403);
    }

    public function test_dynamic_rbac_custom_role_creation_and_permission_enforcement(): void
    {
        $admSys = User::query()->where('identifier', 'ADM-SYS-01')->firstOrFail();
        $mhs3 = User::query()->where('identifier', '2301010013')->firstOrFail();

        // Admin Sistem creates a custom role with audit.view + grades.view (no rps.approve)
        $res = $this->actingAs($admSys)->post('/admin/rbac/roles', [
            'name' => 'Auditor Mutu Internal',
            'description' => 'Memantau log audit dan rekap nilai tanpa mengubah data.',
            'level' => 4,
            'permissions' => ['dashboard.view', 'audit.view', 'grades.view'],
        ]);
        $res->assertRedirect();
        $res->assertSessionHasNoErrors();

        $customRole = Role::query()->where('name', 'Auditor Mutu Internal')->firstOrFail();
        $this->assertFalse($customRole->is_system);

        // Assign custom role to user
        $this->actingAs($admSys)->post("/admin/rbac/users/{$mhs3->id}/assign", [
            'role_id' => $customRole->id,
        ])->assertSessionHasNoErrors();

        $mhs3->refresh();
        $this->assertEquals($customRole->slug, $mhs3->role);

        // Custom role works dynamically on granted routes and blocks ungranted routes
        $this->actingAs($mhs3)->get('/admin/audit-logs')->assertOk();
        $this->actingAs($mhs3)->get('/grades')->assertOk();
        $this->actingAs($mhs3)->get('/admin/rbac')->assertStatus(403);
        $this->actingAs($mhs3)->post('/classes/1/rps/review', ['decision' => 'disetujui'])->assertStatus(403);
    }

    public function test_session_keep_alive_announcements_courses_notifications_and_ips_summary(): void
    {
        $mhs = User::query()->where('identifier', '2301010011')->firstOrFail();
        $admAkd = User::query()->where('identifier', 'ADM-AKD-01')->firstOrFail();
        $admSys = User::query()->where('identifier', 'ADM-SYS-01')->firstOrFail();

        // Keep-alive SSO idle guard
        $this->actingAs($mhs)
            ->postJson('/sso/keep-alive')
            ->assertOk()
            ->assertJson(['ok' => true]);

        // Campus announcement permission check + persistence
        $this->actingAs($mhs)->post('/announcements', [
            'title' => 'Tidak Diizinkan',
            'body' => 'Mahasiswa tidak boleh membuat pengumuman kampus.',
        ])->assertStatus(403);

        $this->actingAs($admSys)->post('/announcements', [
            'title' => 'Pemeliharaan Terjadwal SSO',
            'body' => 'Gateway SSO OIDC stabil untuk semester aktif.',
            'is_pinned' => true,
        ])->assertRedirect()->assertSessionHasNoErrors();

        $this->assertDatabaseHas('announcements', [
            'title' => 'Pemeliharaan Terjadwal SSO',
            'class_id' => null,
            'is_pinned' => true,
        ]);

        // Single notification mark-as-read
        $notif = UserNotification::query()->create([
            'user_id' => $mhs->id,
            'title' => 'Tes Notifikasi Tunggal',
            'body' => 'Cek penandaan dibaca per item.',
            'category' => 'info',
            'action_url' => '/grades',
        ]);
        $this->actingAs($mhs)->post("/notifications/{$notif->id}/read")->assertRedirect();
        $notif->refresh();
        $this->assertNotNull($notif->read_at);

        // Add new course (Admin Akademik allowed, Mahasiswa forbidden)
        $program = Program::query()->firstOrFail();

        $this->actingAs($mhs)->post('/admin/courses', [
            'program_id' => $program->id,
            'code' => 'IF999',
            'name' => 'Matkul Ditolak',
            'sks' => 3,
            'semester' => 3,
        ])->assertStatus(403);

        $this->actingAs($admAkd)->post('/admin/courses', [
            'program_id' => $program->id,
            'code' => 'TRPL505',
            'name' => 'Arsitektur Cloud Poltekmi',
            'sks' => 3,
            'semester' => 5,
            'description' => 'Integrasi microservices dan cloud native untuk politeknik.',
        ])->assertRedirect()->assertSessionHasNoErrors();

        $this->assertDatabaseHas('courses', ['code' => 'TRPL505']);

        // Student grades page includes calculated IPS summary
        $gradesResponse = $this->actingAs($mhs)->get('/grades');
        $gradesResponse->assertOk();
        $props = $gradesResponse->original->getData()['page']['props'];
        $this->assertArrayHasKey('ipsSummary', $props);
        $this->assertNotNull($props['ipsSummary']);
        $this->assertArrayHasKey('total_sks', $props['ipsSummary']);
        $this->assertArrayHasKey('ips', $props['ipsSummary']);
    }

    public function test_custom_rubric_assignment_forum_pinning_and_quiz_question_deletion(): void
    {
        $mhs = User::query()->where('identifier', '2301010011')->firstOrFail();
        $dosen = User::query()->where('identifier', '0415088501')->firstOrFail();
        $cls = CourseClass::query()->where('code', 'TRPL401-A')->firstOrFail();

        // Custom rubric rejects weight sum !== 100
        $this->actingAs($dosen)->post("/classes/{$cls->id}/assignments", [
            'title' => 'Proyek API Invalid Rubric',
            'description' => 'Harus gagal validasi bobot.',
            'due_at' => now()->addDays(4)->toDateTimeString(),
            'rubric' => [
                ['criteria' => 'Desain API', 'weight' => 40],
                ['criteria' => 'Testing', 'weight' => 40],
            ],
        ])->assertSessionHasErrors('rubric');

        // Custom rubric accepts weight sum === 100
        $this->actingAs($dosen)->post("/classes/{$cls->id}/assignments", [
            'title' => 'Proyek API SpeedGrader',
            'description' => 'Bangun endpoint REST dengan rubrik 3 kriteria.',
            'due_at' => now()->addDays(4)->toDateTimeString(),
            'rubric' => [
                ['criteria' => 'Arsitektur & Endpoint', 'weight' => 40],
                ['criteria' => 'Keamanan RBAC', 'weight' => 35],
                ['criteria' => 'Pengujian Otomatis', 'weight' => 25],
            ],
        ])->assertRedirect()->assertSessionHasNoErrors();

        $createdAsg = Assignment::query()->where('title', 'Proyek API SpeedGrader')->firstOrFail();
        $this->assertCount(3, $createdAsg->rubric);

        // Forum thread pinning (Dosen allowed, Mahasiswa forbidden)
        $thread = ForumThread::query()->where('class_id', $cls->id)->firstOrFail();
        $this->actingAs($mhs)->post("/threads/{$thread->id}/toggle-pin")->assertStatus(403);
        $this->actingAs($dosen)->post("/threads/{$thread->id}/toggle-pin")->assertRedirect();
        $thread->refresh();
        $this->assertTrue($thread->is_pinned);

        // Quiz question deletion (Dosen allowed, Mahasiswa forbidden)
        $question = QuizQuestion::query()->firstOrFail();
        $this->actingAs($mhs)->delete("/quizzes/questions/{$question->id}")->assertStatus(403);
        $this->actingAs($dosen)->delete("/quizzes/questions/{$question->id}")->assertRedirect();
        $this->assertDatabaseMissing('quiz_questions', ['id' => $question->id]);
    }

    public function test_profile_password_update_quiz_csv_export_and_gradebook_analytics(): void
    {
        $mhs = User::query()->where('identifier', '2301010011')->firstOrFail();
        $dosen = User::query()->where('identifier', '0415088501')->firstOrFail();

        // Self-service password validation & change (with mandatory email OTP)
        Mail::fake();
        $this->actingAs($mhs)->post('/profile/password', [
            'current_password' => 'wrongpass',
            'otp_code' => '123456',
            'password' => 'NewSecret2026!',
            'password_confirmation' => 'NewSecret2026!',
        ])->assertSessionHasErrors('current_password');

        $otpCode = null;
        $this->actingAs($mhs)->post('/profile/password/send-otp')->assertRedirect()->assertSessionHas('success');
        Mail::assertSent(PasswordOtpMail::class, function ($mail) use (&$otpCode) {
            $otpCode = $mail->otpCode;

            return true;
        });

        $this->actingAs($mhs)->post('/profile/password', [
            'current_password' => 'poltekmi2026',
            'otp_code' => $otpCode,
            'password' => 'NewSecret2026!',
            'password_confirmation' => 'NewSecret2026!',
        ])->assertRedirect()->assertSessionHasNoErrors();

        $mhs->refresh();
        $this->assertTrue(Hash::check('NewSecret2026!', $mhs->password));

        // Quiz CSV export (Dosen allowed, Mahasiswa forbidden)
        $quiz = Quiz::query()->firstOrFail();
        $this->actingAs($mhs)->get("/quizzes/{$quiz->id}/export")->assertStatus(403);
        $this->actingAs($dosen)
            ->get("/quizzes/{$quiz->id}/export")
            ->assertOk()
            ->assertHeader('Content-Type', 'text/csv; charset=UTF-8');

        // Gradebook analytics props for Mahasiswa & Dosen
        $mhsGrades = $this->actingAs($mhs)->get('/grades')->original->getData()['page']['props'];
        $this->assertArrayHasKey('obeSummary', $mhsGrades);
        $this->assertNotNull($mhsGrades['obeSummary']);

        $dsnGrades = $this->actingAs($dosen)->get('/grades')->original->getData()['page']['props'];
        $this->assertArrayHasKey('classStats', $dsnGrades);
        $this->assertNotNull($dsnGrades['classStats']);
    }

    public function test_calendar_ics_export_session_prerequisite_and_forum_verified_reply(): void
    {
        $mhs = User::query()->where('identifier', '2301010011')->firstOrFail();
        $dosen = User::query()->where('identifier', '0415088501')->firstOrFail();
        $cls = CourseClass::query()->where('code', 'TRPL401-A')->firstOrFail();

        // Standard RFC 5545 iCalendar feed
        $icsRes = $this->actingAs($mhs)->get('/calendar/export.ics');
        $icsRes->assertOk();
        $this->assertStringContainsString('text/calendar', (string) $icsRes->headers->get('Content-Type'));
        $this->assertStringContainsString('BEGIN:VCALENDAR', $icsRes->getContent());
        $this->assertStringContainsString('BEGIN:VEVENT', $icsRes->getContent());

        // Session Release Conditions: Lock session 16 behind session 15
        $s15 = $cls->sessions()->where('session_number', 15)->firstOrFail();
        $s16 = $cls->sessions()->where('session_number', 16)->firstOrFail();
        SessionProgress::query()->where('student_id', $mhs->id)->whereIn('course_session_id', [$s15->id, $s16->id])->delete();

        $this->actingAs($dosen)->post("/sessions/{$s16->id}/update", [
            'title' => $s16->title,
            'learning_method' => $s16->learning_method,
            'requires_previous' => true,
        ])->assertRedirect()->assertSessionHasNoErrors();

        $this->actingAs($mhs)->post("/sessions/{$s16->id}/toggle-progress")->assertSessionHas('error');
        $this->assertDatabaseMissing('session_progress', ['course_session_id' => $s16->id, 'student_id' => $mhs->id]);

        $this->actingAs($mhs)->post("/sessions/{$s15->id}/toggle-progress")->assertSessionHas('success');
        $this->actingAs($mhs)->post("/sessions/{$s16->id}/toggle-progress")->assertSessionHas('success');
        $this->assertDatabaseHas('session_progress', ['course_session_id' => $s16->id, 'student_id' => $mhs->id]);

        // Forum Verified Answer toggle (Dosen allowed, Mahasiswa forbidden)
        $reply = ForumReply::query()->firstOrFail();
        $this->actingAs($mhs)->post("/replies/{$reply->id}/toggle-verify")->assertStatus(403);
        $this->actingAs($dosen)->post("/replies/{$reply->id}/toggle-verify")->assertRedirect();
        $reply->refresh();
        $this->assertTrue($reply->is_verified_answer);

        // SpeedGrader inline submission preview (Dosen allowed, Mahasiswa forbidden)
        $submission = Submission::query()->firstOrFail();
        $this->actingAs($mhs)->get("/submissions/{$submission->id}/preview")->assertStatus(403);
        $this->actingAs($dosen)->get("/submissions/{$submission->id}/preview")->assertOk();

        // Inline quiz question edit (Dosen allowed, Mahasiswa forbidden)
        $quizQuestion = QuizQuestion::query()->firstOrFail();
        $this->actingAs($mhs)->post("/quizzes/questions/{$quizQuestion->id}", [
            'prompt' => 'Diubah mahasiswa',
            'points' => 10,
        ])->assertStatus(403);
        $this->actingAs($dosen)->post("/quizzes/questions/{$quizQuestion->id}", [
            'prompt' => 'Pembaruan redaksi soal oleh dosen pengampu.',
            'points' => 25,
            'correct_answer' => $quizQuestion->correct_answer,
        ])->assertRedirect()->assertSessionHasNoErrors();
        $quizQuestion->refresh();
        $this->assertEquals(25, (int) $quizQuestion->points);
    }

    public function test_password_email_otp_and_admin_akademik_reset_workflow(): void
    {
        Mail::fake();

        $mhs = User::query()->where('role', 'mahasiswa')->firstOrFail();
        $adminAkademik = User::query()->where('role', 'admin_akademik')->firstOrFail();

        // 1. Lupa sandi di halaman login: kirim OTP email & reset pakai OTP
        $capturedOtp = null;
        $this->post('/sso/forgot-password/send-otp', [
            'account' => $mhs->email,
        ])->assertRedirect()->assertSessionHas('success');

        Mail::assertSent(PasswordOtpMail::class, function ($mail) use ($mhs, &$capturedOtp) {
            if ($mail->hasTo($mhs->email)) {
                $capturedOtp = $mail->otpCode;

                return true;
            }

            return false;
        });

        $this->assertNotNull($capturedOtp);
        $this->assertSame(6, strlen($capturedOtp));

        // OTP salah harus ditolak
        $this->post('/sso/forgot-password/reset-otp', [
            'account' => $mhs->identifier,
            'otp_code' => '000000',
            'password' => 'SandiBaruOtp123',
            'password_confirmation' => 'SandiBaruOtp123',
        ])->assertSessionHasErrors('otp_code');

        // OTP benar berhasil mereset sandi
        $this->post('/sso/forgot-password/reset-otp', [
            'account' => $mhs->identifier,
            'otp_code' => $capturedOtp,
            'password' => 'SandiBaruOtp123',
            'password_confirmation' => 'SandiBaruOtp123',
        ])->assertRedirect()->assertSessionHasNoErrors()->assertSessionHas('success');

        $mhs->refresh();
        $this->assertTrue(Hash::check('SandiBaruOtp123', $mhs->password));

        // 2. Ganti sandi di Profil wajib OTP email
        $this->actingAs($mhs)->post('/profile/password', [
            'current_password' => 'SandiBaruOtp123',
            'otp_code' => '',
            'password' => 'SandiProfilBaru123',
            'password_confirmation' => 'SandiProfilBaru123',
        ])->assertSessionHasErrors('otp_code');

        $profileOtp = null;
        $this->actingAs($mhs)->post('/profile/password/send-otp')->assertRedirect()->assertSessionHas('success');
        Mail::assertSent(PasswordOtpMail::class, function ($mail) use (&$profileOtp) {
            if ($mail->purpose === 'change_password') {
                $profileOtp = $mail->otpCode;

                return true;
            }

            return false;
        });
        $this->assertNotNull($profileOtp);

        $this->actingAs($mhs)->post('/profile/password', [
            'current_password' => 'SandiBaruOtp123',
            'otp_code' => $profileOtp,
            'password' => 'SandiProfilBaru123',
            'password_confirmation' => 'SandiProfilBaru123',
        ])->assertRedirect()->assertSessionHasNoErrors()->assertSessionHas('success');

        $mhs->refresh();
        $this->assertTrue(Hash::check('SandiProfilBaru123', $mhs->password));

        // 3. Ajukan pembaruan sandi ke Admin Akademik & langsung diperbarui Admin Akademik
        $this->post('/sso/forgot-password/request-admin', [
            'account' => $mhs->email,
            'reason' => 'Email kampus belum tersinkron di HP baru.',
        ])->assertRedirect()->assertSessionHas('success');

        $req = PasswordResetRequest::query()
            ->where('user_id', $mhs->id)
            ->where('status', 'pending')
            ->firstOrFail();

        // Mahasiswa tidak boleh menyetujui/mengubah sandi lewat endpoint admin
        $this->actingAs($mhs)->post("/admin/password-requests/{$req->id}/approve", [
            'new_password' => 'Bypass1234',
        ])->assertStatus(403);

        // Admin Akademik langsung memperbarui sandi dari antrean
        $this->actingAs($adminAkademik)->post("/admin/password-requests/{$req->id}/approve", [
            'new_password' => 'AdminReset999',
            'admin_note' => 'Sudah diverifikasi oleh Admin Akademik.',
        ])->assertRedirect()->assertSessionHasNoErrors()->assertSessionHas('success');

        $req->refresh();
        $mhs->refresh();
        $this->assertSame('approved', $req->status);
        $this->assertTrue(Hash::check('AdminReset999', $mhs->password));

        // Admin Akademik juga bisa langsung ubah sandi mahasiswa tanpa pengajuan
        $this->actingAs($adminAkademik)->post("/admin/students/{$mhs->id}/reset-password", [
            'new_password' => 'poltekmi2026',
            'admin_note' => 'Reset langsung via tab Admin Akademik.',
        ])->assertRedirect()->assertSessionHasNoErrors()->assertSessionHas('success');

        $mhs->refresh();
        $this->assertTrue(Hash::check('poltekmi2026', $mhs->password));

        // 4. Roster analytics & Hapus Materi oleh Dosen (Mahasiswa forbidden)
        $dosen = User::query()->where('role', 'dosen')->firstOrFail();
        $cls = CourseClass::query()->firstOrFail();
        $session1 = $cls->sessions()->where('session_number', 1)->firstOrFail();
        $material = Material::query()->create([
            'course_session_id' => $session1->id,
            'title' => 'Slide Sementara Uji Hapus',
            'type' => 'pdf',
            'file_size_kb' => 120,
        ]);

        $this->actingAs($mhs)->delete("/materials/{$material->id}")->assertStatus(403);
        $this->actingAs($dosen)->delete("/materials/{$material->id}")->assertRedirect()->assertSessionHas('success');
        $this->assertDatabaseMissing('materials', ['id' => $material->id]);

        $dosenClassProps = $this->actingAs($dosen)->get("/classes/{$cls->id}?tab=peserta")->original->getData()['page']['props'];
        $this->assertArrayHasKey('rosterAnalytics', $dosenClassProps);
        $this->assertNotEmpty($dosenClassProps['rosterAnalytics']);

        // 5. Attendance summary, Excuse submission (Mahasiswa), Advising course_grades (Dosen PA), Edit/Delete Tugas & Kuis (Dosen)
        $mhsAttProps = $this->actingAs($mhs)->get('/attendance')->original->getData()['page']['props'];
        $this->assertArrayHasKey('attendanceSummary', $mhsAttProps);
        $this->assertArrayHasKey('attendanceStats', $mhsAttProps);
        $this->assertNotEmpty($mhsAttProps['attendanceSummary']);

        $openAtt = AttendanceSession::query()->where('is_open', true)->first();
        if ($openAtt) {
            $this->actingAs($mhs)->post("/attendance/{$openAtt->id}/excuse", [
                'status' => 'izin',
                'note' => 'Mengikuti kompetisi vokasi tingkat nasional.',
            ])->assertRedirect()->assertSessionHas('success');

            $this->assertDatabaseHas('attendance_records', [
                'attendance_session_id' => $openAtt->id,
                'student_id' => $mhs->id,
                'status' => 'izin',
            ]);
        }

        $pa = User::query()->where('role', 'dosen_pa')->firstOrFail();
        $paProps = $this->actingAs($pa)->get('/advising')->original->getData()['page']['props'];
        $this->assertArrayHasKey('course_grades', $paProps['advisees'][0]);

        $tempAsg = Assignment::query()->create([
            'class_id' => $cls->id,
            'title' => 'Tugas Uji Edit',
            'description' => 'Deskripsi awal tugas.',
            'due_at' => now()->addDays(4),
            'max_score' => 100,
            'rubric' => [['criteria' => 'Umum', 'weight' => 100, 'max_points' => 100]],
            'allow_reupload' => true,
            'is_published' => true,
        ]);

        $this->actingAs($mhs)->post("/assignments/{$tempAsg->id}/update", [
            'title' => 'Bypass',
            'description' => 'Bypass',
            'due_at' => now()->addDays(5)->toDateTimeString(),
        ])->assertStatus(403);

        $this->actingAs($dosen)->post("/assignments/{$tempAsg->id}/update", [
            'title' => 'Tugas Uji Edit Diperbarui',
            'description' => 'Deskripsi diperbarui.',
            'due_at' => now()->addDays(6)->toDateTimeString(),
            'allow_reupload' => true,
            'is_published' => true,
        ])->assertRedirect()->assertSessionHas('success');

        $this->actingAs($dosen)->delete("/assignments/{$tempAsg->id}")->assertRedirect();
        $this->assertDatabaseMissing('assignments', ['id' => $tempAsg->id]);

        $tempQuiz = Quiz::query()->create([
            'class_id' => $cls->id,
            'title' => 'Kuis Uji Edit',
            'instructions' => 'Instruksi awal',
            'duration_minutes' => 15,
            'opens_at' => now(),
            'closes_at' => now()->addDays(5),
            'is_published' => true,
        ]);

        $this->actingAs($dosen)->post("/quizzes/{$tempQuiz->id}/update", [
            'title' => 'Kuis Uji Edit Diperbarui',
            'duration_minutes' => 30,
            'is_published' => true,
        ])->assertRedirect()->assertSessionHas('success');

        $this->actingAs($mhs)->delete("/quizzes/{$tempQuiz->id}")->assertStatus(403);
        $this->actingAs($dosen)->delete("/quizzes/{$tempQuiz->id}")->assertRedirect();
        $this->assertDatabaseMissing('quizzes', ['id' => $tempQuiz->id]);

        // 6. YouTube material upload, Interactive Session Poll, Vote, & Personal Study Note
        $this->actingAs($dosen)->post("/sessions/{$session1->id}/materials", [
            'title' => 'Video YouTube Arsitektur SRS',
            'type' => 'video',
            'external_url' => 'https://www.youtube.com/watch?v=ok-plXXHlWw',
            'description' => 'Rekaman pengantar SRS.',
        ])->assertRedirect()->assertSessionHas('success');

        $this->assertDatabaseHas('materials', [
            'course_session_id' => $session1->id,
            'title' => 'Video YouTube Arsitektur SRS',
            'external_url' => 'https://www.youtube.com/watch?v=ok-plXXHlWw',
        ]);

        $this->actingAs($dosen)->post("/sessions/{$session1->id}/polls", [
            'question' => 'Apakah materi SRS sudah jelas?',
            'options' => ['Ya, Jelas', 'Perlu Contoh'],
        ])->assertRedirect()->assertSessionHas('success');

        $poll = SessionPoll::query()->where('course_session_id', $session1->id)->latest('id')->firstOrFail();

        $this->actingAs($mhs)->post("/polls/{$poll->id}/vote", [
            'option_index' => 0,
        ])->assertRedirect()->assertSessionHas('success');

        $this->assertDatabaseHas('session_poll_votes', [
            'session_poll_id' => $poll->id,
            'user_id' => $mhs->id,
            'option_index' => 0,
        ]);

        $this->actingAs($mhs)->post("/sessions/{$session1->id}/note", [
            'reaction' => 'paham',
            'note' => 'Poin penting: bedakan kebutuhan fungsional vs non-fungsional.',
        ])->assertRedirect()->assertSessionHas('success');

        $this->assertDatabaseHas('session_notes', [
            'course_session_id' => $session1->id,
            'user_id' => $mhs->id,
            'reaction' => 'paham',
        ]);

        // 7. Public Profile Picture across ALL roles (Mahasiswa, Dosen, Admin Sistem)
        Storage::fake('local');
        foreach ([$mhs, $dosen, $adminAkademik] as $actor) {
            $img = UploadedFile::fake()->image("avatar_{$actor->role}.png", 128, 128);
            $this->actingAs($actor)->post('/profile/avatar', [
                'avatar' => $img,
            ])->assertRedirect()->assertSessionHas('success');

            $actor->refresh();
            $this->assertNotNull($actor->avatar_path);
            $this->assertNotNull($actor->avatar_url);

            // Protected by auth (UU PDP): guest redirected to SSO, authenticated user can view
            auth()->logout();
            $this->get("/avatars/{$actor->id}")->assertRedirect();
            $this->actingAs($mhs)->get("/avatars/{$actor->id}")->assertOk();
        }

        // Delete avatar restores fallback SVG
        $this->actingAs($mhs)->delete('/profile/avatar')->assertRedirect()->assertSessionHas('success');
        $mhs->refresh();
        $this->assertNull($mhs->avatar_path);
        $this->assertNull($mhs->avatar_url);
        $this->actingAs($mhs)->get("/avatars/{$mhs->id}")
            ->assertOk()
            ->assertHeader('Content-Type', 'image/svg+xml; charset=UTF-8');
    }

    public function test_academic_calendar_crud_by_admin_akademik_and_calendar_integration(): void
    {
        $mhs = User::query()->where('identifier', '2301010011')->firstOrFail();
        $dosen = User::query()->where('identifier', '0415088501')->firstOrFail();
        $adminAkademik = User::query()->where('identifier', 'ADM-AKD-01')->firstOrFail();
        $period = AcademicPeriod::query()->where('is_active', true)->firstOrFail();

        // Non-admin_akademik users cannot modify periods or academic calendar events
        $this->actingAs($mhs)->post('/admin/academic-events', [
            'title' => 'Agenda Liar',
            'category' => 'libur',
            'start_date' => '2026-11-25',
        ])->assertStatus(403);

        $this->actingAs($dosen)->post("/admin/periods/{$period->id}/update", [
            'name' => 'Periode Diubah Dosen',
            'start_date' => '2026-02-01',
            'end_date' => '2026-07-15',
        ])->assertStatus(403);

        // Admin Akademik updates period dates
        $this->actingAs($adminAkademik)->post("/admin/periods/{$period->id}/update", [
            'name' => $period->name,
            'start_date' => '2026-02-16',
            'end_date' => '2026-07-15',
        ])->assertRedirect()->assertSessionHasNoErrors();
        $this->assertDatabaseHas('academic_periods', [
            'id' => $period->id,
            'end_date' => '2026-07-15 00:00:00',
        ]);

        // Admin Akademik creates a new multi-day Academic Calendar Event
        $this->actingAs($adminAkademik)->post('/admin/academic-events', [
            'academic_period_id' => $period->id,
            'title' => 'Yudisium Diploma & Sarjana Terapan',
            'category' => 'wisuda',
            'start_date' => '2026-12-28',
            'end_date' => '2026-12-29',
            'location' => 'Auditorium Utama Poltekmi',
            'description' => 'Penetapan kelulusan mahasiswa tingkat akhir.',
            'is_holiday' => false,
            'is_published' => true,
        ])->assertRedirect()->assertSessionHasNoErrors();

        $event = AcademicEvent::query()
            ->where('title', 'Yudisium Diploma & Sarjana Terapan')
            ->firstOrFail();

        // Calendar page includes published academic event & shows management permission properly
        $mhsCal = $this->actingAs($mhs)->get('/calendar')->original->getData()['page']['props'];
        $this->assertFalse($mhsCal['canManageCalendar']);
        $this->assertTrue(collect($mhsCal['events'])->contains(fn ($ev) => $ev['kind'] === 'akademik' && $ev['title'] === 'Yudisium Diploma & Sarjana Terapan'));

        $admCal = $this->actingAs($adminAkademik)->get('/calendar')->original->getData()['page']['props'];
        $this->assertTrue($admCal['canManageCalendar']);

        // ICS feed includes the academic calendar event
        $ics = $this->actingAs($mhs)->get('/calendar/export.ics')->assertOk()->getContent();
        $this->assertStringContainsString('[Kalender Akademik] Yudisium Diploma & Sarjana Terapan', $ics);

        // Admin Akademik updates & unpublishes, then deletes the academic event
        $this->actingAs($adminAkademik)->post("/admin/academic-events/{$event->id}", [
            'academic_period_id' => $period->id,
            'title' => 'Yudisium Gelombang I Poltekmi',
            'category' => 'wisuda',
            'start_date' => '2026-12-28',
            'end_date' => '2026-12-30',
            'location' => 'Auditorium Utama Poltekmi',
            'description' => 'Jadwal diperpanjang 1 hari.',
            'is_holiday' => false,
            'is_published' => false,
        ])->assertRedirect()->assertSessionHasNoErrors();

        $mhsCalAfterDraft = $this->actingAs($mhs)->get('/calendar')->original->getData()['page']['props'];
        $this->assertFalse(collect($mhsCalAfterDraft['events'])->contains(fn ($ev) => $ev['title'] === 'Yudisium Gelombang I Poltekmi'));

        $this->actingAs($adminAkademik)->delete("/admin/academic-events/{$event->id}")
            ->assertRedirect()
            ->assertSessionHas('success');
        $this->assertDatabaseMissing('academic_events', ['id' => $event->id]);
    }

    public function test_srs_must_and_should_completeness(): void
    {
        $adminSistem = User::query()->where('identifier', 'ADM-SYS-01')->firstOrFail();
        $adminAkademik = User::query()->where('identifier', 'ADM-AKD-01')->firstOrFail();
        $dosen = User::query()->where('identifier', '0415088501')->firstOrFail();
        $dosenPa = User::query()->where('identifier', '0411098203')->firstOrFail();
        $mhs = User::query()->where('identifier', '2301010011')->firstOrFail();
        $cls = CourseClass::query()->where('code', 'TRPL401-A')->firstOrFail();

        // 1. Admin Sistem adds user manually (L-21) & imports CSV user -> initial password = ID, must change + 14d expiry
        $roleMhs = Role::query()->where('slug', 'mahasiswa')->firstOrFail();
        $this->actingAs($adminSistem)->post('/admin/users', [
            'identifier' => '2401010888',
            'name' => 'Tania Wulandari',
            'role_id' => $roleMhs->id,
            'prodi' => 'D4 Teknologi Rekayasa Perangkat Lunak',
            'semester' => 1,
        ])->assertRedirect()->assertSessionHasNoErrors();

        $this->actingAs($adminSistem)->post('/admin/users/import', [
            'csv_text' => "identifier,name,role,prodi,email,semester\n2401010889,Bima Saputra,mahasiswa,D4 Teknologi Rekayasa Perangkat Lunak,,1\n",
        ])->assertRedirect()->assertSessionHas('user_import_report');

        $tania = User::query()->where('identifier', '2401010888')->firstOrFail();
        $tania->update(['privacy_accepted_at' => now()]);
        $this->assertTrue($tania->must_change_password);
        $this->assertNotNull($tania->initial_password_expires_at);

        // L-02 Force password change redirect on login with initial password
        auth()->logout();
        $this->post('/sso/login', [
            'identifier' => '2401010888',
            'password' => '2401010888',
        ])->assertRedirect('/password-required');

        $this->actingAs($tania)->get('/dashboard')->assertRedirect('/password-required');

        $this->actingAs($tania)->post('/password-required', [
            'password' => 'TaniaSecret2026!',
            'password_confirmation' => 'TaniaSecret2026!',
        ])->assertRedirect('/dashboard');

        $tania->refresh();
        $this->assertFalse($tania->must_change_password);
        $this->actingAs($tania)->get('/dashboard')->assertOk();

        // 2. SSO Brute-Force Lockout: 5 wrong passwords lock account 15 minutes + AuditLog
        auth()->logout();
        for ($i = 1; $i <= 5; $i++) {
            $this->post('/sso/login', [
                'identifier' => '2401010888',
                'password' => 'WrongPassword123',
            ])->assertSessionHasErrors('identifier');
        }
        $tania->refresh();
        $this->assertNotNull($tania->locked_until);
        $this->assertTrue($tania->locked_until->isFuture());
        $this->assertDatabaseHas('audit_logs', ['action' => 'ACCOUNT_LOCKED', 'target_id' => (string) $tania->id]);

        // Correct password is still rejected while locked
        $this->post('/sso/login', [
            'identifier' => '2401010888',
            'password' => 'TaniaSecret2026!',
        ])->assertSessionHasErrors('identifier');

        // Admin Sistem resets password back to ID (clears lock & enforces new initial password)
        $this->actingAs($adminSistem)->post("/admin/users/{$tania->id}/reset-to-id")
            ->assertRedirect()->assertSessionHas('success');
        $tania->refresh();
        $this->assertNull($tania->locked_until);
        $this->assertTrue($tania->must_change_password);

        // 3. Admin Akademik creates AcademicPeriod, Program Studi & links Student <-> Dosen PA
        $this->actingAs($mhs)->post('/admin/periods', [
            'code' => '20262',
            'name' => '2026/2027 Genap',
            'start_date' => '2027-02-15',
            'end_date' => '2027-07-10',
        ])->assertStatus(403);

        $this->actingAs($adminAkademik)->post('/admin/periods', [
            'code' => '20262',
            'name' => '2026/2027 Genap',
            'start_date' => '2027-02-15',
            'end_date' => '2027-07-10',
            'is_active' => false,
        ])->assertRedirect()->assertSessionHasNoErrors();
        $this->assertDatabaseHas('academic_periods', ['code' => '20262', 'name' => '2026/2027 Genap']);

        $newPeriod = AcademicPeriod::query()->where('code', '20262')->firstOrFail();
        $this->actingAs($adminAkademik)->post("/admin/periods/{$newPeriod->id}/update", [
            'code' => '20263',
            'name' => '2026/2027 Pendek',
            'start_date' => '2027-07-15',
            'end_date' => '2027-08-30',
        ])->assertRedirect()->assertSessionHasNoErrors();
        $this->assertDatabaseHas('academic_periods', ['id' => $newPeriod->id, 'code' => '20263', 'name' => '2026/2027 Pendek']);

        // Deleting active period (20252) with classes must be blocked safely
        $activePeriod = AcademicPeriod::query()->where('code', '20252')->firstOrFail();
        $this->actingAs($adminAkademik)->delete("/admin/periods/{$activePeriod->id}")
            ->assertRedirect()
            ->assertSessionHas('error');
        $this->assertDatabaseHas('academic_periods', ['id' => $activePeriod->id]);

        // Multi-period activation: activating 20263 keeps 20252 active simultaneously, then toggles off cleanly
        $this->actingAs($adminAkademik)->post("/admin/periods/{$newPeriod->id}/activate")
            ->assertRedirect()
            ->assertSessionHas('success');
        $this->assertTrue($activePeriod->fresh()->is_active);
        $this->assertTrue($newPeriod->fresh()->is_active);

        $this->actingAs($adminAkademik)->post("/admin/periods/{$newPeriod->id}/activate")
            ->assertRedirect()
            ->assertSessionHas('success');
        $this->assertFalse($newPeriod->fresh()->is_active);
        $this->assertTrue($activePeriod->fresh()->is_active);

        // Deleting empty unused period succeeds and writes audit log
        $this->actingAs($adminAkademik)->delete("/admin/periods/{$newPeriod->id}")
            ->assertRedirect()
            ->assertSessionHas('success');
        $this->assertDatabaseMissing('academic_periods', ['id' => $newPeriod->id]);
        $this->assertTrue(AuditLog::query()->where('action', 'ACADEMIC_PERIOD_DELETED')->exists());

        // Dynamic Academic Event Categories CRUD (Admin Akademik)
        $this->actingAs($adminAkademik)->post('/admin/academic-event-categories', [
            'name' => 'Seminar Nasional',
            'is_holiday_default' => false,
        ])->assertRedirect()->assertSessionHasNoErrors();
        $cat = AcademicEventCategory::query()->where('name', 'Seminar Nasional')->firstOrFail();

        $this->actingAs($adminAkademik)->post("/admin/academic-event-categories/{$cat->id}", [
            'name' => 'Seminar & Kuliah Tamu',
            'is_holiday_default' => false,
        ])->assertRedirect()->assertSessionHasNoErrors();
        $this->assertDatabaseHas('academic_event_categories', ['id' => $cat->id, 'name' => 'Seminar & Kuliah Tamu']);

        // Create event with custom category, verify delete blocked while in use, then delete event & category cleanly
        $this->actingAs($adminAkademik)->post('/admin/academic-events', [
            'title' => 'Kuliah Umum Industri',
            'category' => $cat->slug,
            'start_date' => '2026-11-25',
            'is_published' => true,
        ])->assertRedirect()->assertSessionHasNoErrors();
        $customEv = AcademicEvent::query()->where('title', 'Kuliah Umum Industri')->firstOrFail();

        $this->actingAs($adminAkademik)->delete("/admin/academic-event-categories/{$cat->id}")
            ->assertRedirect()->assertSessionHas('error');
        $this->assertDatabaseHas('academic_event_categories', ['id' => $cat->id]);

        $this->actingAs($adminAkademik)->delete("/admin/academic-events/{$customEv->id}")->assertRedirect();
        $this->actingAs($adminAkademik)->delete("/admin/academic-event-categories/{$cat->id}")
            ->assertRedirect()->assertSessionHas('success');
        $this->assertDatabaseMissing('academic_event_categories', ['id' => $cat->id]);

        $this->actingAs($adminAkademik)->post('/admin/programs', [
            'code' => 'TRMG',
            'name' => 'Teknologi Rekayasa Multimedia Grafis',
            'degree' => 'D4',
        ])->assertRedirect()->assertSessionHasNoErrors();
        $this->assertDatabaseHas('programs', ['code' => 'TRMG']);
        $trmg = Program::query()->where('code', 'TRMG')->firstOrFail();

        // Course full CRUD (Admin Akademik)
        $this->actingAs($adminAkademik)->post('/admin/courses', [
            'program_id' => $trmg->id,
            'code' => 'TRMG101',
            'name' => 'Desain Visual Dasar',
            'sks' => 3,
            'semester' => 1,
        ])->assertRedirect()->assertSessionHasNoErrors();
        $trmgCourse = Course::query()->where('code', 'TRMG101')->firstOrFail();

        $this->actingAs($adminAkademik)->post("/admin/courses/{$trmgCourse->id}/update", [
            'program_id' => $trmg->id,
            'code' => 'TRMG102',
            'name' => 'Desain Grafis & Identitas Visual',
            'sks' => 4,
            'semester' => 2,
        ])->assertRedirect()->assertSessionHasNoErrors();
        $this->assertDatabaseHas('courses', ['id' => $trmgCourse->id, 'code' => 'TRMG102', 'sks' => 4]);

        // Deleting program with courses blocked, then deleting course + program succeeds
        $this->actingAs($adminAkademik)->delete("/admin/programs/{$trmg->id}")->assertSessionHas('error');
        $this->actingAs($adminAkademik)->delete("/admin/courses/{$trmgCourse->id}")->assertSessionHas('success');
        $this->actingAs($adminAkademik)->delete("/admin/programs/{$trmg->id}")->assertSessionHas('success');

        // Lecturer CRUD & RBAC sync (Admin Akademik has academic.lecturers by default, Mahasiswa blocked)
        $this->actingAs($mhs)->post('/admin/lecturers', [
            'identifier' => '0499999901',
            'name' => 'Unauthorized',
            'role' => 'dosen',
            'prodi' => 'D4 Teknologi Rekayasa Perangkat Lunak',
        ])->assertStatus(403);

        $this->actingAs($adminAkademik)->post('/admin/lecturers', [
            'identifier' => '0429018908',
            'name' => 'Dr. Nina Kurniawati, M.T.',
            'role' => 'dosen',
            'prodi' => 'D4 Teknologi Rekayasa Perangkat Lunak',
        ])->assertRedirect()->assertSessionHasNoErrors();
        $newLecturer = User::query()->where('identifier', '0429018908')->firstOrFail();
        $this->assertTrue($newLecturer->must_change_password);

        $this->actingAs($adminAkademik)->post("/admin/lecturers/{$newLecturer->id}", [
            'identifier' => '0429018908',
            'name' => 'Dr. Nina Kurniawati, M.T.',
            'email' => 'nina.kurniawati@poltekmi.ac.id',
            'role' => 'dosen_pa',
            'prodi' => 'D4 Teknologi Rekayasa Multimedia',
        ])->assertRedirect()->assertSessionHasNoErrors();
        $this->assertEquals('dosen_pa', $newLecturer->fresh()->role);

        $this->actingAs($adminAkademik)->post("/admin/lecturers/{$newLecturer->id}/toggle-active")
            ->assertRedirect()->assertSessionHas('success');
        $this->assertFalse($newLecturer->fresh()->is_active);

        $this->actingAs($adminAkademik)->delete("/admin/lecturers/{$newLecturer->id}")
            ->assertRedirect()->assertSessionHas('success');
        $this->assertDatabaseMissing('users', ['id' => $newLecturer->id]);

        // Admin Akademik cannot escalate/delete non-lecturer accounts via lecturer endpoints
        $this->actingAs($adminAkademik)->delete("/admin/lecturers/{$adminSistem->id}")->assertStatus(403);

        $this->actingAs($adminAkademik)->post('/admin/advisors/assign', [
            'student_id' => $tania->id,
            'advisor_id' => $dosenPa->id,
        ])->assertRedirect()->assertSessionHasNoErrors();
        $tania->refresh();
        $this->assertEquals($dosenPa->id, $tania->advisor_id);

        // 4. Material Scheduled & Draft Visibility
        $session1 = $cls->sessions()->where('session_number', 1)->firstOrFail();
        $this->actingAs($dosen)->post("/sessions/{$session1->id}/materials", [
            'title' => 'Materi Terjadwal Pekan Depan',
            'type' => 'pdf',
            'status' => 'terjadwal',
            'published_at' => now()->addDays(5)->toDateTimeString(),
        ])->assertRedirect()->assertSessionHasNoErrors();

        $schedMat = Material::query()->where('title', 'Materi Terjadwal Pekan Depan')->firstOrFail();
        $mhsProps = $this->actingAs($mhs)->get("/classes/{$cls->id}")->original->getData()['page']['props'];
        $s1MatsMhs = collect($mhsProps['courseClass']['sessions'])->firstWhere('id', $session1->id)['materials'];
        $this->assertFalse(collect($s1MatsMhs)->contains(fn ($m) => $m['id'] === $schedMat->id));

        $this->actingAs($dosen)->post("/materials/{$schedMat->id}/status", ['status' => 'terbit'])
            ->assertRedirect()->assertSessionHas('success');
        $mhsPropsAfter = $this->actingAs($mhs)->get("/classes/{$cls->id}")->original->getData()['page']['props'];
        $s1MatsMhsAfter = collect($mhsPropsAfter['courseClass']['sessions'])->firstWhere('id', $session1->id)['materials'];
        $this->assertTrue(collect($s1MatsMhsAfter)->contains(fn ($m) => $m['id'] === $schedMat->id));

        // 5. Assignment Hard Deadline (allow_late = false) rejects past-due submission
        $this->actingAs($dosen)->post("/classes/{$cls->id}/assignments", [
            'title' => 'Tugas Ketat SRS',
            'description' => 'Harus dikumpulkan tepat waktu.',
            'due_at' => now()->subHour()->toDateTimeString(),
            'allow_late' => false,
        ])->assertRedirect()->assertSessionHasNoErrors();

        $hardAsg = Assignment::query()->where('title', 'Tugas Ketat SRS')->firstOrFail();
        $this->actingAs($mhs)->post("/classes/{$cls->id}/assignments/{$hardAsg->id}/submit", [
            'text_answer' => 'Terlambat lebih dari satu jam.',
        ])->assertSessionHasErrors('text_answer');

        // 6. Quiz Isian Singkat + Question/Option Shuffling
        $this->actingAs($dosen)->post("/classes/{$cls->id}/quizzes", [
            'title' => 'Kuis Isian & Acak',
            'duration_minutes' => 15,
            'shuffle_questions' => true,
            'shuffle_options' => true,
        ])->assertRedirect()->assertSessionHasNoErrors();

        $quiz = Quiz::query()->where('title', 'Kuis Isian & Acak')->firstOrFail();
        $this->actingAs($dosen)->post("/quizzes/{$quiz->id}/questions", [
            'type' => 'isian',
            'prompt' => 'Apa protokol autentikasi yang digunakan LMS Poltekmi?',
            'correct_answer' => 'OIDC|OpenID Connect',
            'points' => 100,
        ])->assertRedirect()->assertSessionHasNoErrors();

        $isianQ = QuizQuestion::query()->where('quiz_id', $quiz->id)->firstOrFail();
        $this->actingAs($mhs)->post("/classes/{$cls->id}/quizzes/{$quiz->id}/start")->assertRedirect();
        $att = QuizAttempt::query()->where('quiz_id', $quiz->id)->where('student_id', $mhs->id)->firstOrFail();
        $this->actingAs($mhs)->post("/quiz-attempts/{$att->id}/submit", [
            'answers' => [(string) $isianQ->id => 'OpenID Connect'],
        ])->assertRedirect();

        $att->refresh();
        $this->assertEquals(100.0, (float) $att->auto_score);

        // 7. UU PDP Data Retention Policies
        $privacyProps = $this->actingAs($adminSistem)->get('/admin/privacy')->original->getData()['page']['props'];
        $this->assertNotEmpty($privacyProps['retentionPolicies']);
        $policy = DataRetentionPolicy::query()->firstOrFail();
        $this->actingAs($adminSistem)->post('/admin/privacy/retention', [
            'policies' => [['id' => $policy->id, 'retention_days' => 120, 'auto_purge' => true]],
        ])->assertRedirect()->assertSessionHasNoErrors();
        $this->actingAs($adminSistem)->post("/admin/privacy/retention/{$policy->id}/purge")
            ->assertRedirect()->assertSessionHas('success');
        $this->assertDatabaseHas('audit_logs', ['action' => 'UU_PDP_RETENTION_PURGED']);
    }

    public function test_student_bulk_import_quick_store_and_filtered_export(): void
    {
        $adminAkademik = User::query()->where('identifier', 'ADM-AKD-01')->firstOrFail();
        $mhs = User::query()->where('identifier', '2301010011')->firstOrFail();
        $clsTrpl = CourseClass::query()->where('code', 'TRPL401-A')->firstOrFail();

        // 1. Download templates
        $this->actingAs($adminAkademik)->get('/admin/students-import/template')
            ->assertOk()
            ->assertHeader('Content-Type', 'text/csv; charset=UTF-8');

        // 2. Bulk student CSV import (including district/village, auto-enrollment, and validation error line)
        $csv = "nim,nama,prodi,angkatan,semester,jenis_kelamin,kota,kecamatan,desa,alamat,no_hp,email,kode_kelas\n"
            ."2601010771,Naufal Akbar,TRPL,2026,1,L,Bandung,Coblong,Dago,\"Jl. Ganesha No. 88, Bandung\",08120000771,,TRPL401-A\n"
            ."2602010772,Zahra Puspita,TRM,2026,1,Perempuan,Cimahi,Cimahi Utara,Cibabat,\"Jl. Kolonel Masturi No. 10\",08120000772,zahra772@poltekmi.ac.id,\n"
            ."2601010773,Invalid Gender,TRPL,2026,1,X,Bandung,Coblong,Dago,Jl. Test,,,\n";

        $importRes = $this->actingAs($adminAkademik)->post('/admin/students-import', [
            'csv_text' => $csv,
        ]);
        $importRes->assertRedirect()->assertSessionHas('student_import_report');
        $report = session('student_import_report');
        $this->assertEquals(2, $report['imported']);
        $this->assertEquals(1, $report['failed']);
        $this->assertEquals(1, $report['enrolled']);

        $naufal = User::query()->where('identifier', '2601010771')->firstOrFail();
        $this->assertEquals('L', $naufal->gender);
        $this->assertEquals('Bandung', $naufal->city);
        $this->assertEquals('Coblong', $naufal->district);
        $this->assertEquals('Dago', $naufal->village);
        $this->assertEquals('D4 Teknologi Rekayasa Perangkat Lunak', $naufal->prodi);
        $this->assertTrue($naufal->must_change_password);
        $this->assertDatabaseHas('enrollments', ['class_id' => $clsTrpl->id, 'student_id' => $naufal->id, 'status' => 'aktif']);

        // 3. Re-import with update_existing = true updates city, district, village & address
        $this->actingAs($adminAkademik)->post('/admin/students-import', [
            'csv_text' => "nim,nama,prodi,angkatan,semester,jenis_kelamin,kota,kecamatan,desa,alamat\n2601010771,Naufal Akbar Updated,TRPL,2026,1,L,Garut,Tarogong Kidul,Sukagalih,Jl. Cimanuk No. 99\n",
            'update_existing' => true,
        ])->assertRedirect()->assertSessionHas('student_import_report');

        $naufal->refresh();
        $this->assertEquals('Naufal Akbar Updated', $naufal->name);
        $this->assertEquals('Garut', $naufal->city);
        $this->assertEquals('Tarogong Kidul', $naufal->district);
        $this->assertEquals('Sukagalih', $naufal->village);

        // 4. Quick store 1 student with district & village
        $this->actingAs($adminAkademik)->post('/admin/students/quick-store', [
            'identifier' => '2603010779',
            'name' => 'Rania Kartika',
            'prodi' => 'D4 Bisnis Digital',
            'cohort_year' => 2026,
            'semester' => 1,
            'gender' => 'P',
            'city' => 'Bandung',
            'district' => 'Bandung Wetan',
            'village' => 'Citarum',
            'address' => 'Jl. Riau No. 55, Bandung',
            'phone' => '08190000779',
        ])->assertRedirect()->assertSessionHasNoErrors();
        $this->assertDatabaseHas('users', [
            'identifier' => '2603010779',
            'gender' => 'P',
            'city' => 'Bandung',
            'district' => 'Bandung Wetan',
            'village' => 'Citarum',
        ]);

        // 5. Filtered export XLSX & CSV (Keseluruhan, Per Prodi, Per Kelas, Gender, Kota, Kecamatan, Desa)
        $xlsxAll = $this->actingAs($adminAkademik)->get('/admin/students/export?format=xlsx');
        $xlsxAll->assertOk()->assertHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        $this->assertStringStartsWith('PK', $xlsxAll->getContent());

        $csvFiltered = $this->actingAs($adminAkademik)->get('/admin/students/export?format=csv&scope=prodi&prodi='.urlencode('D4 Bisnis Digital').'&gender=P&city=Bandung&district='.urlencode('Bandung Wetan').'&village=Citarum&columns=nim,name,gender,city,district,village,address');
        $csvFiltered->assertOk()->assertHeader('Content-Type', 'text/csv; charset=UTF-8');
        $csvBody = $csvFiltered->getContent();
        $this->assertStringContainsString('Rania Kartika', $csvBody);
        $this->assertStringContainsString('Bandung Wetan', $csvBody);
        $this->assertStringContainsString('Citarum', $csvBody);
        $this->assertStringNotContainsString('Naufal Akbar', $csvBody);

        $csvClassFiltered = $this->actingAs($adminAkademik)->get("/admin/students/export?format=csv&scope=class&class_id={$clsTrpl->id}&gender=L");
        $csvClassFiltered->assertOk();
        $this->assertStringContainsString('2601010771', $csvClassFiltered->getContent());
        $this->assertStringNotContainsString('2602010772', $csvClassFiltered->getContent());

        $csvCohortFiltered = $this->actingAs($adminAkademik)->get('/admin/students/export?format=csv&scope=cohort&cohort_year=2026');
        $csvCohortFiltered->assertOk();
        $this->assertStringContainsString('angkatan_2026', (string) $csvCohortFiltered->headers->get('content-disposition'));
        $this->assertStringContainsString('2601010771', $csvCohortFiltered->getContent());
        $this->assertStringContainsString('2603010779', $csvCohortFiltered->getContent());
        $this->assertStringNotContainsString($mhs->identifier, $csvCohortFiltered->getContent());

        // 6. Unauthorized role (Mahasiswa) blocked from student export
        $this->actingAs($mhs)->get('/admin/students/export?format=csv')->assertStatus(403);
    }

    public function test_rbac_hierarchy_level_crud_and_role_level_reassignment(): void
    {
        $admSys = User::query()->where('identifier', 'ADM-SYS-01')->firstOrFail();

        // 1. Default L1..L6 levels exist on RBAC page
        $rbacProps = $this->actingAs($admSys)->get('/admin/rbac')->original->getData()['page']['props'];
        $this->assertGreaterThanOrEqual(6, count($rbacProps['levels']));

        // 2. Create custom level L7
        $this->actingAs($admSys)->post('/admin/rbac/levels', [
            'level' => 7,
            'name' => 'Asisten Laboratorium',
            'description' => 'Membantu praktikum di kelas terapan.',
        ])->assertRedirect()->assertSessionHasNoErrors();
        $this->assertDatabaseHas('role_levels', ['level' => 7, 'name' => 'Asisten Laboratorium']);

        // 3. Reassign existing role (e.g. dosen -> L7) and verify persistence across GET /admin/rbac
        $dosenRole = Role::query()->where('slug', 'dosen')->firstOrFail();
        $dosenPerms = $dosenRole->permissions()->pluck('name')->all();
        $this->actingAs($admSys)->post("/admin/rbac/roles/{$dosenRole->id}", [
            'name' => $dosenRole->name,
            'description' => $dosenRole->description,
            'level' => 7,
            'permissions' => $dosenPerms,
        ])->assertRedirect()->assertSessionHasNoErrors();

        $dosenRole->refresh();
        $this->assertEquals(7, $dosenRole->level);
        // Reloading /admin/rbac must NOT overwrite customized role level
        $this->actingAs($admSys)->get('/admin/rbac')->assertOk();
        $dosenRole->refresh();
        $this->assertEquals(7, $dosenRole->level);

        // 4. Cannot delete level L7 while role is attached
        $level7 = RoleLevel::query()->where('level', 7)->firstOrFail();
        $this->actingAs($admSys)->delete("/admin/rbac/levels/{$level7->id}")
            ->assertSessionHasErrors('level');
        $this->assertDatabaseHas('role_levels', ['id' => $level7->id]);

        // 5. Updating level number L7 -> L8 automatically updates attached roles
        $this->actingAs($admSys)->post("/admin/rbac/levels/{$level7->id}", [
            'level' => 8,
            'name' => 'Asisten & Pengajar Lab',
            'description' => 'Diperbarui ke level 8.',
        ])->assertRedirect()->assertSessionHasNoErrors();

        $dosenRole->refresh();
        $this->assertEquals(8, $dosenRole->level);

        // Restore dosen back to L5 and delete unused L8
        $this->actingAs($admSys)->post("/admin/rbac/roles/{$dosenRole->id}", [
            'name' => $dosenRole->name,
            'description' => $dosenRole->description,
            'level' => 5,
            'permissions' => $dosenPerms,
        ])->assertRedirect()->assertSessionHasNoErrors();

        $this->actingAs($admSys)->delete("/admin/rbac/levels/{$level7->id}")
            ->assertRedirect()->assertSessionHasNoErrors();
        $this->assertDatabaseMissing('role_levels', ['id' => $level7->id]);

        // 6. Level L1 cannot be deleted
        $level1 = RoleLevel::query()->where('level', 1)->firstOrFail();
        $this->actingAs($admSys)->delete("/admin/rbac/levels/{$level1->id}")
            ->assertSessionHasErrors('level');
        $this->assertDatabaseHas('role_levels', ['id' => $level1->id]);
    }

    public function test_pdf_docx_and_pptx_materials_support_direct_inline_preview(): void
    {
        Storage::fake('local');

        $mhs = User::query()->where('identifier', '2301010011')->firstOrFail();
        $cls = CourseClass::query()->where('code', 'TRPL401-A')->firstOrFail();
        $dosen = $cls->dosen;
        $session1 = $cls->sessions()->where('session_number', 1)->firstOrFail();

        // 1. Seeded PDF without physical file still renders synthetic inline PDF stream & viewer payload
        $seededPdf = Material::query()->where('course_session_id', $session1->id)->where('type', 'pdf')->firstOrFail();
        $pdfLink = $this->actingAs($mhs)->postJson("/materials/{$seededPdf->id}/signed-link")->assertOk()->json();
        $this->assertNotEmpty($pdfLink['viewer_url']);
        $this->assertNotEmpty($pdfLink['inline_url']);
        $this->actingAs($mhs)->get($pdfLink['viewer_url'])
            ->assertOk()
            ->assertJsonPath('documentPreview.format', 'pdf');
        $inlinePdfRes = $this->actingAs($mhs)->get($pdfLink['inline_url'])->assertOk();
        $this->assertStringStartsWith('%PDF-1.4', $inlinePdfRes->getContent());

        // 2. Upload real DOCX & verify inline block/table extraction
        $docxTmp = tempnam(sys_get_temp_dir(), 'test_docx_').'.docx';
        $zipDocx = new \ZipArchive;
        $zipDocx->open($docxTmp, \ZipArchive::CREATE | \ZipArchive::OVERWRITE);
        $zipDocx->addFromString('word/document.xml', '<?xml version="1.0" encoding="UTF-8"?>
            <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
                <w:body>
                    <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Panduan SRS Bab 1</w:t></w:r></w:p>
                    <w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Ringkasan kebutuhan sistem terpadu.</w:t></w:r></w:p>
                    <w:tbl><w:tr><w:tc><w:p><w:r><w:t>Kode</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Deskripsi</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
                </w:body>
            </w:document>');
        $zipDocx->close();

        $docxUpload = new UploadedFile($docxTmp, 'modul-srs.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', null, true);
        $this->actingAs($dosen)->post("/sessions/{$session1->id}/materials", [
            'title' => 'Panduan Praktikum Word',
            'type' => 'doc',
            'file' => $docxUpload,
            'status' => 'terbit',
        ])->assertRedirect()->assertSessionHasNoErrors();

        $docxMat = Material::query()->where('title', 'Panduan Praktikum Word')->firstOrFail();
        $docxLink = $this->actingAs($mhs)->postJson("/materials/{$docxMat->id}/signed-link")->assertOk()->json();
        $this->actingAs($mhs)->get($docxLink['viewer_url'])
            ->assertOk()
            ->assertJsonPath('documentPreview.format', 'docx')
            ->assertJsonPath('documentPreview.blocks.0.type', 'heading')
            ->assertJsonPath('documentPreview.blocks.0.text', 'Panduan SRS Bab 1')
            ->assertJsonPath('documentPreview.blocks.2.type', 'table');
        @unlink($docxTmp);

        // 3. Upload real PPTX & verify interactive slide extraction
        $pptxTmp = tempnam(sys_get_temp_dir(), 'test_pptx_').'.pptx';
        $zipPptx = new \ZipArchive;
        $zipPptx->open($pptxTmp, \ZipArchive::CREATE | \ZipArchive::OVERWRITE);
        $zipPptx->addFromString('ppt/slides/slide1.xml', '<?xml version="1.0" encoding="UTF-8"?>
            <p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
                <p:cSld><p:spTree>
                    <p:sp><p:nvSpPr><p:cNvPr id="1" name="Title"/><p:cNvSpPr/><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:txBody><a:p><a:r><a:t>Pengantar Elisitasi</a:t></a:r></a:p></p:txBody></p:sp>
                    <p:sp><p:nvSpPr><p:cNvPr id="2" name="Body"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:txBody><a:p><a:r><a:t>Wawancara pemangku kepentingan</a:t></a:r></a:p></p:txBody></p:sp>
                </p:spTree></p:cSld>
            </p:sld>');
        $zipPptx->addFromString('ppt/slides/slide2.xml', '<?xml version="1.0" encoding="UTF-8"?>
            <p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
                <p:cSld><p:spTree>
                    <p:sp><p:nvSpPr><p:cNvPr id="1" name="Title"/><p:cNvSpPr/><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:txBody><a:p><a:r><a:t>Validasi Kebutuhan</a:t></a:r></a:p></p:txBody></p:sp>
                </p:spTree></p:cSld>
            </p:sld>');
        $zipPptx->close();

        $pptxUpload = new UploadedFile($pptxTmp, 'kuliah-minggu-1.pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', null, true);
        $this->actingAs($dosen)->post("/sessions/{$session1->id}/materials", [
            'title' => 'Slide Kuliah Elisitasi',
            'type' => 'slide',
            'file' => $pptxUpload,
            'status' => 'terbit',
        ])->assertRedirect()->assertSessionHasNoErrors();

        $pptxMat = Material::query()->where('title', 'Slide Kuliah Elisitasi')->firstOrFail();
        $pptxLink = $this->actingAs($mhs)->postJson("/materials/{$pptxMat->id}/signed-link")->assertOk()->json();
        $this->actingAs($mhs)->get($pptxLink['viewer_url'])
            ->assertOk()
            ->assertJsonPath('documentPreview.format', 'pptx')
            ->assertJsonPath('documentPreview.summary.slides_count', 2)
            ->assertJsonPath('documentPreview.slides.0.title', 'Pengantar Elisitasi')
            ->assertJsonPath('documentPreview.slides.1.title', 'Validasi Kebutuhan');
        @unlink($pptxTmp);

        // 4. Student submission preview for own DOCX & PDF + 403 isolation from other student
        $otherMhs = User::query()->where('role', 'mahasiswa')->where('id', '!=', $mhs->id)->firstOrFail();
        $asg = Assignment::query()->where('class_id', $cls->id)->firstOrFail();
        $asg->update(['due_at' => now()->addDays(3), 'allow_reupload' => true]);
        Submission::query()
            ->where('assignment_id', $asg->id)
            ->where('student_id', $mhs->id)
            ->update(['status' => 'dikirim', 'score' => null, 'graded_at' => null]);

        $subDocxTmp = tempnam(sys_get_temp_dir(), 'sub_docx_').'.docx';
        $zipSubDocx = new \ZipArchive;
        $zipSubDocx->open($subDocxTmp, \ZipArchive::CREATE | \ZipArchive::OVERWRITE);
        $zipSubDocx->addFromString('word/document.xml', '<?xml version="1.0" encoding="UTF-8"?>
            <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
                <w:body><w:p><w:r><w:t>Laporan Analisis Kebutuhan Mahasiswa</w:t></w:r></w:p></w:body>
            </w:document>');
        $zipSubDocx->close();

        $subUpload = new UploadedFile($subDocxTmp, 'laporan-tugas.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', null, true);
        $this->actingAs($mhs)->post("/classes/{$cls->id}/assignments/{$asg->id}/submit", [
            'text_answer' => 'Terlampir berkas DOCX analisis kebutuhan perangkat lunak.',
            'file' => $subUpload,
        ])->assertRedirect()->assertSessionHasNoErrors();

        $mySub = Submission::query()
            ->where('assignment_id', $asg->id)
            ->where('student_id', $mhs->id)
            ->firstOrFail();

        $this->actingAs($mhs)->get("/submissions/{$mySub->id}/viewer")
            ->assertOk()
            ->assertJsonPath('documentPreview.format', 'docx')
            ->assertJsonPath('documentPreview.blocks.0.text', 'Laporan Analisis Kebutuhan Mahasiswa');
        $this->actingAs($otherMhs)->get("/submissions/{$mySub->id}/viewer")->assertStatus(403);
        @unlink($subDocxTmp);

        // Re-upload PDF & verify inline PDF streaming for student owner
        $subPdfTmp = tempnam(sys_get_temp_dir(), 'sub_pdf_').'.pdf';
        file_put_contents($subPdfTmp, "%PDF-1.4\n%TestPDF\n");
        $subPdfUpload = new UploadedFile($subPdfTmp, 'laporan-final.pdf', 'application/pdf', null, true);
        $this->actingAs($mhs)->post("/classes/{$cls->id}/assignments/{$asg->id}/submit", [
            'text_answer' => 'Pembaruan lampiran final dalam format PDF.',
            'file' => $subPdfUpload,
        ])->assertRedirect()->assertSessionHasNoErrors();

        $this->actingAs($mhs)->get("/submissions/{$mySub->id}/viewer")
            ->assertOk()
            ->assertJsonPath('documentPreview.format', 'pdf');
        $pdfStream = $this->actingAs($mhs)->get("/submissions/{$mySub->id}/inline")
            ->assertOk()
            ->assertHeader('Content-Type', 'application/pdf');
        $this->assertStringStartsWith('%PDF-1.4', file_get_contents($pdfStream->baseResponse->getFile()->getPathname()) ?: '');
        @unlink($subPdfTmp);
    }

    public function test_rbac_ui_prop_synchronization_and_ownership_isolation(): void
    {
        $admAkd = User::query()->where('identifier', 'ADM-AKD-01')->firstOrFail();
        $admSys = User::query()->where('identifier', 'ADM-SYS-01')->firstOrFail();
        $dosenTrpl = User::query()->where('identifier', '0415088501')->firstOrFail();
        $mhsTrpl = User::query()->where('identifier', '2301010011')->firstOrFail();

        $clsTrpl = CourseClass::query()->where('code', 'TRPL401-A')->firstOrFail();
        $clsOther = CourseClass::query()->where('dosen_id', '!=', $dosenTrpl->id)->firstOrFail();
        $quizTrpl = Quiz::query()->where('class_id', $clsTrpl->id)->firstOrFail();

        // 1. Admin Akademik granular Inertia props match exact backend permission endpoints
        $classProps = $this->actingAs($admAkd)->get("/classes/{$clsTrpl->id}")->assertOk()->original->getData()['page']['props'];
        $this->assertTrue($classProps['canEditClass']);
        $this->assertFalse($classProps['canCreateQuiz']);
        $this->assertFalse($classProps['canParticipateForum']);
        $this->actingAs($admAkd)->post("/classes/{$clsTrpl->id}/quizzes", ['title' => 'Ditolak', 'duration_minutes' => 15])->assertStatus(403);
        $this->actingAs($admAkd)->post("/classes/{$clsTrpl->id}/threads", ['title' => 'Ditolak', 'body' => 'Isi forum'])->assertStatus(403);

        $quizProps = $this->actingAs($admAkd)->get("/classes/{$clsTrpl->id}/quizzes/{$quizTrpl->id}")->assertOk()->original->getData()['page']['props'];
        $this->assertFalse($quizProps['canManageQuiz']);
        $this->assertTrue($quizProps['canGradeQuiz']);
        $this->assertFalse($quizProps['canTakeQuiz']);

        $advProps = $this->actingAs($admAkd)->get('/advising')->assertOk()->original->getData()['page']['props'];
        $this->assertFalse($advProps['canManageAdvising']);
        $this->actingAs($admAkd)->post("/advising/{$mhsTrpl->id}/notes", [
            'topic' => 'Test',
            'note' => 'Ditolak',
            'risk_level' => 'normal',
        ])->assertStatus(403);

        $auditProps = $this->actingAs($admAkd)->get('/admin/audit-logs')->assertOk()->original->getData()['page']['props'];
        $this->assertFalse($auditProps['canExportAuditLogs']);
        $this->actingAs($admAkd)->get('/admin/audit-logs/export')->assertStatus(403);

        $privProps = $this->actingAs($admAkd)->get('/admin/privacy')->assertOk()->original->getData()['page']['props'];
        $this->assertFalse($privProps['canManagePrivacy']);
        $this->actingAs($admAkd)->post('/admin/privacy/retention', ['policies' => []])->assertStatus(403);

        // 2. Custom role with students.export only (no enrollment.import) opens export tab safely without 403
        $this->actingAs($admSys)->post('/admin/rbac/roles', [
            'name' => 'Operator Ekspor Mahasiswa',
            'description' => 'Hanya mengekspor direktori mahasiswa.',
            'level' => 4,
            'permissions' => ['dashboard.view', 'students.export'],
        ])->assertRedirect()->assertSessionHasNoErrors();

        $exportOnlyRole = Role::query()->where('name', 'Operator Ekspor Mahasiswa')->firstOrFail();
        $helper = User::query()->where('identifier', '2301010012')->firstOrFail();
        $this->actingAs($admSys)->post("/admin/rbac/users/{$helper->id}/assign", ['role_id' => $exportOnlyRole->id])->assertSessionHasNoErrors();
        $helper->refresh();

        $impProps = $this->actingAs($helper)->get('/admin/enrollment-import')->assertOk()->original->getData()['page']['props'];
        $this->assertFalse($impProps['canImportStudents']);
        $this->assertTrue($impProps['canExportStudents']);
        $this->actingAs($helper)->post('/admin/enrollment-import', ['csv_text' => 'nim,kode_kelas'])->assertStatus(403);

        // 3. Cross-class lecturer ownership & unenrolled student isolation
        $clsUnenrolled = CourseClass::query()->where('code', 'TRM401-A')->firstOrFail();
        $this->actingAs($dosenTrpl)->get("/classes/{$clsOther->id}")->assertStatus(403);
        $this->actingAs($dosenTrpl)->post("/classes/{$clsOther->id}/grades", ['rows' => []])->assertStatus(403);
        $this->actingAs($mhsTrpl)->get("/classes/{$clsUnenrolled->id}")->assertStatus(403);

        // 4. Anti-escalation when assigning over existing higher-level role or creating L1 via users endpoint
        $l2AdminRole = Role::query()->where('slug', 'admin_akademik')->firstOrFail();
        $rbacAssignPerm = Permission::query()->whereIn('name', ['rbac.assign_users', 'rbac.manage'])->pluck('id');
        $l2AdminRole->permissions()->syncWithoutDetaching($rbacAssignPerm);
        RbacService::flushCache();

        $mhsRole = Role::query()->where('slug', 'mahasiswa')->firstOrFail();
        $sysRole = Role::query()->where('slug', 'admin_sistem')->firstOrFail();
        $this->actingAs($admAkd)->post("/admin/rbac/users/{$admSys->id}/assign", ['role_id' => $mhsRole->id])->assertStatus(403);
        $this->actingAs($admAkd)->post('/admin/users', [
            'identifier' => '9999999999',
            'name' => 'Escalate Attempt',
            'role_id' => $sysRole->id,
        ])->assertStatus(403);
    }

    public function test_enhanced_advising_dossier_export_and_note_lifecycle(): void
    {
        $pa = User::query()->where('role', 'dosen_pa')->firstOrFail();
        $otherDosen = User::query()->where('role', 'dosen')->where('id', '!=', $pa->id)->firstOrFail();
        $advisee = User::query()->where('role', 'mahasiswa')->where('advisor_id', $pa->id)->firstOrFail();

        $props = $this->actingAs($pa)->get('/advising')->assertOk()->original->getData()['page']['props'];
        $this->assertNotEmpty($props['advisees']);
        $first = $props['advisees'][0];
        $this->assertArrayHasKey('estimated_ips', $first);
        $this->assertArrayHasKey('total_sks', $first);
        $this->assertArrayHasKey('missing_assignments_count', $first);
        $this->assertArrayHasKey('attendance_breakdown', $first);
        $this->assertArrayHasKey('risk_status', $first);

        $csvRes = $this->actingAs($pa)->get('/advising/export')->assertOk();
        $this->assertStringContainsString('text/csv', (string) $csvRes->headers->get('content-type'));
        $this->assertStringContainsString($advisee->identifier, (string) $csvRes->getContent());

        $this->actingAs($pa)->post("/advising/{$advisee->id}/notes", [
            'topic' => 'Evaluasi Kehadiran Uji',
            'note' => 'Perlu menjaga kehadiran minimal 80% pada sisa pertemuan.',
            'risk_level' => 'pantau',
        ])->assertRedirect()->assertSessionHas('success');

        $note = AdvisingNote::query()
            ->where('student_id', $advisee->id)
            ->where('topic', 'Evaluasi Kehadiran Uji')
            ->firstOrFail();

        $this->assertDatabaseHas('user_notifications', [
            'user_id' => $advisee->id,
            'category' => 'perwalian',
        ]);

        // Unrelated lecturer cannot delete another advisor's note
        $this->actingAs($otherDosen)->delete("/advising/notes/{$note->id}")->assertStatus(403);

        // Author can delete their own note
        $this->actingAs($pa)->delete("/advising/notes/{$note->id}")->assertRedirect()->assertSessionHas('success');
        $this->assertDatabaseMissing('advising_notes', ['id' => $note->id]);
    }

    public function test_audit_fixes_edom_sus_transcript_reminders_and_calendar_feed(): void
    {
        $mhs = User::query()->where('identifier', '2301010011')->firstOrFail();
        $dosen = User::query()->where('identifier', '0415088501')->firstOrFail();
        $pa = User::query()->where('role', 'dosen_pa')->firstOrFail();
        $cls = CourseClass::query()->where('code', 'TRPL401-A')->firstOrFail();

        // 1. EDOM evaluation by enrolled student & anonymous summary for lecturer
        $this->actingAs($dosen)->post("/classes/{$cls->id}/evaluations", [
            'clarity_score' => 5,
            'discipline_score' => 5,
            'interaction_score' => 5,
            'fairness_score' => 5,
        ])->assertStatus(403);

        $this->actingAs($mhs)->post("/classes/{$cls->id}/evaluations", [
            'clarity_score' => 5,
            'discipline_score' => 4,
            'interaction_score' => 5,
            'fairness_score' => 4,
            'comment' => 'Penjelasan studi kasus sangat membantu pemahaman.',
        ])->assertRedirect()->assertSessionHas('success');

        $classProps = $this->actingAs($dosen)->get("/classes/{$cls->id}")->assertOk()->original->getData()['page']['props'];
        $this->assertEquals(1, $classProps['edomData']['summary']['count']);
        $this->assertEquals(4.5, $classProps['edomData']['summary']['overall_avg']);
        $this->assertArrayNotHasKey('student_id', $classProps['edomData']['summary']['comments'][0]);

        // 2. SUS Usability Survey Brooke formula (all 5s for odd & 1s for even => 100)
        $this->actingAs($mhs)->post('/profile/sus-survey', [
            'responses' => [5, 1, 5, 1, 5, 1, 5, 1, 5, 1],
            'feedback' => 'Antarmuka cepat dan mudah dipahami.',
        ])->assertRedirect()->assertSessionHas('success');
        $this->assertDatabaseHas('usability_surveys', [
            'user_id' => $mhs->id,
            'sus_score' => 100.0,
        ]);

        // 3. Cumulative IPK transcript + Advising material engagement metrics
        $gradesProps = $this->actingAs($mhs)->get('/grades')->assertOk()->original->getData()['page']['props'];
        $this->assertArrayHasKey('cumulativeSummary', $gradesProps);
        $this->assertNotEmpty($gradesProps['periodTranscripts']);

        $advProps = $this->actingAs($pa)->get('/advising')->assertOk()->original->getData()['page']['props'];
        $this->assertArrayHasKey('engagement_percent', $advProps['advisees'][0]);

        // 4. Tokenized Calendar .ics Feed + token rotation
        $calProps = $this->actingAs($mhs)->get('/calendar')->assertOk()->original->getData()['page']['props'];
        $feedUrl = (string) ($calProps['calendarFeedUrl'] ?? '');
        $this->assertNotEmpty($feedUrl);
        $feedRes = $this->get(parse_url($feedUrl, PHP_URL_PATH) ?: $feedUrl)->assertOk();
        $this->assertStringContainsString('BEGIN:VCALENDAR', (string) $feedRes->getContent());

        $this->actingAs($mhs)->post('/calendar/feed-token')->assertRedirect()->assertSessionHas('success');
        $oldPath = parse_url($feedUrl, PHP_URL_PATH);
        if ($oldPath) {
            $this->get($oldPath)->assertNotFound();
        }

        // 5. Retention auto-purge, deadline reminder command & backup command
        $this->artisan('lms:send-reminders')->assertExitCode(0);
        $this->artisan('lms:backup --keep-days=7')->assertExitCode(0);
        $this->assertGreaterThanOrEqual(0, RetentionPurgeService::runAllAutoPurge());

        // 6. OIDC 8h max session lifetime enforcement
        $this->actingAs($mhs)
            ->withSession(['sso_auth_time' => now()->subHours(9)->toIso8601String()])
            ->get('/dashboard')
            ->assertRedirect(route('sso.authorize'));
    }

    public function test_deep_audit_fixes_quarantine_cpl_matrix_api_and_ews(): void
    {
        Storage::fake('local');

        $admSys = User::query()->where('identifier', 'ADM-SYS-01')->firstOrFail();
        $admAkd = User::query()->where('identifier', 'ADM-AKD-01')->firstOrFail();
        $dosen = User::query()->where('identifier', '0415088501')->firstOrFail();
        $mhs = User::query()->where('identifier', '2301010011')->firstOrFail();
        $cls = CourseClass::query()->where('dosen_id', $dosen->id)->firstOrFail();

        // 1. Announcement attachment upload + authorized download + future embargo
        $attPdf = UploadedFile::fake()->create('silabus_tambahan.pdf', 32, 'application/pdf');
        $this->actingAs($dosen)->post("/classes/{$cls->id}/announcements", [
            'title' => 'Pengumuman Lampiran Resmi',
            'body' => 'Unduh lampiran pertemuan.',
            'attachment' => $attPdf,
        ])->assertRedirect()->assertSessionHasNoErrors();

        $ann = Announcement::query()->where('title', 'Pengumuman Lampiran Resmi')->firstOrFail();
        $this->assertNotNull($ann->attachment_path);
        $this->actingAs($mhs)->get("/announcements/{$ann->id}/attachment")->assertOk();

        // 2. Malware quarantine vault & Admin purge
        $evilPdf = UploadedFile::fake()->createWithContent('malicious.pdf', "<?php echo 'quarantine-test'; ?>");
        $session1 = $cls->sessions()->firstOrFail();
        $this->actingAs($dosen)->post("/sessions/{$session1->id}/materials", [
            'title' => 'File Berbahaya',
            'type' => 'pdf',
            'file' => $evilPdf,
        ])->assertSessionHasErrors('file');

        $qf = QuarantinedFile::query()->latest()->firstOrFail();
        $this->assertSame('malicious.pdf', $qf->original_filename);
        $this->assertSame('quarantined', $qf->status);

        $privProps = $this->actingAs($admSys)->get('/admin/privacy')->assertOk()->original->getData()['page']['props'];
        $this->assertNotEmpty($privProps['quarantinedFiles']);

        $this->actingAs($admSys)->delete("/admin/privacy/quarantine/{$qf->id}")
            ->assertRedirect()
            ->assertSessionHas('success');
        $this->assertSame('deleted', $qf->fresh()->status);

        // 3. Server-side pagination on AuditLogs + XLSX export on AuditLogs & Advising
        $auditProps = $this->actingAs($admSys)->get('/admin/audit-logs?per_page=10&page=1')->assertOk()->original->getData()['page']['props'];
        $this->assertArrayHasKey('logsPagination', $auditProps);
        $this->assertLessThanOrEqual(10, count($auditProps['logs']));

        $auditXlsx = $this->actingAs($admSys)->get('/admin/audit-logs/export?format=xlsx')->assertOk();
        $this->assertStringStartsWith('PK', $auditXlsx->getContent());

        $pa = User::query()->where('role', 'dosen_pa')->firstOrFail();
        $advXlsx = $this->actingAs($pa)->get('/advising/export?format=xlsx')->assertOk();
        $this->assertStringStartsWith('PK', $advXlsx->getContent());

        // 4. Period min_attendance_percent, CPL matrix, OBE attainment & checksum
        $period = AcademicPeriod::query()->where('is_active', true)->firstOrFail();
        $this->actingAs($admAkd)->post("/admin/periods/{$period->id}/update", [
            'code' => $period->code,
            'name' => $period->name,
            'start_date' => $period->start_date->toDateString(),
            'end_date' => $period->end_date->toDateString(),
            'min_attendance_percent' => 80,
        ])->assertRedirect()->assertSessionHasNoErrors();
        $this->assertSame(80, (int) $period->fresh()->min_attendance_percent);

        $acadProps = $this->actingAs($admAkd)->get('/admin/academic')->assertOk()->original->getData()['page']['props'];
        $this->assertArrayHasKey('cplMatrix', $acadProps);

        $gradesProps = $this->actingAs($mhs)->get('/grades')->assertOk()->original->getData()['page']['props'];
        $this->assertArrayHasKey('cplAttainment', $gradesProps);
        $this->assertNotEmpty($gradesProps['documentChecksum']);

        // 5. Integration API v1 (Health, OpenAPI, Bearer-protected SIAKAD sync) + EWS command
        $this->getJson('/api/v1/health')->assertOk()->assertJsonPath('status', 'ok');
        $this->getJson('/api/openapi.json')->assertOk()->assertJsonPath('openapi', '3.0.3');

        config()->set('services.siakad.token', 'secret-siakad-token');
        $this->postJson('/api/v1/siakad/enrollments', ['csv_text' => 'nim,class_code'])
            ->assertStatus(401);

        $this->withToken('secret-siakad-token')
            ->postJson('/api/v1/siakad/enrollments', [
                'csv_text' => "nim,class_code\n{$mhs->identifier},{$cls->code}\n",
            ])
            ->assertOk()
            ->assertJsonPath('ok', true);

        $this->artisan('lms:sync-siakad')->assertExitCode(0);
        $this->artisan('lms:run-ews')->assertExitCode(0);

        // 6. Dedicated Evaluations Center (/evaluations) + XLSX/CSV Export + In-class EDOM Distribution
        $this->actingAs($mhs)->post("/classes/{$cls->id}/evaluations", [
            'clarity_score' => 5,
            'discipline_score' => 5,
            'interaction_score' => 4,
            'fairness_score' => 5,
            'comment' => 'Evaluasi mendalam sangat membantu kelas.',
        ])->assertRedirect()->assertSessionHasNoErrors();

        $mhsEvalProps = $this->actingAs($mhs)->get('/evaluations')->assertOk()->original->getData()['page']['props'];
        $this->assertTrue($mhsEvalProps['isStudentView']);
        $this->assertGreaterThanOrEqual(1, $mhsEvalProps['studentStats']['completed_count']);
        $this->actingAs($mhs)->get('/evaluations/export')->assertStatus(403);

        $dsnClassProps = $this->actingAs($dosen)->get("/classes/{$cls->id}?tab=edom")->assertOk()->original->getData()['page']['props'];
        $this->assertArrayHasKey('response_rate', $dsnClassProps['edomData']['summary']);
        $this->assertArrayHasKey('distribution', $dsnClassProps['edomData']['summary']);

        $dsnEvalProps = $this->actingAs($dosen)->get('/evaluations')->assertOk()->original->getData()['page']['props'];
        $this->assertFalse($dsnEvalProps['isStudentView']);
        $this->assertNotEmpty($dsnEvalProps['classRecaps']);
        $this->assertArrayHasKey('distribution', $dsnEvalProps['overviewStats']);

        $evalXlsx = $this->actingAs($dosen)->get('/evaluations/export?format=xlsx')->assertOk();
        $this->assertStringStartsWith('PK', $evalXlsx->getContent());
        $this->actingAs($admAkd)->get('/evaluations/export?format=csv')
            ->assertOk()
            ->assertHeader('Content-Type', 'text/csv; charset=UTF-8');
    }

    public function test_audit_remediation_workflows_work_end_to_end(): void
    {
        Storage::fake(LmsStorage::diskName());

        $dosen = User::query()->where('email', 'budi.santoso@poltekmi.ac.id')->firstOrFail();
        $mhs = User::query()->where('email', '2301010011@poltekmi.ac.id')->firstOrFail();
        $admSys = User::query()->where('email', 'andi.pratama@poltekmi.ac.id')->firstOrFail();
        $cls = CourseClass::query()->where('dosen_id', $dosen->id)->firstOrFail();

        // 1. Quiz start idempotency under repeated starts & XLSX quiz export
        $quiz = Quiz::query()->where('class_id', $cls->id)->firstOrFail();
        $quiz->update([
            'is_published' => true,
            'opens_at' => now()->subHour(),
            'closes_at' => now()->addHour(),
            'access_code' => null,
            'max_attempts' => 2,
        ]);
        $this->actingAs($mhs)->post("/classes/{$cls->id}/quizzes/{$quiz->id}/start")->assertRedirect();
        $this->actingAs($mhs)->post("/classes/{$cls->id}/quizzes/{$quiz->id}/start")->assertRedirect();

        $inProgressCount = QuizAttempt::query()
            ->where('quiz_id', $quiz->id)
            ->where('student_id', $mhs->id)
            ->whereNull('submitted_at')
            ->count();
        $this->assertSame(1, $inProgressCount);

        $quizXlsx = $this->actingAs($dosen)->get("/quizzes/{$quiz->id}/export?format=xlsx")->assertOk();
        $this->assertStringStartsWith('PK', $quizXlsx->getContent());

        // 2. Announcement Pin/Unpin + Delete (with attachment cleanup)
        $annFile = UploadedFile::fake()->create('lampiran-pengumuman.pdf', 120, 'application/pdf');
        $this->actingAs($dosen)->post("/classes/{$cls->id}/announcements", [
            'title' => 'Pengumuman Audit',
            'body' => 'Uji pin dan hapus lampiran.',
            'is_pinned' => false,
            'attachment' => $annFile,
        ])->assertRedirect()->assertSessionHasNoErrors();

        $ann = Announcement::query()->where('title', 'Pengumuman Audit')->firstOrFail();
        $this->assertFalse((bool) $ann->is_pinned);
        $this->assertNotNull($ann->attachment_path);

        $this->actingAs($dosen)->post("/announcements/{$ann->id}/toggle-pin")->assertRedirect();
        $this->assertTrue((bool) $ann->fresh()->is_pinned);

        $attPath = $ann->attachment_path;
        $this->actingAs($dosen)->delete("/announcements/{$ann->id}")->assertRedirect();
        $this->assertNull(Announcement::query()->find($ann->id));
        $this->assertFalse(LmsStorage::disk()->exists($attPath));

        // 3. Forum reply notification + Session notes Markdown export
        $this->actingAs($mhs)->post("/classes/{$cls->id}/threads", [
            'title' => 'Diskusi Audit Notifikasi',
            'body' => 'Mohon arahannya pak dosen.',
        ])->assertRedirect()->assertSessionHasNoErrors();

        $thread = ForumThread::query()->where('title', 'Diskusi Audit Notifikasi')->firstOrFail();
        $this->actingAs($dosen)->post("/threads/{$thread->id}/replies", [
            'body' => 'Silakan cek modul pertemuan 1.',
        ])->assertRedirect()->assertSessionHasNoErrors();

        $this->assertDatabaseHas('user_notifications', [
            'user_id' => $mhs->id,
            'category' => 'forum',
        ]);

        $session = $cls->sessions()->firstOrFail();
        $this->actingAs($mhs)->post("/sessions/{$session->id}/note", [
            'reaction' => 'paham',
            'note' => 'Ringkasan konsep inti pertemuan 1.',
        ])->assertRedirect();

        $mdResp = $this->actingAs($mhs)->get("/classes/{$cls->id}/notes/export")->assertOk();
        $this->assertStringContainsString('text/markdown', (string) $mdResp->headers->get('Content-Type'));
        $this->assertStringContainsString('Ringkasan konsep inti pertemuan 1.', $mdResp->getContent());

        // 4. Reusable Rubric Templates CRUD + Visibility in ClassShow
        $this->actingAs($dosen)->post('/rubric-templates', [
            'name' => 'Rubrik Proyek Capstone',
            'criteria' => [
                ['criteria' => 'Arsitektur & Desain', 'weight' => 60],
                ['criteria' => 'Dokumentasi & Presentasi', 'weight' => 40],
            ],
            'is_shared' => true,
        ])->assertRedirect()->assertSessionHasNoErrors();

        $tpl = RubricTemplate::query()->where('name', 'Rubrik Proyek Capstone')->firstOrFail();
        $clsProps = $this->actingAs($dosen)->get("/classes/{$cls->id}?tab=tugas")->assertOk()->original->getData()['page']['props'];
        $this->assertNotEmpty($clsProps['rubricTemplates']);

        $this->actingAs($dosen)->delete("/rubric-templates/{$tpl->id}")->assertRedirect();
        $this->assertNull(RubricTemplate::query()->find($tpl->id));

        // 5. Server-side pagination & SQL filtering on Admin Users & Privacy
        QuarantinedFile::query()->create([
            'user_id' => $mhs->id,
            'original_filename' => 'virus-sample-audit.exe',
            'extension' => 'exe',
            'size_bytes' => 2048,
            'reason' => 'Ekstensi terlarang audit.',
            'quarantine_path' => 'quarantine/virus-sample-audit.exe',
            'status' => 'quarantined',
        ]);

        $usersProps = $this->actingAs($admSys)
            ->get('/admin/users?search=budi&per_page=10')
            ->assertOk()
            ->original->getData()['page']['props'];
        $this->assertArrayHasKey('usersPagination', $usersProps);
        $this->assertSame(10, $usersProps['usersPagination']['per_page']);
        $this->assertNotEmpty($usersProps['users']);

        $privacyProps = $this->actingAs($admSys)
            ->get('/admin/privacy?search=budi&filter=all&per_page=10')
            ->assertOk()
            ->original->getData()['page']['props'];
        $this->assertArrayHasKey('privacyPagination', $privacyProps);
        $this->assertSame(10, $privacyProps['privacyPagination']['per_page']);
        $this->assertSame(1, $privacyProps['privacyPagination']['total']);
        $this->assertNotEmpty($privacyProps['quarantinedFiles']);
    }

    public function test_stage1_to_stage4_security_pagination_2fa_similarity_accreditation_and_transcript_verify(): void
    {
        $mhs = User::query()->where('identifier', '2301010011')->firstOrFail();
        $dosen = User::query()->where('identifier', '0415088501')->firstOrFail();
        $kaprodi = User::query()->where('role', 'kaprodi')->firstOrFail();
        $admAkd = User::query()->where('role', 'admin_akademik')->firstOrFail();

        // 1. SecurityHeadersMiddleware OWASP headers
        $loginPage = $this->get('/sso/authorize')->assertOk();
        $loginPage->assertHeader('X-Content-Type-Options', 'nosniff');
        $loginPage->assertHeader('X-Frame-Options', 'SAMEORIGIN');
        $loginPage->assertHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
        $this->assertStringContainsString("default-src 'self'", (string) $loginPage->headers->get('Content-Security-Policy'));

        // 2. Admin EnrollmentImport SQL pagination & filtering
        $importProps = $this->actingAs($admAkd)
            ->get('/admin/enrollment-import?search=2301010011&per_page=10')
            ->assertOk()
            ->original->getData()['page']['props'];
        $this->assertArrayHasKey('studentsPagination', $importProps);
        $this->assertSame(10, $importProps['studentsPagination']['per_page']);
        $this->assertGreaterThanOrEqual(1, $importProps['studentsPagination']['total']);

        // 3. 2FA TOTP Lifecycle + Notification Preferences + Login Challenge
        $this->actingAs($mhs)->post('/profile/notification-preferences', [
            'in_app' => true,
            'email_assignments' => false,
            'email_grades' => true,
            'email_attendance' => false,
            'digest_daily' => true,
        ])->assertRedirect()->assertSessionHasNoErrors();
        $mhs->refresh();
        $this->assertSame(false, $mhs->notification_preferences['email_assignments']);
        $this->assertSame(true, $mhs->notification_preferences['digest_daily']);

        $this->actingAs($mhs)->post('/profile/two-factor/enable')->assertRedirect()->assertSessionHasNoErrors();
        $mhs->refresh();
        $secret = (string) $mhs->two_factor_secret;
        $this->assertNotEmpty($secret);
        $this->assertNull($mhs->two_factor_confirmed_at);

        $this->actingAs($mhs)->post('/profile/two-factor/confirm', [
            'code' => '000000',
        ])->assertSessionHasErrors('totp_code');

        $validTotp = TotpService::codeAt($secret);
        $this->actingAs($mhs)->post('/profile/two-factor/confirm', [
            'code' => $validTotp,
        ])->assertRedirect()->assertSessionHasNoErrors();

        $mhs->refresh();
        $this->assertNotNull($mhs->two_factor_confirmed_at);
        $this->assertCount(6, $mhs->two_factor_recovery_codes);

        // Enforce 2FA on credential SSO login
        $this->post('/sso/logout');
        $this->post('/sso/login', [
            'identifier' => $mhs->identifier,
            'password' => 'poltekmi2026',
        ])->assertSessionHasErrors('totp_code');

        $this->post('/sso/login', [
            'identifier' => $mhs->identifier,
            'password' => 'poltekmi2026',
            'totp_code' => TotpService::codeAt($secret),
        ])->assertRedirect(route('dashboard'));

        $this->actingAs($mhs)->post('/profile/two-factor/disable')->assertSessionHasErrors('current_password');
        $this->actingAs($mhs)->post('/profile/two-factor/disable', [
            'current_password' => 'poltekmi2026',
        ])->assertRedirect()->assertSessionHasNoErrors();
        $mhs->refresh();
        $this->assertNull($mhs->two_factor_confirmed_at);

        // 4. Assignment Text Similarity detection for graders
        $cls = CourseClass::query()->where('code', 'TRPL401-A')->firstOrFail();
        $assignment = Assignment::query()->where('class_id', $cls->id)->firstOrFail();
        $peer = User::query()->where('role', 'mahasiswa')->where('id', '!=', $mhs->id)->firstOrFail();

        $sampleEssay = 'Penerapan arsitektur modular monolith pada Learning Management System Politeknik Mardira Indonesia memisahkan service layer dari controller sehingga mudah dipelihara.';
        $sub1 = Submission::query()->updateOrCreate(
            ['assignment_id' => $assignment->id, 'student_id' => $mhs->id],
            ['text_answer' => $sampleEssay, 'file_name' => 'essay-1.pdf', 'attempt_count' => 1, 'submitted_at' => now(), 'status' => 'dikirim']
        );
        Submission::query()->updateOrCreate(
            ['assignment_id' => $assignment->id, 'student_id' => $peer->id],
            ['text_answer' => $sampleEssay, 'file_name' => 'essay-2.pdf', 'attempt_count' => 1, 'submitted_at' => now(), 'status' => 'dikirim']
        );

        $asgProps = $this->actingAs($dosen)
            ->get("/classes/{$cls->id}/assignments/{$assignment->id}")
            ->assertOk()
            ->original->getData()['page']['props'];
        $this->assertArrayHasKey('similarityMap', $asgProps);
        $this->assertGreaterThanOrEqual(80, $asgProps['similarityMap'][$sub1->id]['max_similarity'] ?? 0);

        // 5. Consolidated Prodi Accreditation XLSX + Transcript Checksum Verification
        $accredResp = $this->actingAs($kaprodi)->get('/evaluations/accreditation-export')->assertOk();
        $this->assertStringContainsString(
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            (string) $accredResp->headers->get('Content-Type')
        );

        $gradesProps = $this->actingAs($mhs)->get('/grades')->assertOk()->original->getData()['page']['props'];
        $checksum = (string) ($gradesProps['documentChecksum'] ?? '');
        $this->assertNotEmpty($checksum);

        $this->actingAs($mhs)
            ->getJson("/grades/transcript/verify/{$mhs->id}/{$checksum}")
            ->assertOk()
            ->assertJson([
                'valid' => true,
                'identifier' => $mhs->identifier,
            ]);

        $this->actingAs($mhs)
            ->getJson("/grades/transcript/verify/{$mhs->id}/INVALID00")
            ->assertOk()
            ->assertJson([
                'valid' => false,
            ]);
    }

    public function test_profile_contact_update_and_single_session_revocation(): void
    {
        $mhs = User::query()->where('identifier', '2301010011')->firstOrFail();
        $originalName = $mhs->name;
        $originalIdentifier = $mhs->identifier;
        $originalRole = $mhs->role;

        // 1. Self-service contact update respects immutable identity fields
        $this->actingAs($mhs)->post('/profile/contact', [
            'phone' => '081234567890',
            'gender' => 'L',
            'city' => 'Cimahi',
            'district' => 'Cimahi Selatan',
            'village' => 'Leuwigajah',
            'address' => 'Jl. Maharaja No. 12',
            'name' => 'Hacked Name',
            'role' => 'admin_sistem',
            'identifier' => '9999999999',
        ])->assertRedirect()->assertSessionHasNoErrors()->assertSessionHas('success');

        $mhs->refresh();
        $this->assertSame('081234567890', $mhs->phone);
        $this->assertSame('L', $mhs->gender);
        $this->assertSame('Cimahi', $mhs->city);
        $this->assertSame('Cimahi Selatan', $mhs->district);
        $this->assertSame('Leuwigajah', $mhs->village);
        $this->assertSame('Jl. Maharaja No. 12', $mhs->address);
        $this->assertSame($originalName, $mhs->name);
        $this->assertSame($originalRole, $mhs->role);
        $this->assertSame($originalIdentifier, $mhs->identifier);
        $this->assertDatabaseHas('audit_logs', [
            'actor_id' => $mhs->id,
            'action' => 'PROFILE_CONTACT_UPDATED',
        ]);

        // 2. Profile page exposes contactProfile & parsed user-agent labels + per-session revocation
        config(['session.driver' => 'database']);
        $remoteSessionId = 'remote-mobile-session-001';
        $keptSessionId = 'remote-desktop-session-002';
        DB::table('sessions')->insert([
            [
                'id' => $remoteSessionId,
                'user_id' => $mhs->id,
                'ip_address' => '10.10.1.25',
                'user_agent' => 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
                'payload' => base64_encode(serialize([])),
                'last_activity' => now()->subMinutes(5)->timestamp,
            ],
            [
                'id' => $keptSessionId,
                'user_id' => $mhs->id,
                'ip_address' => '10.10.1.99',
                'user_agent' => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 Edg/126.0.0.0',
                'payload' => base64_encode(serialize([])),
                'last_activity' => now()->subMinute()->timestamp,
            ],
        ]);

        $profileProps = $this->actingAs($mhs)->get('/profile')->assertOk()->original->getData()['page']['props'];
        $this->assertSame('081234567890', $profileProps['contactProfile']['phone']);
        $this->assertSame('Cimahi', $profileProps['contactProfile']['city']);

        $remoteRow = collect($profileProps['activeSessions'])->firstWhere('id', $remoteSessionId);
        $keptRow = collect($profileProps['activeSessions'])->firstWhere('id', $keptSessionId);
        $this->assertSame('mobile', $remoteRow['device_type']);
        $this->assertSame('Safari · iOS / iPadOS', $remoteRow['device_label']);
        $this->assertSame('desktop', $keptRow['device_type']);
        $this->assertSame('Microsoft Edge · Windows 10/11', $keptRow['device_label']);

        // Revoking a specific remote session removes only that target session
        $this->actingAs($mhs)
            ->delete("/profile/sessions/{$remoteSessionId}")
            ->assertRedirect()
            ->assertSessionHas('success');

        $this->assertDatabaseMissing('sessions', ['id' => $remoteSessionId]);
        $this->assertDatabaseHas('sessions', ['id' => $keptSessionId]);
        $this->assertDatabaseHas('audit_logs', [
            'actor_id' => $mhs->id,
            'action' => 'PROFILE_SESSION_REVOKED',
        ]);

        // Attempting to revoke current session returns an explicit error
        $currentId = session()->getId();
        $this->actingAs($mhs)
            ->withCookie((string) config('session.cookie'), $currentId)
            ->delete("/profile/sessions/{$currentId}")
            ->assertRedirect()
            ->assertSessionHas('error');

        config(['session.driver' => 'array']);
    }

    public function test_personal_email_otp_verification_security_and_notification_routing(): void
    {
        Mail::fake();

        $mhs = User::query()->where('identifier', '2301010011')->firstOrFail();
        $otherUser = User::query()->where('role', 'dosen')->firstOrFail();

        // 1. Campus .ac.id email must be rejected for personal notification binding
        $this->actingAs($mhs)->post('/profile/personal-email/send-otp', [
            'personal_email' => 'bebas@poltekmi.ac.id',
        ])->assertSessionHasErrors('personal_email');

        Mail::assertNothingSent();

        // 2. Request OTP to valid personal email stores pending address & sends OTP without activating yet
        $personalEmail = 'dede.kurniawan.pribadi@gmail.com';
        $this->actingAs($mhs)->post('/profile/personal-email/send-otp', [
            'personal_email' => $personalEmail,
        ])->assertRedirect()->assertSessionHas('success');

        $mhs->refresh();
        $this->assertNull($mhs->personal_email);
        $this->assertNull($mhs->personal_email_verified_at);
        $this->assertSame($personalEmail, $mhs->pending_personal_email);

        $capturedOtp = null;
        Mail::assertSent(PasswordOtpMail::class, function (PasswordOtpMail $mail) use ($personalEmail, &$capturedOtp) {
            if ($mail->purpose === 'verify_personal_email' && $mail->hasTo($personalEmail)) {
                $capturedOtp = $mail->otpCode;

                return true;
            }

            return false;
        });
        $this->assertNotNull($capturedOtp);

        // 3. Invalid OTP must fail without activating personal email
        $this->actingAs($mhs)->post('/profile/personal-email/verify', [
            'otp_code' => '000000',
        ])->assertSessionHasErrors('otp_code');

        $mhs->refresh();
        $this->assertNull($mhs->personal_email_verified_at);

        // 4. Valid 6-digit OTP verifies & binds personal email atomically and triggers confirmation LmsNotificationMail
        $this->actingAs($mhs)->post('/profile/personal-email/verify', [
            'otp_code' => $capturedOtp,
        ])->assertRedirect()->assertSessionHasNoErrors()->assertSessionHas('success');

        $mhs->refresh();
        $this->assertSame($personalEmail, $mhs->personal_email);
        $this->assertNotNull($mhs->personal_email_verified_at);
        $this->assertNull($mhs->pending_personal_email);
        $this->assertDatabaseHas('audit_logs', [
            'actor_id' => $mhs->id,
            'action' => 'PERSONAL_EMAIL_VERIFIED',
        ]);

        Mail::assertSent(LmsNotificationMail::class, fn (LmsNotificationMail $mail) => $mail->hasTo($personalEmail));
        Mail::assertNotSent(LmsNotificationMail::class, fn (LmsNotificationMail $mail) => $mail->hasTo($mhs->email));

        // 5. Another user cannot claim a personal email already verified by someone else
        $this->actingAs($otherUser)->post('/profile/personal-email/send-otp', [
            'personal_email' => $personalEmail,
        ])->assertSessionHasErrors('personal_email');

        // 6. Real LMS notifications & Password OTPs route strictly to verified personal_email (respecting prefs)
        Mail::fake();
        UserNotification::query()->create([
            'user_id' => $mhs->id,
            'title' => 'Nilai UTS Dirilis',
            'body' => 'Nilai mata kuliah Pemrograman Web sudah dipublikasikan.',
            'category' => 'grade',
            'action_url' => '/grades',
        ]);

        // email_attendance defaults to false so attendance category must not send email
        UserNotification::query()->create([
            'user_id' => $mhs->id,
            'title' => 'Token Presensi Dibuka',
            'body' => 'Token presensi sesi 5 dibuka.',
            'category' => 'attendance',
            'action_url' => '/attendance',
        ]);

        Mail::assertSent(LmsNotificationMail::class, function (LmsNotificationMail $mail) use ($personalEmail) {
            return $mail->hasTo($personalEmail) && $mail->notification->category === 'grade';
        });
        Mail::assertNotSent(LmsNotificationMail::class, function (LmsNotificationMail $mail) {
            return $mail->notification->category === 'attendance';
        });
        Mail::assertNotSent(LmsNotificationMail::class, fn (LmsNotificationMail $mail) => $mail->hasTo($mhs->email));

        // Forgot-password & profile OTP also send to verified personal_email rather than dead .ac.id email
        $this->post('/sso/logout');
        $this->post('/sso/forgot-password/send-otp', [
            'account' => $mhs->identifier,
        ])->assertRedirect()->assertSessionHas('success');

        Mail::assertSent(PasswordOtpMail::class, function (PasswordOtpMail $mail) use ($personalEmail) {
            return $mail->purpose === 'forgot_password' && $mail->hasTo($personalEmail);
        });
        Mail::assertNotSent(PasswordOtpMail::class, function (PasswordOtpMail $mail) use ($mhs) {
            return $mail->purpose === 'forgot_password' && $mail->hasTo($mhs->email);
        });

        // 7. Disconnecting personal email stops email notifications immediately
        Mail::fake();
        $this->actingAs($mhs)->delete('/profile/personal-email')->assertRedirect()->assertSessionHas('success');
        $mhs->refresh();
        $this->assertNull($mhs->personal_email);
        $this->assertNull($mhs->personal_email_verified_at);

        UserNotification::query()->create([
            'user_id' => $mhs->id,
            'title' => 'Info Setelah Putus Tautan',
            'body' => 'Seharusnya hanya muncul in-app.',
            'category' => 'grade',
            'action_url' => '/grades',
        ]);
        Mail::assertNothingSent();
    }

    public function test_classes_index_and_show_preserve_grade_distribution_and_staff_metrics(): void
    {
        $dosen = User::query()->where('role', 'dosen')->firstOrFail();
        $kaprodi = User::query()->where('role', 'kaprodi')->firstOrFail();
        $cls = CourseClass::query()->where('dosen_id', $dosen->id)->firstOrFail();

        $this->actingAs($dosen)
            ->get('/classes')
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->component('Classes/Index')
                ->has('classes.0.materials_count')
                ->has('classes.0.assignments_count')
                ->has('classes.0.quizzes_count')
                ->has('classes.0.ungraded_submissions_count')
                ->has('classes.0.pending_essays_count')
                ->has('classes.0.open_attendance_count')
            );

        $this->actingAs($dosen)
            ->get("/classes/{$cls->id}")
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->component('Classes/Show')
                ->has('classAnalytics.distribution', fn (AssertableInertia $dist) => $dist
                    ->hasAll(['A', 'AB', 'B', 'BC', 'C', 'D', 'E'])
                    ->missing('5')
                )
                ->has('classAnalytics.materials_count')
                ->has('classAnalytics.ungraded_submissions_count')
                ->has('classAnalytics.pending_essays_count')
                ->has('edomData.summary.distribution')
            );

        $this->actingAs($kaprodi)
            ->get("/classes/{$cls->id}?tab=rps")
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->component('Classes/Show')
                ->where('initialTab', 'rps')
                ->where('canReviewRps', true)
                ->where('canUpdateRps', false)
                ->where('canEditClass', false)
                ->where('isSupervisorView', true)
                ->has('classAnalytics.distribution', fn (AssertableInertia $dist) => $dist
                    ->hasAll(['A', 'AB', 'B', 'BC', 'C', 'D', 'E'])
                )
            );
    }

    public function test_attendance_index_and_core_pages_load_cleanly_for_dosen_with_recent_material_views(): void
    {
        $dosen = User::query()->where('identifier', '0415088501')->firstOrFail();
        $mhs = User::query()->where('identifier', '2301010011')->firstOrFail();
        $kaprodi = User::query()->where('role', 'kaprodi')->firstOrFail();
        $admAkd = User::query()->where('role', 'admin_akademik')->firstOrFail();
        $cls = CourseClass::query()->where('code', 'TRPL401-A')->firstOrFail();
        $material = Material::query()
            ->whereHas('session', fn ($q) => $q->where('class_id', $cls->id))
            ->firstOrFail();

        MaterialView::query()->updateOrCreate(
            ['material_id' => $material->id, 'user_id' => $mhs->id],
            ['view_count' => 1, 'first_viewed_at' => now(), 'last_viewed_at' => now()]
        );

        $dosenAttendance = $this->actingAs($dosen)->get('/attendance')->assertOk();
        $props = $dosenAttendance->original->getData()['page']['props'];
        $this->assertSame('dosen', $props['role']);
        $trplSession = collect($props['sessions'])->firstWhere('class_id', $cls->id);
        $this->assertNotNull($trplSession);
        $this->assertContains($mhs->id, $trplSession['suggested_present_ids']);

        $this->actingAs($mhs)->get('/attendance')->assertOk();
        $this->actingAs($kaprodi)->get('/attendance')->assertOk();
        $this->actingAs($admAkd)->get('/attendance')->assertOk();

        foreach (['/dashboard', '/classes', '/calendar', '/grades', '/evaluations', '/profile'] as $url) {
            $this->actingAs($dosen)->get($url)->assertOk();
            $this->actingAs($mhs)->get($url)->assertOk();
        }
    }

    public function test_sso_login_ignores_non_inertia_intended_urls_and_hides_auth_avatar_urls_on_guest_login(): void
    {
        config()->set('app.demo_mode', true);
        $mhs = User::query()->where('identifier', '2301010011')->firstOrFail();
        $mhs->update(['avatar_path' => 'avatars/test-avatar.png']);

        // Guest login page must never expose authenticated /avatars/{id} URLs that poison url.intended
        $authPage = $this->get('/sso/authorize')->assertOk();
        $demoUsers = collect($authPage->original->getData()['page']['props']['demoUsers'] ?? []);
        $mhsCard = $demoUsers->firstWhere('identifier', $mhs->identifier);
        $this->assertNotNull($mhsCard);
        $this->assertNull($mhsCard['avatar_url']);

        // Even if guest directly requests /avatars/{id} (setting url.intended), login must fall back to /dashboard
        $this->get("/avatars/{$mhs->id}")->assertRedirect(route('sso.authorize'));
        $this->post('/sso/login', [
            'identifier' => $mhs->identifier,
            'password' => 'poltekmi2026',
        ])->assertRedirect(route('dashboard'));

        // Legitimate Inertia page url.intended (e.g., /grades) is still preserved after login
        $this->post('/sso/logout');
        $this->get('/grades')->assertRedirect(route('sso.authorize'));
        $this->post('/sso/login', [
            'identifier' => $mhs->identifier,
            'password' => 'poltekmi2026',
        ])->assertRedirect(url('/grades'));
    }
}
