<?php

namespace Database\Seeders;

use App\Models\AcademicEvent;
use App\Models\AcademicEventCategory;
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
use App\Models\SessionPoll;
use App\Models\SessionPollVote;
use App\Models\SessionProgress;
use App\Models\Submission;
use App\Models\User;
use App\Models\UserNotification;
use App\Services\GradeCalculator;
use App\Services\RbacService;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        DB::transaction(function (): void {
            $this->seedAll();
        });
    }

    private function seedAll(): void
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

        $kaprodiTrm = User::query()->create([
            'sso_sub' => 'oidc-kaprodi-0408058104',
            'identifier' => '0408058104',
            'name' => 'Dr. Maya Kartika, M.Ds.',
            'email' => 'maya.kartika@poltekmi.ac.id',
            'role' => 'kaprodi',
            'prodi' => 'D4 Teknologi Rekayasa Multimedia',
            'privacy_accepted_at' => $now->copy()->subDays(14),
            'password' => $password,
        ]);

        $kaprodiBd = User::query()->create([
            'sso_sub' => 'oidc-kaprodi-0419118405',
            'identifier' => '0419118405',
            'name' => 'Reza Mahendra, S.E., M.M.',
            'email' => 'reza.mahendra@poltekmi.ac.id',
            'role' => 'kaprodi',
            'prodi' => 'D4 Bisnis Digital',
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

        $dosenPaTrm = User::query()->create([
            'sso_sub' => 'oidc-pa-0422078606',
            'identifier' => '0422078606',
            'name' => 'Dr. Arif Hidayat, M.Kom.',
            'email' => 'arif.hidayat@poltekmi.ac.id',
            'role' => 'dosen_pa',
            'prodi' => 'D4 Teknologi Rekayasa Multimedia',
            'privacy_accepted_at' => $now->copy()->subDays(11),
            'password' => $password,
        ]);

        $dosenPaBd = User::query()->create([
            'sso_sub' => 'oidc-pa-0427048807',
            'identifier' => '0427048807',
            'name' => 'Lestari Dewi, S.M., M.B.A.',
            'email' => 'lestari.dewi@poltekmi.ac.id',
            'role' => 'dosen_pa',
            'prodi' => 'D4 Bisnis Digital',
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

        // Mahasiswa Inti (Angkatan 2023 & 2024 TRPL)
        $mhs1 = User::query()->create([
            'sso_sub' => 'oidc-mhs-2301010011',
            'identifier' => '2301010011',
            'name' => 'Dede Kurniawan',
            'email' => '2301010011@poltekmi.ac.id',
            'role' => 'mahasiswa',
            'prodi' => 'D4 Teknologi Rekayasa Perangkat Lunak',
            'semester' => 6,
            'cohort_year' => 2023,
            'gender' => 'L',
            'phone' => '081223010011',
            'city' => 'Bandung',
            'district' => 'Sukasari',
            'village' => 'Sukarasa',
            'address' => 'Jl. Sukajadi No. 114, Sukarasa, Sukasari, Bandung',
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
            'semester' => 6,
            'cohort_year' => 2023,
            'gender' => 'P',
            'phone' => '081223010012',
            'city' => 'Cimahi',
            'district' => 'Cimahi Tengah',
            'village' => 'Karangmekar',
            'address' => 'Jl. Amir Machmud No. 48, Karangmekar, Cimahi Tengah, Cimahi',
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
            'semester' => 6,
            'cohort_year' => 2023,
            'gender' => 'L',
            'phone' => '081223010013',
            'city' => 'Bekasi',
            'district' => 'Bekasi Selatan',
            'village' => 'Kayuringin Jaya',
            'address' => 'Jl. Ahmad Yani No. 27, Kayuringin Jaya, Bekasi Selatan, Bekasi',
            'advisor_id' => $dosenPa->id,
            'privacy_accepted_at' => $now->copy()->subDays(8),
            'password' => $password,
        ]);

        // Fresh student provisioned by Admin (must change initial password -> UU PDP consent before dashboard)
        $mhsBaru = User::query()->create([
            'sso_sub' => 'oidc-mhs-2401010099',
            'identifier' => '2401010099',
            'name' => 'Nadia Putri (Login Pertama)',
            'email' => '2401010099@poltekmi.ac.id',
            'role' => 'mahasiswa',
            'prodi' => 'D4 Teknologi Rekayasa Perangkat Lunak',
            'semester' => 4,
            'cohort_year' => 2024,
            'gender' => 'P',
            'phone' => '081224010099',
            'city' => 'Bandung',
            'district' => 'Coblong',
            'village' => 'Cipaganti',
            'address' => 'Jl. Cihampelas No. 89, Cipaganti, Coblong, Bandung',
            'advisor_id' => $dosenPa->id,
            'must_change_password' => true,
            'initial_password_expires_at' => $now->copy()->addDays(14),
            'privacy_accepted_at' => null,
            'password' => Hash::make('2401010099'),
        ]);

        // Simulasi Mahasiswa Lintas 4 Angkatan (2023-2026) x 3 Program Studi (TRPL, TRM, BD)
        $cohortBlueprints = [
            // TRPL (Angkatan 2024, 2025, 2026 (melengkapi 2023 yang sudah ada))
            ['2401010014', 'Bagas Pratama', 'D4 Teknologi Rekayasa Perangkat Lunak', 4, $dosenPa->id, 'trpl', 2024, 'L', 'Jakarta Selatan', 'Mampang Prapatan', 'Bangka', 'Jl. Kemang Raya No. 15, Bangka, Mampang Prapatan, Jakarta Selatan', '081224010014'],
            ['2401010015', 'Intan Permata Sari', 'D4 Teknologi Rekayasa Perangkat Lunak', 4, $dosenPa->id, 'trpl', 2024, 'P', 'Sleman', 'Depok', 'Caturtunggal', 'Jl. Kaliurang KM 6, Caturtunggal, Depok, Sleman', '081224010015'],
            ['2501010016', 'Raka Ramadhan', 'D4 Teknologi Rekayasa Perangkat Lunak', 2, $dosenPa->id, 'trpl', 2025, 'L', 'Bandung', 'Lengkong', 'Turangga', 'Jl. Buah Batu No. 212, Turangga, Lengkong, Bandung', '081225010016'],
            ['2501010017', 'Salsabila Azzahra', 'D4 Teknologi Rekayasa Perangkat Lunak', 2, $dosenPa->id, 'trpl', 2025, 'P', 'Bogor', 'Bogor Tengah', 'Babakan', 'Jl. Pajajaran No. 54, Babakan, Bogor Tengah, Bogor', '081225010017'],
            ['2601010018', 'Gibran Alfarizi', 'D4 Teknologi Rekayasa Perangkat Lunak', 1, $dosenPa->id, 'trpl', 2026, 'L', 'Depok', 'Beji', 'Pondok Cina', 'Jl. Margonda Raya No. 180, Pondok Cina, Beji, Depok', '081226010018'],
            ['2601010019', 'Nayla Khairunnisa', 'D4 Teknologi Rekayasa Perangkat Lunak', 1, $dosenPa->id, 'trpl', 2026, 'P', 'Tangerang', 'Tangerang', 'Sukarasa', 'Jl. Jenderal Sudirman No. 33, Sukarasa, Tangerang', '081226010019'],

            // Teknologi Rekayasa Multimedia (Angkatan 2023 - 2026)
            ['2302010001', 'Kevin Wijaya', 'D4 Teknologi Rekayasa Multimedia', 6, $dosenPaTrm->id, 'trm', 2023, 'L', 'Surabaya', 'Dukuh Pakis', 'Dukuh Kupang', 'Jl. Darmo Permai No. 72, Dukuh Kupang, Dukuh Pakis, Surabaya', '081323020001'],
            ['2302010002', 'Tiara Anindita', 'D4 Teknologi Rekayasa Multimedia', 6, $dosenPaTrm->id, 'trm', 2023, 'P', 'Bandung', 'Cimenyan', 'Ciburial', 'Jl. Dago Pakar Barat No. 19, Ciburial, Cimenyan, Bandung', '081323020002'],
            ['2402010003', 'Dimas Prasetyo', 'D4 Teknologi Rekayasa Multimedia', 4, $dosenPaTrm->id, 'trm', 2024, 'L', 'Semarang', 'Semarang Tengah', 'Pandansari', 'Jl. Pandanaran No. 91, Pandansari, Semarang Tengah, Semarang', '081324020003'],
            ['2402010004', 'Aulia Rahma', 'D4 Teknologi Rekayasa Multimedia', 4, $dosenPaTrm->id, 'trm', 2024, 'P', 'Cimahi', 'Cimahi Utara', 'Cibabat', 'Jl. Cihanjuang No. 105, Cibabat, Cimahi Utara, Cimahi', '081324020004'],
            ['2502010005', 'Zaki Kurnia', 'D4 Teknologi Rekayasa Multimedia', 2, $dosenPaTrm->id, 'trm', 2025, 'L', 'Malang', 'Lowokwaru', 'Mojolangu', 'Jl. Soekarno-Hatta No. 44, Mojolangu, Lowokwaru, Malang', '081325020005'],
            ['2502010006', 'Citra Lestari', 'D4 Teknologi Rekayasa Multimedia', 2, $dosenPaTrm->id, 'trm', 2025, 'P', 'Bandung', 'Cidadap', 'Hegarmanah', 'Jl. Setiabudi No. 166, Hegarmanah, Cidadap, Bandung', '081325020006'],
            ['2602010007', 'Farhan Maulana', 'D4 Teknologi Rekayasa Multimedia', 1, $dosenPaTrm->id, 'trm', 2026, 'L', 'Bekasi', 'Bekasi Barat', 'Kranji', 'Jl. Kalimalang No. 63, Kranji, Bekasi Barat, Bekasi', '081326020007'],
            ['2602010008', 'Keisha Putri', 'D4 Teknologi Rekayasa Multimedia', 1, $dosenPaTrm->id, 'trm', 2026, 'P', 'Jakarta Selatan', 'Kebayoran Baru', 'Kramat Pela', 'Jl. Gandaria I No. 28, Kramat Pela, Kebayoran Baru, Jakarta Selatan', '081326020008'],

            // Bisnis Digital (Angkatan 2023 - 2026)
            ['2303010001', 'Andika Saputra', 'D4 Bisnis Digital', 6, $dosenPaBd->id, 'bd', 2023, 'L', 'Bandung', 'Antapani', 'Antapani Tengah', 'Jl. Antapani Lama No. 77, Antapani Tengah, Antapani, Bandung', '081523030001'],
            ['2303010002', 'Melati Puspita', 'D4 Bisnis Digital', 6, $dosenPaBd->id, 'bd', 2023, 'P', 'Surabaya', 'Gubeng', 'Airlangga', 'Jl. Raya Gubeng No. 41, Airlangga, Gubeng, Surabaya', '081523030002'],
            ['2403010003', 'Hafiz Hidayat', 'D4 Bisnis Digital', 4, $dosenPaBd->id, 'bd', 2024, 'L', 'Sleman', 'Depok', 'Condongcatur', 'Jl. Gejayan No. 122, Condongcatur, Depok, Sleman', '081524030003'],
            ['2403010004', 'Putri Maharani', 'D4 Bisnis Digital', 4, $dosenPaBd->id, 'bd', 2024, 'P', 'Bogor', 'Bogor Timur', 'Baranangsiang', 'Jl. Siliwangi No. 38, Baranangsiang, Bogor Timur, Bogor', '081524030004'],
            ['2503010005', 'Ilham Nugraha', 'D4 Bisnis Digital', 2, $dosenPaBd->id, 'bd', 2025, 'L', 'Bandung', 'Cicendo', 'Pasir Kaliki', 'Jl. Pasir Kaliki No. 95, Pasir Kaliki, Cicendo, Bandung', '081525030005'],
            ['2503010006', 'Shafira Dewi', 'D4 Bisnis Digital', 2, $dosenPaBd->id, 'bd', 2025, 'P', 'Semarang', 'Semarang Tengah', 'Sekayu', 'Jl. Pemuda No. 142, Sekayu, Semarang Tengah, Semarang', '081525030006'],
            ['2603010007', 'Raflyansyah Putra', 'D4 Bisnis Digital', 1, $dosenPaBd->id, 'bd', 2026, 'L', 'Depok', 'Pancoran Mas', 'Depok Jaya', 'Jl. Nusantara Raya No. 67, Depok Jaya, Pancoran Mas, Depok', '081526030007'],
            ['2603010008', 'Alika Salsabila', 'D4 Bisnis Digital', 1, $dosenPaBd->id, 'bd', 2026, 'P', 'Bandung', 'Lengkong', 'Turangga', 'Jl. Turangga No. 51, Turangga, Lengkong, Bandung', '081526030008'],
        ];

        $cohortStudents = [];
        foreach ($cohortBlueprints as $idx => [$nim, $fullName, $prodiName, $sem, $advisorId, $prodiKey, $cohortYear, $gender, $city, $district, $village, $address, $phone]) {
            $cohortStudents[] = [
                'user' => User::query()->create([
                    'sso_sub' => "oidc-mhs-{$nim}",
                    'identifier' => $nim,
                    'name' => $fullName,
                    'email' => "{$nim}@poltekmi.ac.id",
                    'role' => 'mahasiswa',
                    'prodi' => $prodiName,
                    'semester' => $sem,
                    'cohort_year' => $cohortYear,
                    'gender' => $gender,
                    'phone' => $phone,
                    'city' => $city,
                    'district' => $district,
                    'village' => $village,
                    'address' => $address,
                    'advisor_id' => $advisorId,
                    'privacy_accepted_at' => $now->copy()->subDays(3 + ($idx % 7)),
                    'password' => $password,
                ]),
                'prodi_key' => $prodiKey,
                'cohort' => $cohortYear,
            ];
        }

        // 3. Periods (2023 - 2026) & 3 Programs
        foreach ([
            ['code' => '20231', 'name' => '2023/2024 Ganjil', 'start_date' => '2023-09-04', 'end_date' => '2024-01-26', 'is_active' => false],
            ['code' => '20232', 'name' => '2023/2024 Genap', 'start_date' => '2024-02-12', 'end_date' => '2024-07-05', 'is_active' => false],
            ['code' => '20241', 'name' => '2024/2025 Ganjil', 'start_date' => '2024-09-02', 'end_date' => '2025-01-24', 'is_active' => false],
            ['code' => '20242', 'name' => '2024/2025 Genap', 'start_date' => '2025-02-17', 'end_date' => '2025-07-11', 'is_active' => false],
            ['code' => '20251', 'name' => '2025/2026 Ganjil', 'start_date' => '2025-09-01', 'end_date' => '2026-01-24', 'is_active' => false],
        ] as $pData) {
            AcademicPeriod::query()->create($pData);
        }

        $period = AcademicPeriod::query()->create([
            'code' => '20252',
            'name' => '2025/2026 Genap',
            'start_date' => '2026-02-16',
            'end_date' => '2026-07-10',
            'is_active' => true,
        ]);

        AcademicPeriod::query()->create([
            'code' => '20261',
            'name' => '2026/2027 Ganjil (Persiapan)',
            'start_date' => '2026-09-07',
            'end_date' => '2027-01-22',
            'is_active' => false,
        ]);

        $trpl = Program::query()->create([
            'code' => 'TRPL',
            'name' => 'Teknologi Rekayasa Perangkat Lunak',
            'degree' => 'D4',
            'kaprodi_id' => $kaprodi->id,
        ]);

        $trm = Program::query()->create([
            'code' => 'TRM',
            'name' => 'Teknologi Rekayasa Multimedia',
            'degree' => 'D4',
            'kaprodi_id' => $kaprodiTrm->id,
        ]);

        $bd = Program::query()->create([
            'code' => 'BD',
            'name' => 'Bisnis Digital',
            'degree' => 'D4',
            'kaprodi_id' => $kaprodiBd->id,
        ]);

        // 4. Courses & Classes (TRPL, TRM, BD across Semester 1, 2, 4, 6)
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

        $cQa = Course::query()->create([
            'program_id' => $trpl->id,
            'code' => 'TRPL404',
            'name' => 'Pengujian & Penjaminan Mutu Perangkat Lunak',
            'sks' => 3,
            'semester' => 4,
            'description' => 'Automated testing PHPUnit/Feature test, validasi black-box & boundary value, serta manajemen cacat mutu.',
        ]);

        $cTrpl1 = Course::query()->create([
            'program_id' => $trpl->id,
            'code' => 'TRPL101',
            'name' => 'Algoritma & Pemrograman Terstruktur',
            'sks' => 3,
            'semester' => 1,
            'description' => 'Logika algoritmik, struktur kontrol, fungsi modular, serta dasar pemecahan masalah rekayasa perangkat lunak.',
        ]);

        $cTrpl2 = Course::query()->create([
            'program_id' => $trpl->id,
            'code' => 'TRPL202',
            'name' => 'Struktur Data & Pemrograman Berorientasi Objek',
            'sks' => 4,
            'semester' => 2,
            'description' => 'Implementasi struktur data dinamis, abstraksi kelas, enkapsulasi, pewarisan, dan pola desain dasar.',
        ]);

        $cTrpl6 = Course::query()->create([
            'program_id' => $trpl->id,
            'code' => 'TRPL601',
            'name' => 'Arsitektur Cloud & DevOps Terapan',
            'sks' => 3,
            'semester' => 6,
            'description' => 'Kontainerisasi layanan, CI/CD otomatis, observabilitas sistem produksi, serta skalabilitas aplikasi enterprise.',
        ]);

        // Teknologi Rekayasa Multimedia (TRM)
        $cTrm1 = Course::query()->create([
            'program_id' => $trm->id,
            'code' => 'TRM101',
            'name' => 'Dasar Desain Grafis & Tipografi Digital',
            'sks' => 3,
            'semester' => 1,
            'description' => 'Prinsip komposisi visual, teori warna, grid editorial, dan perancangan aset vektor untuk media interaktif.',
        ]);

        $cTrm2 = Course::query()->create([
            'program_id' => $trm->id,
            'code' => 'TRM202',
            'name' => 'Animasi 2D & Motion Graphics',
            'sks' => 3,
            'semester' => 2,
            'description' => 'Teknik keyframing, prinsip 12 animasi, compositing digital, dan produksi motion graphics edukatif.',
        ]);

        $cTrm4 = Course::query()->create([
            'program_id' => $trm->id,
            'code' => 'TRM401',
            'name' => 'Pemodelan 3D & Aset Interaktif',
            'sks' => 4,
            'semester' => 4,
            'description' => 'Pemodelan poligonal, UV mapping, texturing PBR, rigging dasar, dan optimasi aset 3D real-time.',
        ]);

        $cTrm6 = Course::query()->create([
            'program_id' => $trm->id,
            'code' => 'TRM601',
            'name' => 'Produksi Virtual Reality & Game Terapan',
            'sks' => 3,
            'semester' => 6,
            'description' => 'Pengembangan simulasi interaktif berbasis XR, manajemen scene real-time, dan uji pengalaman pengguna imersif.',
        ]);

        // Bisnis Digital (BD)
        $cBd1 = Course::query()->create([
            'program_id' => $bd->id,
            'code' => 'BD101',
            'name' => 'Pengantar Ekonomi & Transformasi Bisnis Digital',
            'sks' => 3,
            'semester' => 1,
            'description' => 'Ekosistem ekonomi platform, model bisnis digital, transformasi rantai nilai, dan literasi data usaha.',
        ]);

        $cBd2 = Course::query()->create([
            'program_id' => $bd->id,
            'code' => 'BD202',
            'name' => 'Riset Pasar & Perilaku Konsumen Digital',
            'sks' => 3,
            'semester' => 2,
            'description' => 'Pemetaan customer journey omnichannel, analisis sentimen pasar, dan validasi nilai produk berbasis survei.',
        ]);

        $cBd4 = Course::query()->create([
            'program_id' => $bd->id,
            'code' => 'BD401',
            'name' => 'Strategi Pemasaran Digital & Analitik',
            'sks' => 3,
            'semester' => 4,
            'description' => 'Optimasi SEO/SEM, metrik konversi corong akuisisi, analitik kampanye kinerja, dan CRM terpadu.',
        ]);

        $cBd6 = Course::query()->create([
            'program_id' => $bd->id,
            'code' => 'BD601',
            'name' => 'E-Commerce Enterprise & Bisnis Platform',
            'sks' => 3,
            'semester' => 6,
            'description' => 'Tata kelola marketplace, logistik digital, integrasi pembayaran, serta kepatuhan privasi konsumen UU PDP.',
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

        $clsQa = CourseClass::query()->create([
            'academic_period_id' => $period->id,
            'course_id' => $cQa->id,
            'dosen_id' => $dosenPa->id,
            'code' => 'TRPL404-A',
            'section_name' => 'Kelas TRPL 4A',
            'schedule_day' => 'Kamis',
            'schedule_time' => '13:00 - 15:30',
            'room' => 'Lab Pengujian 1',
            'capacity' => 36,
        ]);

        $clsTrpl1 = CourseClass::query()->create([
            'academic_period_id' => $period->id,
            'course_id' => $cTrpl1->id,
            'dosen_id' => $dosen->id,
            'code' => 'TRPL101-A',
            'section_name' => 'Kelas TRPL 1A',
            'schedule_day' => 'Selasa',
            'schedule_time' => '08:00 - 10:30',
            'room' => 'Lab Pemrograman 1',
            'capacity' => 40,
        ]);

        $clsTrpl2 = CourseClass::query()->create([
            'academic_period_id' => $period->id,
            'course_id' => $cTrpl2->id,
            'dosen_id' => $dosen->id,
            'code' => 'TRPL202-A',
            'section_name' => 'Kelas TRPL 2A',
            'schedule_day' => 'Jumat',
            'schedule_time' => '08:00 - 11:20',
            'room' => 'Lab Komputer 2',
            'capacity' => 38,
        ]);

        $clsTrpl6 = CourseClass::query()->create([
            'academic_period_id' => $period->id,
            'course_id' => $cTrpl6->id,
            'dosen_id' => $dosen->id,
            'code' => 'TRPL601-A',
            'section_name' => 'Kelas TRPL 6A',
            'schedule_day' => 'Selasa',
            'schedule_time' => '13:00 - 15:30',
            'room' => 'Lab Cloud & Jaringan',
            'capacity' => 36,
        ]);

        $clsTrm1 = CourseClass::query()->create([
            'academic_period_id' => $period->id,
            'course_id' => $cTrm1->id,
            'dosen_id' => $dosenPaTrm->id,
            'code' => 'TRM101-A',
            'section_name' => 'Kelas TRM 1A',
            'schedule_day' => 'Senin',
            'schedule_time' => '10:30 - 13:00',
            'room' => 'Studio Desain 1',
            'capacity' => 36,
        ]);

        $clsTrm2 = CourseClass::query()->create([
            'academic_period_id' => $period->id,
            'course_id' => $cTrm2->id,
            'dosen_id' => $dosenPaTrm->id,
            'code' => 'TRM202-A',
            'section_name' => 'Kelas TRM 2A',
            'schedule_day' => 'Rabu',
            'schedule_time' => '08:00 - 10:30',
            'room' => 'Studio Animasi 2',
            'capacity' => 36,
        ]);

        $clsTrm4 = CourseClass::query()->create([
            'academic_period_id' => $period->id,
            'course_id' => $cTrm4->id,
            'dosen_id' => $kaprodiTrm->id,
            'code' => 'TRM401-A',
            'section_name' => 'Kelas TRM 4A',
            'schedule_day' => 'Kamis',
            'schedule_time' => '08:00 - 11:20',
            'room' => 'Lab 3D & Rendering',
            'capacity' => 32,
        ]);

        $clsTrm6 = CourseClass::query()->create([
            'academic_period_id' => $period->id,
            'course_id' => $cTrm6->id,
            'dosen_id' => $kaprodiTrm->id,
            'code' => 'TRM601-A',
            'section_name' => 'Kelas TRM 6A',
            'schedule_day' => 'Jumat',
            'schedule_time' => '13:30 - 16:00',
            'room' => 'Studio XR & Game',
            'capacity' => 30,
        ]);

        $clsBd1 = CourseClass::query()->create([
            'academic_period_id' => $period->id,
            'course_id' => $cBd1->id,
            'dosen_id' => $dosenPaBd->id,
            'code' => 'BD101-A',
            'section_name' => 'Kelas BD 1A',
            'schedule_day' => 'Senin',
            'schedule_time' => '13:00 - 15:30',
            'room' => 'Ruang Teori A-102',
            'capacity' => 40,
        ]);

        $clsBd2 = CourseClass::query()->create([
            'academic_period_id' => $period->id,
            'course_id' => $cBd2->id,
            'dosen_id' => $dosenPaBd->id,
            'code' => 'BD202-A',
            'section_name' => 'Kelas BD 2A',
            'schedule_day' => 'Selasa',
            'schedule_time' => '09:30 - 12:00',
            'room' => 'Ruang Riset Bisnis',
            'capacity' => 40,
        ]);

        $clsBd4 = CourseClass::query()->create([
            'academic_period_id' => $period->id,
            'course_id' => $cBd4->id,
            'dosen_id' => $kaprodiBd->id,
            'code' => 'BD401-A',
            'section_name' => 'Kelas BD 4A',
            'schedule_day' => 'Rabu',
            'schedule_time' => '09:30 - 12:00',
            'room' => 'Lab Digital Marketing',
            'capacity' => 38,
        ]);

        $clsBd6 = CourseClass::query()->create([
            'academic_period_id' => $period->id,
            'course_id' => $cBd6->id,
            'dosen_id' => $dosenPaBd->id,
            'code' => 'BD601-A',
            'section_name' => 'Kelas BD 6A',
            'schedule_day' => 'Kamis',
            'schedule_time' => '13:30 - 16:00',
            'room' => 'Ruang Inkubator Bisnis',
            'capacity' => 36,
        ]);

        $allClasses = [
            $clsRpl, $clsWeb, $clsDb, $clsQa, $clsTrpl1, $clsTrpl2, $clsTrpl6,
            $clsTrm1, $clsTrm2, $clsTrm4, $clsTrm6,
            $clsBd1, $clsBd2, $clsBd4, $clsBd6,
        ];

        // 5. Enrollments across all 4 cohorts & 3 programs
        foreach ([$clsRpl, $clsWeb, $clsDb, $clsQa, $clsTrpl6] as $cls) {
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
        // Enroll mhsBaru in 4 TRPL classes (leaving TRM401-A available for CSV Enrollment Import demo/test)
        foreach ([$clsRpl, $clsWeb, $clsDb, $clsQa] as $cls) {
            Enrollment::query()->create([
                'class_id' => $cls->id,
                'student_id' => $mhsBaru->id,
                'status' => 'aktif',
                'source' => 'csv_import',
                'enrolled_at' => $now->copy()->subDays(2),
            ]);
        }

        $enrollmentMatrix = [
            'trpl' => [
                2024 => [$clsRpl, $clsWeb, $clsDb, $clsQa],
                2025 => [$clsTrpl2, $clsTrpl1],
                2026 => [$clsTrpl1],
            ],
            'trm' => [
                2023 => [$clsTrm6, $clsTrm4],
                2024 => [$clsTrm4, $clsTrm2],
                2025 => [$clsTrm2],
                2026 => [$clsTrm1],
            ],
            'bd' => [
                2023 => [$clsBd6, $clsBd4],
                2024 => [$clsBd4, $clsBd2],
                2025 => [$clsBd2],
                2026 => [$clsBd1],
            ],
        ];

        foreach ($cohortStudents as $entry) {
            $targetClasses = $enrollmentMatrix[$entry['prodi_key']][$entry['cohort']] ?? [];
            foreach ($targetClasses as $cls) {
                Enrollment::query()->create([
                    'class_id' => $cls->id,
                    'student_id' => $entry['user']->id,
                    'status' => 'aktif',
                    'source' => 'csv_import',
                    'enrolled_at' => $now->copy()->subDays(10),
                ]);
            }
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
            $clsQa->id => 'disetujui',
            $clsTrpl1->id => 'disetujui',
            $clsTrpl2->id => 'disetujui',
            $clsTrpl6->id => 'disetujui',
            $clsTrm1->id => 'disetujui',
            $clsTrm2->id => 'disetujui',
            $clsTrm4->id => 'disetujui',
            $clsTrm6->id => 'draf',
            $clsBd1->id => 'disetujui',
            $clsBd2->id => 'disetujui',
            $clsBd4->id => 'diajukan',
            $clsBd6->id => 'disetujui',
        ];

        foreach ($allClasses as $cls) {
            $status = $rpsStatusMap[$cls->id] ?? 'disetujui';
            $reviewerId = match ($cls->course->program_id) {
                $trm->id => $kaprodiTrm->id,
                $bd->id => $kaprodiBd->id,
                default => $kaprodi->id,
            };
            Rps::query()->create([
                'class_id' => $cls->id,
                'overview' => "Rancangan Pembelajaran Semester (RPS) terstruktur 16 pertemuan berbasis capaian CPL-{$cls->course->program->code} Politeknik Mardira Indonesia.",
                'cpmk' => [
                    ['code' => 'CPMK-01', 'description' => 'Mampu menganalisis kebutuhan sistem dan memodelkan solusi secara terstruktur.'],
                    ['code' => 'CPMK-02', 'description' => 'Mampu mengimplementasikan standar mutu, keamanan identitas SSO, dan tata kelola data UU PDP.'],
                    ['code' => 'CPMK-03', 'description' => 'Mampu menyusun luaran terukur dengan dokumentasi teknis dan validasi antarmuka.'],
                ],
                'weights' => GradeCalculator::DEFAULT_WEIGHTS,
                'status' => $status,
                'reviewed_by' => $status === 'disetujui' ? $reviewerId : null,
                'reviewer_notes' => $status === 'disetujui' ? 'RPS lengkap 16 sesi dan bobot penilaian valid 100%. Disetujui untuk semester berjalan.' : null,
                'submitted_at' => in_array($status, ['disetujui', 'diajukan'], true) ? $now->copy()->subDays(10) : null,
                'approved_at' => $status === 'disetujui' ? $now->copy()->subDays(8) : null,
            ]);

            $topics = $sessionTopicsByClass[$cls->id] ?? array_map(fn ($i) => "Pertemuan {$i}: Pokok Bahasan {$cls->course->name}", range(1, 16));
            $isCoreShowcase = in_array($cls->id, [$clsRpl->id, $clsWeb->id, $clsDb->id, $clsQa->id], true);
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

                if (($isCoreShowcase && $n <= 6) || (! $isCoreShowcase && $n <= 2)) {
                    Material::query()->create([
                        'course_session_id' => $session->id,
                        'title' => "Modul Sesi {$n}: {$topics[$n - 1]}.pdf",
                        'type' => 'pdf',
                        'description' => "Bahan ajar resmi pertemuan {$n} kelas {$cls->code} untuk diunduh melalui Signed URL sementara.",
                        'file_name' => "modul-{$cls->code}-s{$n}.pdf",
                        'file_size_kb' => 840 + ($n * 120),
                        'preview_content' => "RINGKASAN MODUL PERTEMUAN {$n} - {$cls->course->name}\n\n1. Tujuan Instruksional:\nMahasiswa mampu memahami {$topics[$n - 1]} dan menerapkannya pada studi kasus industri vokasi.\n\n2. Pokok Pembahasan:\n- Konsep inti & arsitektur terstandar\n- Latihan studi kasus di laboratorium\n- Daftar periksa validasi luaran mingguan\n\nDokumen ini disajikan melalui Signed URL eksklusif berdurasi 5 menit (FR-KLS-08).",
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
                        $poll = SessionPoll::query()->create([
                            'course_session_id' => $session->id,
                            'created_by' => $dosen->id,
                            'question' => $n === 1
                                ? 'Bagian mana dari Rekayasa Kebutuhan Perangkat Lunak yang paling ingin Anda dalami?'
                                : 'Bagaimana tingkat pemahaman Anda terhadap klasifikasi Kebutuhan Fungsional & Non-Fungsional (FURPS)?',
                            'options' => $n === 1
                                ? ['Teknik Elisitasi & Wawancara Klien', 'Pemodelan Problem Tree & BPMN', 'Penyusunan Spesifikasi SRS IEEE 830', 'Prototyping & Uji Kegunaan']
                                : ['Sangat Paham, Siap Praktik', 'Cukup Paham - Butuh 1 Contoh Lagi', 'Masih Bingung di Bagian Non-Fungsional'],
                            'is_active' => true,
                        ]);

                        SessionPollVote::query()->create([
                            'session_poll_id' => $poll->id,
                            'user_id' => $mhs2->id,
                            'option_index' => 0,
                        ]);
                        SessionPollVote::query()->create([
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

        // 10. Grades seed & recalculate across all 3 programs & 4 cohorts
        foreach ([$clsRpl, $clsWeb, $clsDb, $clsQa] as $cls) {
            foreach ([$mhs1, $mhs2, $mhs3] as $idx => $student) {
                Grade::query()->updateOrCreate(
                    ['class_id' => $cls->id, 'student_id' => $student->id],
                    [
                        'presensi_score' => $idx === 2 ? 60 : 100,
                        'tugas_score' => $idx === 0 ? 90 : ($idx === 1 ? 86 : 68),
                        'kuis_score' => $idx === 0 ? 88 : ($idx === 1 ? 82 : 62),
                        'uts_score' => $idx === 0 ? 87 : ($idx === 1 ? 84 : 64),
                        'uas_score' => $idx === 0 ? 89 : ($idx === 1 ? 85 : 66),
                        'is_published' => $cls->id === $clsWeb->id,
                        'published_at' => $cls->id === $clsWeb->id ? $now->copy()->subDays(1) : null,
                    ]
                );
            }
        }

        // Seed published/draft grades across TRM, BD, and additional TRPL cohort classes
        foreach ($cohortStudents as $idx => $entry) {
            $targetClasses = $enrollmentMatrix[$entry['prodi_key']][$entry['cohort']] ?? [];
            foreach ($targetClasses as $cIdx => $cls) {
                $base = 76 + (($idx + $cIdx) % 4) * 5;
                Grade::query()->updateOrCreate(
                    ['class_id' => $cls->id, 'student_id' => $entry['user']->id],
                    [
                        'presensi_score' => $idx % 5 === 0 ? 72 : 95,
                        'tugas_score' => min(98, $base + 4),
                        'kuis_score' => min(96, $base + 1),
                        'uts_score' => $base,
                        'uas_score' => min(97, $base + 3),
                        'is_published' => $cIdx === 0 || $cls->id === $clsWeb->id,
                        'published_at' => ($cIdx === 0 || $cls->id === $clsWeb->id) ? $now->copy()->subDays(1) : null,
                    ]
                );
            }
        }

        foreach ($allClasses as $cls) {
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

        AdvisingNote::query()->create([
            'advisor_id' => $dosenPaTrm->id,
            'student_id' => $cohortStudents[6]['user']->id, // Kevin Wijaya - TRM 2023
            'topic' => 'Persiapan Proyek Akhir XR & Portofolio Aset 3D',
            'note' => 'Progres rendering aset 3D sangat baik. Siap diarahkan memilih topik Tugas Akhir produksi VR.',
            'risk_level' => 'normal',
        ]);

        AdvisingNote::query()->create([
            'advisor_id' => $dosenPaBd->id,
            'student_id' => $cohortStudents[14]['user']->id, // Andika Saputra - BD 2023
            'topic' => 'Evaluasi Studi Kasus E-Commerce & Kepatuhan Data',
            'note' => 'Analitik kampanye dan laporan riset pasar mencapai target capaian pembelajaran prodi Bisnis Digital.',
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
        AcademicEventCategory::ensureDefaults();

        RbacService::syncCatalogAndPresets();
    }
}
