<?php

namespace App\Services;

use App\Models\Permission;
use App\Models\Role;
use App\Models\RoleLevel;
use App\Models\User;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Schema;

class RbacService
{
    private const CACHE_KEY = 'lms_rbac_matrix_v1';

    /**
     * Katalog izin terstruktur per modul LMS Poltekmi (referensi arsitektur granular ala Laras).
     *
     * @return array<int, array{name: string, label: string, module: string, action: string, description: string}>
     */
    public static function catalog(): array
    {
        return [
            ['name' => 'dashboard.view', 'label' => 'Lihat Beranda Terpadu', 'module' => 'Beranda & Pengumuman', 'action' => 'view', 'description' => 'Mengakses ringkasan dashboard sesuai peran.'],
            ['name' => 'announcements.create', 'label' => 'Terbitkan Pengumuman', 'module' => 'Beranda & Pengumuman', 'action' => 'create', 'description' => 'Membuat pengumuman kelas atau kampus.'],

            ['name' => 'classes.view', 'label' => 'Lihat Ruang Kuliah 16 Sesi', 'module' => 'Ruang Kuliah & Signed URL', 'action' => 'view', 'description' => 'Membuka daftar kelas, pertemuan 1-16, dan materi.'],
            ['name' => 'classes.update', 'label' => 'Edit Pertemuan & Upload Materi', 'module' => 'Ruang Kuliah & Signed URL', 'action' => 'update', 'description' => 'Menyunting topik pertemuan, link virtual, dan mengunggah materi.'],
            ['name' => 'forum.participate', 'label' => 'Diskusi Forum Kelas', 'module' => 'Ruang Kuliah & Signed URL', 'action' => 'create', 'description' => 'Membuat topik baru dan membalas diskusi forum.'],

            ['name' => 'rps.view', 'label' => 'Lihat Dokumen RPS', 'module' => 'RPS & Validasi Kaprodi', 'action' => 'view', 'description' => 'Melihat CPMK dan bobot penilaian RPS 100%.'],
            ['name' => 'rps.update', 'label' => 'Susun & Ajukan RPS', 'module' => 'RPS & Validasi Kaprodi', 'action' => 'update', 'description' => 'Mengubah CPMK/bobot 100% serta mengajukan validasi RPS.'],
            ['name' => 'rps.approve', 'label' => 'Validasi / Tolak RPS (Kaprodi)', 'module' => 'RPS & Validasi Kaprodi', 'action' => 'approve', 'description' => 'Menyetujui atau mengembalikan RPS dengan catatan revisi.'],

            ['name' => 'assignments.view', 'label' => 'Lihat Tugas', 'module' => 'Tugas & Penilaian Rubrik', 'action' => 'view', 'description' => 'Mengakses deskripsi tugas dan kriteria rubrik.'],
            ['name' => 'assignments.create', 'label' => 'Terbitkan Tugas Baru', 'module' => 'Tugas & Penilaian Rubrik', 'action' => 'create', 'description' => 'Membuat penugasan dengan tenggat dan rubrik.'],
            ['name' => 'assignments.submit', 'label' => 'Unggah & Re-Upload Tugas', 'module' => 'Tugas & Penilaian Rubrik', 'action' => 'update', 'description' => 'Mengumpulkan dan merevisi jawaban tugas sebelum tenggat.'],
            ['name' => 'assignments.grade', 'label' => 'Nilai Rubrik Tugas', 'module' => 'Tugas & Penilaian Rubrik', 'action' => 'grade', 'description' => 'Memberi skor rubrik dan mengunduh berkas mahasiswa.'],

            ['name' => 'quizzes.view', 'label' => 'Lihat Kuis Daring', 'module' => 'Kuis Daring & Autosave', 'action' => 'view', 'description' => 'Melihat daftar dan detail kuis kelas.'],
            ['name' => 'quizzes.create', 'label' => 'Buat Kuis & Bank Soal', 'module' => 'Kuis Daring & Autosave', 'action' => 'create', 'description' => 'Membuat kuis dan menambah soal PG/Benar-Salah/Esai.'],
            ['name' => 'quizzes.take', 'label' => 'Kerjakan Kuis (Mode Fokus)', 'module' => 'Kuis Daring & Autosave', 'action' => 'update', 'description' => 'Mengikuti kuis dengan autosave 5 detik.'],
            ['name' => 'quizzes.grade', 'label' => 'Koreksi Esai Kuis', 'module' => 'Kuis Daring & Autosave', 'action' => 'grade', 'description' => 'Memberi skor manual pada butir soal esai.'],

            ['name' => 'attendance.view', 'label' => 'Lihat Rekap Presensi', 'module' => 'Presensi Perkuliahan', 'action' => 'view', 'description' => 'Melihat sesi dan persentase kehadiran.'],
            ['name' => 'attendance.checkin', 'label' => 'Check-in Presensi Mandiri', 'module' => 'Presensi Perkuliahan', 'action' => 'update', 'description' => 'Mencatat kehadiran memakai token kelas aktif.'],
            ['name' => 'attendance.manage', 'label' => 'Kelola Sesi & Roster Presensi', 'module' => 'Presensi Perkuliahan', 'action' => 'create', 'description' => 'Membuka/menutup sesi token dan mengubah status roster hadir.'],
            ['name' => 'attendance.export', 'label' => 'Ekspor Presensi XLSX/CSV', 'module' => 'Presensi Perkuliahan', 'action' => 'export', 'description' => 'Mengunduh rekap kehadiran dalam XLSX/CSV baku.'],

            ['name' => 'grades.view', 'label' => 'Lihat Buku Nilai', 'module' => 'Buku Nilai & Ekspor Baku', 'action' => 'view', 'description' => 'Melihat komponen skor dan huruf mutu.'],
            ['name' => 'grades.update', 'label' => 'Kelola & Publikasikan Nilai', 'module' => 'Buku Nilai & Ekspor Baku', 'action' => 'update', 'description' => 'Mengisi skor UTS/UAS dan memublikasikan buku nilai.'],
            ['name' => 'grades.export', 'label' => 'Ekspor Buku Nilai XLSX/CSV', 'module' => 'Buku Nilai & Ekspor Baku', 'action' => 'export', 'description' => 'Mengunduh buku nilai format XLSX/CSV baku.'],

            ['name' => 'advising.view', 'label' => 'Lihat Mahasiswa Bimbingan', 'module' => 'Perwalian & Kalender', 'action' => 'view', 'description' => 'Memantau mahasiswa perwalian dan risiko akademik.'],
            ['name' => 'advising.manage', 'label' => 'Catat Tindak Lanjut PA', 'module' => 'Perwalian & Kalender', 'action' => 'create', 'description' => 'Menulis catatan bimbingan akademik mahasiswa.'],

            ['name' => 'academic.view', 'label' => 'Lihat Master Akademik', 'module' => 'Master Akademik & Impor CSV', 'action' => 'view', 'description' => 'Melihat periode aktif, katalog MK, dosen, dan kelas.'],
            ['name' => 'academic.manage', 'label' => 'Kelola Periode, Prodi, MK, Kelas & Skala', 'module' => 'Master Akademik & Impor CSV', 'action' => 'update', 'description' => 'Mengelola periode, program studi, mata kuliah, kelas, kalender, dan skala huruf mutu.'],
            ['name' => 'academic.lecturers', 'label' => 'Kelola Data Dosen & Pengampu', 'module' => 'Master Akademik & Impor CSV', 'action' => 'manage', 'description' => 'Menambah, menyunting, dan mengatur status aktif dosen pengampu, dosen PA, serta kaprodi.'],
            ['name' => 'enrollment.import', 'label' => 'Impor Mahasiswa & Peserta Kelas CSV', 'module' => 'Master Akademik & Impor CSV', 'action' => 'import', 'description' => 'Mengimpor akun/biodata mahasiswa baru serta pendaftaran massal peserta kelas via CSV.'],
            ['name' => 'students.export', 'label' => 'Ekspor Data Mahasiswa Terfilter (XLSX/CSV)', 'module' => 'Master Akademik & Impor CSV', 'action' => 'export', 'description' => 'Menyaring dan mengunduh direktori mahasiswa keseluruhan, per prodi, atau per kelas dalam format XLSX/CSV.'],

            ['name' => 'audit.view', 'label' => 'Lihat Log Audit Immutable', 'module' => 'Audit Log & Kepatuhan UU PDP', 'action' => 'view', 'description' => 'Menelusuri jejak audit keamanan append-only.'],
            ['name' => 'audit.export', 'label' => 'Ekspor Log Audit CSV', 'module' => 'Audit Log & Kepatuhan UU PDP', 'action' => 'export', 'description' => 'Mengunduh rekaman audit log sebagai CSV.'],
            ['name' => 'privacy.view', 'label' => 'Lihat Kepatuhan UU PDP', 'module' => 'Audit Log & Kepatuhan UU PDP', 'action' => 'view', 'description' => 'Memantau persetujuan UU PDP seluruh civitas.'],
            ['name' => 'privacy.manage', 'label' => 'Ekspor JSON & Anonimisasi PII', 'module' => 'Audit Log & Kepatuhan UU PDP', 'action' => 'delete', 'description' => 'Mengelola portabilitas data, status aktif akun, dan anonimisasi UU PDP.'],

            ['name' => 'rbac.view', 'label' => 'Lihat Matriks Role & RBAC', 'module' => 'Manajemen RBAC (Admin Sistem)', 'action' => 'view', 'description' => 'Membuka daftar peran dan matriks izin modul.'],
            ['name' => 'rbac.manage', 'label' => 'Kelola Role & Matriks Hak Akses', 'module' => 'Manajemen RBAC (Admin Sistem)', 'action' => 'update', 'description' => 'Membuat, menyunting, menghapus role kustom, dan sinkron izin.'],
            ['name' => 'rbac.assign_users', 'label' => 'Tetapkan Role Pengguna', 'module' => 'Manajemen RBAC (Admin Sistem)', 'action' => 'manage', 'description' => 'Mengubah pemetaan peran pada akun civitas kampus.'],
        ];
    }

