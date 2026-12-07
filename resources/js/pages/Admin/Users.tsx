import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Head, router, useForm, usePage } from '@inertiajs/react';
import {
    CheckCircle2,
    Download,
    FileSpreadsheet,
    KeyRound,
    Lock,
    Plus,
    RotateCcw,
    Search,
    Unlock,
    Upload,
    UserPlus,
} from 'lucide-react';
import AppShell from '@/layouts/AppShell';
import { ConfirmDialog, PageHeader, Pagination, SectionCard, Select, StatusBadge, cn, formatDateTimeId } from '@/components/ui';
import type { SharedProps } from '@/types/lms';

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
    usersPagination?: {
        current_page: number;
        last_page: number;
        per_page: number;
        total: number;
    };
    totalAllUsers?: number;
    filters?: {
        search?: string;
        role?: string;
        prodi?: string;
        angkatan?: string;
        status?: string;
        per_page?: number;
    };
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

export default function AdminUsers({
    users,
    usersPagination,
    totalAllUsers,
    filters = {},
    roles,
    programs,
    lastReport,
}: Props) {
    const { props: shared } = usePage<SharedProps>();
    const actorLevel = shared.auth.user?.role_level ?? 99;
    const assignableRoles = useMemo(
        () => roles.filter((r) => actorLevel === 1 || (r.slug !== 'admin_sistem' && r.level > actorLevel)),
        [roles, actorLevel],
    );
    const roleLevelBySlug = useMemo(() => {
        const m = new Map<string, number>();
        roles.forEach((r) => m.set(r.slug, r.level));
        return m;
    }, [roles]);

    const [tab, setTab] = useState<'list' | 'import'>('list');
    const [showCreateUser, setShowCreateUser] = useState(false);
    const [resetTarget, setResetTarget] = useState<UserRow | null>(null);
    const [search, setSearch] = useState(filters.search ?? '');
    const [roleFilter, setRoleFilter] = useState(filters.role ?? 'all');
    const [prodiFilter, setProdiFilter] = useState(filters.prodi ?? 'all');
    const [angkatanFilter, setAngkatanFilter] = useState(filters.angkatan ?? 'all');
    const [statusFilter, setStatusFilter] = useState(filters.status ?? 'all');
    const isInitialMount = useRef(true);

    const page = usersPagination?.current_page ?? 1;
    const totalPages = usersPagination?.last_page ?? 1;
    const pageSize = usersPagination?.per_page ?? filters.per_page ?? 12;
    const totalItems = usersPagination?.total ?? users.length;
    const overallUsersCount = totalAllUsers ?? totalItems;

    const syncServerFilters = (
        nextSearch: string,
        nextRole: string,
        nextProdi: string,
        nextAngkatan: string,
        nextPage = 1,
        nextPerPage = pageSize,
        nextStatus = statusFilter,
    ) => {
        router.get(
            '/admin/users',
            {
                ...(nextSearch.trim() ? { search: nextSearch.trim() } : {}),
                ...(nextRole !== 'all' ? { role: nextRole } : {}),
                ...(nextProdi !== 'all' ? { prodi: nextProdi } : {}),
                ...(nextAngkatan !== 'all' ? { angkatan: nextAngkatan } : {}),
                ...(nextStatus !== 'all' ? { status: nextStatus } : {}),
                ...(nextPage > 1 ? { page: nextPage } : {}),
                ...(nextPerPage !== 12 ? { per_page: nextPerPage } : {}),
            },
            { preserveState: true, preserveScroll: true, replace: true },
        );
    };

    useEffect(() => {
        if (isInitialMount.current) {
            isInitialMount.current = false;
            return;
        }
        const timer = window.setTimeout(() => {
            syncServerFilters(search, roleFilter, prodiFilter, angkatanFilter, 1, pageSize);
        }, 250);
        return () => window.clearTimeout(timer);
    }, [search]);

    const createForm = useForm({
        identifier: '',
        name: '',
        email: '',
        role_id: String(assignableRoles.find((r) => r.slug === 'mahasiswa')?.id ?? assignableRoles[0]?.id ?? ''),
        prodi: programs[0] ? `${programs[0].degree} ${programs[0].name}` : 'D4 Teknologi Rekayasa Perangkat Lunak',
        semester: 1,
    });

    const importForm = useForm<{ csv_text: string; csv_file: File | null }>({
        csv_text:
            'identifier,name,role,prodi,email,semester\n2401010105,Nadira Putri,mahasiswa,D4 Teknologi Rekayasa Perangkat Lunak,,1',
        csv_file: null,
    });

    const getAngkatan = (u: UserRow): string | null => {
        if (u.role !== 'mahasiswa') return null;
        const m = u.identifier.match(/^(2[0-9])\d{8}$/);
        return m ? `20${m[1]}` : null;
    };

    const angkatanOptions = useMemo(() => {
        const set = new Set<string>(['2023', '2024', '2025', '2026']);
        users.forEach((u) => {
            const ang = getAngkatan(u);
            if (ang) set.add(ang);
        });
        return Array.from(set).sort();
    }, [users]);

    const pagedUsers = users;

    return (
        <AppShell>
            <Head title="Manajemen Pengguna & Impor CSV" />

            <div className="space-y-5 py-2">
                <PageHeader
                    breadcrumbs={[
                        { label: 'Beranda', href: '/dashboard' },
                        { label: 'Akun & Pengguna' },
                    ]}
                    title="Manajemen Akun Pengguna & Impor CSV"
                    description="Kelola akun SSO civitas kampus, pantau status penguncian login, dan impor akun massal."
                    actions={
                        <div className="flex flex-wrap items-center gap-2">
                            <button
                                type="button"
                                onClick={() => {
                                    setTab('list');
                                    setShowCreateUser((v) => !v);
                                }}
                                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                            >
                                <UserPlus className="h-3.5 w-3.5" />
                                {showCreateUser ? 'Tutup Form' : 'Tambah Akun'}
                            </button>
                            <a
                                href="/admin/users/template"
                                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)]"
                            >
                                <Download className="h-3.5 w-3.5 text-[var(--accent-fg)]" />
                                Template CSV
                            </a>
                        </div>
                    }
                />

                <div className="flex gap-1 border-b border-[var(--border)] pb-px">
                    <button
                        type="button"
                        onClick={() => setTab('list')}
                        className={cn(
                            'border-b-2 px-4 py-2.5 text-xs transition-colors',
                            tab === 'list' ? 'border-[var(--accent)] font-semibold text-[var(--accent-fg)]' : 'border-transparent font-medium text-[var(--text-2)] hover:text-[var(--text)]',
                        )}
                    >
                        Daftar Akun ({overallUsersCount})
                    </button>
                    <button
                        type="button"
                        onClick={() => setTab('import')}
                        className={cn(
                            'border-b-2 px-4 py-2.5 text-xs transition-colors',
                            tab === 'import' ? 'border-[var(--accent)] font-semibold text-[var(--accent-fg)]' : 'border-transparent font-medium text-[var(--text-2)] hover:text-[var(--text)]',
                        )}
                    >
                        Impor CSV Pengguna
                    </button>
                </div>

                {tab === 'list' ? (
                    <div className="space-y-5">
                        {(showCreateUser || createForm.errors.identifier || createForm.errors.email || createForm.errors.name) && (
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
                                    {assignableRoles.map((r) => (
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
                        )}

                        <SectionCard
                            title={`Daftar Akun SSO Terdaftar (${totalItems}/${overallUsersCount})`}
                            subtitle="Reset sandi ke ID akan mengatur ulang kata sandi menjadi NIM/NIDN/ID Staf dan mewajibkan penggantian pada login berikutnya"
                            action={
                                (search.trim() !== '' || roleFilter !== 'all' || prodiFilter !== 'all' || angkatanFilter !== 'all' || statusFilter !== 'all') ? (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setSearch('');
                                            setRoleFilter('all');
                                            setProdiFilter('all');
                                            setAngkatanFilter('all');
                                            setStatusFilter('all');
                                            syncServerFilters('', 'all', 'all', 'all', 1, pageSize, 'all');
                                        }}
                                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text-2)] hover:border-[var(--accent)] hover:text-[var(--text)]"
                                    >
                                        <RotateCcw className="h-3.5 w-3.5" />
                                        Reset Filter
                                    </button>
                                ) : null
                            }
                        >
                            <div className="mb-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
                                <div className="relative">
                                    <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-[var(--text-3)]" />
                                    <input
                                        type="search"
                                        value={search}
                                        onChange={(e) => setSearch(e.target.value)}
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter') e.preventDefault();
                                        }}
                                        placeholder="Cari ID / nama / email..."
                                        className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] pr-2.5 pl-8 text-xs"
                                    />
                                </div>
                                <Select
                                    value={roleFilter}
                                    onChange={(e) => {
                                        const next = e.target.value;
                                        setRoleFilter(next);
                                        syncServerFilters(search, next, prodiFilter, angkatanFilter, 1, pageSize, statusFilter);
                                    }}
                                    className="h-9 w-full"
                                >
                                    <option value="all">Semua Peran</option>
                                    {roles.map((r) => (
                                        <option key={r.id} value={r.slug}>
                                            {r.name}
                                        </option>
                                    ))}
                                </Select>
                                <Select
                                    value={prodiFilter}
                                    onChange={(e) => {
                                        const next = e.target.value;
                                        setProdiFilter(next);
                                        syncServerFilters(search, roleFilter, next, angkatanFilter, 1, pageSize, statusFilter);
                                    }}
                                    className="h-9 w-full"
                                >
                                    <option value="all">Semua Program Studi</option>
                                    {programs.map((pr) => (
                                        <option key={pr.id} value={`${pr.degree} ${pr.name}`}>
                                            {pr.degree} {pr.name}
                                        </option>
                                    ))}
                                </Select>
                                <Select
                                    value={angkatanFilter}
                                    onChange={(e) => {
                                        const next = e.target.value;
                                        setAngkatanFilter(next);
                                        syncServerFilters(search, roleFilter, prodiFilter, next, 1, pageSize, statusFilter);
                                    }}
                                    className="h-9 w-full"
                                >
                                    <option value="all">Semua Angkatan</option>
                                    {angkatanOptions.map((yr) => (
                                        <option key={yr} value={yr}>
                                            Angkatan {yr}
                                        </option>
                                    ))}
                                </Select>
                                <Select
                                    value={statusFilter}
                                    onChange={(e) => {
                                        const next = e.target.value;
                                        setStatusFilter(next);
                                        syncServerFilters(search, roleFilter, prodiFilter, angkatanFilter, 1, pageSize, next);
                                    }}
                                    className="h-9 w-full"
                                >
                                    <option value="all">Semua Status</option>
                                    <option value="locked">Terkunci (15m)</option>
                                    <option value="must_change_password">Wajib Ganti Sandi</option>
                                    <option value="inactive">Nonaktif</option>
                                </Select>
                            </div>

                            {/* Mobile Cards */}
                            <div className="space-y-2.5 md:hidden">
                                {pagedUsers.length === 0 ? (
                                    <div className="rounded-xl border border-dashed border-[var(--border)] py-8 text-center text-xs text-[var(--text-3)]">
                                        Tidak ada akun yang sesuai dengan pencarian atau filter.
                                    </div>
                                ) : (
                                    pagedUsers.map((u) => {
                                        const angkatan = getAngkatan(u);
                                        const canReset =
                                            actorLevel === 1 ||
                                            (u.role !== 'admin_sistem' && (roleLevelBySlug.get(u.role) ?? 99) > actorLevel);
                                        return (
                                            <div key={`m-${u.id}`} className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5 text-xs">
                                                <div className="flex items-start justify-between gap-2">
                                                    <div className="min-w-0">
                                                        <div className="flex flex-wrap items-center gap-1.5">
                                                            <span className="font-mono font-semibold text-[var(--accent-fg)]">
                                                                {u.identifier}
                                                            </span>
                                                            {angkatan && (
                                                                <span className="font-mono text-[10px] text-[var(--text-3)]">
                                                                    Angk. {angkatan}{u.semester ? ` · Sem ${u.semester}` : ''}
                                                                </span>
                                                            )}
                                                        </div>
                                                        <div className="mt-1 truncate text-sm font-semibold text-[var(--text)]">{u.name}</div>
                                                        <div className="truncate font-mono text-[11px] text-[var(--text-3)]">{u.email}</div>
                                                    </div>
                                                    <StatusBadge status={u.is_active ? 'aktif' : 'nonaktif'} />
                                                </div>
                                                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                                                    <StatusBadge status="info" labelOverride={u.role_label} />
                                                    {u.is_locked && <StatusBadge status="terlambat" labelOverride="Terkunci 15m" />}
                                                    {u.must_change_password && (
                                                        <StatusBadge status="diajukan" labelOverride="Wajib Ganti Sandi" />
                                                    )}
                                                </div>
                                                {u.prodi && (
                                                    <div className="mt-1.5 text-[11px] text-[var(--text-2)]">{u.prodi}</div>
                                                )}
                                                <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border)] pt-2.5">
                                                    {canReset ? (
                                                        <>
                                                            {u.is_locked && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                        router.post(`/admin/users/${u.id}/unlock`, {}, { preserveScroll: true })
                                                                    }
                                                                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--warning)] bg-[var(--warning-soft)] px-3 text-[11px] font-semibold text-[var(--warning)] hover:opacity-90"
                                                                >
                                                                    <Unlock className="h-3 w-3" />
                                                                    Buka Kunci
                                                                </button>
                                                            )}
                                                            <button
                                                                type="button"
                                                                onClick={() => setResetTarget(u)}
                                                                className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-[11px] font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                                            >
                                                                <RotateCcw className="h-3 w-3" />
                                                                Reset Sandi ke ID
                                                            </button>
                                                        </>
                                                    ) : (
                                                        <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-3)]">
                                                            <Lock className="h-3 w-3" />
                                                            Terlindungi
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })
                                )}
                            </div>

                            <div className="hidden overflow-x-auto md:block">
                                <table className="w-full text-left text-xs">
                                    <thead>
                                        <tr className="border-b border-[var(--border)] text-[11px] text-[var(--text-3)]">
                                            <th className="py-2.5 pr-3">ID / NIM / NIDN</th>
                                            <th className="py-2.5 pr-3">Nama &amp; Email</th>
                                            <th className="py-2.5 pr-3">Peran &amp; Prodi</th>
                                            <th className="py-2.5 pr-3">Keamanan Sandi</th>
                                            <th className="py-2.5 text-right">Aksi Admin</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-[var(--border)]">
                                        {pagedUsers.length === 0 ? (
                                            <tr>
                                                <td colSpan={5} className="py-8 text-center text-xs text-[var(--text-3)]">
                                                    Tidak ada akun yang sesuai dengan pencarian atau filter.
                                                </td>
                                            </tr>
                                        ) : (
                                            pagedUsers.map((u) => {
                                            const angkatan = getAngkatan(u);
                                            return (
                                            <tr key={u.id}>
                                                <td className="py-2.5 pr-3 font-mono font-semibold text-[var(--accent-fg)]">
                                                    <div>{u.identifier}</div>
                                                    {angkatan && (
                                                        <div className="text-[10.5px] font-normal text-[var(--text-3)]">
                                                            Angkatan {angkatan}{u.semester ? ` · Sem ${u.semester}` : ''}
                                                        </div>
                                                    )}
                                                </td>
                                                <td className="py-2.5 pr-3">
                                                    <div className="font-medium text-[var(--text)]">{u.name}</div>
                                                    <div className="font-mono text-[11px] text-[var(--text-3)]">{u.email}</div>
                                                </td>
                                                <td className="py-2.5 pr-3">
                                                    <StatusBadge status="info" labelOverride={u.role_label} />
                                                    <div className="mt-1 text-[11px] text-[var(--text-2)]">{u.prodi ?? '-'}</div>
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
                                                    {actorLevel === 1 || (u.role !== 'admin_sistem' && (roleLevelBySlug.get(u.role) ?? 99) > actorLevel) ? (
                                                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                                                            {u.is_locked && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                        router.post(`/admin/users/${u.id}/unlock`, {}, { preserveScroll: true })
                                                                    }
                                                                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--warning)] bg-[var(--warning-soft)] px-2.5 text-[11px] font-semibold text-[var(--warning)] hover:opacity-90"
                                                                >
                                                                    <Unlock className="h-3 w-3" />
                                                                    Buka Kunci
                                                                </button>
                                                            )}
                                                            <button
                                                                type="button"
                                                                onClick={() => setResetTarget(u)}
                                                                className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11px] font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                                            >
                                                                <RotateCcw className="h-3 w-3" />
                                                                Reset Sandi ke ID
                                                            </button>
                                                        </div>
                                                    ) : (
                                                        <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-3)]">
                                                            <Lock className="h-3 w-3" />
                                                            Terlindungi
                                                        </span>
                                                    )}
                                                </td>
                                            </tr>
                                        );
                                        })
                                        )}
                                    </tbody>
                                </table>
                            </div>

                            <Pagination
                                page={page}
                                totalPages={totalPages}
                                totalItems={totalItems}
                                pageSize={pageSize}
                                onPageChange={(nextPage) =>
                                    syncServerFilters(search, roleFilter, prodiFilter, angkatanFilter, nextPage, pageSize)
                                }
                                onPageSizeChange={(nextSize) =>
                                    syncServerFilters(search, roleFilter, prodiFilter, angkatanFilter, 1, nextSize)
                                }
                                pageSizeOptions={[10, 12, 25, 50]}
                                itemLabel="akun"
                            />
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
                                        <FileSpreadsheet className="h-4 w-4 text-[var(--accent-fg)]" />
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
                                        <div className="grid grid-cols-2 gap-2 text-center font-mono text-xs sm:grid-cols-4">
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
                <ConfirmDialog
                    open={resetTarget !== null}
                    danger
                    title="Reset Kata Sandi ke ID Bawaan?"
                    description={`Kata sandi milik ${resetTarget?.name ?? ''} (${resetTarget?.identifier ?? ''}) akan direset menjadi "${resetTarget?.identifier ?? ''}", akun dibuka kuncinya, dan wajib diganti dalam 14 hari.`}
                    confirmLabel="Ya, Reset Sandi"
                    onCancel={() => setResetTarget(null)}
                    onConfirm={() => {
                        if (!resetTarget) return;
                        const id = resetTarget.id;
                        setResetTarget(null);
                        router.post(`/admin/users/${id}/reset-to-id`, {}, { preserveScroll: true });
                    }}
                />
            </div>
        </AppShell>
    );
}
