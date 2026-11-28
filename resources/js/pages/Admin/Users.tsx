import React, { useMemo, useState } from 'react';
import { Head, router, useForm } from '@inertiajs/react';
import {
    CheckCircle2,
    Download,
    FileSpreadsheet,
    KeyRound,
    Lock,
    Plus,
    RotateCcw,
    Search,
    Upload,
    UserPlus,
} from 'lucide-react';
import AppShell from '@/layouts/AppShell';
import { PageHeader, SectionCard, Select, StatusBadge, cn, formatDateTimeId } from '@/components/ui';

interface UserRow {
    id: number;
    identifier: string;
    name: string;
    email: string;
    role: string;
    role_label: string;
    prodi: string | null;
    semester: number | null;
    is_active: boolean;
    must_change_password: boolean;
    initial_password_expires_at: string | null;
    is_locked: boolean;
    created_at: string | null;
}

interface Props {
    users: UserRow[];
    roles: Array<{ id: number; slug: string; name: string; level: number }>;
    programs: Array<{ id: number; code: string; name: string; degree: string }>;
    lastReport?: {
        total: number;
        imported: number;
        skipped: number;
        failed: number;
        rows: Array<{ line: number; identifier: string; name: string; status: string; message: string }>;
    } | null;
}

export default function AdminUsers({ users, roles, programs, lastReport }: Props) {
    const [tab, setTab] = useState<'list' | 'import'>('list');
    const [search, setSearch] = useState('');
    const [roleFilter, setRoleFilter] = useState('all');

    const createForm = useForm({
        identifier: '',
        name: '',
        email: '',
        role_id: String(roles.find((r) => r.slug === 'mahasiswa')?.id ?? roles[0]?.id ?? ''),
        prodi: programs[0] ? `${programs[0].degree} ${programs[0].name}` : 'D4 Teknologi Rekayasa Perangkat Lunak',
        semester: 1,
    });

    const importForm = useForm<{ csv_text: string; csv_file: File | null }>({
        csv_text:
            'identifier,name,role,prodi,email,semester\n2401010105,Nadira Putri,mahasiswa,D4 Teknologi Rekayasa Perangkat Lunak,,1',
        csv_file: null,
    });

    const filteredUsers = useMemo(() => {
        const q = search.trim().toLowerCase();
        return users.filter((u) => {
            if (roleFilter !== 'all' && u.role !== roleFilter) return false;
            if (!q) return true;
            return (
                u.identifier.toLowerCase().includes(q) ||
                u.name.toLowerCase().includes(q) ||
                u.email.toLowerCase().includes(q)
            );
        });
    }, [users, search, roleFilter]);

    return (
        <AppShell>
            <Head title="Manajemen Pengguna & Impor CSV" />

            <div className="space-y-5 py-2">
                <PageHeader
                    breadcrumbs={[
                        { label: 'Beranda', href: '/dashboard' },
                        { label: 'Akun & Pengguna SSO' },
                    ]}
                    eyebrow="Admin Sistem · Layar L-21 (FR-IDN-09, 10, 12)"
                    title="Manajemen Akun Pengguna & Impor CSV"
                    description="Tambahkan akun civitas secara manual maupun impor CSV massal. Kata sandi awal sama dengan ID (wajib ganti pada login pertama, berlaku 14 hari)."
                    actions={
                        <div className="flex flex-wrap items-center gap-2">
                            <a
                                href="/admin/users/template"
                                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)]"
                            >
                                <Download className="h-3.5 w-3.5 text-[var(--accent)]" />
                                Unduh Template CSV
                            </a>
                        </div>
                    }
                />

                <div className="flex gap-1 border-b border-[var(--border)] pb-px">
                    <button
                        type="button"
                        onClick={() => setTab('list')}
                        className={cn(
                            'border-b-2 px-4 py-2.5 text-xs font-medium transition-colors',
                            tab === 'list' ? 'border-[var(--accent)] text-[var(--accent)]' : 'border-transparent text-[var(--text-2)]',
                        )}
                    >
                        Tambah Manual &amp; Daftar Akun ({users.length})
                    </button>
                    <button
                        type="button"
                        onClick={() => setTab('import')}
                        className={cn(
                            'border-b-2 px-4 py-2.5 text-xs font-medium transition-colors',
                            tab === 'import' ? 'border-[var(--accent)] text-[var(--accent)]' : 'border-transparent text-[var(--text-2)]',
                        )}
                    >
                        Impor Massal CSV Pengguna
                    </button>
                </div>

                {tab === 'list' ? (
                    <div className="space-y-5">
                        <SectionCard
                            title="Tambah Pengguna Baru (Manual)"
                            subtitle="Email kampus otomatis berbentuk {identifier}@poltekmi.ac.id jika dikosongkan"
                        >
                            <form
                                onSubmit={(e) => {
                                    e.preventDefault();
                                    createForm.post('/admin/users', {
                                        preserveScroll: true,
                                        onSuccess: () => createForm.setData({ ...createForm.data, identifier: '', name: '', email: '' }),
                                    });
                                }}
                                className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6"
                            >
                                <input
                                    type="text"
                                    required
                                    placeholder="NIM / NIDN / ID Staf"
                                    value={createForm.data.identifier}
                                    onChange={(e) => createForm.setData('identifier', e.target.value)}
                                    className="h-9 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs"
                                />
                                <input
                                    type="text"
                                    required
                                    placeholder="Nama Lengkap Civitas"
                                    value={createForm.data.name}
                                    onChange={(e) => createForm.setData('name', e.target.value)}
                                    className="h-9 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs lg:col-span-2"
                                />
                                <Select
                                    value={createForm.data.role_id}
                                    onChange={(e) => createForm.setData('role_id', e.target.value)}
                                    className="h-9 w-full"
                                >
                                    {roles.map((r) => (
                                        <option key={r.id} value={r.id}>
                                            {r.name} (L{r.level})
                                        </option>
                                    ))}
                                </Select>
                                <Select
                                    value={createForm.data.prodi}
                                    onChange={(e) => createForm.setData('prodi', e.target.value)}
                                    className="h-9 w-full"
                                >
                                    {programs.map((pr) => (
                                        <option key={pr.id} value={`${pr.degree} ${pr.name}`}>
                                            {pr.degree} {pr.name}
                                        </option>
                                    ))}
                                    <option value="Bagian Akademik Kampus">Bagian Akademik Kampus</option>
                                    <option value="UPT Teknologi Informasi & Keamanan">UPT TI &amp; Keamanan</option>
                                </Select>
                                <button
                                    type="submit"
                                    disabled={createForm.processing}
                                    className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                                >
                                    <UserPlus className="h-3.5 w-3.5" />
                                    Tambah Akun
                                </button>
                                <input
                                    type="email"
                                    placeholder="Email kustom (opsional, default {ID}@poltekmi.ac.id)"
                                    value={createForm.data.email}
                                    onChange={(e) => createForm.setData('email', e.target.value)}
                                    className="h-9 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs sm:col-span-2 lg:col-span-4"
                                />
                                <div className="flex items-center gap-2 lg:col-span-2">
                                    <span className="text-[11px] text-[var(--text-3)]">Semester:</span>
                                    <input
                                        type="number"
                                        min={1}
                                        max={8}
                                        value={createForm.data.semester}
                                        onChange={(e) => createForm.setData('semester', Number(e.target.value))}
                                        className="h-9 w-20 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 font-mono text-xs"
                                    />
                                </div>
                            </form>
                            {(createForm.errors.identifier || createForm.errors.email || createForm.errors.name) && (
                                <p className="mt-2 text-xs text-[var(--danger)]">
                                    {createForm.errors.identifier || createForm.errors.email || createForm.errors.name}
                                </p>
                            )}
                        </SectionCard>

                        <SectionCard
                            title={`Daftar Akun SSO Terdaftar (${filteredUsers.length}/${users.length})`}
                            subtitle="Reset sandi ke ID akan mengatur ulang kata sandi menjadi NIM/NIDN/ID Staf dan mewajibkan penggantian pada login berikutnya"
                            action={
                                <div className="flex flex-wrap items-center gap-2">
                                    <div className="relative">
                                        <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-[var(--text-3)]" />
                                        <input
                                            type="search"
                                            value={search}
                                            onChange={(e) => setSearch(e.target.value)}
                                            placeholder="Cari ID / nama / email..."
                                            className="h-9 w-48 rounded-lg border border-[var(--border)] bg-[var(--bg)] pr-2.5 pl-8 text-xs"
                                        />
                                    </div>
                                    <Select
                                        value={roleFilter}
                                        onChange={(e) => setRoleFilter(e.target.value)}
                                        className="h-9 min-w-[160px]"
                                    >
                                        <option value="all">Semua Peran</option>
                                        {roles.map((r) => (
                                            <option key={r.id} value={r.slug}>
                                                {r.name}
                                            </option>
                                        ))}
                                    </Select>
                                </div>
                            }
                        >
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-xs">
                                    <thead>
                                        <tr className="border-b border-[var(--border)] text-[11px] text-[var(--text-3)]">
                                            <th className="py-2.5 pr-3">ID / NIM / NIDN</th>
                                            <th className="py-2.5 pr-3">Nama &amp; Email</th>
                                            <th className="py-2.5 pr-3">Peran</th>
                                            <th className="py-2.5 pr-3">Keamanan Sandi</th>
                                            <th className="py-2.5 text-right">Aksi Admin</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-[var(--border)]">
                                        {filteredUsers.map((u) => (
                                            <tr key={u.id}>
                                                <td className="py-2.5 pr-3 font-mono font-semibold text-[var(--accent)]">
                                                    {u.identifier}
                                                </td>
                                                <td className="py-2.5 pr-3">
                                                    <div className="font-medium text-[var(--text)]">{u.name}</div>
                                                    <div className="font-mono text-[11px] text-[var(--text-3)]">{u.email}</div>
                                                </td>
                                                <td className="py-2.5 pr-3">
                                                    <StatusBadge status="info" labelOverride={u.role_label} />
                                                </td>
                                                <td className="py-2.5 pr-3">
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        <StatusBadge status={u.is_active ? 'aktif' : 'nonaktif'} />
                                                        {u.is_locked && <StatusBadge status="terlambat" labelOverride="Terkunci 15m" />}
                                                        {u.must_change_password && (
                                                            <StatusBadge
                                                                status="diajukan"
                                                                labelOverride={
                                                                    u.initial_password_expires_at
                                                                        ? `Wajib Ganti Sandi (s.d. ${formatDateTimeId(u.initial_password_expires_at)})`
                                                                        : 'Wajib Ganti Sandi'
                                                                }
                                                            />
                                                        )}
                                                    </div>
                                                </td>
                                                <td className="py-2.5 text-right">
                                                    <button
                                                        type="button"
                                                        onClick={() => router.post(`/admin/users/${u.id}/reset-to-id`, {}, { preserveScroll: true })}
                                                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11px] font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                                                    >
                                                        <RotateCcw className="h-3 w-3" />
                                                        Reset Sandi ke ID
                                                    </button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </SectionCard>
                    </div>
                ) : (
                    <div className="grid gap-5 lg:grid-cols-12">
                        <div className="lg:col-span-6">
                            <SectionCard
                                title="Unggah atau Tempel CSV Akun Pengguna"
                                subtitle="Format: identifier,name,role,prodi,email,semester"
                            >
                                <form
                                    onSubmit={(e) => {
                                        e.preventDefault();
                                        importForm.post('/admin/users/import', {
                                            forceFormData: true,
                                            preserveScroll: true,
                                        });
                                    }}
                                    className="space-y-3"
                                >
                                    <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg)] p-3 text-xs text-[var(--text-2)]">
                                        <FileSpreadsheet className="h-4 w-4 text-[var(--accent)]" />
                                        <input
                                            type="file"
                                            accept=".csv,text/csv"
                                            onChange={(e) => importForm.setData('csv_file', e.target.files?.[0] ?? null)}
                                            className="w-full text-xs"
                                        />
                                    </label>

                                    <textarea
                                        rows={6}
                                        value={importForm.data.csv_text}
                                        onChange={(e) => importForm.setData('csv_text', e.target.value)}
                                        className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 font-mono text-xs"
                                    />

                                    <button
                                        type="submit"
                                        disabled={importForm.processing}
                                        className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                                    >
                                        <Upload className="h-3.5 w-3.5" />
                                        Proses Impor CSV Pengguna
                                    </button>
                                </form>
                            </SectionCard>
                        </div>

                        <div className="lg:col-span-6">
                            <SectionCard title="Laporan Hasil Impor Baris demi Baris">
                                {!lastReport ? (
                                    <p className="text-xs text-[var(--text-3)]">
                                        Jalankan impor CSV di sebelah kiri untuk melihat hasil per baris.
                                    </p>
                                ) : (
                                    <div className="space-y-3">
                                        <div className="grid grid-cols-4 gap-2 text-center font-mono text-xs">
                                            <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2">
                                                Total: <strong>{lastReport.total}</strong>
                                            </div>
                                            <div className="rounded-lg bg-[var(--success-soft)] p-2 text-[var(--success)]">
                                                Buat: <strong>{lastReport.imported}</strong>
                                            </div>
                                            <div className="rounded-lg bg-[var(--surface-2)] p-2 text-[var(--text-2)]">
                                                Duplikat: <strong>{lastReport.skipped}</strong>
                                            </div>
                                            <div className="rounded-lg bg-[var(--danger-soft)] p-2 text-[var(--danger)]">
                                                Gagal: <strong>{lastReport.failed}</strong>
                                            </div>
                                        </div>
                                        <div className="max-h-72 divide-y divide-[var(--border)] overflow-y-auto rounded-lg border border-[var(--border)]">
                                            {lastReport.rows.map((row) => (
                                                <div key={row.line} className="flex items-start justify-between gap-2 p-2.5 text-xs">
                                                    <div>
                                                        <div className="font-mono font-semibold text-[var(--text)]">
                                                            Baris {row.line}: {row.identifier || '-'} ({row.name || '-'})
                                                        </div>
                                                        <div className="text-[11px] text-[var(--text-2)]">{row.message}</div>
                                                    </div>
                                                    <StatusBadge status={row.status === 'berhasil' ? 'disetujui' : row.status === 'duplikat' ? 'diajukan' : 'terlambat'} labelOverride={row.status} />
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </SectionCard>
                        </div>
                    </div>
                )}
            </div>
        </AppShell>
    );
}
