<?php

namespace Tests\Feature;

use App\Models\Assignment;
use App\Models\AuditLog;
use App\Models\CourseClass;
use App\Models\Material;
use App\Models\Quiz;
use App\Models\QuizAttempt;
use App\Models\User;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\URL;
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

        $this->post('/sso/login', [
            'identifier' => $freshStudent->identifier,
            'demo_user_id' => $freshStudent->id,
        ])->assertRedirect('/privacy-consent');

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
            'csv_text' => "nim,kode_kelas\n2401010099,MI304-B\n2301010011,TRPL401-A\n000000,TRPL401-A",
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
        $this->actingAs($admSys)->get('/admin/audit-logs/export')->assertOk()->assertHeader('Content-Type', 'text/csv; charset=UTF-8');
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

        $customRole = \App\Models\Role::query()->where('name', 'Auditor Mutu Internal')->firstOrFail();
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
        $notif = \App\Models\UserNotification::query()->create([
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
        $program = \App\Models\Program::query()->firstOrFail();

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
        $thread = \App\Models\ForumThread::query()->where('class_id', $cls->id)->firstOrFail();
        $this->actingAs($mhs)->post("/threads/{$thread->id}/toggle-pin")->assertStatus(403);
        $this->actingAs($dosen)->post("/threads/{$thread->id}/toggle-pin")->assertRedirect();
        $thread->refresh();
        $this->assertTrue($thread->is_pinned);

        // Quiz question deletion (Dosen allowed, Mahasiswa forbidden)
        $question = \App\Models\QuizQuestion::query()->firstOrFail();
        $this->actingAs($mhs)->delete("/quizzes/questions/{$question->id}")->assertStatus(403);
        $this->actingAs($dosen)->delete("/quizzes/questions/{$question->id}")->assertRedirect();
        $this->assertDatabaseMissing('quiz_questions', ['id' => $question->id]);
    }

    public function test_profile_password_update_quiz_csv_export_and_gradebook_analytics(): void
    {
        $mhs = User::query()->where('identifier', '2301010011')->firstOrFail();
        $dosen = User::query()->where('identifier', '0415088501')->firstOrFail();

        // Self-service password validation & change (with mandatory email OTP)
        \Illuminate\Support\Facades\Mail::fake();
        $this->actingAs($mhs)->post('/profile/password', [
            'current_password' => 'wrongpass',
            'otp_code' => '123456',
            'password' => 'NewSecret2026!',
            'password_confirmation' => 'NewSecret2026!',
        ])->assertSessionHasErrors('current_password');

        $otpCode = null;
        $this->actingAs($mhs)->post('/profile/password/send-otp')->assertRedirect()->assertSessionHas('success');
        \Illuminate\Support\Facades\Mail::assertSent(\App\Mail\PasswordOtpMail::class, function ($mail) use (&$otpCode) {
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
        $this->assertTrue(\Illuminate\Support\Facades\Hash::check('NewSecret2026!', $mhs->password));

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
        \App\Models\SessionProgress::query()->where('student_id', $mhs->id)->whereIn('course_session_id', [$s15->id, $s16->id])->delete();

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
        $reply = \App\Models\ForumReply::query()->firstOrFail();
        $this->actingAs($mhs)->post("/replies/{$reply->id}/toggle-verify")->assertStatus(403);
        $this->actingAs($dosen)->post("/replies/{$reply->id}/toggle-verify")->assertRedirect();
        $reply->refresh();
        $this->assertTrue($reply->is_verified_answer);

        // SpeedGrader inline submission preview (Dosen allowed, Mahasiswa forbidden)
        $submission = \App\Models\Submission::query()->firstOrFail();
        $this->actingAs($mhs)->get("/submissions/{$submission->id}/preview")->assertStatus(403);
        $this->actingAs($dosen)->get("/submissions/{$submission->id}/preview")->assertOk();

        // Inline quiz question edit (Dosen allowed, Mahasiswa forbidden)
        $quizQuestion = \App\Models\QuizQuestion::query()->firstOrFail();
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
        \Illuminate\Support\Facades\Mail::fake();

        $mhs = User::query()->where('role', 'mahasiswa')->firstOrFail();
        $adminAkademik = User::query()->where('role', 'admin_akademik')->firstOrFail();

        // 1. Lupa sandi di halaman login: kirim OTP email & reset pakai OTP
        $capturedOtp = null;
        $this->post('/sso/forgot-password/send-otp', [
            'account' => $mhs->email,
        ])->assertRedirect()->assertSessionHas('success');

        \Illuminate\Support\Facades\Mail::assertSent(\App\Mail\PasswordOtpMail::class, function ($mail) use ($mhs, &$capturedOtp) {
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
        $this->assertTrue(\Illuminate\Support\Facades\Hash::check('SandiBaruOtp123', $mhs->password));

        // 2. Ganti sandi di Profil wajib OTP email
        $this->actingAs($mhs)->post('/profile/password', [
            'current_password' => 'SandiBaruOtp123',
            'otp_code' => '',
            'password' => 'SandiProfilBaru123',
            'password_confirmation' => 'SandiProfilBaru123',
        ])->assertSessionHasErrors('otp_code');

        $profileOtp = null;
        $this->actingAs($mhs)->post('/profile/password/send-otp')->assertRedirect()->assertSessionHas('success');
        \Illuminate\Support\Facades\Mail::assertSent(\App\Mail\PasswordOtpMail::class, function ($mail) use (&$profileOtp) {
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
        $this->assertTrue(\Illuminate\Support\Facades\Hash::check('SandiProfilBaru123', $mhs->password));

        // 3. Ajukan pembaruan sandi ke Admin Akademik & langsung diperbarui Admin Akademik
        $this->post('/sso/forgot-password/request-admin', [
            'account' => $mhs->email,
            'reason' => 'Email kampus belum tersinkron di HP baru.',
        ])->assertRedirect()->assertSessionHas('success');

        $req = \App\Models\PasswordResetRequest::query()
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
        $this->assertTrue(\Illuminate\Support\Facades\Hash::check('AdminReset999', $mhs->password));

        // Admin Akademik juga bisa langsung ubah sandi mahasiswa tanpa pengajuan
        $this->actingAs($adminAkademik)->post("/admin/students/{$mhs->id}/reset-password", [
            'new_password' => 'poltekmi2026',
            'admin_note' => 'Reset langsung via tab Admin Akademik.',
        ])->assertRedirect()->assertSessionHasNoErrors()->assertSessionHas('success');

        $mhs->refresh();
        $this->assertTrue(\Illuminate\Support\Facades\Hash::check('poltekmi2026', $mhs->password));

        // 4. Roster analytics & Hapus Materi oleh Dosen (Mahasiswa forbidden)
        $dosen = User::query()->where('role', 'dosen')->firstOrFail();
        $cls = CourseClass::query()->firstOrFail();
        $session1 = $cls->sessions()->where('session_number', 1)->firstOrFail();
        $material = \App\Models\Material::query()->create([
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

        $openAtt = \App\Models\AttendanceSession::query()->where('is_open', true)->first();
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

        $tempAsg = \App\Models\Assignment::query()->create([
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

        $poll = \App\Models\SessionPoll::query()->where('course_session_id', $session1->id)->latest('id')->firstOrFail();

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
        \Illuminate\Support\Facades\Storage::fake('local');
        foreach ([$mhs, $dosen, $adminAkademik] as $actor) {
            $img = \Illuminate\Http\UploadedFile::fake()->image("avatar_{$actor->role}.png", 128, 128);
            $this->actingAs($actor)->post('/profile/avatar', [
                'avatar' => $img,
            ])->assertRedirect()->assertSessionHas('success');

            $actor->refresh();
            $this->assertNotNull($actor->avatar_path);
            $this->assertNotNull($actor->avatar_url);

            // Visible publicly without authentication!
            auth()->logout();
            $this->get("/avatars/{$actor->id}")->assertOk();
        }

        // Delete avatar restores fallback SVG
        $this->actingAs($mhs)->delete('/profile/avatar')->assertRedirect()->assertSessionHas('success');
        $mhs->refresh();
        $this->assertNull($mhs->avatar_path);
        $this->assertNull($mhs->avatar_url);
        $this->get("/avatars/{$mhs->id}")
            ->assertOk()
            ->assertHeader('Content-Type', 'image/svg+xml; charset=UTF-8');
    }

    public function test_academic_calendar_crud_by_admin_akademik_and_calendar_integration(): void
    {
        $mhs = User::query()->where('identifier', '2301010011')->firstOrFail();
        $dosen = User::query()->where('identifier', '0415088501')->firstOrFail();
        $adminAkademik = User::query()->where('identifier', 'ADM-AKD-01')->firstOrFail();
        $period = \App\Models\AcademicPeriod::query()->where('is_active', true)->firstOrFail();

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

        $event = \App\Models\AcademicEvent::query()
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
        $roleMhs = \App\Models\Role::query()->where('slug', 'mahasiswa')->firstOrFail();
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

        // 3. Admin Akademik creates Program Studi & links Student <-> Dosen PA
        $this->actingAs($adminAkademik)->post('/admin/programs', [
            'code' => 'TRMG',
            'name' => 'Teknologi Rekayasa Multimedia Grafis',
            'degree' => 'D4',
        ])->assertRedirect()->assertSessionHasNoErrors();
        $this->assertDatabaseHas('programs', ['code' => 'TRMG']);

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

        $schedMat = \App\Models\Material::query()->where('title', 'Materi Terjadwal Pekan Depan')->firstOrFail();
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

        $isianQ = \App\Models\QuizQuestion::query()->where('quiz_id', $quiz->id)->firstOrFail();
        $this->actingAs($mhs)->post("/classes/{$cls->id}/quizzes/{$quiz->id}/start")->assertRedirect();
        $att = \App\Models\QuizAttempt::query()->where('quiz_id', $quiz->id)->where('student_id', $mhs->id)->firstOrFail();
        $this->actingAs($mhs)->post("/quiz-attempts/{$att->id}/submit", [
            'answers' => [(string) $isianQ->id => 'OpenID Connect'],
        ])->assertRedirect();

        $att->refresh();
        $this->assertEquals(100.0, (float) $att->auto_score);

        // 7. UU PDP Data Retention Policies
        $privacyProps = $this->actingAs($adminSistem)->get('/admin/privacy')->original->getData()['page']['props'];
        $this->assertNotEmpty($privacyProps['retentionPolicies']);
        $policy = \App\Models\DataRetentionPolicy::query()->firstOrFail();
        $this->actingAs($adminSistem)->post('/admin/privacy/retention', [
            'policies' => [['id' => $policy->id, 'retention_days' => 120, 'auto_purge' => true]],
        ])->assertRedirect()->assertSessionHasNoErrors();
        $this->actingAs($adminSistem)->post("/admin/privacy/retention/{$policy->id}/purge")
            ->assertRedirect()->assertSessionHas('success');
        $this->assertDatabaseHas('audit_logs', ['action' => 'UU_PDP_RETENTION_PURGED']);
    }
}
