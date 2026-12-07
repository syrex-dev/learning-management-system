import React, { useDeferredValue, useMemo, useState } from 'react';
import { Head, Link, router, useForm } from '@inertiajs/react';
import {
    Check,
    Copy,
    Layers,
    Lock,
    Minus,
    Pencil,
    Plus,
    RefreshCw,
    RotateCcw,
    Save,
    Search,
    Trash2,
} from 'lucide-react';
import AppShell from '@/layouts/AppShell';
import PermissionMatrix, { type PermissionModuleGroup } from '@/components/PermissionMatrix';
import { ConfirmDialog, PageHeader, Pagination, SectionCard, Select, StatusBadge, UserAvatar, cn, formatDateTimeId, useClientPagination } from '@/components/ui';

interface RoleRow {
    id: number;
    slug: string;
    name: string;
    description: string | null;
    level: number;
    level_name?: string;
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

interface RoleLevelRow {
    id: number;
    level: number;
    name: string;
    description: string | null;
    is_locked: boolean;
    roles_count: number;
    roles: Array<{ id: number; slug: string; name: string; is_system: boolean }>;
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
    levels?: RoleLevelRow[];
    modules: PermissionModuleGroup[];
    users: UserRow[];
    recentRbacLogs?: RbacLogRow[];
    stats: {
        total_roles: number;
        preset_roles: number;
        custom_roles: number;
        total_levels?: number;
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
    levels = [],
    modules,
    users,
    recentRbacLogs = [],
    stats,
    currentUser,
}: Props) {
    const defaultRole = roles.find((r) => r.can_edit) ?? roles[0] ?? null;

    const [tab, setTab] = useState<'roles' | 'levels' | 'compare' | 'assign'>('roles');
    const [mode, setMode] = useState<'edit' | 'create'>(defaultRole ? 'edit' : 'create');
    const [selectedRoleId, setSelectedRoleId] = useState<number>(defaultRole?.id ?? 0);
    const [deleteTarget, setDeleteTarget] = useState<RoleRow | null>(null);
    const [pendingRoleSwitch, setPendingRoleSwitch] = useState<RoleRow | null>(null);
    const [syncingRbac, setSyncingRbac] = useState(false);
    const [editingLevelId, setEditingLevelId] = useState<number | null>(null);
    const [deleteLevelTarget, setDeleteLevelTarget] = useState<RoleLevelRow | null>(null);
    const [userSearch, setUserSearch] = useState('');
    const [userRoleFilter, setUserRoleFilter] = useState<string>('all');
    const [compareModuleFilter, setCompareModuleFilter] = useState<string>('all');
    const [compareSearch, setCompareSearch] = useState('');
    const [compareDiffOnly, setCompareDiffOnly] = useState(false);

    const activeRole = roles.find((r) => r.id === selectedRoleId) ?? defaultRole;

    const nextAvailableLevel = useMemo(() => {
        const used = new Set(levels.map((l) => l.level));
        for (let n = Math.max(currentUser.role_level + 1, 2); n <= 99; n++) {
            if (!used.has(n)) return n;
        }
        return 10;
    }, [levels, currentUser.role_level]);

    const levelCreateForm = useForm({
        level: nextAvailableLevel,
        name: '',
        description: '',
    });

    const levelEditForm = useForm({
        level: 2,
        name: '',
        description: '',
    });

    const startEditLevel = (lvl: RoleLevelRow) => {
        setEditingLevelId(lvl.id);
        levelEditForm.clearErrors();
        levelEditForm.setData({
            level: lvl.level,
            name: lvl.name,
            description: lvl.description ?? '',
        });
    };

    const handleCreateLevel = (e: React.FormEvent) => {
        e.preventDefault();
        levelCreateForm.post('/admin/rbac/levels', {
            preserveScroll: true,
            onSuccess: () => {
                levelCreateForm.reset('name', 'description');
            },
        });
    };

    const handleUpdateLevel = (e: React.FormEvent, lvlId: number) => {
        e.preventDefault();
        levelEditForm.post(`/admin/rbac/levels/${lvlId}`, {
            preserveScroll: true,
            onSuccess: () => setEditingLevelId(null),
        });
    };

    const form = useForm({
        name: activeRole?.name ?? '',
        slug: activeRole?.slug ?? '',
        description: activeRole?.description ?? '',
        level: activeRole?.level ?? Math.max(currentUser.role_level + 1, 5),
        permissions: activeRole?.permissions ?? (['dashboard.view', 'classes.view'] as string[]),
    });

    const applySelectRole = (r: RoleRow) => {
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

    const selectRole = (r: RoleRow) => {
        if (r.id === selectedRoleId && mode === 'edit') return;
        if (permDiff.isDirty) {
            setPendingRoleSwitch(r);
            return;
        }
        applySelectRole(r);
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

    const isMatrixReadOnly = !currentUser.can_manage || (mode === 'edit' && (!activeRole?.can_edit || activeRole?.is_highest));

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

    const deferredUserSearch = useDeferredValue(userSearch);
    const deferredCompareSearch = useDeferredValue(compareSearch);

    const filteredUsers = useMemo(() => {
        const q = deferredUserSearch.trim().toLowerCase();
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
    }, [users, deferredUserSearch, userRoleFilter]);

    const {
        page: userPage,
        setPage: setUserPage,
        pageSize: userPageSize,
        setPageSize: setUserPageSize,
        totalItems: userTotalItems,
        totalPages: userTotalPages,
        pagedItems: pagedUsers,
    } = useClientPagination(filteredUsers, 12);

    const visibleCompareModules = useMemo(() => {
        const q = deferredCompareSearch.trim().toLowerCase();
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
    }, [modules, compareModuleFilter, deferredCompareSearch, compareDiffOnly, roles]);

    return (
        <AppShell>
            <Head title="Manajemen RBAC Dinamis" />

            <div className="w-full min-w-0 space-y-5 py-1 sm:py-2">
                <PageHeader
                    breadcrumbs={[
                        { label: 'Beranda', href: '/dashboard' },
                        { label: 'Manajemen RBAC' },
                    ]}
                    title="Manajemen Role & Hak Akses"
                    description="Atur hierarki level peran, matriks izin per modul, perbandingan hak akses, serta penugasan peran pengguna."
                    actions={
                        currentUser.can_manage && (
                            <div className="flex flex-wrap items-center gap-2">
                                <button
                                    type="button"
                                    disabled={syncingRbac}
                                    onClick={() =>
                                        router.post(
                                            '/admin/rbac/sync',
                                            {},
                                            {
                                                preserveScroll: true,
                                                onStart: () => setSyncingRbac(true),
                                                onFinish: () => setSyncingRbac(false),
                                            },
                                        )
                                    }
                                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)] disabled:opacity-60"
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

                {/* Workspace Tabs */}
                <div className="flex gap-1 overflow-x-auto border-b border-[var(--border)] pb-px">
                    {[
                        { id: 'roles' as const, label: `Daftar Peran & Editor (${roles.length})` },
                        { id: 'levels' as const, label: `Level Hierarki (${levels.length})` },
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
                                    ? 'border-[var(--accent)] font-semibold text-[var(--accent-fg)]'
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
                                {/* Slim Role Selector */}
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
                                                                    <span className="font-medium text-[var(--accent-fg)]">Kustom</span>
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
                                                                className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-3)] hover:bg-[var(--surface)] hover:text-[var(--accent-fg)]"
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
                            </div>

                            {/* Right Expansive Editor & Grouped Domain Matrix */}
                            <div className="lg:col-span-8">
                                <SectionCard
                                    title={
                                        mode === 'create'
                                            ? 'Buat Peran Kustom Baru'
                                            : `Matriks Peran - ${activeRole?.name ?? ''}`
                                    }
                                    subtitle={
                                        !currentUser.can_manage
                                            ? 'Mode baca saja: Anda memiliki izin melihat matriks RBAC tanpa hak modifikasi.'
                                            : activeRole?.is_highest
                                              ? 'Peran otoritas tertinggi (Admin Sistem) terkunci permanen dengan seluruh hak akses.'
                                              : isMatrixReadOnly
                                                ? 'Terkunci oleh aturan anti-eskalasi karena level peran setara atau lebih tinggi dari Anda.'
                                                : `${effectiveDomains.length} dari ${modules.length} modul aktif · ${form.data.permissions.length} izin dipilih`
                                    }
                                    action={
                                        <div className="flex flex-wrap items-center gap-2">
                                            {mode === 'edit' && activeRole && (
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
                                                <div className="mb-1 flex items-center justify-between gap-1">
                                                    <label
                                                        className="truncate text-xs font-medium text-[var(--text)]"
                                                        title="Level Hierarki (1 = Tertinggi)"
                                                    >
                                                        Level Hierarki
                                                    </label>
                                                    {currentUser.can_manage && (
                                                        <button
                                                            type="button"
                                                            onClick={() => setTab('levels')}
                                                            className="shrink-0 text-[10.5px] font-semibold text-[var(--accent-fg)] hover:underline"
                                                        >
                                                            Kelola Level →
                                                        </button>
                                                    )}
                                                </div>
                                                {levels.length > 0 && !(mode === 'edit' && activeRole?.is_highest) ? (
                                                    <Select
                                                        value={String(form.data.level)}
                                                        disabled={isMatrixReadOnly}
                                                        onChange={(e) => form.setData('level', Number(e.target.value))}
                                                        className="h-9 text-xs"
                                                        aria-label="Level Hierarki"
                                                    >
                                                        {levels
                                                            .filter((lvl) => lvl.level > 1)
                                                            .map((lvl) => (
                                                                <option
                                                                    key={lvl.id}
                                                                    value={String(lvl.level)}
                                                                    disabled={currentUser.role_level !== 1 && lvl.level <= currentUser.role_level}
                                                                >
                                                                    L{lvl.level} - {lvl.name}
                                                                </option>
                                                            ))}
                                                        {!levels.some((lvl) => lvl.level === form.data.level) && (
                                                            <option value={String(form.data.level)}>
                                                                L{form.data.level} - Level Kustom
                                                            </option>
                                                        )}
                                                    </Select>
                                                ) : (
                                                    <input
                                                        type="number"
                                                        min={1}
                                                        max={99}
                                                        disabled={isMatrixReadOnly}
                                                        value={form.data.level}
                                                        onChange={(e) => form.setData('level', Number(e.target.value))}
                                                        className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 font-mono text-xs disabled:opacity-65"
                                                    />
                                                )}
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
                                                            <span className="font-semibold text-[var(--accent-fg)]">Ada perubahan belum disimpan</span>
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
                                                            {form.data.permissions.length} izin aktif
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
                                        className="text-xs font-medium text-[var(--accent-fg)] hover:underline"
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
                                                <span className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--accent-fg)]">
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

                {/* TAB 3: SIDE-BY-SIDE ROLE COMPARISON MATRIX */}
                {tab === 'compare' && (
                    <SectionCard
                        title="Matriks Perbandingan Hak Akses Lintas Peran"
                        subtitle="Audit berdampingan seluruh izin modul antar peran"
                        action={
                            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                                <div className="relative min-w-0 flex-1 sm:flex-none">
                                    <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-[var(--text-3)]" />
                                    <input
                                        type="search"
                                        value={compareSearch}
                                        onChange={(e) => setCompareSearch(e.target.value)}
                                        placeholder="Cari hak akses..."
                                        className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] pr-2.5 pl-8 text-xs focus:border-[var(--accent)] focus:outline-none sm:w-44"
                                    />
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setCompareDiffOnly((prev) => !prev)}
                                    className={cn(
                                        'h-9 rounded-lg border px-3 text-xs font-medium transition-colors',
                                        compareDiffOnly
                                            ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-fg)]'
                                            : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text-2)] hover:text-[var(--text)]',
                                    )}
                                >
                                    {compareDiffOnly ? 'Menampilkan Perbedaan' : 'Hanya Perbedaan'}
                                </button>
                                <Select
                                    value={compareModuleFilter}
                                    onChange={(e) => setCompareModuleFilter(e.target.value)}
                                    className="h-9 w-full sm:w-auto sm:min-w-[200px]"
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
                                                        className="px-3 py-1.5 font-mono text-[11px] font-semibold text-[var(--accent-fg)]"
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
                                                                        <Check className="mx-auto h-4 w-4 text-[var(--success)]" />
                                                                    ) : (
                                                                        <Minus className="mx-auto h-3.5 w-3.5 text-[var(--text-3)]/40" />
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
                                    onChange={(e) => {
                                        setUserSearch(e.target.value);
                                        setUserPage(1);
                                    }}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') e.preventDefault();
                                    }}
                                    placeholder="Cari NIM / NIDN / nama..."
                                    className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs sm:w-52"
                                />
                                <Select
                                    value={userRoleFilter}
                                    onChange={(e) => {
                                        setUserRoleFilter(e.target.value);
                                        setUserPage(1);
                                    }}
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
                            {pagedUsers.map((u) => (
                                <div key={u.id} className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5">
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="flex min-w-0 items-center gap-2.5">
                                            <UserAvatar name={u.name} avatarUrl={u.avatar_url} size="sm" />
                                            <div className="min-w-0">
                                                <div className="font-mono text-xs font-semibold text-[var(--accent-fg)]">{u.identifier}</div>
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
                                    {pagedUsers.map((u) => (
                                        <tr key={u.id}>
                                            <td className="py-2.5 pr-3 font-mono font-semibold text-[var(--accent-fg)]">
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
                                                        className="h-9 w-full sm:w-auto sm:min-w-[180px]"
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
                {/* TAB 4 / HIERARCHY LEVELS CRUD */}
                {tab === 'levels' && (
                    <div className="space-y-5">
                        {currentUser.can_manage && (
                            <SectionCard
                                title="Tambah Level Hierarki Baru"
                                subtitle="Buat tingkatan otoritas baru (L2-L99). Angka lebih kecil berarti otoritas lebih tinggi (L1 terkunci untuk Admin Sistem)."
                            >
                                <form onSubmit={handleCreateLevel} className="grid grid-cols-1 items-end gap-3 sm:grid-cols-12">
                                    <div className="sm:col-span-2">
                                        <label className="mb-1 block text-xs font-medium text-[var(--text-2)]">
                                            Nomor Level (2-99)
                                        </label>
                                        <input
                                            type="number"
                                            min={Math.max(2, currentUser.role_level === 1 ? 2 : currentUser.role_level + 1)}
                                            max={99}
                                            required
                                            value={levelCreateForm.data.level}
                                            onChange={(e) => levelCreateForm.setData('level', Number(e.target.value))}
                                            className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs"
                                        />
                                        {levelCreateForm.errors.level && (
                                            <p className="mt-1 text-[11px] text-[var(--danger)]">{levelCreateForm.errors.level}</p>
                                        )}
                                    </div>

                                    <div className="sm:col-span-4">
                                        <label className="mb-1 block text-xs font-medium text-[var(--text-2)]">
                                            Nama Tingkatan
                                        </label>
                                        <input
                                            type="text"
                                            required
                                            placeholder="Mis. Asisten Laboratorium / Staf TU"
                                            value={levelCreateForm.data.name}
                                            onChange={(e) => levelCreateForm.setData('name', e.target.value)}
                                            className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs"
                                        />
                                        {levelCreateForm.errors.name && (
                                            <p className="mt-1 text-[11px] text-[var(--danger)]">{levelCreateForm.errors.name}</p>
                                        )}
                                    </div>

                                    <div className="sm:col-span-4">
                                        <label className="mb-1 block text-xs font-medium text-[var(--text-2)]">
                                            Keterangan Wewenang
                                        </label>
                                        <input
                                            type="text"
                                            placeholder="Deskripsi singkat ruang lingkup level ini..."
                                            value={levelCreateForm.data.description}
                                            onChange={(e) => levelCreateForm.setData('description', e.target.value)}
                                            className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs"
                                        />
                                    </div>

                                    <div className="sm:col-span-2">
                                        <button
                                            type="submit"
                                            disabled={levelCreateForm.processing}
                                            className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
                                        >
                                            <Plus className="h-3.5 w-3.5" />
                                            Tambah Level
                                        </button>
                                    </div>
                                </form>
                            </SectionCard>
                        )}

                        <SectionCard
                            title={`Daftar Level Hierarki (${levels.length})`}
                            subtitle="Klik Ubah untuk mengganti nomor level (L2+), nama tingkatan, atau keterangan. Perubahan nomor level otomatis memperbarui peran di dalamnya."
                        >
                            <div className="space-y-2.5">
                                {levels.map((lvl) => {
                                    const isEditing = editingLevelId === lvl.id;
                                    return (
                                        <div
                                            key={lvl.id}
                                            className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5 transition-colors"
                                        >
                                            {isEditing ? (
                                                <form
                                                    onSubmit={(e) => handleUpdateLevel(e, lvl.id)}
                                                    className="grid grid-cols-1 items-end gap-3 sm:grid-cols-12"
                                                >
                                                    <div className="sm:col-span-2">
                                                        <label className="mb-1 block text-xs font-medium text-[var(--text-2)]">
                                                            Nomor Level
                                                        </label>
                                                        <input
                                                            type="number"
                                                            min={lvl.is_locked ? 1 : 2}
                                                            max={99}
                                                            disabled={lvl.is_locked}
                                                            required
                                                            value={levelEditForm.data.level}
                                                            onChange={(e) => levelEditForm.setData('level', Number(e.target.value))}
                                                            className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 font-mono text-xs disabled:opacity-60"
                                                        />
                                                        {levelEditForm.errors.level && (
                                                            <p className="mt-1 text-[11px] text-[var(--danger)]">{levelEditForm.errors.level}</p>
                                                        )}
                                                    </div>

                                                    <div className="sm:col-span-4">
                                                        <label className="mb-1 block text-xs font-medium text-[var(--text-2)]">
                                                            Nama Tingkatan
                                                        </label>
                                                        <input
                                                            type="text"
                                                            required
                                                            value={levelEditForm.data.name}
                                                            onChange={(e) => levelEditForm.setData('name', e.target.value)}
                                                            className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs"
                                                        />
                                                    </div>

                                                    <div className="sm:col-span-4">
                                                        <label className="mb-1 block text-xs font-medium text-[var(--text-2)]">
                                                            Keterangan Wewenang
                                                        </label>
                                                        <input
                                                            type="text"
                                                            value={levelEditForm.data.description}
                                                            onChange={(e) => levelEditForm.setData('description', e.target.value)}
                                                            className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs"
                                                        />
                                                    </div>

                                                    <div className="flex items-center gap-1.5 sm:col-span-2">
                                                        <button
                                                            type="submit"
                                                            disabled={levelEditForm.processing}
                                                            className="inline-flex h-9 flex-1 items-center justify-center gap-1 rounded-lg bg-[var(--accent)] px-3 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
                                                        >
                                                            <Save className="h-3.5 w-3.5" />
                                                            Simpan
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => setEditingLevelId(null)}
                                                            className="h-9 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--text-2)] hover:text-[var(--text)]"
                                                        >
                                                            Batal
                                                        </button>
                                                    </div>
                                                </form>
                                            ) : (
                                                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                                                    <div className="min-w-0 flex-1">
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            <span
                                                                className={cn(
                                                                    'inline-flex h-6 items-center gap-1 rounded-md px-2 font-mono text-xs font-bold',
                                                                    lvl.is_locked
                                                                        ? 'bg-[var(--accent)] text-white'
                                                                        : 'bg-[var(--accent-soft)] text-[var(--accent-fg)]',
                                                                )}
                                                            >
                                                                <Layers className="h-3 w-3" />
                                                                L{lvl.level}
                                                            </span>
                                                            <span className="text-sm font-bold text-[var(--text)]">{lvl.name}</span>
                                                            {lvl.is_locked && (
                                                                <span className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--text-3)]">
                                                                    <Lock className="h-3 w-3" />
                                                                    Nomor Level Terkunci
                                                                </span>
                                                            )}
                                                        </div>
                                                        {lvl.description && (
                                                            <p className="mt-1 text-xs text-[var(--text-2)]">{lvl.description}</p>
                                                        )}
                                                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                                            <span className="text-[11px] font-medium text-[var(--text-3)]">
                                                                Peran di level ini ({lvl.roles_count}):
                                                            </span>
                                                            {lvl.roles.length === 0 ? (
                                                                <span className="text-[11px] italic text-[var(--text-3)]">
                                                                    Belum ada peran
                                                                </span>
                                                            ) : (
                                                                lvl.roles.map((r) => {
                                                                    const fullRole = roles.find((item) => item.id === r.id);
                                                                    return (
                                                                        <button
                                                                            key={r.id}
                                                                            type="button"
                                                                            onClick={() => {
                                                                                if (fullRole) {
                                                                                    selectRole(fullRole);
                                                                                    setTab('roles');
                                                                                }
                                                                            }}
                                                                            className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                                                        >
                                                                            {r.name}
                                                                        </button>
                                                                    );
                                                                })
                                                            )}
                                                        </div>
                                                    </div>

                                                    {currentUser.can_manage && (
                                                        <div className="flex shrink-0 items-center gap-1.5">
                                                            {lvl.can_edit && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => startEditLevel(lvl)}
                                                                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--text-2)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                                                >
                                                                    <Pencil className="h-3.5 w-3.5" />
                                                                    Ubah
                                                                </button>
                                                            )}
                                                            <button
                                                                type="button"
                                                                disabled={!lvl.can_delete}
                                                                onClick={() => setDeleteLevelTarget(lvl)}
                                                                title={
                                                                    lvl.is_locked
                                                                        ? 'Level L1 terkunci'
                                                                        : lvl.roles_count > 0
                                                                          ? `Masih digunakan oleh ${lvl.roles_count} peran`
                                                                          : `Hapus Level L${lvl.level}`
                                                                }
                                                                className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger-soft)] disabled:cursor-not-allowed disabled:opacity-40"
                                                            >
                                                                <Trash2 className="h-3.5 w-3.5" />
                                                                Hapus
                                                            </button>
                                                        </div>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </SectionCard>
                    </div>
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
                            if (defaultRole) applySelectRole(defaultRole);
                        },
                    });
                }}
            />

            <ConfirmDialog
                open={Boolean(pendingRoleSwitch)}
                danger
                title="Pindah Peran Tanpa Menyimpan?"
                description={`Perubahan izin atau detail pada peran saat ini belum disimpan. Yakin ingin beralih ke "${pendingRoleSwitch?.name ?? ''}" dan membuang perubahan?`}
                confirmLabel="Ya, Buang & Pindah"
                onCancel={() => setPendingRoleSwitch(null)}
                onConfirm={() => {
                    if (!pendingRoleSwitch) return;
                    const target = pendingRoleSwitch;
                    setPendingRoleSwitch(null);
                    applySelectRole(target);
                }}
            />

            <ConfirmDialog
                open={Boolean(deleteLevelTarget)}
                danger
                title="Hapus Level Hierarki?"
                description={`Level L${deleteLevelTarget?.level ?? ''} (${deleteLevelTarget?.name ?? ''}) akan dihapus dari katalog hierarki RBAC.`}
                confirmLabel="Hapus Level"
                onCancel={() => setDeleteLevelTarget(null)}
                onConfirm={() => {
                    if (!deleteLevelTarget) return;
                    router.delete(`/admin/rbac/levels/${deleteLevelTarget.id}`, {
                        preserveScroll: true,
                        onSuccess: () => setDeleteLevelTarget(null),
                    });
                }}
            />
        </AppShell>
    );
}