    /**
     * Preset default 6 Peran SRS LMS Poltekmi + level hierarki anti-eskalasi.
     *
     * @return array<string, array{name: string, description: string, level: int, permissions: array<int, string>}>
     */
    public static function presets(): array
    {
        $all = array_column(self::catalog(), 'name');

        return [
            'admin_sistem' => [
                'name' => 'Admin Sistem',
                'description' => 'Pemegang otoritas tertinggi RBAC, keamanan sistem, Audit Log immutable, dan kepatuhan UU PDP 2022.',
                'level' => 1,
                'permissions' => $all,
            ],
            'admin_akademik' => [
                'name' => 'Admin Akademik',
                'description' => 'Mengelola periode akademik tunggal, prodi, mata kuliah, kelas, impor CSV enrollment, dan skala nilai.',
                'level' => 2,
                'permissions' => [
                    'dashboard.view', 'announcements.create', 'classes.view', 'classes.update',
                    'rps.view', 'assignments.view', 'assignments.create', 'assignments.grade',
                    'quizzes.view', 'quizzes.grade', 'attendance.view', 'attendance.manage', 'attendance.export',
                    'grades.view', 'grades.update', 'grades.export', 'advising.view',
                    'academic.view', 'academic.manage', 'academic.lecturers', 'enrollment.import', 'students.export',
                    'audit.view', 'privacy.view',
                ],
            ],
            'kaprodi' => [
                'name' => 'Ketua Program Studi',
                'description' => 'Memvalidasi kelengkapan RPS 16 sesi & bobot 100%, serta memantau capaian prodi dan perwalian.',
                'level' => 3,
                'permissions' => [
                    'dashboard.view', 'announcements.create', 'classes.view', 'classes.update', 'forum.participate',
                    'rps.view', 'rps.update', 'rps.approve',
                    'assignments.view', 'assignments.create', 'assignments.grade',
                    'quizzes.view', 'quizzes.create', 'quizzes.grade',
                    'attendance.view', 'attendance.manage', 'attendance.export',
                    'grades.view', 'grades.update', 'grades.export',
                    'advising.view', 'advising.manage',
                ],
            ],
            'dosen_pa' => [
                'name' => 'Dosen Pembimbing Akademik',
                'description' => 'Membimbing mahasiswa perwalian (ANL) sekaligus dapat mengampu kelas perkuliahan.',
                'level' => 4,
                'permissions' => [
                    'dashboard.view', 'announcements.create', 'classes.view', 'classes.update', 'forum.participate',
                    'rps.view', 'rps.update',
                    'assignments.view', 'assignments.create', 'assignments.grade',
                    'quizzes.view', 'quizzes.create', 'quizzes.grade',
                    'attendance.view', 'attendance.manage', 'attendance.export',
                    'grades.view', 'grades.update', 'grades.export',
                    'advising.view', 'advising.manage',
                ],
            ],
            'dosen' => [
                'name' => 'Dosen Pengampu',
                'description' => 'Menyusun RPS 16 sesi, mengunggah materi Signed URL, memberi rubrik tugas, kuis, presensi, dan buku nilai.',
                'level' => 5,
                'permissions' => [
                    'dashboard.view', 'announcements.create', 'classes.view', 'classes.update', 'forum.participate',
                    'rps.view', 'rps.update',
                    'assignments.view', 'assignments.create', 'assignments.grade',
                    'quizzes.view', 'quizzes.create', 'quizzes.grade',
                    'attendance.view', 'attendance.manage', 'attendance.export',
                    'grades.view', 'grades.update', 'grades.export',
                ],
            ],
            'mahasiswa' => [
                'name' => 'Mahasiswa',
                'description' => 'Mengakses materi 16 sesi, mengumpulkan/re-upload tugas, mengerjakan kuis fokus, check-in presensi, dan melihat nilai.',
                'level' => 6,
                'permissions' => [
                    'dashboard.view', 'classes.view', 'forum.participate', 'rps.view',
                    'assignments.view', 'assignments.submit',
                    'quizzes.view', 'quizzes.take',
                    'attendance.view', 'attendance.checkin',
                    'grades.view',
                ],
            ],
        ];
    }

