<?php

namespace App\Services;

use App\Models\Role;
use App\Models\User;
use Illuminate\Support\Facades\Hash;

class CsvUserImporter
{
    /**
     * Parse & import users from CSV formatted as:
     * identifier,name,role,prodi,email,semester
     *
     * @return array{total: int, imported: int, skipped: int, failed: int, rows: array<int, array<string, mixed>>}
     */
    public static function import(string $rawCsv, ?User $actor = null): array
    {
        $lines = preg_split('/\r\n|\r|\n/', trim($rawCsv)) ?: [];
        $report = [
            'total' => 0,
            'imported' => 0,
            'skipped' => 0,
            'failed' => 0,
            'rows' => [],
        ];

        $rolesBySlug = Role::query()->get()->keyBy('slug');

        foreach ($lines as $index => $line) {
            $trimmed = trim($line);
            if ($trimmed === '') {
                continue;
            }

            $cols = array_map('trim', str_getcsv($trimmed));
            if ($index === 0 && in_array(strtolower($cols[0] ?? ''), ['identifier', 'id', 'nim', 'nidn'], true)) {
                continue;
            }

            $report['total']++;
            $lineNumber = $index + 1;
            $identifier = $cols[0] ?? '';
            $name = $cols[1] ?? '';
            $roleSlug = strtolower($cols[2] ?? 'mahasiswa');
            $prodi = ($cols[3] ?? '') !== '' ? $cols[3] : 'D4 Teknologi Rekayasa Perangkat Lunak';
            $email = ($cols[4] ?? '') !== '' ? $cols[4] : strtolower($identifier).'@poltekmi.ac.id';
            $semester = isset($cols[5]) && is_numeric($cols[5]) ? max(1, min(8, (int) $cols[5])) : ($roleSlug === 'mahasiswa' ? 1 : null);

            if ($identifier === '' || $name === '') {
                $report['failed']++;
                $report['rows'][] = [
                    'line' => $lineNumber,
                    'identifier' => $identifier,
                    'name' => $name,
                    'status' => 'gagal',
                    'message' => 'Kolom identifier dan nama wajib diisi.',
                ];

                continue;
            }

            $roleModel = $rolesBySlug->get($roleSlug);
            if (! $roleModel) {
                $report['failed']++;
                $report['rows'][] = [
                    'line' => $lineNumber,
                    'identifier' => $identifier,
                    'name' => $name,
                    'status' => 'gagal',
                    'message' => "Peran '{$roleSlug}' tidak terdaftar di katalog RBAC.",
                ];

                continue;
            }

            if ($actor && $actor->roleLevel() !== 1 && ($roleModel->slug === 'admin_sistem' || $roleModel->level <= $actor->roleLevel())) {
                $report['failed']++;
                $report['rows'][] = [
                    'line' => $lineNumber,
                    'identifier' => $identifier,
                    'name' => $name,
                    'status' => 'gagal',
                    'message' => "Anti-eskalasi: Anda tidak berwenang membuat akun dengan peran '{$roleModel->name}'.",
                ];

                continue;
            }

            $exists = User::query()
                ->where('identifier', $identifier)
                ->orWhere('email', $email)
                ->exists();

            if ($exists) {
                $report['skipped']++;
                $report['rows'][] = [
                    'line' => $lineNumber,
                    'identifier' => $identifier,
                    'name' => $name,
                    'status' => 'duplikat',
                    'message' => 'Akun dengan identifier atau email tersebut sudah terdaftar.',
                ];

                continue;
            }

            User::query()->create([
                'sso_sub' => 'oidc-'.strtolower($roleSlug).'-'.strtolower($identifier),
                'identifier' => $identifier,
                'name' => $name,
                'email' => $email,
                'role' => $roleModel->slug,
                'role_id' => $roleModel->id,
                'prodi' => $prodi,
                'semester' => $semester,
                'is_active' => true,
                'must_change_password' => true,
                'initial_password_expires_at' => now()->addDays(14),
                'password' => Hash::make($identifier),
            ]);

            $report['imported']++;
            $report['rows'][] = [
                'line' => $lineNumber,
                'identifier' => $identifier,
                'name' => $name,
                'status' => 'berhasil',
                'message' => "Akun dibuat ({$roleModel->name}); sandi awal = {$identifier}, berlaku 14 hari.",
            ];
        }

        return $report;
    }
}
