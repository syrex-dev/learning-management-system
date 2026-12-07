<?php

namespace Tests\Unit;

use App\Jobs\ProcessMaterialSecurityScanJob;
use App\Models\AcademicPeriod;
use App\Models\Assignment;
use App\Models\AuditLog;
use App\Models\Course;
use App\Models\CourseClass;
use App\Models\CourseSession;
use App\Models\Enrollment;
use App\Models\Grade;
use App\Models\Material;
use App\Models\Program;
use App\Models\QuarantinedFile;
use App\Models\Quiz;
use App\Models\QuizAttempt;
use App\Models\QuizQuestion;
use App\Models\Rps;
use App\Models\Submission;
use App\Models\User;
use App\Services\CsvExportHelper;
use App\Services\FileSecurityScanner;
use App\Services\GradeCalculator;
use App\Services\LmsStorage;
use App\Services\QuizImportAndAnalyticsService;
use App\Services\TextSimilarityService;
use App\Services\TotpService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Process;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class SecurityAndGradingUnitTest extends TestCase
{
    use RefreshDatabase;

    public function test_audit_log_is_append_only_and_rejects_update_and_delete(): void
    {
        $log = AuditLog::query()->create([
            'action' => 'SECURITY_TEST',
            'summary' => 'Immutable entry',
            'created_at' => now(),
        ]);

        $this->expectException(\LogicException::class);
        $log->update(['summary' => 'Tampered summary']);
    }

    public function test_audit_log_rejects_delete(): void
    {
        $log = AuditLog::query()->create([
            'action' => 'SECURITY_TEST',
            'summary' => 'Immutable entry',
            'created_at' => now(),
        ]);

        $this->expectException(\LogicException::class);
        $log->delete();
    }

    public function test_file_security_scanner_blocks_executables_and_php_payloads(): void
    {
        Storage::fake(LmsStorage::diskName());

        try {
            $disguisedPdf = UploadedFile::fake()->createWithContent('evil.pdf', "<?php echo 'scanner-test'; ?>");

            $error = FileSecurityScanner::scan($disguisedPdf);
            $this->assertNotNull($error);

            $sanitized = FileSecurityScanner::sanitizeFilename('../../laporan akhir?.pdf');
            $this->assertStringNotContainsString('..', $sanitized);
            $this->assertStringEndsWith('.pdf', $sanitized);

            $cleanPdf = UploadedFile::fake()->createWithContent('modul.pdf', "%PDF-1.4\n1 0 obj\n<<>>\nendobj\n");
            $this->assertNull(FileSecurityScanner::scan($cleanPdf));
        } finally {
            Storage::disk(LmsStorage::diskName())->deleteDirectory('quarantine');
        }
    }

    public function test_quiz_import_and_matching_scoring_and_item_analysis(): void
    {
        $aiken = <<<'TXT'
Protokol standar untuk SSO modern adalah?
A. OIDC
B. FTP
C. SMTP
ANSWER: A
TXT;

        $parsedAiken = QuizImportAndAnalyticsService::parseQuestionText($aiken, 25);
        $this->assertCount(1, $parsedAiken);
        $this->assertSame('pg', $parsedAiken[0]['type']);
        $this->assertSame('OIDC', $parsedAiken[0]['correct_answer']);
        $this->assertSame(25.0, $parsedAiken[0]['points']);

        $csv = "type,prompt,options,correct_answer,points\nmatching,Pasangkan port standar,,HTTP=80|SSH=22,40\nisian,Ibu kota Jawa Barat,,Bandung|Kota Bandung,20\n";
        $parsedCsv = QuizImportAndAnalyticsService::parseQuestionText($csv);
        $this->assertCount(2, $parsedCsv);
        $this->assertSame('matching', $parsedCsv[0]['type']);

        $matchingQuestion = new QuizQuestion([
            'type' => 'matching',
            'points' => 40,
            'options' => $parsedCsv[0]['options'],
            'correct_answer' => $parsedCsv[0]['correct_answer'],
        ]);
        $matchingQuestion->id = 101;

        // 1 out of 2 pairs matched => partial proportional score = 20.0
        $partial = QuizImportAndAnalyticsService::scoreObjectiveQuestion($matchingQuestion, ['HTTP' => '80', 'SSH' => '443']);
        $this->assertSame(20.0, $partial['earned']);
        $this->assertFalse($partial['is_full_correct']);

        $full = QuizImportAndAnalyticsService::scoreObjectiveQuestion($matchingQuestion, ['HTTP' => '80', 'SSH' => '22']);
        $this->assertSame(40.0, $full['earned']);
        $this->assertTrue($full['is_full_correct']);

        // Item analysis calculation across 4 attempts (upper/lower 27%)
        $quiz = new Quiz(['id' => 1, 'title' => 'Analisis']);
        $quiz->setRelation('questions', collect([$matchingQuestion]));
        $attempts = collect([
            new QuizAttempt(['total_score' => 100, 'answers' => ['101' => ['HTTP' => '80', 'SSH' => '22']], 'submitted_at' => now()]),
            new QuizAttempt(['total_score' => 80, 'answers' => ['101' => ['HTTP' => '80', 'SSH' => '22']], 'submitted_at' => now()]),
            new QuizAttempt(['total_score' => 40, 'answers' => ['101' => ['HTTP' => '80', 'SSH' => '443']], 'submitted_at' => now()]),
            new QuizAttempt(['total_score' => 10, 'answers' => ['101' => ['HTTP' => '21', 'SSH' => '443']], 'submitted_at' => now()]),
        ]);

        $analysis = QuizImportAndAnalyticsService::computeItemAnalysis($quiz, $attempts);
        $this->assertCount(1, $analysis);
        $this->assertGreaterThan(0, $analysis[0]['discrimination_index']);
    }

    public function test_grade_calculator_skips_locked_grade_and_excludes_future_unpublished_items(): void
    {
        $period = AcademicPeriod::query()->create([
            'code' => '20261',
            'name' => 'Ganjil 2026',
            'start_date' => now()->subMonths(2),
            'end_date' => now()->addMonths(4),
            'is_active' => true,
        ]);
        $dosen = User::query()->create([
            'identifier' => 'DSN900',
            'sso_sub' => 'sub-dsn-900',
            'name' => 'Dosen Uji',
            'email' => 'dsn900@poltekmi.ac.id',
            'role' => 'dosen',
            'password' => 'secret',
            'is_active' => true,
        ]);
        $mhs = User::query()->create([
            'identifier' => 'MHS900',
            'sso_sub' => 'sub-mhs-900',
            'name' => 'Mahasiswa Uji',
            'email' => 'mhs900@poltekmi.ac.id',
            'role' => 'mahasiswa',
            'password' => 'secret',
            'is_active' => true,
        ]);
        $program = Program::query()->create([
            'code' => 'TRPL',
            'name' => 'TRPL',
            'degree' => 'D4',
            'kaprodi_id' => $dosen->id,
        ]);
        $course = Course::query()->create([
            'program_id' => $program->id,
            'code' => 'MK900',
            'name' => 'Arsitektur Web',
            'sks' => 3,
            'semester' => 4,
        ]);
        $cls = CourseClass::query()->create([
            'academic_period_id' => $period->id,
            'course_id' => $course->id,
            'dosen_id' => $dosen->id,
            'code' => 'MK900-A',
            'section_name' => 'A',
            'schedule_day' => 'Senin',
            'schedule_time' => '08:00',
            'room' => 'R1',
        ]);
        Rps::query()->create([
            'class_id' => $cls->id,
            'overview' => 'RPS Uji',
            'cpmk' => [['code' => 'CPMK-01', 'description' => 'Uji']],
            'weights' => ['presensi' => 10, 'tugas' => 30, 'kuis' => 20, 'uts' => 20, 'uas' => 20],
            'status' => 'disetujui',
        ]);

        // Past-due graded assignment (should count) + future ungraded assignment (should NOT penalize denominator)
        $pastAsg = Assignment::query()->create([
            'class_id' => $cls->id,
            'title' => 'Tugas 1',
            'description' => 'Desc',
            'due_at' => now()->subDay(),
            'max_score' => 100,
            'rubric' => [['criteria' => 'Uji', 'weight' => 100]],
            'is_published' => true,
        ]);
        Assignment::query()->create([
            'class_id' => $cls->id,
            'title' => 'Tugas Pekan Depan',
            'description' => 'Future',
            'due_at' => now()->addDays(10),
            'max_score' => 100,
            'rubric' => [['criteria' => 'Uji', 'weight' => 100]],
            'is_published' => true,
        ]);
        Submission::query()->create([
            'assignment_id' => $pastAsg->id,
            'student_id' => $mhs->id,
            'text_answer' => 'Jawaban lengkap',
            'file_name' => 'j.pdf',
            'score' => 90,
            'submitted_at' => now(),
            'status' => 'dinilai',
        ]);

        Enrollment::query()->create([
            'class_id' => $cls->id,
            'student_id' => $mhs->id,
            'status' => 'aktif',
        ]);

        Grade::query()->create([
            'class_id' => $cls->id,
            'student_id' => $mhs->id,
            'presensi_score' => 100,
            'uts_score' => 80,
            'uas_score' => 80,
        ]);

        GradeCalculator::recalculateClass($cls);
        $grade = Grade::query()->where('class_id', $cls->id)->where('student_id', $mhs->id)->firstOrFail();
        $this->assertEquals(90.0, (float) $grade->tugas_score);

        // Lock grade -> further recalculation must preserve frozen values
        $grade->update(['is_locked' => true, 'locked_at' => now(), 'locked_by' => $dosen->id]);
        Submission::query()->where('assignment_id', $pastAsg->id)->update(['score' => 40]);
        GradeCalculator::recalculateClass($cls);
        $grade->refresh();
        $this->assertEquals(90.0, (float) $grade->tugas_score);
    }

    public function test_csv_export_helper_neutralizes_formula_injection_payloads(): void
    {
        $csv = CsvExportHelper::build(
            ['NIM', 'Catatan'],
            [
                ['2301010011', '=cmd|"/c calc"!A0'],
                ['2301010012', '+SUM(A1:A2)'],
                ['2301010013', -12.5],
            ]
        );

        $this->assertStringContainsString("'=cmd", $csv);
        $this->assertStringContainsString("'+SUM", $csv);
        $this->assertStringContainsString('-12.5', $csv);
    }

    public function test_process_material_security_scan_job_quarantines_malware_when_clamav_detects_threat(): void
    {
        Storage::fake(LmsStorage::diskName());
        config()->set('services.security.clamav_enabled', true);

        $period = AcademicPeriod::query()->create([
            'code' => '20262',
            'name' => 'Genap 2026',
            'start_date' => now()->subMonth(),
            'end_date' => now()->addMonths(4),
            'is_active' => true,
        ]);
        $dosen = User::query()->create([
            'identifier' => 'DSN901',
            'sso_sub' => 'sub-dsn-901',
            'name' => 'Dosen AV',
            'email' => 'dsn901@poltekmi.ac.id',
            'role' => 'dosen',
            'password' => 'secret',
            'is_active' => true,
        ]);
        $program = Program::query()->create([
            'code' => 'TRM',
            'name' => 'TRM',
            'degree' => 'D4',
            'kaprodi_id' => $dosen->id,
        ]);
        $course = Course::query()->create([
            'program_id' => $program->id,
            'code' => 'MK901',
            'name' => 'Keamanan Sistem',
            'sks' => 3,
            'semester' => 5,
        ]);
        $cls = CourseClass::query()->create([
            'academic_period_id' => $period->id,
            'course_id' => $course->id,
            'dosen_id' => $dosen->id,
            'code' => 'MK901-A',
            'section_name' => 'A',
            'schedule_day' => 'Selasa',
            'schedule_time' => '10:00',
            'room' => 'Lab 1',
        ]);
        $session = CourseSession::query()->create([
            'class_id' => $cls->id,
            'session_number' => 1,
            'title' => 'Pengenalan Threat',
            'meeting_type' => 'tatap_muka',
        ]);

        LmsStorage::disk()->put('materials/sample_infected.pdf', 'EICAR-TEST');
        $material = Material::query()->create([
            'course_session_id' => $session->id,
            'title' => 'Materi Uji AV',
            'type' => 'pdf',
            'file_name' => 'sample_infected.pdf',
            'file_size_kb' => 6000,
            'external_url' => 'materials/sample_infected.pdf',
            'status' => 'terbit',
            'published_at' => now(),
        ]);

        Process::fake([
            '*' => Process::result(output: 'stream: Eicar-Test-Signature FOUND', exitCode: 1),
        ]);

        ProcessMaterialSecurityScanJob::dispatchSync($material->id, $dosen->id);

        $material->refresh();
        $this->assertSame('draf', $material->status);
        $this->assertNull($material->external_url);
        $this->assertFalse(LmsStorage::disk()->exists('materials/sample_infected.pdf'));
        $this->assertDatabaseHas('quarantined_files', [
            'user_id' => $dosen->id,
            'original_filename' => 'sample_infected.pdf',
            'status' => 'quarantined',
        ]);
        $this->assertDatabaseHas('user_notifications', [
            'user_id' => $dosen->id,
            'category' => 'keamanan',
        ]);
        $this->assertSame(1, QuarantinedFile::query()->count());
    }

    public function test_totp_service_generates_verifies_codes_and_recovery_tokens(): void
    {
        $secret = TotpService::generateSecret(16);
        $this->assertSame(16, strlen($secret));

        $uri = TotpService::provisioningUri('PANDU Poltekmi', '2301010011', $secret);
        $this->assertStringStartsWith('otpauth://totp/', $uri);
        $this->assertStringContainsString("secret={$secret}", $uri);

        $ts = 1764800000;
        $code = TotpService::codeAt($secret, $ts);
        $this->assertMatchesRegularExpression('/^\d{6}$/', $code);
        $this->assertTrue(TotpService::verifyCode($secret, $code, 1, $ts));
        $this->assertTrue(TotpService::verifyCode($secret, $code, 1, $ts + 25));
        $this->assertFalse(TotpService::verifyCode($secret, '999999', 0, $ts + 120));

        $recovery = TotpService::generateRecoveryCodes(6);
        $this->assertCount(6, $recovery);
        $this->assertMatchesRegularExpression('/^[A-Z0-9]{4}-[A-Z0-9]{4}$/', $recovery[0]);
    }

    public function test_text_similarity_service_flags_overlapping_peer_submissions(): void
    {
        $studentA = new User(['name' => 'Mahasiswa A', 'identifier' => '2301010001']);
        $studentB = new User(['name' => 'Mahasiswa B', 'identifier' => '2301010002']);
        $studentC = new User(['name' => 'Mahasiswa C', 'identifier' => '2301010003']);

        $subA = new Submission(['student_id' => 1, 'text_answer' => 'Arsitektur sistem pembelajaran digital memerlukan pemisahan tanggung jawab controller dan service yang bersih agar mudah diuji secara otomatis.']);
        $subA->id = 101;
        $subA->setRelation('student', $studentA);

        $subB = new Submission(['student_id' => 2, 'text_answer' => 'Arsitektur sistem pembelajaran digital memerlukan pemisahan tanggung jawab controller dan service yang bersih supaya mudah diuji otomatis.']);
        $subB->id = 102;
        $subB->setRelation('student', $studentB);

        $subC = new Submission(['student_id' => 3, 'text_answer' => 'Jaringan komputer lokal memakai protokol TCP IP dan topologi star untuk distribusi data antarnode kampus.']);
        $subC->id = 103;
        $subC->setRelation('student', $studentC);

        $map = TextSimilarityService::analyzeSubmissions(collect([$subA, $subB, $subC]));

        $this->assertGreaterThanOrEqual(50, $map[101]['max_similarity']);
        $this->assertSame('Mahasiswa B', $map[101]['matched_student']);
        $this->assertSame(0, $map[103]['max_similarity']);
    }
}