    /**
     * Definisi default level hierarki RBAC (1 = otoritas tertinggi).
     *
     * @return array<int, array{name: string, description: string, is_locked: bool}>
     */
    public static function defaultLevels(): array
    {
        return [
            1 => [
                'name' => 'Otoritas Sistem Tertinggi',
                'description' => 'Kendali penuh RBAC, keamanan akun, Audit Log immutable, dan kepatuhan UU PDP.',
                'is_locked' => true,
            ],
            2 => [
                'name' => 'Pengelola Akademik',
                'description' => 'Operasional periode akademik, program studi, kurikulum, kelas, dan data mahasiswa.',
                'is_locked' => false,
            ],
            3 => [
                'name' => 'Pimpinan Program Studi',
                'description' => 'Validasi kelengkapan RPS 16 sesi & bobot penilaian serta supervisi prodi.',
                'is_locked' => false,
            ],
            4 => [
                'name' => 'Pembimbing Akademik',
                'description' => 'Pemantauan kemajuan studi & perwalian mahasiswa sekaligus pengampu kelas.',
                'is_locked' => false,
            ],
            5 => [
                'name' => 'Tenaga Pengajar',
                'description' => 'Pelaksanaan perkuliahan 16 sesi, tugas, kuis, presensi, dan buku nilai.',
                'is_locked' => false,
            ],
            6 => [
                'name' => 'Peserta Didik',
                'description' => 'Mahasiswa aktif yang mengikuti perkuliahan, evaluasi, presensi, dan nilai.',
                'is_locked' => false,
            ],
        ];
    }

