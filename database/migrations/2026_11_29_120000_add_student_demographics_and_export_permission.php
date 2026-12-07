<?php

use App\Models\Permission;
use App\Models\Role;
use App\Models\User;
use App\Services\RbacService;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->unsignedSmallInteger('cohort_year')->nullable()->after('semester')->index();
            $table->string('gender', 2)->nullable()->after('cohort_year')->index();
            $table->string('phone', 32)->nullable()->after('gender');
            $table->string('city', 100)->nullable()->after('phone')->index();
            $table->text('address')->nullable()->after('city');
        });

        RbacService::syncCatalogAndPresets();

        foreach (['students.export', 'enrollment.import'] as $permName) {
            $perm = Permission::query()->where('name', $permName)->first();
            if ($perm) {
                foreach (['admin_akademik', 'admin_sistem'] as $slug) {
                    $role = Role::query()->where('slug', $slug)->first();
                    if ($role) {
                        $role->permissions()->syncWithoutDetaching([$perm->id]);
                    }
                }
            }
        }

        // Backfill data demografi mahasiswa yang sudah ada di basis data lokal
        $demographics = [
            '2301010011' => ['L', 'Bandung', 'Jl. Sukajadi No. 114, Sukasari, Bandung', '081223010011', 2023],
            '2301010012' => ['P', 'Cimahi', 'Jl. Amir Machmud No. 48, Cimahi Tengah, Cimahi', '081223010012', 2023],
            '2301010013' => ['L', 'Bekasi', 'Jl. Ahmad Yani No. 27, Bekasi Selatan, Bekasi', '081223010013', 2023],
            '2401010099' => ['P', 'Bandung', 'Jl. Cihampelas No. 89, Coblong, Bandung', '081224010099', 2024],
            '2401010014' => ['L', 'Jakarta Selatan', 'Jl. Kemang Raya No. 15, Mampang Prapatan, Jakarta Selatan', '081224010014', 2024],
            '2401010015' => ['P', 'Yogyakarta', 'Jl. Kaliurang KM 6, Depok, Sleman, Yogyakarta', '081224010015', 2024],
            '2501010016' => ['L', 'Bandung', 'Jl. Buah Batu No. 212, Lengkong, Bandung', '081225010016', 2025],
            '2501010017' => ['P', 'Bogor', 'Jl. Pajajaran No. 54, Bogor Tengah, Bogor', '081225010017', 2025],
            '2601010018' => ['L', 'Depok', 'Jl. Margonda Raya No. 180, Beji, Depok', '081226010018', 2026],
            '2601010019' => ['P', 'Tangerang', 'Jl. Jenderal Sudirman No. 33, Tangerang', '081226010019', 2026],
            '2302010001' => ['L', 'Surabaya', 'Jl. Darmo Permai No. 72, Dukuh Pakis, Surabaya', '081323020001', 2023],
            '2302010002' => ['P', 'Bandung', 'Jl. Dago Pakar Barat No. 19, Cimenyan, Bandung', '081323020002', 2023],
            '2402010003' => ['L', 'Semarang', 'Jl. Pandanaran No. 91, Semarang Tengah, Semarang', '081324020003', 2024],
            '2402010004' => ['P', 'Cimahi', 'Jl. Cihanjuang No. 105, Cimahi Utara, Cimahi', '081324020004', 2024],
            '2502010005' => ['L', 'Malang', 'Jl. Soekarno-Hatta No. 44, Lowokwaru, Malang', '081325020005', 2025],
            '2502010006' => ['P', 'Bandung', 'Jl. Setiabudi No. 166, Cidadap, Bandung', '081325020006', 2025],
            '2602010007' => ['L', 'Bekasi', 'Jl. Kalimalang No. 63, Bekasi Barat, Bekasi', '081326020007', 2026],
            '2602010008' => ['P', 'Jakarta Selatan', 'Jl. Gandaria I No. 28, Kebayoran Baru, Jakarta Selatan', '081326020008', 2026],
            '2303010001' => ['L', 'Bandung', 'Jl. Antapani Lama No. 77, Antapani, Bandung', '081523030001', 2023],
            '2303010002' => ['P', 'Surabaya', 'Jl. Raya Gubeng No. 41, Gubeng, Surabaya', '081523030002', 2023],
            '2403010003' => ['L', 'Yogyakarta', 'Jl. Gejayan No. 122, Condongcatur, Yogyakarta', '081524030003', 2024],
            '2403010004' => ['P', 'Bogor', 'Jl. Siliwangi No. 38, Bogor Timur, Bogor', '081524030004', 2024],
            '2503010005' => ['L', 'Bandung', 'Jl. Pasir Kaliki No. 95, Cicendo, Bandung', '081525030005', 2025],
            '2503010006' => ['P', 'Semarang', 'Jl. Pemuda No. 142, Semarang Tengah, Semarang', '081525030006', 2025],
            '2603010007' => ['L', 'Depok', 'Jl. Nusantara Raya No. 67, Pancoran Mas, Depok', '081526030007', 2026],
            '2603010008' => ['P', 'Bandung', 'Jl. Turangga No. 51, Lengkong, Bandung', '081526030008', 2026],
        ];

        $students = User::query()->where('role', 'mahasiswa')->get();
        foreach ($students as $student) {
            if (isset($demographics[$student->identifier])) {
                [$gender, $city, $address, $phone, $cohortYear] = $demographics[$student->identifier];
                $student->update([
                    'gender' => $student->gender ?: $gender,
                    'city' => $student->city ?: $city,
                    'address' => $student->address ?: $address,
                    'phone' => $student->phone ?: $phone,
                    'cohort_year' => $student->cohort_year ?: $cohortYear,
                ]);
            } elseif (! $student->cohort_year && preg_match('/^(2[0-9])\d{8}$/', $student->identifier, $m)) {
                $student->update(['cohort_year' => (int) ('20'.$m[1])]);
            }
        }

        RbacService::flushCache();
    }

    public function down(): void
    {
        $perm = Permission::query()->where('name', 'students.export')->first();
        if ($perm) {
            $perm->roles()->detach();
            $perm->delete();
        }

        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn(['cohort_year', 'gender', 'phone', 'city', 'address']);
        });

        RbacService::flushCache();
    }
};
