import React, { useMemo, useState } from 'react';
import { Head, Link, router, useForm } from '@inertiajs/react';
import {
    Check,
    Copy,
    KeyRound,
    Lock,
    Minus,
    Plus,
    RefreshCw,
    RotateCcw,
    Save,
    Search,
    ShieldCheck,
    Trash2,
    Users,
} from 'lucide-react';
import AppShell from '@/layouts/AppShell';
import PermissionMatrix, { type PermissionModuleGroup } from '@/components/PermissionMatrix';
import { ConfirmDialog, PageHeader, SectionCard, Select, StatCard, StatusBadge, UserAvatar, cn, formatDateTimeId } from '@/components/ui';

interface RoleRow {
    id: number;
    slug: string;
    name: string;
    description: string | null;
    level: number;
    is_system: boolean;
    is_highest: boolean;
    users_count: number;
    creator_name: string;
    permissions: string[];
    perm_count: number;
    perm_ratio: number;
    can_edit: boolean;
    can_delete: boolean;
}

interface UserRow {
    id: number;
    identifier: string;
    name: string;
    email: string;
    avatar_url?: string | null;
    role: string;
    role_id: number | null;
    role_label: string;
    prodi: string | null;
    is_active: boolean;
}

interface RbacLogRow {
    id: number;
    actor_identifier: string;
    action: string;
    summary: string;
    created_at: string;
}

interface Props {
    roles: RoleRow[];
    modules: PermissionModuleGroup[];
    users: UserRow[];
    recentRbacLogs?: RbacLogRow[];
    stats: {
        total_roles: number;
        preset_roles: number;
        custom_roles: number;
        total_permissions: number;
    };
    currentUser: {
        id: number;
        role_level: number;
        allowed_permissions: string[];
        can_manage: boolean;
        can_assign: boolean;
    };
}