    public static function syncCatalogAndPresets(bool $resetPresets = false): void
    {
        $hasLevelsTable = Schema::hasTable('role_levels');
        if ($hasLevelsTable) {
            foreach (self::defaultLevels() as $levelNum => $meta) {
                $existingLevel = RoleLevel::query()->where('level', $levelNum)->first();
                if (! $existingLevel) {
                    RoleLevel::query()->create([
                        'level' => $levelNum,
                        'name' => $meta['name'],
                        'description' => $meta['description'],
                        'is_locked' => $meta['is_locked'],
                    ]);
                } elseif ($resetPresets) {
                    $existingLevel->update($meta);
                }
            }
        }

        $permIdsByName = [];
        foreach (self::catalog() as $item) {
            $perm = Permission::query()->updateOrCreate(
                ['name' => $item['name']],
                [
                    'label' => $item['label'],
                    'module' => $item['module'],
                    'action' => $item['action'],
                    'description' => $item['description'],
                ]
            );
            $permIdsByName[$perm->name] = $perm->id;
        }

        foreach (self::presets() as $slug => $preset) {
            $role = Role::query()->where('slug', $slug)->first();
            $wasNew = false;

            if (! $role) {
                $role = Role::query()->create([
                    'slug' => $slug,
                    'name' => $preset['name'],
                    'description' => $preset['description'],
                    'level' => $preset['level'],
                    'is_system' => true,
                ]);
                $wasNew = true;
            } elseif ($resetPresets) {
                $role->update([
                    'name' => $preset['name'],
                    'description' => $preset['description'],
                    'level' => $preset['level'],
                    'is_system' => true,
                ]);
            }

            $permIds = collect($preset['permissions'])
                ->map(fn (string $name) => $permIdsByName[$name] ?? null)
                ->filter()
                ->values()
                ->all();

            if ($wasNew || $slug === 'admin_sistem') {
                $role->permissions()->sync($permIds);
            }
        }

        if ($hasLevelsTable) {
            foreach (Role::query()->get(['level', 'name', 'description']) as $roleRow) {
                RoleLevel::query()->firstOrCreate(
                    ['level' => $roleRow->level],
                    [
                        'name' => $roleRow->name,
                        'description' => $roleRow->description,
                        'is_locked' => $roleRow->level === 1,
                    ]
                );
            }
        }

        // Tie existing users without role_id to their matching role record
        $rolesBySlug = Role::query()->pluck('id', 'slug');
        foreach (User::query()->whereNull('role_id')->get() as $user) {
            if (isset($rolesBySlug[$user->role])) {
                $user->update(['role_id' => $rolesBySlug[$user->role]]);
            }
        }

        self::flushCache();
    }

