<?php

namespace App\Services;

use App\Models\CourseClass;
use App\Models\Enrollment;
use App\Models\Grade;
use App\Models\User;

class CsvEnrollmentImporter
{
    /**
     * Parse and import CSV content formatted as: nim,kode_kelas
     * Also accepts 3 columns (nim,kode_mk,kode_kelas) cleanly.
     *
     * @return array{total: int, imported: int, skipped: int, failed: int, rows: array<int, array<string, mixed>>}
     */
    public static function import(string $rawCsv, string $defaultClassCode = ''): array
    {
        $cleanCsv = preg_replace('/^\xEF\xBB\xBF/', '', trim($rawCsv)) ?? trim($rawCsv);
        $lines = preg_split('/\r\n|\r|\n/', $cleanCsv) ?: [];
        $report = [
            'total' => 0,
            'imported' => 0,
            'skipped' => 0,
            'failed' => 0,
            'rows' => [],
        ];

        $delimiter = ',';
        $fallbackClass = trim($defaultClassCode);
        /** @var array<int, CourseClass> $touchedClasses */
        $touchedClasses = [];

        foreach ($lines as $index => $line) {
            $trimmed = trim($line);
            if ($trimmed === '') {
                continue;
            }

            if ($index === 0) {
                $delimiter = substr_count($trimmed, ';') > substr_count($trimmed, ',') ? ';' : ',';
            }

            $cols = array_map('trim', str_getcsv($trimmed, $delimiter));
            if ($index === 0 && in_array(strtolower($cols[0] ?? ''), ['nim', 'identifier', 'npm'], true)) {
                continue;
            }

            $report['total']++;
            $nim = $cols[0] ?? '';
            $classCode = count($cols) >= 3
                ? ($cols[2] ?: $fallbackClass)
                : (($cols[1] ?? '') !== '' ? $cols[1] : $fallbackClass);
            $lineNumber = $index + 1;

            if ($nim === '' || $classCode === '') {
                $report['failed']++;
                $report['rows'][] = [
                    'line' => $lineNumber,
                    'nim' => $nim,
                    'class_code' => $classCode,
                    'status' => 'gagal',
                    'message' => 'Format kolom tidak lengkap (wajib: nim,kode_kelas).',
                ];

                continue;
            }

            $student = User::query()
                ->where('identifier', $nim)
                ->where('role', 'mahasiswa')
                ->where('is_active', true)
                ->first();

            if (! $student) {
                $report['failed']++;
                $report['rows'][] = [
                    'line' => $lineNumber,
                    'nim' => $nim,
                    'class_code' => $classCode,
                    'status' => 'gagal',
                    'message' => 'NIM mahasiswa tidak ditemukan atau akun nonaktif.',
                ];

                continue;
            }

            $courseClass = CourseClass::query()
                ->where('code', $classCode)
                ->where('is_active', true)
                ->first();

            if (! $courseClass) {
                $report['failed']++;
                $report['rows'][] = [
                    'line' => $lineNumber,
                    'nim' => $nim,
                    'class_code' => $classCode,
                    'status' => 'gagal',
                    'message' => 'Kode kelas tidak ditemukan atau kelas dinonaktifkan.',
                ];

                continue;
            }

            $existing = Enrollment::query()
                ->where('class_id', $courseClass->id)
                ->where('student_id', $student->id)
                ->first();

            if ($existing && $existing->status === 'aktif') {
                $report['skipped']++;
                $report['rows'][] = [
                    'line' => $lineNumber,
                    'nim' => $nim,
                    'class_code' => $classCode,
                    'status' => 'duplikat',
                    'message' => "{$student->name} sudah terdaftar aktif di {$courseClass->code}.",
                ];

                continue;
            }

            Enrollment::query()->updateOrCreate(
                ['class_id' => $courseClass->id, 'student_id' => $student->id],
                ['status' => 'aktif', 'source' => 'csv_import', 'enrolled_at' => now()]
            );

            Grade::query()->firstOrCreate(
                ['class_id' => $courseClass->id, 'student_id' => $student->id],
                ['presensi_score' => 100, 'final_score' => 0, 'letter_grade' => 'E']
            );
            $touchedClasses[$courseClass->id] = $courseClass;

            $report['imported']++;
            $report['rows'][] = [
                'line' => $lineNumber,
                'nim' => $nim,
                'class_code' => $classCode,
                'status' => 'berhasil',
                'message' => "{$student->name} berhasil didaftarkan ke {$courseClass->code}.",
            ];
        }

        foreach ($touchedClasses as $affectedClass) {
            GradeCalculator::recalculateClass($affectedClass);
        }

        return $report;
    }
}
