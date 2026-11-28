<?php

namespace Database\Seeders;

use App\Models\AcademicEvent;
use App\Models\AcademicPeriod;
use App\Models\AdvisingNote;
use App\Models\Announcement;
use App\Models\Assignment;
use App\Models\AttendanceRecord;
use App\Models\AttendanceSession;
use App\Models\AuditLog;
use App\Models\Course;
use App\Models\CourseClass;
use App\Models\CourseSession;
use App\Models\DataRetentionPolicy;
use App\Models\Enrollment;
use App\Models\ForumReply;
use App\Models\ForumThread;
use App\Models\Grade;
use App\Models\GradeScale;
use App\Models\Material;
use App\Models\Program;
use App\Models\Quiz;
use App\Models\QuizAttempt;
use App\Models\QuizQuestion;
use App\Models\Rps;
use App\Models\SessionProgress;
use App\Models\Submission;
use App\Models\User;
use App\Models\UserNotification;
use App\Services\GradeCalculator;
use App\Services\RbacService;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        $password = Hash::make('poltekmi2026');
        $now = now();

        // 1. Scale Nilai Huruf (SKL)
        $scales = [
            ['letter' => 'A',  'min_score' => 85.00, 'max_score' => 100.00, 'grade_point' => 4.00, 'predicate' => 'Sangat Baik'],
            ['letter' => 'AB', 'min_score' => 80.00, 'max_score' => 84.99,  'grade_point' => 3.50, 'predicate' => 'Baik Sekali'],
            ['letter' => 'B',  'min_score' => 70.00, 'max_score' => 79.99,  'grade_point' => 3.00, 'predicate' => 'Baik'],
            ['letter' => 'BC', 'min_score' => 65.00, 'max_score' => 69.99,  'grade_point' => 2.50, 'predicate' => 'Cukup Baik'],
            ['letter' => 'C',  'min_score' => 56.00, 'max_score' => 64.99,  'grade_point' => 2.00, 'predicate' => 'Cukup'],
            ['letter' => 'D',  'min_score' => 45.00, 'max_score' => 55.99,  'grade_point' => 1.00, 'predicate' => 'Kurang'],
            ['letter' => 'E',  'min_score' => 0.00,  'max_score' => 44.99,  'grade_point' => 0.00, 'predicate' => 'Tidak Lulus'],
        ];
        foreach ($scales as $scale) {
            GradeScale::query()->create($scale);
        }

        // 2. 6 Core Users across all 6 SRS Roles + extra students/alumni
        $kaprodi = User::query()->create([
            'sso_sub' => 'oidc-kaprodi-0402037902',
            'identifier' => '0402037902',
            'name' => 'Dr. Hendra Wijaya, M.T.',
            'email' => 'hendra.wijaya@poltekmi.ac.id',
            'role' => 'kaprodi',
            'prodi' => 'D4 Teknologi Rekayasa Perangkat Lunak',
            'privacy_accepted_at' => $now->copy()->subDays(14),
            'password' => $password,
        ]);

        $dosen = User::query()->create([
            'sso_sub' => 'oidc-dosen-0415088501',
            'identifier' => '0415088501',
            'name' => 'Budi Santoso, M.Kom.',
            'email' => 'budi.santoso@poltekmi.ac.id',
            'role' => 'dosen',
            'prodi' => 'D4 Teknologi Rekayasa Perangkat Lunak',
            'privacy_accepted_at' => $now->copy()->subDays(12),
            'password' => $password,
        ]);

        $dosenPa = User::query()->create([
            'sso_sub' => 'oidc-pa-0411098203',
            'identifier' => '0411098203',
            'name' => 'Siti Rahmawati, M.T.',
            'email' => 'siti.rahmawati@poltekmi.ac.id',
            'role' => 'dosen_pa',
            'prodi' => 'D4 Teknologi Rekayasa Perangkat Lunak',
            'privacy_accepted_at' => $now->copy()->subDays(11),
            'password' => $password,
        ]);

        $adminAkademik = User::query()->create([
            'sso_sub' => 'oidc-adm-akd-01',
            'identifier' => 'ADM-AKD-01',
            'name' => 'Rina Kusuma, S.Kom.',
            'email' => 'rina.kusuma@poltekmi.ac.id',
            'role' => 'admin_akademik',
            'prodi' => 'Bagian Akademik Kampus',
            'privacy_accepted_at' => $now->copy()->subDays(20),
            'password' => $password,
        ]);

        $adminSistem = User::query()->create([
            'sso_sub' => 'oidc-adm-sys-01',
            'identifier' => 'ADM-SYS-01',
            'name' => 'Andi Pratama, S.T.',
            'email' => 'andi.pratama@poltekmi.ac.id',
            'role' => 'admin_sistem',
            'prodi' => 'UPT Teknologi Informasi & Keamanan',
            'privacy_accepted_at' => $now->copy()->subDays(20),
            'password' => $password,
        ]);

        $mhs1 = User::query()->create([
            'sso_sub' => 'oidc-mhs-2301010011',
            'identifier' => '2301010011',
            'name' => 'Dede Kurniawan',
            'email' => '2301010011@poltekmi.ac.id',
            'role' => 'mahasiswa',
            'prodi' => 'D4 Teknologi Rekayasa Perangkat Lunak',
            'semester' => 4,
            'advisor_id' => $dosenPa->id,
            'privacy_accepted_at' => $now->copy()->subDays(9),
            'password' => $password,
        ]);

        $mhs2 = User::query()->create([
            'sso_sub' => 'oidc-mhs-2301010012',
            'identifier' => '2301010012',
            'name' => 'Rizza Maulida',
            'email' => '2301010012@poltekmi.ac.id',
            'role' => 'mahasiswa',
            'prodi' => 'D4 Teknologi Rekayasa Perangkat Lunak',
            'semester' => 4,
            'advisor_id' => $dosenPa->id,
            'privacy_accepted_at' => $now->copy()->subDays(9),
            'password' => $password,
        ]);

        $mhs3 = User::query()->create([
            'sso_sub' => 'oidc-mhs-2301010013',
            'identifier' => '2301010013',
            'name' => 'Fajar Nugroho',
            'email' => '2301010013@poltekmi.ac.id',
            'role' => 'mahasiswa',
            'prodi' => 'D4 Teknologi Rekayasa Perangkat Lunak',
            'semester' => 4,
            'advisor_id' => $dosenPa->id,
            'privacy_accepted_at' => $now->copy()->subDays(8),
            'password' => $password,
        ]);

        // Fresh student without UU PDP consent yet (for demoing L-03 Privacy Notice flow)
        $mhsBaru = User::query()->create([
            'sso_sub' => 'oidc-mhs-2401010099',
            'identifier' => '2401010099',
            'name' => 'Nadia Putri (Login Pertama)',
            'email' => '2401010099@poltekmi.ac.id',
            'role' => 'mahasiswa',
            'prodi' => 'D4 Teknologi Rekayasa Perangkat Lunak',
            'semester' => 2,
            'advisor_id' => $dosenPa->id,
            'privacy_accepted_at' => null,
            'password' => $password,
        ]);

        // 3. Period & Programs
        $periodPrev = AcademicPeriod::query()->create([
            'code' => '20251',
            'name' => '2025/2026 Ganjil',
            'start_date' => '2025-09-01',
            'end_date' => '2026-01-24',
            'is_active' => false,
        ]);

        $period = AcademicPeriod::query()->create([
            'code' => '20252',
            'name' => '2025/2026 Genap',
            'start_date' => '2026-02-16',
            'end_date' => '2026-07-10',
            'is_active' => true,
        ]);

        $trpl = Program::query()->create([
            'code' => 'TRPL',
            'name' => 'Teknologi Rekayasa Perangkat Lunak',
            'degree' => 'D4',
            'kaprodi_id' => $kaprodi->id,
        ]);

        $mi = Program::query()->create([
            'code' => 'MI',
            'name' => 'Manajemen Informatika',
            'degree' => 'D3',
            'kaprodi_id' => $kaprodi->id,
        ]);

        // 4. Courses & Classes
        $cRpl = Course::query()->create([
            'program_id' => $trpl->id,
            'code' => 'TRPL401',
            'name' => 'Rekayasa Kebutuhan Perangkat Lunak',
            'sks' => 3,
            'semester' => 4,
            'description' => 'Elisitasi kebutuhan, pemodelan Problem Tree, spesifikasi SRS IEEE 830, serta validasi antarmuka berbasis prototipe.',
        ]);

        $cWeb = Course::query()->create([
            'program_id' => $trpl->id,
            'code' => 'TRPL402',
            'name' => 'Pemrograman Web Enterprise',
            'sks' => 4,
            'semester' => 4,
            'description' => 'Arsitektur Modular Monolith Laravel 13, Inertia React 19, integrasi SSO OIDC PKCE, dan optimasi PostgreSQL.',
        ]);

        $cDb = Course::query()->create([
            'program_id' => $trpl->id,
            'code' => 'TRPL403',
            'name' => 'Administrasi Basis Data Terapan',
            'sks' => 3,
            'semester' => 4,
            'description' => 'Perancangan relasional normalisasi BCNF, indexing PostgreSQL, backup inkremental, dan kontrol akses data UU PDP.',
        ]);

        $cSec = Course::query()->create([
            'program_id' => $mi->id,
            'code' => 'MI304',
            'name' => 'Keamanan Aplikasi & Identitas Digital',
            'sks' => 2,
            'semester' => 4,
            'description' => 'Autentikasi OAuth 2.0 / OIDC PKCE, manajemen RBAC, Signed URL object storage, dan audit log immutable.',
        ]);

        $clsRpl = CourseClass::query()->create([
            'academic_period_id' => $period->id,
            'course_id' => $cRpl->id,
            'dosen_id' => $dosen->id,
            'code' => 'TRPL401-A',
            'section_name' => 'Kelas TRPL 4A',
            'schedule_day' => 'Senin',
            'schedule_time' => '08:00 - 10:30',
            'room' => 'Lab Rekayasa 2',
            'capacity' => 36,
        ]);

        $clsWeb = CourseClass::query()->create([
            'academic_period_id' => $period->id,
            'course_id' => $cWeb->id,
            'dosen_id' => $dosen->id,
            'code' => 'TRPL402-A',
            'section_name' => 'Kelas TRPL 4A',
            'schedule_day' => 'Rabu',
            'schedule_time' => '13:00 - 16:20',
            'room' => 'Lab Komputer 1',
            'capacity' => 36,
        ]);

        $clsDb = CourseClass::query()->create([
            'academic_period_id' => $period->id,
            'course_id' => $cDb->id,
            'dosen_id' => $dosenPa->id,
            'code' => 'TRPL403-A',
            'section_name' => 'Kelas TRPL 4A',
            'schedule_day' => 'Kamis',
            'schedule_time' => '09:30 - 12:00',
            'room' => 'Ruang Teori B-204',
            'capacity' => 40,
        ]);

        $clsSec = CourseClass::query()->create([
            'academic_period_id' => $period->id,
            'course_id' => $cSec->id,
            'dosen_id' => $dosen->id,
            'code' => 'MI304-B',
            'section_name' => 'Kelas MI 4B',
            'schedule_day' => 'Jumat',
            'schedule_time' => '08:00 - 09:40',
            'room' => 'Lab Jaringan 1',
            'capacity' => 32,
        ]);

        // 5. Enrollments
        foreach ([$clsRpl, $clsWeb, $clsDb, $clsSec] as $cls) {
            foreach ([$mhs1, $mhs2, $mhs3] as $student) {
                Enrollment::query()->create([
                    'class_id' => $cls->id,
                    'student_id' => $student->id,
                    'status' => 'aktif',
                    'source' => 'csv_import',
                    'enrolled_at' => $now->copy()->subDays(14),
                ]);
            }
        }
        // Enroll mhsBaru in 2 classes
        foreach ([$clsRpl, $clsWeb] as $cls) {
            Enrollment::query()->create([
                'class_id' => $cls->id,
                'student_id' => $mhsBaru->id,
                'status' => 'aktif',
                'source' => 'csv_import',
                'enrolled_at' => $now->copy()->subDays(2),
            ]);
        }

        // 6. RPS & 16 Sessions per class
        $sessionTopicsByClass = [
            $clsRpl->id => [
                'Kontrak Kuliah & Kerangka Rekayasa Kebutuhan',
                'Identifikasi Stakeholder & Elisitasi Wawancara',
                'Analisis Akar Masalah dengan Problem Tree',
                'Pemodelan Proses Bisnis (BPMN & Flow Sistem)',
                'Klasifikasi Kebutuhan Fungsional & Non-Fungsional (FURPS)',
                'Prioritas MoSCoW & Ruang Lingkup Must-Have',
                'Use Case Diagram & Skenario Interaksi',
                'Evaluasi Tengah Semester (UTS)',
                'Pemodelan Data Konseptual (ERD & Kamus Data)',
                'Spesifikasi Kebutuhan Perangkat Lunak (SRS IEEE 830)',
                'Prototyping Antarmuka & Uji Kegunaan (SUS)',
                'Perancangan Matriks Traceability (RTM)',
                'Review Dokumen SRS & Manajemen Perubahan',
                'Simulasi Audit Kepatuhan Data UU PDP 2022',
                'Presentasi Proyek Mini & Validasi Klien',
                'Evaluasi Akhir Semester (UAS)',
            ],
            $clsWeb->id => [
                'Arsitektur Web Modern & Modular Monolith Laravel 13',
                'Routing, Middleware RBAC & Inertia React 19',
                'Desain Sistem UI Responsif Desktop-Mobile (Tailwind v4)',
                'Otentikasi SSO OIDC Authorization Code + PKCE',
                'Manajemen Session & Back-Channel Logout',
                'Desain Skema PostgreSQL & Optimasi Indeks',
                'Object Storage & Signed URL Berbatas Waktu',
                'Evaluasi Tengah Semester (UTS)',
                'Formulir Kompleks, Re-upload & Penilaian Rubrik',
                'Mesin Kuis Waktu Nyata & Autosave Tahan Gangguan',
                'Integrasi Impor CSV Bervalidasi Baris',
                'Generasi Laporan XLSX & CSV Baku',
                'Audit Log Append-Only & Kepatuhan Privasi',
                'Automated Testing PHPUnit & Pengujian Beban',
                'Deployment, Caching & Monitoring Latensi < 1.5s',
                'Evaluasi Akhir Semester (UAS)',
            ],
        ];

        $rpsStatusMap = [
            $clsRpl->id => 'disetujui',
            $clsWeb->id => 'disetujui',
            $clsDb->id => 'diajukan', // waiting for Kaprodi validation!
            $clsSec->id => 'draf',
        ];

        foreach ([$clsRpl, $clsWeb, $clsDb, $clsSec] as $cls) {
            $status = $rpsStatusMap[$cls->id];
            Rps::query()->create([
                'class_id' => $cls->id,
                'overview' => 'Rancangan Pembelajaran Semester (RPS) terstruktur 16 pertemuan berbasis capaian CPL-TRPL Politeknik Mardira Indonesia.',
                'cpmk' => [
                    ['code' => 'CPMK-01', 'description' => 'Mampu menganalisis kebutuhan sistem dan memodelkan solusi secara terstruktur.'],
                    ['code' => 'CPMK-02', 'description' => 'Mampu mengimplementasikan standar mutu, keamanan identitas SSO, dan tata kelola data UU PDP.'],
                    ['code' => 'CPMK-03', 'description' => 'Mampu menyusun luaran terukur dengan dokumentasi teknis dan validasi antarmuka.'],
                ],
                'weights' => GradeCalculator::DEFAULT_WEIGHTS,
                'status' => $status,
                'reviewed_by' => $status === 'disetujui' ? $kaprodi->id : null,
                'reviewer_notes' => $status === 'disetujui' ? 'RPS lengkap 16 sesi dan bobot penilaian valid 100%. Disetujui untuk semester berjalan.' : null,
                'submitted_at' => in_array($status, ['disetujui', 'diajukan'], true) ? $now->copy()->subDays(10) : null,
                'approved_at' => $status === 'disetujui' ? $now->copy()->subDays(8) : null,
            ]);

            $topics = $sessionTopicsByClass[$cls->id] ?? array_map(fn ($i) => "Pertemuan {$i}: Pokok Bahasan {$cls->course->name}", range(1, 16));
            for ($n = 1; $n <= 16; $n++) {
                $session = CourseSession::query()->create([
                    'class_id' => $cls->id,
                    'session_number' => $n,
                    'title' => $topics[$n - 1],
                    'sub_cpmk' => "Sub-CPMK {$n}: Penguasaan konsep dan praktik {$topics[$n - 1]}",
                    'learning_method' => in_array($n, [8, 16], true) ? 'Evaluasi Terjadwal' : ($n % 2 === 0 ? 'Praktikum Lab & Studi Kasus' : 'Kuliah Interaktif & Diskusi'),
                    'summary' => "Materi, panduan praktikum, dan referensi pertemuan ke-{$n} pada kelas {$cls->code}.",
                    'session_date' => $now->copy()->subWeeks(6)->addWeeks($n - 1)->toDateString(),
                    'virtual_meet_url' => $n === 6 ? 'https://meet.poltekmi.ac.id/ruang-'.strtolower($cls->code) : null,
                    'is_published' => $n <= 10 || $status === 'disetujui',
                ]);

                if ($n <= 6) {
                    Material::query()->create([
                        'course_session_id' => $session->id,
                        'title' => "Modul Sesi {$n}: {$topics[$n - 1]}.pdf",
                        'type' => 'pdf',
                        'description' => "Bahan ajar resmi pertemuan {$n} kelas {$cls->code} untuk diunduh melalui Signed URL sementara.",
                        'file_name' => "modul-{$cls->code}-s{$n}.pdf",
                        'file_size_kb' => 840 + ($n * 120),
                        'preview_content' => "RINGKASAN MODUL PERTEMUAN {$n} — {$cls->course->name}\n\n1. Tujuan Instruksional:\nMahasiswa mampu memahami {$topics[$n - 1]} dan menerapkannya pada studi kasus industri vokasi.\n\n2. Pokok Pembahasan:\n- Konsep inti & arsitektur terstandar\n- Latihan studi kasus di laboratorium\n- Daftar periksa validasi luaran mingguan\n\nDokumen ini disajikan melalui Signed URL eksklusif berdurasi 5 menit (FR-KLS-08).",
                        'download_count' => 14 + $n,
                    ]);

                    if ($n === 3 || $n === 5) {
                        $ytUrl = $n === 3
                            ? 'https://www.youtube.com/watch?v=ok-plXXHlWw'
                            : 'https://www.youtube.com/watch?v=WXsD0ZgxjRw';

                        Material::query()->create([
                            'course_session_id' => $session->id,
                            'title' => "Video Penjelasan Praktik Sesi {$n}",
                            'type' => 'video',
                            'description' => 'Video penjelasan interaktif tersemat langsung di ruang kelas (YouTube Embed).',
                            'external_url' => $ytUrl,
                            'file_size_kb' => 24500,
                            'preview_content' => "Video penjelasan interaktif untuk Sesi {$n}. Tonton langsung pemutar video di bawah ini lalu tandai sesi selesai atau tulis catatan belajar Anda.",
                        ]);
                    }

                    if ($cls->id === $clsRpl->id && in_array($n, [1, 5], true)) {
                        $poll = \App\Models\SessionPoll::query()->create([
                            'course_session_id' => $session->id,
                            'created_by' => $dosen->id,
                            'question' => $n === 1
                                ? 'Bagian mana dari Rekayasa Kebutuhan Perangkat Lunak yang paling ingin Anda dalami?'
                                : 'Bagaimana tingkat pemahaman Anda terhadap klasifikasi Kebutuhan Fungsional & Non-Fungsional (FURPS)?',
                            'options' => $n === 1
                                ? ['Teknik Elisitasi & Wawancara Klien', 'Pemodelan Problem Tree & BPMN', 'Penyusunan Spesifikasi SRS IEEE 830', 'Prototyping & Uji Kegunaan']
                                : ['Sangat Paham — Siap Praktik', 'Cukup Paham — Butuh 1 Contoh Lagi', 'Masih Bingung di Bagian Non-Fungsional'],
                            'is_active' => true,
                        ]);

                        \App\Models\SessionPollVote::query()->create([
                            'session_poll_id' => $poll->id,
                            'user_id' => $mhs2->id,
                            'option_index' => 0,
                        ]);
                        \App\Models\SessionPollVote::query()->create([
                            'session_poll_id' => $poll->id,
                            'user_id' => $mhs3->id,
                            'option_index' => 1,
                        ]);
                    }
                }

                if ($n <= 4 && $cls->id === $clsRpl->id) {
                    SessionProgress::query()->create([
                        'course_session_id' => $session->id,
                        'student_id' => $mhs1->id,
                        'completed_at' => $now->copy()->subDays(10 - $n),
                    ]);
                }
            }
        }

        // 7. Assignments + Submissions
        $rplS4 = CourseSession::query()->where('class_id', $clsRpl->id)->where('session_number', 4)->first();
        $rplS6 = CourseSession::query()->where('class_id', $clsRpl->id)->where('session_number', 6)->first();
        $webS5 = CourseSession::query()->where('class_id', $clsWeb->id)->where('session_number', 5)->first();

        $asg1 = Assignment::query()->create([
            'class_id' => $clsRpl->id,
            'course_session_id' => $rplS4?->id,
            'title' => 'Analisis Problem Tree & Stakeholder LMS',
            'description' => 'Susun diagram Problem Tree dari akar masalah fragmentasi 4,23 kanal hingga dampak skor SUS, lalu jelaskan hubungan sebab-akibatnya dalam berkas PDF.',
            'due_at' => $now->copy()->subDays(2),
            'max_score' => 100,
            'rubric' => [
                ['criteria' => 'Ketepatan Akar Masalah (Problem Tree)', 'weight' => 40, 'max_points' => 100],
                ['criteria' => 'Kelengkapan Pemetaan 6 Aktor', 'weight' => 35, 'max_points' => 100],
                ['criteria' => 'Kualitas Penulisan & Kerapihan', 'weight' => 25, 'max_points' => 100],
            ],
            'allow_reupload' => true,
        ]);

        $asg2 = Assignment::query()->create([
            'class_id' => $clsRpl->id,
            'course_session_id' => $rplS6?->id,
            'title' => 'Spesifikasi Prioritas 36 Must-Have MoSCoW',
            'description' => 'Kelompokkan kebutuhan fungsional LMS menjadi Must-Have, Should-Have, dan Could-Have beserta alasan pemangkasan fitur di luar cakupan.',
            'due_at' => $now->copy()->addDays(3)->setTime(23, 59),
            'max_score' => 100,
            'rubric' => [
                ['criteria' => 'Konsistensi Matriks MoSCoW', 'weight' => 50, 'max_points' => 100],
                ['criteria' => 'Keterukuran Kriteria Penerimaan', 'weight' => 50, 'max_points' => 100],
            ],
            'allow_reupload' => true,
        ]);

        $asg3 = Assignment::query()->create([
            'class_id' => $clsWeb->id,
            'course_session_id' => $webS5?->id,
            'title' => 'Implementasi Protokol SSO OIDC PKCE & Signed URL',
            'description' => 'Unggah laporan pengujian alur Authorization Code + PKCE dan Signed URL berbatas waktu 5 menit pada repository aplikasi web.',
            'due_at' => $now->copy()->addDays(5)->setTime(23, 59),
            'max_score' => 100,
            'rubric' => [
                ['criteria' => 'Kebenaran Alur PKCE & Validasi State', 'weight' => 50, 'max_points' => 100],
                ['criteria' => 'Keamanan Signed URL & Expiry Test', 'weight' => 50, 'max_points' => 100],
            ],
            'allow_reupload' => true,
        ]);

        Submission::query()->create([
            'assignment_id' => $asg1->id,
            'student_id' => $mhs1->id,
            'text_answer' => 'Problem Tree sudah disusun memetakan akar masalah autentikasi terpisah dan fragmentasi 4,23 kanal tanpa menggunakan 5W atau Fishbone.',
            'file_name' => 'ProblemTree_2301010011_Dede.pdf',
            'file_size_kb' => 1420,
            'attempt_count' => 2,
            'submitted_at' => $now->copy()->subDays(3),
            'status' => 'dinilai',
            'rubric_scores' => [92, 90, 88],
            'score' => 90.30,
            'feedback' => 'Sangat baik! Pemetaan akar masalah dan dampak langsung pada SUS sudah sinkron.',
            'graded_by' => $dosen->id,
            'graded_at' => $now->copy()->subDay(),
        ]);

        // Pending grading submissions for Dosen queue!
        Submission::query()->create([
            'assignment_id' => $asg1->id,
            'student_id' => $mhs2->id,
            'text_answer' => 'Terlampir pemetaan Problem Tree beserta profil akses 6 peran LMS Poltekmi.',
            'file_name' => 'ProblemTree_2301010012_Rizza.pdf',
            'file_size_kb' => 1280,
            'attempt_count' => 1,
            'submitted_at' => $now->copy()->subDays(2)->subHours(3),
            'status' => 'tepat_waktu',
        ]);

        Submission::query()->create([
            'assignment_id' => $asg2->id,
            'student_id' => $mhs1->id,
            'text_answer' => 'Draf awal matriks MoSCoW fokus pada 36 kebutuhan inti Must-Have. Siap diperbarui sebelum tenggat.',
            'file_name' => 'MoSCoW_Draft_2301010011.pdf',
            'file_size_kb' => 960,
            'attempt_count' => 1,
            'submitted_at' => $now->copy()->subHours(5),
            'status' => 'tepat_waktu',
        ]);

        // 8. Quizzes + Questions
        $quizRpl = Quiz::query()->create([
            'class_id' => $clsRpl->id,
            'course_session_id' => $rplS6?->id,
            'title' => 'Kuis Formatif 1: Fondasi SRS, SSO OIDC & UU PDP 2022',
            'instructions' => 'Jawab seluruh soal secara jujur. Jawaban tersimpan otomatis setiap 5 detik ke server. Soal Pilihan Ganda dan Benar/Salah dinilai instan setelah pengumpulan.',
            'duration_minutes' => 25,
            'opens_at' => $now->copy()->subDays(1),
            'closes_at' => $now->copy()->addDays(4),
            'is_published' => true,
        ]);

        QuizQuestion::query()->create([
            'quiz_id' => $quizRpl->id,
            'order_number' => 1,
            'type' => 'pg',
            'prompt' => 'Metode analisis akar masalah tunggal yang ditetapkan dalam dokumen SRS LMS Politeknik Mardira Indonesia adalah...',
            'options' => [
                'Problem Tree (Pohon Masalah)',
                'Fishbone Ishikawa & 5-Whys gabungan',
                'Analisis SWOT eksternal saja',
                'Six Sigma DMAIC penuh',
            ],
            'correct_answer' => 'Problem Tree (Pohon Masalah)',
            'points' => 25,
        ]);

        QuizQuestion::query()->create([
            'quiz_id' => $quizRpl->id,
            'order_number' => 2,
            'type' => 'pg',
            'prompt' => 'Mengapa protokol SSO OIDC pada LMS Poltekmi dilengkapi mekanisme PKCE (Proof Key for Code Exchange)?',
            'options' => [
                'Mencegah serangan intersepsi Authorization Code menggunakan code_verifier dan code_challenge S256',
                'Menghilangkan kebutuhan HTTPS di sisi server',
                'Menggantikan peran basis data relasional PostgreSQL',
                'Mengubah format file ekspor XLSX menjadi gambar',
            ],
            'correct_answer' => 'Mencegah serangan intersepsi Authorization Code menggunakan code_verifier dan code_challenge S256',
            'points' => 25,
        ]);

        QuizQuestion::query()->create([
            'quiz_id' => $quizRpl->id,
            'order_number' => 3,
            'type' => 'bs',
            'prompt' => 'Signed URL untuk pengunduhan materi di Object Storage berlaku permanen tanpa batas waktu agar mahasiswa mudah berbagi tautan.',
            'options' => ['Benar', 'Salah'],
            'correct_answer' => 'Salah',
            'points' => 25,
        ]);

        QuizQuestion::query()->create([
            'quiz_id' => $quizRpl->id,
            'order_number' => 4,
            'type' => 'esai',
            'prompt' => 'Jelaskan secara ringkas tujuan persetujuan privasi login pertama (UU No. 27 Tahun 2022) serta hak subjek data yang harus disediakan oleh LMS.',
            'options' => null,
            'correct_answer' => null,
            'points' => 25,
        ]);

        $quizWeb = Quiz::query()->create([
            'class_id' => $clsWeb->id,
            'course_session_id' => $webS5?->id,
            'title' => 'Kuis Praktikum 1: Arsitektur Modular Monolith & Caching',
            'instructions' => 'Kuis singkat 15 menit mengenai arsitektur Laravel 13, React 19, dan manajemen bobot RPS 100%.',
            'duration_minutes' => 15,
            'opens_at' => $now->copy()->subDays(2),
            'closes_at' => $now->copy()->addDays(6),
            'is_published' => true,
        ]);

        QuizQuestion::query()->create([
            'quiz_id' => $quizWeb->id,
            'order_number' => 1,
            'type' => 'pg',
            'prompt' => 'Berapa total kumulatif bobot kategori penilaian RPS yang diizinkan oleh sistem sebelum dapat diajukan ke Kaprodi?',
            'options' => ['Tepat 100%', 'Minimal 80%', 'Maksimal 120%', 'Bebas sesuai kelas'],
            'correct_answer' => 'Tepat 100%',
            'points' => 50,
        ]);

        QuizQuestion::query()->create([
            'quiz_id' => $quizWeb->id,
            'order_number' => 2,
            'type' => 'bs',
            'prompt' => 'Data historis kelas atau mata kuliah pada LMS yang sudah memiliki nilai tidak boleh dihapus fisik (DELETE) melainkan di-nonaktifkan (soft-disable).',
            'options' => ['Benar', 'Salah'],
            'correct_answer' => 'Benar',
            'points' => 50,
        ]);

        // Sample quiz attempt for mhs2 waiting essay correction so Dosen sees essay grading queue!
        QuizAttempt::query()->create([
            'quiz_id' => $quizRpl->id,
            'student_id' => $mhs2->id,
            'started_at' => $now->copy()->subHours(4),
            'expires_at' => $now->copy()->subHours(4)->addMinutes(25),
            'submitted_at' => $now->copy()->subHours(3)->subMinutes(40),
            'last_autosaved_at' => $now->copy()->subHours(3)->subMinutes(40),
            'answers' => [
                '1' => 'Problem Tree (Pohon Masalah)',
                '2' => 'Mencegah serangan intersepsi Authorization Code menggunakan code_verifier dan code_challenge S256',
                '3' => 'Salah',
                '4' => 'Agar mahasiswa mengetahui tujuan pemrosesan data akademik serta memiliki hak akses salinan data dan penghapusan/anonimisasi sesuai UU PDP 2022.',
            ],
            'auto_score' => 75.00,
            'manual_score' => 0,
            'total_score' => 75.00,
            'status' => 'perlu_koreksi_esai',
        ]);

        // 9. Attendance Sessions
        $rplS5 = CourseSession::query()->where('class_id', $clsRpl->id)->where('session_number', 5)->first();
        $attPast = AttendanceSession::query()->create([
            'class_id' => $clsRpl->id,
            'course_session_id' => $rplS4->id,
            'token_code' => 'RPL-04',
            'opened_at' => $now->copy()->subDays(7),
            'closes_at' => $now->copy()->subDays(7)->addHours(2),
            'is_open' => false,
        ]);

        AttendanceRecord::query()->create([
            'attendance_session_id' => $attPast->id,
            'student_id' => $mhs1->id,
            'status' => 'hadir',
            'checked_in_at' => $now->copy()->subDays(7)->addMinutes(4),
        ]);
        AttendanceRecord::query()->create([
            'attendance_session_id' => $attPast->id,
            'student_id' => $mhs2->id,
            'status' => 'hadir',
            'checked_in_at' => $now->copy()->subDays(7)->addMinutes(7),
        ]);
        AttendanceRecord::query()->create([
            'attendance_session_id' => $attPast->id,
            'student_id' => $mhs3->id,
            'status' => 'alpa',
            'checked_in_at' => null,
            'note' => 'Tanpa keterangan pada sesi praktikum',
        ]);

        // Open live attendance session right now so students can check in!
        AttendanceSession::query()->create([
            'class_id' => $clsRpl->id,
            'course_session_id' => $rplS5->id,
            'token_code' => 'PMD-2026',
            'opened_at' => $now->copy()->subMinutes(15),
            'closes_at' => $now->copy()->addHours(4),
            'is_open' => true,
        ]);

        // 10. Grades seed & recalculate
        foreach ([$clsRpl, $clsWeb, $clsDb, $clsSec] as $cls) {
            foreach ([$mhs1, $mhs2, $mhs3] as $idx => $student) {
                Grade::query()->create([
                    'class_id' => $cls->id,
                    'student_id' => $student->id,
                    'presensi_score' => $idx === 2 ? 60 : 100,
                    'tugas_score' => $idx === 0 ? 90 : ($idx === 1 ? 86 : 68),
                    'kuis_score' => $idx === 0 ? 88 : ($idx === 1 ? 82 : 62),
                    'uts_score' => $idx === 0 ? 87 : ($idx === 1 ? 84 : 64),
                    'uas_score' => $idx === 0 ? 89 : ($idx === 1 ? 85 : 66),
                    'is_published' => $cls->id === $clsWeb->id,
                    'published_at' => $cls->id === $clsWeb->id ? $now->copy()->subDays(1) : null,
                ]);
            }
            GradeCalculator::recalculateClass($cls);
        }

        // 11. Announcements, Forum Threads, Notifications, Advising Notes, Audit Logs
        Announcement::query()->create([
            'class_id' => null,
            'author_id' => $adminAkademik->id,
            'title' => 'Migrasi Penuh LMS Terintegrasi SSO OIDC Poltekmi',
            'body' => 'Seluruh aktivitas materi 16 sesi, pengumpulan tugas, kuis daring, presensi, dan rekap buku nilai semester 2025/2026 Genap kini terpusat di satu portal LMS dengan login SSO OIDC.',
            'is_pinned' => true,
        ]);

        Announcement::query()->create([
            'class_id' => $clsRpl->id,
            'author_id' => $dosen->id,
            'title' => 'Pengingat: Validasi Matriks 36 Must-Have & Presensi Sesi 5',
            'body' => 'Silakan lakukan presensi mandiri dengan kode sesi PMD-2026 sebelum pukul 17.00 WIB dan unggah draf spesifikasi MoSCoW pada modul Tugas.',
            'is_pinned' => true,
        ]);

        $thread = ForumThread::query()->create([
            'class_id' => $clsRpl->id,
            'author_id' => $mhs1->id,
            'title' => 'Diskusi: Perbedaan Problem Tree vs Fishbone pada Bab 2 SRS',
            'body' => 'Pak Budi, apakah pada pengumpulan tugas Problem Tree boleh hanya melampirkan satu pohon masalah inti yang fokus pada fragmentasi kanal dan skor SUS?',
            'is_pinned' => false,
        ]);

        ForumReply::query()->create([
            'forum_thread_id' => $thread->id,
            'author_id' => $dosen->id,
            'body' => 'Betul sekali Dede. Sesuai keputusan revisi SRS, gunakan metode tunggal Problem Tree yang runtut dari akar penyebab menuju dampak terukur tanpa mencampur Fishbone atau 5-Whys.',
        ]);

        UserNotification::query()->create([
            'user_id' => $mhs1->id,
            'title' => 'Nilai Tugas 1 Dipublikasikan',
            'body' => 'Tugas "Analisis Problem Tree & Stakeholder LMS" memperoleh skor 90,30 dari Budi Santoso, M.Kom.',
            'category' => 'grade',
            'action_url' => "/classes/{$clsRpl->id}/assignments/{$asg1->id}",
        ]);

        UserNotification::query()->create([
            'user_id' => $mhs1->id,
            'title' => 'Presensi Sesi 5 Dibuka',
            'body' => 'Kode presensi PMD-2026 aktif untuk kelas Rekayasa Kebutuhan Perangkat Lunak.',
            'category' => 'deadline',
            'action_url' => "/classes/{$clsRpl->id}",
        ]);

        UserNotification::query()->create([
            'user_id' => $kaprodi->id,
            'title' => '1 RPS Menunggu Validasi Kaprodi',
            'body' => 'Dosen Siti Rahmawati mengajukan RPS kelas TRPL403-A (Administrasi Basis Data Terapan).',
            'category' => 'rps',
            'action_url' => "/classes/{$clsDb->id}",
        ]);

        AdvisingNote::query()->create([
            'advisor_id' => $dosenPa->id,
            'student_id' => $mhs3->id,
            'topic' => 'Pemantauan Kehadiran & Ketuntasan Tugas Sesi 1-4',
            'note' => 'Kehadiran Fajar tercatat 60% dan nilai kuis awal 62. Perlu pendampingan sinkronisasi jadwal praktikum minggu depan.',
            'risk_level' => 'pantau',
        ]);

        AdvisingNote::query()->create([
            'advisor_id' => $dosenPa->id,
            'student_id' => $mhs1->id,
            'topic' => 'Evaluasi Performa Tengah Semester Awal',
            'note' => 'Progres belajar sangat konsisten (presensi 100%, nilai rata-rata di atas 88). Direkomendasikan menjadi asisten proyek praktikum.',
            'risk_level' => 'normal',
        ]);

        AuditLog::query()->create([
            'actor_id' => $adminSistem->id,
            'actor_identifier' => $adminSistem->identifier,
            'actor_role' => $adminSistem->role,
            'action' => 'SYSTEM_BOOTSTRAP',
            'target_type' => 'AcademicPeriod',
            'target_id' => (string) $period->id,
            'summary' => 'Inisialisasi periode aktif 2025/2026 Genap, 12 modul LMS, dan kebijakan privasi UU PDP 2022.',
            'ip_address' => '10.10.0.12',
            'metadata' => ['modules' => 12, 'sso_protocol' => 'OIDC Authorization Code + PKCE'],
            'created_at' => $now->copy()->subDays(14),
        ]);

        AuditLog::query()->create([
            'actor_id' => $kaprodi->id,
            'actor_identifier' => $kaprodi->identifier,
            'actor_role' => $kaprodi->role,
            'action' => 'RPS_APPROVED',
            'target_type' => 'CourseClass',
            'target_id' => (string) $clsRpl->id,
            'summary' => 'Kaprodi menyetujui RPS kelas TRPL401-A (16 pertemuan, bobot total 100%).',
            'ip_address' => '10.10.2.45',
            'metadata' => ['class_code' => 'TRPL401-A', 'weights_sum' => 100],
            'created_at' => $now->copy()->subDays(8),
        ]);

        AuditLog::query()->create([
            'actor_id' => $adminAkademik->id,
            'actor_identifier' => $adminAkademik->identifier,
            'actor_role' => $adminAkademik->role,
            'action' => 'CSV_ENROLLMENT_IMPORT',
            'target_type' => 'Enrollment',
            'target_id' => 'batch-20252-01',
            'summary' => 'Impor CSV enrollment 14 baris berhasil ke periode 2025/2026 Genap tanpa galat.',
            'ip_address' => '10.10.1.18',
            'metadata' => ['imported' => 14, 'failed' => 0],
            'created_at' => $now->copy()->subDays(7),
        ]);

        // Seed Kalender Akademik Kampus (dikelola oleh Admin Akademik)
        $academicEvents = [
            [
                'title' => 'Perwalian & Evaluasi Tengah Semester',
                'category' => 'krs',
                'start_date' => '2026-10-12',
                'end_date' => '2026-10-16',
                'location' => 'Portal Perwalian PA & Ruang Jurusan',
                'description' => 'Konsultasi kemajuan studi mahasiswa bersama Dosen Pembimbing Akademik sebelum pekan UTS.',
                'is_holiday' => false,
            ],
            [
                'title' => 'Pekan Ujian Tengah Semester (UTS)',
                'category' => 'ujian',
                'start_date' => '2026-10-26',
                'end_date' => '2026-10-30',
                'location' => 'Lab Terpadu & LMS Poltekmi',
                'description' => 'Pelaksanaan evaluasi tengah semester teori dan praktikum vokasi.',
                'is_holiday' => false,
            ],
            [
                'title' => 'Dies Natalis Politeknik Mardira Indonesia (Libur Akademik)',
                'category' => 'libur',
                'start_date' => '2026-11-18',
                'end_date' => '2026-11-18',
                'location' => 'Kampus Utama Poltekmi',
                'description' => 'Kegiatan perkuliahan ditiadakan sementara dalam rangka peringatan Dies Natalis kampus.',
                'is_holiday' => true,
            ],
            [
                'title' => 'Pekan Ujian Akhir Semester (UAS) & Sidang Proyek',
                'category' => 'ujian',
                'start_date' => '2026-12-07',
                'end_date' => '2026-12-12',
                'location' => 'Gedung Kuliah & Lab Rekayasa',
                'description' => 'Penilaian akhir semester serta demonstrasi proyek mata kuliah wajib.',
                'is_holiday' => false,
            ],
            [
                'title' => 'Batas Akhir Pengisian & Publikasi Nilai Semester',
                'category' => 'administrasi',
                'start_date' => '2026-12-21',
                'end_date' => '2026-12-23',
                'location' => 'Buku Nilai LMS Poltekmi',
                'description' => 'Dosen pengampu wajib memfinalisasi dan menerbitkan nilai akhir mahasiswa.',
                'is_holiday' => false,
            ],
        ];

        foreach ($academicEvents as $ev) {
            AcademicEvent::query()->create(array_merge($ev, [
                'academic_period_id' => $period->id,
                'created_by' => $adminAkademik->id,
                'is_published' => true,
            ]));
        }

        DataRetentionPolicy::ensureDefaults();

        RbacService::syncCatalogAndPresets();
    }
}
