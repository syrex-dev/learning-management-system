<?php

namespace App\Services;

use App\Models\CourseClass;
use App\Models\Enrollment;
use App\Models\Grade;
use App\Models\Program;
use App\Models\Role;
use App\Models\User;
use Illuminate\Support\Facades\Hash;

class CsvStudentImporter
{
    /**
     * Parse and import student accounts + demographics (+ optional class enrollment).
     *
     * Supported columns (header-aware, comma or semicolon delimited):
     * nim, nama, prodi, angkatan, semester, jenis_kelamin, kota, alamat, no_hp, email, kode_kelas
     *
     * @return array{
     *   total: int,
     *   imported: int,
     *   updated: int,
     *   skipped: int,
     *   failed: int,
     *   enrolled: int,
     *   rows: array<int, array<string, mixed>>
     * }
     */
    public static function import(string $rawCsv, bool $updateExisting = false, string $defaultClassCode = ''): array
    {
        $cleanCsv = preg_replace('/^\xEF\xBB\xBF/', '', trim($rawCsv)) ?? trim($rawCsv);
        $lines = preg_split('/\r\n|\r|\n/', $cleanCsv) ?: [];

        $report = [
            'total' => 0,
            'imported' => 0,
            'updated' => 0,
            'skipped' => 0,
            'failed' => 0,
            'enrolled' => 0,
            'rows' => [],
        ];

        $mahasiswaRole = Role::query()->where('slug', 'mahasiswa')->first();
        $programs = Program::query()->where('is_active', true)->get();
        $programByCode = [];
        foreach ($programs as $p) {
            $full = trim("{$p->degree} {$p->name}");
            $programByCode[strtoupper($p->code)] = $full;
            $programByCode[strtolower($full)] = $full;
            $programByCode[strtolower($p->name)] = $full;
        }
        $fallbackProdi = $programs->first()
            ? trim("{$programs->first()->degree} {$programs->first()->name}")
            : 'D4 Teknologi Rekayasa Perangkat Lunak';

        $delimiter = ',';
        $headerMap = null;
        /** @var array<int, CourseClass> $touchedClasses */
        $touchedClasses = [];
        $headerAliases = [
            'nim' => 'nim',
            'identifier' => 'nim',
            'npm' => 'nim',
            'nama' => 'nama',
            'name' => 'nama',
            'nama_lengkap' => 'nama',
            'prodi' => 'prodi',
            'program_studi' => 'prodi',
            'jurusan' => 'prodi',
            'angkatan' => 'angkatan',
            'cohort' => 'angkatan',
            'cohort_year' => 'angkatan',
            'tahun_masuk' => 'angkatan',
            'semester' => 'semester',
            'sem' => 'semester',
            'jenis_kelamin' => 'gender',
            'gender' => 'gender',
            'jk' => 'gender',
            'kelamin' => 'gender',
            'kota' => 'city',
            'city' => 'city',
            'kabupaten' => 'city',
            'kota_kabupaten' => 'city',
            'kabupaten_kota' => 'city',
            'kecamatan' => 'district',
            'district' => 'district',
            'kec' => 'district',
            'desa' => 'village',
            'kelurahan' => 'village',
            'desa_kelurahan' => 'village',
            'village' => 'village',
            'alamat' => 'address',
            'address' => 'address',
            'domisili' => 'address',
            'no_hp' => 'phone',
            'phone' => 'phone',
            'telepon' => 'phone',
            'hp' => 'phone',
            'wa' => 'phone',
            'email' => 'email',
            'kode_kelas' => 'class_code',
            'kelas' => 'class_code',
            'class_code' => 'class_code',
        ];

        $positionalOrder = ['nim', 'nama', 'prodi', 'angkatan', 'semester', 'gender', 'city', 'address', 'phone', 'email', 'class_code'];
        $defaultTargetClass = trim($defaultClassCode);

        foreach ($lines as $index => $line) {
            $trimmed = trim($line);
            if ($trimmed === '') {
                continue;
            }

            if ($headerMap === null && $index === 0) {
                $delimiter = substr_count($trimmed, ';') > substr_count($trimmed, ',') ? ';' : ',';
            }

            $cols = array_map('trim', str_getcsv($trimmed, $delimiter));

            if ($headerMap === null) {
                $firstCol = strtolower($cols[0] ?? '');
                if (isset($headerAliases[$firstCol]) || in_array($firstCol, ['nim', 'identifier', 'npm'], true)) {
                    $headerMap = [];
                    foreach ($cols as $colIdx => $colName) {
                        $normalized = strtolower(str_replace([' ', '-'], '_', trim($colName)));
                        if (isset($headerAliases[$normalized])) {
                            $headerMap[$headerAliases[$normalized]] = $colIdx;
                        }
                    }

                    continue;
                }
                $headerMap = [];
            }

            $getCol = function (string $key) use ($cols, $headerMap, $positionalOrder): string {
                if (! empty($headerMap)) {
                    $idx = $headerMap[$key] ?? null;

                    return $idx !== null ? trim((string) ($cols[$idx] ?? '')) : '';
                }
                $idx = array_search($key, $positionalOrder, true);

                return $idx !== false ? trim((string) ($cols[$idx] ?? '')) : '';
            };

            $report['total']++;
            $lineNumber = $index + 1;
            $nim = $getCol('nim');
            $name = $getCol('nama');
            $rawProdi = $getCol('prodi');
            $rawAngkatan = $getCol('angkatan');
            $rawSemester = $getCol('semester');
            $rawGender = $getCol('gender');
            $city = $getCol('city');
            $district = $getCol('district');
            $village = $getCol('village');
            $address = $getCol('address');
            $phone = $getCol('phone');
            $rawEmail = $getCol('email');
            $classCode = $getCol('class_code') ?: $defaultTargetClass;

            if ($nim === '' || $name === '') {
                $report['failed']++;
                $report['rows'][] = [
                    'line' => $lineNumber,
                    'nim' => $nim,
                    'name' => $name,
                    'prodi' => $rawProdi,
                    'gender' => $rawGender,
                    'city' => $city,
                    'class_code' => $classCode,
                    'status' => 'gagal',
                    'message' => 'Kolom NIM dan Nama Lengkap wajib diisi.',
                ];

                continue;
            }

            $gender = self::normalizeGender($rawGender);
            if ($rawGender !== '' && $gender === null) {
                $report['failed']++;
                $report['rows'][] = [
                    'line' => $lineNumber,
                    'nim' => $nim,
                    'name' => $name,
                    'prodi' => $rawProdi,
                    'gender' => $rawGender,
                    'city' => $city,
                    'class_code' => $classCode,
                    'status' => 'gagal',
                    'message' => "Format jenis kelamin '{$rawGender}' tidak valid (gunakan L/P atau Laki-laki/Perempuan).",
                ];

                continue;
            }

            $resolvedProdi = $fallbackProdi;
            if ($rawProdi !== '') {
                $resolvedProdi = $programByCode[strtoupper($rawProdi)]
                    ?? $programByCode[strtolower($rawProdi)]
                    ?? $rawProdi;
            }

            $cohortYear = null;
            if ($rawAngkatan !== '' && is_numeric($rawAngkatan)) {
                $cohortYear = (int) $rawAngkatan;
            } elseif (preg_match('/^(2[0-9])\d{8}$/', $nim, $m)) {
                $cohortYear = (int) ('20'.$m[1]);
            }

            $semester = ($rawSemester !== '' && is_numeric($rawSemester))
                ? max(1, min(8, (int) $rawSemester))
                : 1;

            $email = $rawEmail !== '' ? $rawEmail : strtolower($nim).'@poltekmi.ac.id';
            if (! filter_var($email, FILTER_VALIDATE_EMAIL)) {
                $report['failed']++;
                $report['rows'][] = [
                    'line' => $lineNumber,
                    'nim' => $nim,
                    'name' => $name,
                    'prodi' => $resolvedProdi,
                    'gender' => $gender ?? '-',
                    'city' => $city,
                    'class_code' => $classCode,
                    'status' => 'gagal',
                    'message' => "Format email '{$email}' tidak valid.",
                ];

                continue;
            }

            $targetClass = null;
            if ($classCode !== '') {
                $targetClass = CourseClass::query()
                    ->where('code', $classCode)
                    ->where('is_active', true)
                    ->first();
                if (! $targetClass) {
                    $report['failed']++;
                    $report['rows'][] = [
                        'line' => $lineNumber,
                        'nim' => $nim,
                        'name' => $name,
                        'prodi' => $resolvedProdi,
                        'gender' => $gender ?? '-',
                        'city' => $city,
                        'class_code' => $classCode,
                        'status' => 'gagal',
                        'message' => "Kode kelas '{$classCode}' tidak ditemukan atau kelas nonaktif.",
                    ];

                    continue;
                }
            }

            $existingByNim = User::query()->where('identifier', $nim)->first();
            if ($existingByNim) {
                if (! $updateExisting) {
                    $report['skipped']++;
                    $report['rows'][] = [
                        'line' => $lineNumber,
                        'nim' => $nim,
                        'name' => $existingByNim->name,
                        'prodi' => $existingByNim->prodi,
                        'gender' => $existingByNim->gender ?? '-',
                        'city' => $existingByNim->city ?? '-',
                        'class_code' => $classCode,
                        'status' => 'duplikat',
                        'message' => "Mahasiswa NIM {$nim} sudah terdaftar (aktifkan opsi perbarui jika ingin menyunting biodata).",
                    ];

                    continue;
                }

                $updates = ['name' => $name];
                if ($rawProdi !== '') {
                    $updates['prodi'] = $resolvedProdi;
                }
                if ($cohortYear !== null) {
                    $updates['cohort_year'] = $cohortYear;
                }
                if ($rawSemester !== '' && is_numeric($rawSemester)) {
                    $updates['semester'] = $semester;
                }
                if ($gender !== null) {
                    $updates['gender'] = $gender;
                }
                if ($city !== '') {
                    $updates['city'] = $city;
                }
                if ($district !== '') {
                    $updates['district'] = $district;
                }
                if ($village !== '') {
                    $updates['village'] = $village;
                }
                if ($address !== '') {
                    $updates['address'] = $address;
                }
                if ($phone !== '') {
                    $updates['phone'] = $phone;
                }
                if ($rawEmail !== '' && ! User::query()->where('email', $email)->where('id', '!=', $existingByNim->id)->exists()) {
                    $updates['email'] = $email;
                }

                $existingByNim->update($updates);
                $enrolledNote = '';
                if ($targetClass) {
                    $enrolled = self::enrollIntoClass($existingByNim, $targetClass);
                    if ($enrolled) {
                        $touchedClasses[$targetClass->id] = $targetClass;
                        $report['enrolled']++;
                        $enrolledNote = " & didaftarkan ke {$targetClass->code}";
                    }
                }

                $report['updated']++;
                $report['rows'][] = [
                    'line' => $lineNumber,
                    'nim' => $nim,
                    'name' => $existingByNim->name,
                    'prodi' => $existingByNim->prodi,
                    'gender' => $existingByNim->gender ?? '-',
                    'city' => $existingByNim->city ?? '-',
                    'class_code' => $classCode,
                    'status' => 'diperbarui',
                    'message' => "Biodata mahasiswa {$nim} diperbarui{$enrolledNote}.",
                ];

                continue;
            }

            if (User::query()->where('email', $email)->exists()) {
                $report['failed']++;
                $report['rows'][] = [
                    'line' => $lineNumber,
                    'nim' => $nim,
                    'name' => $name,
                    'prodi' => $resolvedProdi,
                    'gender' => $gender ?? '-',
                    'city' => $city,
                    'class_code' => $classCode,
                    'status' => 'gagal',
                    'message' => "Email {$email} sudah digunakan oleh akun lain.",
                ];

                continue;
            }

            $student = User::query()->create([
                'sso_sub' => 'oidc-mhs-'.strtolower($nim),
                'identifier' => $nim,
                'name' => $name,
                'email' => $email,
                'role' => 'mahasiswa',
                'role_id' => $mahasiswaRole?->id,
                'prodi' => $resolvedProdi,
                'semester' => $semester,
                'cohort_year' => $cohortYear,
                'gender' => $gender,
                'phone' => $phone !== '' ? $phone : null,
                'city' => $city !== '' ? $city : null,
                'district' => $district !== '' ? $district : null,
                'village' => $village !== '' ? $village : null,
                'address' => $address !== '' ? $address : null,
                'is_active' => true,
                'must_change_password' => true,
                'initial_password_expires_at' => now()->addDays(14),
                'password' => Hash::make($nim),
            ]);

            $enrolledNote = '';
            if ($targetClass) {
                $enrolled = self::enrollIntoClass($student, $targetClass);
                if ($enrolled) {
                    $touchedClasses[$targetClass->id] = $targetClass;
                    $report['enrolled']++;
                    $enrolledNote = " & otomatis masuk kelas {$targetClass->code}";
                }
            }

            $report['imported']++;
            $report['rows'][] = [
                'line' => $lineNumber,
                'nim' => $nim,
                'name' => $student->name,
                'prodi' => $student->prodi,
                'gender' => $student->gender ?? '-',
                'city' => $student->city ?? '-',
                'class_code' => $classCode,
                'status' => 'berhasil',
                'message' => "Akun mahasiswa dibuat (sandi awal = {$nim}){$enrolledNote}.",
            ];
        }

        foreach ($touchedClasses as $affectedClass) {
            GradeCalculator::recalculateClass($affectedClass);
        }

        return $report;
    }

    public static function normalizeGender(?string $value): ?string
    {
        $clean = strtolower(trim((string) $value));
        if ($clean === '') {
            return null;
        }
        if (in_array($clean, ['l', 'laki-laki', 'laki', 'pria', 'm', 'male', 'cowok'], true)) {
            return 'L';
        }
        if (in_array($clean, ['p', 'perempuan', 'wanita', 'f', 'female', 'cewek'], true)) {
            return 'P';
        }

        return null;
    }

    private static function enrollIntoClass(User $student, CourseClass $courseClass): bool
    {
        $existing = Enrollment::query()
            ->where('class_id', $courseClass->id)
            ->where('student_id', $student->id)
            ->first();

        if ($existing && $existing->status === 'aktif') {
            return false;
        }

        Enrollment::query()->updateOrCreate(
            ['class_id' => $courseClass->id, 'student_id' => $student->id],
            ['status' => 'aktif', 'source' => 'csv_import', 'enrolled_at' => now()]
        );

        Grade::query()->firstOrCreate(
            ['class_id' => $courseClass->id, 'student_id' => $student->id],
            ['presensi_score' => 100, 'final_score' => 0, 'letter_grade' => 'E']
        );

        return true;
    }
}