    public static function flushCache(): void
    {
        Cache::forget(self::CACHE_KEY);
    }

    /**
     * @return array<string, array{id: int, slug: string, name: string, level: int, permissions: array<int, string>}>
     */
    public static function matrix(): array
    {
        return Cache::rememberForever(self::CACHE_KEY, function () {
            $roles = Role::query()->with('permissions:id,name')->get();
            $out = [];
            foreach ($roles as $role) {
                $out[$role->slug] = [
                    'id' => $role->id,
                    'slug' => $role->slug,
                    'name' => $role->name,
                    'level' => (int) $role->level,
                    'permissions' => $role->permissions->pluck('name')->values()->all(),
                ];
            }

            return $out;
        });
    }

    public static function userHasPermission(User $user, string $permission): bool
    {
        if ($user->role === 'admin_sistem') {
            return true;
        }

        $matrix = self::matrix();
        $roleEntry = $matrix[$user->role] ?? null;

        if (! $roleEntry && $user->role_id) {
            $role = Role::query()->with('permissions:id,name')->find($user->role_id);
            if ($role) {
                return $role->isHighestAuthority() || $role->permissions->contains('name', $permission);
            }
        }

        if (! $roleEntry) {
            return false;
        }

        if ($roleEntry['level'] === 1) {
            return true;
        }

        return in_array($permission, $roleEntry['permissions'], true);
    }

    /**
     * @return array<int, string>
     */
    public static function permissionsForUser(User $user): array
    {
        if ($user->role === 'admin_sistem') {
            return array_column(self::catalog(), 'name');
        }

        $matrix = self::matrix();
        $entry = $matrix[$user->role] ?? null;

        if (! $entry && $user->role_id) {
            $role = Role::query()->with('permissions:id,name')->find($user->role_id);
            if ($role) {
                return $role->isHighestAuthority()
                    ? array_column(self::catalog(), 'name')
                    : $role->permissions->pluck('name')->values()->all();
            }
        }

        if (! $entry) {
            return [];
        }

        if ($entry['level'] === 1) {
            return array_column(self::catalog(), 'name');
        }

        return $entry['permissions'];
    }

    public static function roleLevelForUser(User $user): int
    {
        $matrix = self::matrix();
        if (isset($matrix[$user->role]['level'])) {
            return (int) $matrix[$user->role]['level'];
        }

        if ($user->role_id) {
            $role = Role::query()->find($user->role_id);
            if ($role) {
                return (int) $role->level;
            }
        }

        return 99;
    }

    public static function roleLabelForUser(User $user): string
    {
        $matrix = self::matrix();
        if (isset($matrix[$user->role]['name'])) {
            return (string) $matrix[$user->role]['name'];
        }

        if ($user->role_id) {
            $role = Role::query()->find($user->role_id);
            if ($role) {
                return (string) $role->name;
            }
        }

        return ucfirst(str_replace('_', ' ', (string) $user->role));
    }
}