export default function RbacAdmin({
    roles,
    modules,
    users,
    recentRbacLogs = [],
    stats,
    currentUser,
}: Props) {
    const defaultRole = roles.find((r) => r.can_edit) ?? roles[0] ?? null;

    const [tab, setTab] = useState<'roles' | 'compare' | 'assign'>('roles');
    const [mode, setMode] = useState<'edit' | 'create'>(defaultRole ? 'edit' : 'create');
    const [selectedRoleId, setSelectedRoleId] = useState<number>(defaultRole?.id ?? 0);
    const [deleteTarget, setDeleteTarget] = useState<RoleRow | null>(null);
    const [userSearch, setUserSearch] = useState('');
    const [userRoleFilter, setUserRoleFilter] = useState<string>('all');
    const [compareModuleFilter, setCompareModuleFilter] = useState<string>('all');
    const [compareSearch, setCompareSearch] = useState('');
    const [compareDiffOnly, setCompareDiffOnly] = useState(false);

    const activeRole = roles.find((r) => r.id === selectedRoleId) ?? defaultRole;

    const form = useForm({
        name: activeRole?.name ?? '',
        slug: activeRole?.slug ?? '',
        description: activeRole?.description ?? '',
        level: activeRole?.level ?? Math.max(currentUser.role_level + 1, 5),
        permissions: activeRole?.permissions ?? (['dashboard.view', 'classes.view'] as string[]),
    });

    const selectRole = (r: RoleRow) => {
        setMode('edit');
        setSelectedRoleId(r.id);
        form.clearErrors();
        form.setData({
            name: r.name,
            slug: r.slug,
            description: r.description ?? '',
            level: r.level,
            permissions: r.permissions,
        });
    };

    const openCreate = (cloneFrom?: RoleRow) => {
        setMode('create');
        form.clearErrors();
        form.setData({
            name: cloneFrom ? `Salinan ${cloneFrom.name}` : '',
            slug: '',
            description: cloneFrom ? (cloneFrom.description ?? '') : '',
            level: cloneFrom
                ? Math.max(currentUser.role_level + 1, Math.min(99, cloneFrom.level + 1))
                : Math.max(currentUser.role_level + 1, 5),
            permissions: cloneFrom ? [...cloneFrom.permissions] : ['dashboard.view'],
        });
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (mode === 'edit' && activeRole) {
            form.post(`/admin/rbac/roles/${activeRole.id}`, {
                preserveScroll: true,
            });
        } else {
            form.post('/admin/rbac/roles', {
                preserveScroll: true,
                onSuccess: () => setMode('edit'),
            });
        }
    };

    const isMatrixReadOnly = mode === 'edit' && (!activeRole?.can_edit || activeRole?.is_highest);

    // Compute live diff & effective domain summary
    const permDiff = useMemo(() => {
        const baseline = mode === 'edit' && activeRole ? new Set(activeRole.permissions) : new Set<string>();
        const current = new Set(form.data.permissions);
        let added = 0;
        let removed = 0;
        current.forEach((p) => {
            if (!baseline.has(p)) added++;
        });
        baseline.forEach((p) => {
            if (!current.has(p)) removed++;
        });
        const metaChanged =
            mode === 'create' ||
            (activeRole !== null &&
                (form.data.name !== activeRole.name ||
                    form.data.level !== activeRole.level ||
                    (form.data.description ?? '') !== (activeRole.description ?? '')));
        return {
            added,
            removed,
            isDirty: !isMatrixReadOnly && (added > 0 || removed > 0 || metaChanged),
        };
    }, [mode, activeRole, form.data, isMatrixReadOnly]);

    const effectiveDomains = useMemo(() => {
        const selectedSet = new Set(form.data.permissions);
        return modules
            .map((m) => ({
                module: m.module,
                active: m.actions.filter((a) => selectedSet.has(a.name)).length,
                total: m.actions.length,
            }))
            .filter((d) => d.active > 0);
    }, [modules, form.data.permissions]);

    const filteredUsers = useMemo(() => {
        const q = userSearch.trim().toLowerCase();
        return users.filter((u) => {
            if (userRoleFilter !== 'all' && String(u.role_id ?? '') !== userRoleFilter) return false;
            if (!q) return true;
            return (
                u.name.toLowerCase().includes(q) ||
                u.identifier.toLowerCase().includes(q) ||
                u.role_label.toLowerCase().includes(q) ||
                (u.prodi ?? '').toLowerCase().includes(q)
            );
        });
    }, [users, userSearch, userRoleFilter]);

    const visibleCompareModules = useMemo(() => {
        const q = compareSearch.trim().toLowerCase();
        return modules
            .filter((m) => (compareModuleFilter === 'all' ? true : m.module === compareModuleFilter))
            .map((m) => {
                const acts = m.actions.filter((act) => {
                    if (compareDiffOnly) {
                        const counts = roles.filter((r) => r.permissions.includes(act.name)).length;
                        if (counts === 0 || counts === roles.length) return false;
                    }
                    if (!q) return true;
                    return (
                        act.label.toLowerCase().includes(q) ||
                        act.name.toLowerCase().includes(q) ||
                        m.module.toLowerCase().includes(q)
                    );
                });
                return { ...m, actions: acts };
            })
            .filter((m) => m.actions.length > 0);
    }, [modules, compareModuleFilter, compareSearch, compareDiffOnly, roles]);

    return (
        <AppShell>
            <Head title="Manajemen RBAC Dinamis" />

            <div className="w-full min-w-0 space-y-5 py-1 sm:py-2">
                <PageHeader
                    breadcrumbs={[
                        { label: 'Beranda', href: '/dashboard' },
                        { label: 'Manajemen RBAC Dinamis' },
                    ]}
                    eyebrow="Otoritas Admin Sistem · Arsitektur Matriks Hak Akses"
                    title="Manajemen Role & Matriks Hak Akses (RBAC)"
                    description="Kelola peran bawaan maupun kustom dengan pemetaan izin berbasis domain serta perlindungan anti-eskalasi wewenang."
                    actions={
                        currentUser.can_manage && (
                            <div className="flex flex-wrap items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => router.post('/admin/rbac/sync', {}, { preserveScroll: true })}
                                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)]"
                                >
                                    <RefreshCw className="h-3.5 w-3.5" />
                                    Sinkronkan Katalog
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setTab('roles');
                                        openCreate();
                                    }}
                                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                                >
                                    <Plus className="h-3.5 w-3.5" />
                                    Buat Role Kustom
                                </button>
                            </div>
                        )
                    }
                />

                {/* Stats Grid */}
                <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5 lg:grid-cols-4">
                    <StatCard
                        label="Total Peran Terdaftar"
                        value={stats.total_roles}
                        sub={`${stats.preset_roles} Bawaan SRS · ${stats.custom_roles} Kustom`}
                        icon={ShieldCheck}
                        tone="info"
                    />
                    <StatCard
                        label="Katalog Hak Akses"
                        value={stats.total_permissions}
                        sub={`Lintas ${modules.length} domain modul`}
                        icon={KeyRound}
                    />
                    <StatCard
                        label="Akun Civitas Terpetakan"
                        value={users.length}
                        sub="Terikat pada role dinamis"
                        icon={Users}
                        tone="success"
                    />
                    <StatCard
                        label="Level Otoritas Anda"
                        value={`Level ${currentUser.role_level}`}
                        sub="Hierarki teratas = Level 1"
                        icon={Lock}
                    />
                </div>

                {/* Workspace Tabs */}
                <div className="flex gap-1 overflow-x-auto border-b border-[var(--border)] pb-px">
                    {[
                        { id: 'roles' as const, label: `Daftar Peran & Editor (${roles.length})` },
                        { id: 'compare' as const, label: 'Matriks Perbandingan Peran' },
                        { id: 'assign' as const, label: `Penetapan Peran Pengguna (${users.length})` },
                    ].map((t) => (
                        <button
                            key={t.id}
                            type="button"
                            onClick={() => setTab(t.id)}
                            className={cn(
                                'shrink-0 border-b-2 px-4 py-2.5 text-xs font-medium transition-colors',
                                tab === t.id
                                    ? 'border-[var(--accent)] font-semibold text-[var(--accent)]'
                                    : 'border-transparent text-[var(--text-2)] hover:text-[var(--text)]',
                            )}
                        >
                            {t.label}
                        </button>
                    ))}
                </div>

                {/* TAB 1: SLIM STICKY SIDEBAR (4) + OPEN ACCORDION MATRIX (8) */}
                {tab === 'roles' && (
                    <div className="space-y-5">
                        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start [&>*]:min-w-0">
                            {/* Left Slim Sticky Navigation List */}
                            <div className="space-y-4 lg:sticky lg:top-20 lg:col-span-4">
                                <SectionCard
                                    title="Pilih Peran Kampus"
                                    subtitle="Klik peran untuk mengedit hak aksesnya"
                                    bodyClassName="p-2 sm:p-2.5"
                                >
                                    <div className="space-y-1">
                                        {roles.map((r) => {
                                            const isSelected = mode === 'edit' && activeRole?.id === r.id;
                                            return (
                                                <div
                                                    key={r.id}
                                                    role="button"
                                                    tabIndex={0}
                                                    onClick={() => selectRole(r)}
                                                    onKeyDown={(e) => {
                                                        if (e.key === 'Enter' || e.key === ' ') {
                                                            e.preventDefault();
                                                            selectRole(r);
                                                        }
                                                    }}
                                                    className={cn(
                                                        'group flex cursor-pointer items-center justify-between gap-2.5 rounded-lg border px-3 py-2.5 transition-colors',
                                                        isSelected
                                                            ? 'border-[var(--accent)]/60 bg-[var(--accent-soft)]/55'
                                                            : 'border-transparent hover:border-[var(--border)] hover:bg-[var(--bg)]',
                                                    )}
                                                >
                                                    <div className="min-w-0 flex-1">
                                                        <div className="flex items-center gap-1.5">
                                                            <span
                                                                className={cn(
                                                                    'inline-flex h-5 shrink-0 items-center rounded px-1.5 font-mono text-[10px] font-bold',
                                                                    isSelected
                                                                        ? 'bg-[var(--accent)] text-white'
                                                                        : 'bg-[var(--surface-2)] text-[var(--text-2)]',
                                                                )}
                                                            >
                                                                L{r.level}
                                                            </span>
                                                            <span className="truncate text-xs font-semibold text-[var(--text)]">
                                                                {r.name}
                                                            </span>
                                                            {r.is_highest && (
                                                                <span title="Otoritas Penuh Terkunci" className="inline-flex shrink-0">
                                                                    <Lock className="h-3 w-3 text-[var(--text-3)]" />
                                                                </span>
                                                            )}
                                                        </div>
                                                        <div className="mt-1 flex items-center gap-2 text-[11px] text-[var(--text-3)]">
                                                            <span className="font-mono tabular-nums">
                                                                {r.perm_count}/{stats.total_permissions} izin ({r.perm_ratio}%)
                                                            </span>
                                                            <span>·</span>
                                                            <span>{r.users_count} akun</span>
                                                            {!r.is_system && (
                                                                <>
                                                                    <span>·</span>
                                                                    <span className="font-medium text-[var(--accent)]">Kustom</span>
                                                                </>
                                                            )}
                                                        </div>
                                                    </div>

                                                    <div
                                                        className="flex shrink-0 items-center gap-1"
                                                        onClick={(e) => e.stopPropagation()}
                                                    >
                                                        {currentUser.can_manage && (
                                                            <button
                                                                type="button"
                                                                onClick={() => openCreate(r)}
                                                                title={`Duplikat ${r.name} sebagai template peran baru`}
                                                                className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-3)] hover:bg-[var(--surface)] hover:text-[var(--accent)]"
                                                            >
                                                                <Copy className="h-3.5 w-3.5" />
                                                            </button>
                                                        )}
                                                        {r.can_delete && (
                                                            <button
                                                                type="button"
                                                                onClick={() => setDeleteTarget(r)}
                                                                title={`Hapus ${r.name}`}
                                                                className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-3)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                                                            >
                                                                <Trash2 className="h-3.5 w-3.5" />
                                                            </button>
                                                        )}
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </SectionCard>

                                {/* Effective Permissions Summary Inspector */}
                                <SectionCard
                                    title="Ringkasan Akses Efektif"
                                    subtitle={`${effectiveDomains.length} dari ${modules.length} domain aktif (${form.data.permissions.length} izin)`}
                                    bodyClassName="p-3.5"
                                >
                                    {effectiveDomains.length === 0 ? (
                                        <p className="text-xs text-[var(--text-3)]">Belum ada hak akses yang dipilih.</p>
                                    ) : (
                                        <div className="flex flex-wrap gap-1.5">
                                            {effectiveDomains.map((d) => (
                                                <span
                                                    key={d.module}
                                                    className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-[11px] text-[var(--text-2)]"
                                                >
                                                    <span className="truncate font-medium text-[var(--text)]">{d.module}</span>
                                                    <span className="font-mono text-[10px] text-[var(--accent)]">
                                                        {d.active}/{d.total}
                                                    </span>
                                                </span>
                                            ))}
                                        </div>
                                    )}
                                </SectionCard>
                            </div>

                            {/* Right Expansive Editor & Grouped Domain Matrix */}
                            <div className="lg:col-span-8">
                                <SectionCard
                                    title={
                                        mode === 'create'
                                            ? 'Buat Peran Kustom Baru'
                                            : `Matriks Peran — ${activeRole?.name ?? ''}`
                                    }
                                    subtitle={
                                        isMatrixReadOnly
                                            ? 'Peran otoritas tertinggi (Admin Sistem) terkunci permanen dengan seluruh hak akses untuk mencegah lockout.'
                                            : 'Kelompokkan hak akses per domain modul; menyalakan aksi otomatis mengaktifkan izin lihat (.view).'
                                    }
                                    action={
                                        <div className="flex flex-wrap items-center gap-2">
                                            {mode === 'edit' && activeRole && (
                                                <>
                                                    <StatusBadge
                                                        status={activeRole.is_system ? 'info' : 'siap_dikerjakan'}
                                                        labelOverride={
                                                            activeRole.is_highest
                                                                ? 'Otoritas Penuh'
                                                                : activeRole.is_system
                                                                  ? 'Bawaan Sistem'
                                                                  : 'Peran Kustom'
                                                        }
                                                    />
                                                    {currentUser.can_manage && (
                                                        <button
                                                            type="button"
                                                            onClick={() => openCreate(activeRole)}
                                                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--text-2)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                                                        >
                                                            <Copy className="h-3.5 w-3.5" />
                                                            Duplikat
                                                        </button>
                                                    )}
                                                </>
                                            )}
                                            {mode === 'create' && activeRole && (
                                                <button
                                                    type="button"
                                                    onClick={() => selectRole(activeRole)}
                                                    className="h-8 rounded-lg border border-[var(--border)] px-3 text-xs font-medium text-[var(--text-2)] hover:text-[var(--text)]"
                                                >
                                                    Kembali ke Editor
                                                </button>
                                            )}
                                        </div>
                                    }
                                >
                                    <form onSubmit={handleSubmit} className="space-y-4">
                                        <div className="grid gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg)]/60 p-3.5 sm:grid-cols-12">
                                            <div className="sm:col-span-4">
                                                <label className="mb-1 block truncate text-xs font-medium text-[var(--text)]">
                                                    Nama Peran
                                                </label>
                                                <input
                                                    type="text"
                                                    required
                                                    disabled={isMatrixReadOnly}
                                                    placeholder="Contoh: Wakil Direktur I"
                                                    value={form.data.name}
                                                    onChange={(e) => form.setData('name', e.target.value)}
                                                    className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs disabled:opacity-65"
                                                />
                                                {form.errors.name && <p className="mt-1 text-xs text-[var(--danger)]">{form.errors.name}</p>}
                                            </div>

                                            <div className="sm:col-span-3">
                                                <label
                                                    className="mb-1 block truncate text-xs font-medium text-[var(--text)]"
                                                    title="Level Hierarki (1 = Tertinggi)"
                                                >
                                                    Level Hierarki
                                                </label>
                                                <input
                                                    type="number"
                                                    min={2}
                                                    max={99}
                                                    disabled={isMatrixReadOnly || (mode === 'edit' && activeRole?.is_system)}
                                                    value={form.data.level}
                                                    onChange={(e) => form.setData('level', Number(e.target.value))}
                                                    className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 font-mono text-xs disabled:opacity-65"
                                                />
                                                {form.errors.level && <p className="mt-1 text-xs text-[var(--danger)]">{form.errors.level}</p>}
                                            </div>

                                            <div className="sm:col-span-5">
                                                <label className="mb-1 block truncate text-xs font-medium text-[var(--text)]">
                                                    Keterangan Peran
                                                </label>
                                                <input
                                                    type="text"
                                                    disabled={isMatrixReadOnly}
                                                    placeholder="Fungsi dan batas tanggung jawab..."
                                                    value={form.data.description}
                                                    onChange={(e) => form.setData('description', e.target.value)}
                                                    className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs disabled:opacity-65"
                                                />
                                            </div>
                                        </div>

                                        <PermissionMatrix
                                            modules={modules}
                                            selected={form.data.permissions}
                                            allowed={currentUser.allowed_permissions}
                                            disabled={isMatrixReadOnly}
                                            onChange={(next) => form.setData('permissions', next)}
                                        />
                                        {form.errors.permissions && (
                                            <p className="text-xs text-[var(--danger)]">{form.errors.permissions}</p>
                                        )}

                                        {/* Sticky Contextual Save Bar */}
                                        {!isMatrixReadOnly && (
                                            <div
                                                className={cn(
                                                    'sticky bottom-3 z-20 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 transition-all',
                                                    permDiff.isDirty
                                                        ? 'border-[var(--accent)] bg-[var(--surface)] shadow-[var(--shadow-elevated)]'
                                                        : 'border-[var(--border)] bg-[var(--bg)]/80',
                                                )}
                                            >
                                                <div className="flex flex-wrap items-center gap-2 text-xs">
                                                    {mode === 'create' ? (
                                                        <span className="font-medium text-[var(--text)]">
                                                            Mode Peran Baru · {form.data.permissions.length} izin dipilih
                                                        </span>
                                                    ) : permDiff.isDirty ? (
                                                        <>
                                                            <span className="font-semibold text-[var(--accent)]">Ada perubahan belum disimpan</span>
                                                            {permDiff.added > 0 && (
                                                                <span className="rounded bg-[var(--success-soft)] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--success)]">
                                                                    +{permDiff.added} ditambah
                                                                </span>
                                                            )}
                                                            {permDiff.removed > 0 && (
                                                                <span className="rounded bg-[var(--danger-soft)] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--danger)]">
                                                                    -{permDiff.removed} dicabut
                                                                </span>
                                                            )}
                                                        </>
                                                    ) : (
                                                        <span className="text-[var(--text-3)]">
                                                            Seluruh perubahan tersinkron · {form.data.permissions.length} izin aktif
                                                        </span>
                                                    )}
                                                </div>

                                                <div className="flex items-center gap-2">
                                                    {mode === 'edit' && activeRole && permDiff.isDirty && (
                                                        <button
                                                            type="button"
                                                            onClick={() => selectRole(activeRole)}
                                                            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text-2)] hover:text-[var(--text)]"
                                                        >
                                                            <RotateCcw className="h-3.5 w-3.5" />
                                                            Batalkan
                                                        </button>
                                                    )}
                                                    {mode === 'create' && activeRole && (
                                                        <button
                                                            type="button"
                                                            onClick={() => selectRole(activeRole)}
                                                            className="h-9 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 text-xs font-medium text-[var(--text-2)]"
                                                        >
                                                            Batal
                                                        </button>
                                                    )}
                                                    <button
                                                        type="submit"
                                                        disabled={form.processing}
                                                        className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
                                                    >
                                                        <Save className="h-3.5 w-3.5" />
                                                        {mode === 'edit' ? 'Simpan Perubahan Matriks' : 'Buat Peran Baru'}
                                                    </button>
                                                </div>
                                            </div>
                                        )}
                                    </form>
                                </SectionCard>
                            </div>
                        </div>

                        {recentRbacLogs.length > 0 && (
                            <SectionCard
                                title="Jejak Audit RBAC Terakhir"
                                subtitle="Perubahan hak akses & penetapan peran tercatat permanen"
                                action={
                                    <Link
                                        href="/admin/audit-logs"
                                        className="text-xs font-medium text-[var(--accent)] hover:underline"
                                    >
                                        Lihat Semua di Audit Log →
                                    </Link>
                                }
                            >
                                <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                                    {recentRbacLogs.slice(0, 6).map((log) => (
                                        <div
                                            key={log.id}
                                            className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 text-xs"
                                        >
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--accent)]">
                                                    {log.action}
                                                </span>
                                                <span className="font-mono text-[10.5px] text-[var(--text-3)]">
                                                    {formatDateTimeId(log.created_at)}
                                                </span>
                                            </div>
                                            <p className="mt-1.5 line-clamp-2 text-[11.5px] leading-relaxed text-[var(--text-2)]">
                                                {log.summary}
                                            </p>
                                        </div>
                                    ))}
                                </div>
                            </SectionCard>
                        )}
                    </div>
                )}

                {/* TAB 2: SIDE-BY-SIDE ROLE COMPARISON MATRIX */}
                {tab === 'compare' && (
                    <SectionCard
                        title="Matriks Perbandingan Hak Akses Lintas Peran"
                        subtitle="Audit berdampingan seluruh izin modul untuk memastikan pemisahan tugas (Separation of Duties)"
                        action={
                            <div className="flex flex-wrap items-center gap-2">
                                <div className="relative">
                                    <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-[var(--text-3)]" />
                                    <input
                                        type="search"
                                        value={compareSearch}
                                        onChange={(e) => setCompareSearch(e.target.value)}
                                        placeholder="Cari hak akses..."
                                        className="h-9 w-44 rounded-lg border border-[var(--border)] bg-[var(--bg)] pr-2.5 pl-8 text-xs focus:border-[var(--accent)] focus:outline-none"
                                    />
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setCompareDiffOnly((prev) => !prev)}
                                    className={cn(
                                        'h-9 rounded-lg border px-3 text-xs font-medium transition-colors',
                                        compareDiffOnly
                                            ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                                            : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text-2)] hover:text-[var(--text)]',
                                    )}
                                >
                                    {compareDiffOnly ? 'Menampilkan Perbedaan' : 'Hanya Perbedaan'}
                                </button>
                                <Select
                                    value={compareModuleFilter}
                                    onChange={(e) => setCompareModuleFilter(e.target.value)}
                                    className="h-9 min-w-[200px]"
                                >
                                    <option value="all">Semua Modul ({modules.length})</option>
                                    {modules.map((m) => (
                                        <option key={m.module} value={m.module}>
                                            {m.module}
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
                                        <th className="sticky left-0 z-10 bg-[var(--surface)] py-2.5 pr-4">Modul / Hak Akses</th>
                                        {roles.map((r) => (
                                            <th key={`th-${r.id}`} className="min-w-[110px] px-2 py-2.5 text-center">
                                                <div className="font-semibold text-[var(--text)]">{r.name}</div>
                                                <div className="font-mono text-[10px] text-[var(--text-3)]">
                                                    L{r.level} · {r.perm_count} izin
                                                </div>
                                            </th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-[var(--border)]">
                                    {visibleCompareModules.length === 0 ? (
                                        <tr>
                                            <td colSpan={roles.length + 1} className="py-8 text-center text-xs text-[var(--text-3)]">
                                                Tidak ada izin yang sesuai dengan filter perbandingan.
                                            </td>
                                        </tr>
                                    ) : (
                                        visibleCompareModules.map((mod) => (
                                            <React.Fragment key={`cmp-${mod.module}`}>
                                                <tr className="bg-[var(--surface-2)]/60">
                                                    <td
                                                        colSpan={roles.length + 1}
                                                        className="px-3 py-1.5 font-mono text-[11px] font-semibold text-[var(--accent)]"
                                                    >
                                                        {mod.module}
                                                    </td>
                                                </tr>
                                                {mod.actions.map((act) => (
                                                    <tr key={`cmp-act-${act.name}`} className="hover:bg-[var(--bg)]/50">
                                                        <td className="sticky left-0 bg-[var(--surface)] py-2 pr-4">
                                                            <div className="font-medium text-[var(--text)]">{act.label}</div>
                                                            <div className="font-mono text-[10px] text-[var(--text-3)]">{act.name}</div>
                                                        </td>
                                                        {roles.map((r) => {
                                                            const hasPerm = r.permissions.includes(act.name);
                                                            return (
                                                                <td key={`cell-${r.id}-${act.name}`} className="px-2 py-2 text-center">
                                                                    {hasPerm ? (
                                                                        <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[var(--success-soft)] text-[var(--success)]">
                                                                            <Check className="h-3.5 w-3.5" />
                                                                        </span>
                                                                    ) : (
                                                                        <span className="inline-flex h-6 w-6 items-center justify-center text-[var(--text-3)]/40">
                                                                            <Minus className="h-3.5 w-3.5" />
                                                                        </span>
                                                                    )}
                                                                </td>
                                                            );
                                                        })}
                                                    </tr>
                                                ))}
                                            </React.Fragment>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </SectionCard>
                )}

                {/* TAB 3: ASSIGN USER ROLES */}
                {tab === 'assign' && (
                    <SectionCard
                        title={`Pemetaan Peran Akun Civitas Kampus (${filteredUsers.length}/${users.length})`}
                        subtitle="Setiap perubahan peran akun langsung berlaku dan tercatat pada catatan audit"
                        action={
                            <div className="flex flex-wrap items-center gap-2">
                                <input
                                    type="search"
                                    value={userSearch}
                                    onChange={(e) => setUserSearch(e.target.value)}
                                    placeholder="Cari NIM / NIDN / nama..."
                                    className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs sm:w-52"
                                />
                                <Select
                                    value={userRoleFilter}
                                    onChange={(e) => setUserRoleFilter(e.target.value)}
                                    className="h-9 w-full sm:w-48"
                                >
                                    <option value="all">Semua Peran ({users.length})</option>
                                    {roles.map((r) => (
                                        <option key={`flt-${r.id}`} value={String(r.id)}>
                                            {r.name} ({r.users_count})
                                        </option>
                                    ))}
                                </Select>
                            </div>
                        }
                    >
                        {/* Mobile User Role Cards */}
                        <div className="space-y-3 md:hidden">
                            {filteredUsers.map((u) => (
                                <div key={u.id} className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5">
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="flex min-w-0 items-center gap-2.5">
                                            <UserAvatar name={u.name} avatarUrl={u.avatar_url} size="sm" />
                                            <div className="min-w-0">
                                                <div className="font-mono text-xs font-semibold text-[var(--accent)]">{u.identifier}</div>
                                                <div className="truncate text-sm font-semibold text-[var(--text)]">{u.name}</div>
                                                <div className="truncate text-[11px] text-[var(--text-3)]">{u.prodi ?? u.email}</div>
                                            </div>
                                        </div>
                                        <StatusBadge status="info" labelOverride={u.role_label} />
                                    </div>
                                    <div className="mt-3">
                                        {u.id === currentUser.id ? (
                                            <span className="font-mono text-[11px] text-[var(--text-3)]">Akun Anda (Aktif)</span>
                                        ) : (
                                            <Select
                                                value={u.role_id ?? ''}
                                                disabled={!currentUser.can_assign}
                                                onChange={(e) => {
                                                    const nextRoleId = Number(e.target.value);
                                                    if (!nextRoleId) return;
                                                    router.post(
                                                        `/admin/rbac/users/${u.id}/assign`,
                                                        { role_id: nextRoleId },
                                                        { preserveScroll: true },
                                                    );
                                                }}
                                                className="h-9 w-full"
                                            >
                                                {roles.map((r) => (
                                                    <option
                                                        key={r.id}
                                                        value={r.id}
                                                        disabled={currentUser.role_level !== 1 && r.level <= currentUser.role_level}
                                                    >
                                                        {r.name} (L{r.level})
                                                    </option>
                                                ))}
                                            </Select>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>

                        {/* Desktop Table */}
                        <div className="hidden overflow-x-auto md:block">
                            <table className="w-full text-left text-xs">
                                <thead>
                                    <tr className="border-b border-[var(--border)] text-[11px] text-[var(--text-3)]">
                                        <th className="py-2.5 pr-3">NIM / NIDN / ID</th>
                                        <th className="py-2.5 pr-3">Nama Civitas</th>
                                        <th className="py-2.5 pr-3">Peran Aktif</th>
                                        <th className="py-2.5 text-right">Ubah Peran Dinamis</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-[var(--border)]">
                                    {filteredUsers.map((u) => (
                                        <tr key={u.id}>
                                            <td className="py-2.5 pr-3 font-mono font-semibold text-[var(--accent)]">
                                                {u.identifier}
                                            </td>
                                            <td className="py-2.5 pr-3">
                                                <div className="flex items-center gap-2.5">
                                                    <UserAvatar name={u.name} avatarUrl={u.avatar_url} size="sm" />
                                                    <div>
                                                        <div className="font-medium text-[var(--text)]">{u.name}</div>
                                                        <div className="text-[11px] text-[var(--text-3)]">{u.prodi ?? u.email}</div>
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="py-2.5 pr-3">
                                                <StatusBadge status="info" labelOverride={u.role_label} />
                                            </td>
                                            <td className="py-2.5 text-right">
                                                {u.id === currentUser.id ? (
                                                    <span className="font-mono text-[11px] text-[var(--text-3)]">Akun Anda (Aktif)</span>
                                                ) : (
                                                    <Select
                                                        value={u.role_id ?? ''}
                                                        disabled={!currentUser.can_assign}
                                                        onChange={(e) => {
                                                            const nextRoleId = Number(e.target.value);
                                                            if (!nextRoleId) return;
                                                            router.post(
                                                                `/admin/rbac/users/${u.id}/assign`,
                                                                { role_id: nextRoleId },
                                                                { preserveScroll: true },
                                                            );
                                                        }}
                                                        className="h-9 min-w-[180px]"
                                                    >
                                                        {roles.map((r) => (
                                                            <option
                                                                key={r.id}
                                                                value={r.id}
                                                                disabled={currentUser.role_level !== 1 && r.level <= currentUser.role_level}
                                                            >
                                                                {r.name} (L{r.level})
                                                            </option>
                                                        ))}
                                                    </Select>
                                                )}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </SectionCard>
                )}
            </div>

            <ConfirmDialog
                open={Boolean(deleteTarget)}
                danger
                title="Hapus Peran Kustom?"
                description={`Peran "${deleteTarget?.name ?? ''}" akan dihapus permanen. Pastikan tidak ada pengguna aktif yang masih memakai peran ini.`}
                confirmLabel="Hapus Peran"
                onCancel={() => setDeleteTarget(null)}
                onConfirm={() => {
                    if (!deleteTarget) return;
                    router.delete(`/admin/rbac/roles/${deleteTarget.id}`, {
                        preserveScroll: true,
                        onSuccess: () => {
                            setDeleteTarget(null);
                            if (defaultRole) selectRole(defaultRole);
                        },
                    });
                }}
            />
        </AppShell>
    );
}
