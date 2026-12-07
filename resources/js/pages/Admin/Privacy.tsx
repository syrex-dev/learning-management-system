import React, { useEffect, useRef, useState } from 'react';
import { Head, router, usePage } from '@inertiajs/react';
import { Download, Power, Search, ShieldAlert, Trash2 } from 'lucide-react';
import AppShell from '@/layouts/AppShell';
import { ConfirmDialog, PageHeader, Pagination, SectionCard, StatusBadge, cn, formatDateTimeId } from '@/components/ui';
import type { SharedProps } from '@/types/lms';

interface UserRow {
    id: number;
    identifier: string;
    name: string;
    email: string;
    role: string;
    prodi: string | null;
    privacy_accepted_at: string | null;
    is_active: boolean;
    anonymized_at: string | null;
}

interface RetentionPolicyRow {
    id: number;
    data_type: string;
    label: string;
    retention_days: number;
    auto_purge: boolean;
    last_purged_at: string | null;
}

interface QuarantinedFileRow {
    id: number;
    original_filename: string;
    mime_type: string | null;
    extension: string | null;
    size_bytes: number;
    reason: string;
    status: string;
    created_at: string;
    reviewed_at: string | null;
    uploader?: { id: number; name: string; identifier: string } | null;
    reviewer?: { id: number; name: string } | null;
}

interface Props {
    users: UserRow[];
    privacyPagination?: {
        current_page: number;
        last_page: number;
        per_page: number;
        total: number;
    };
    privacyStats?: {
        total: number;
        pending_pdp: number;
        inactive: number;
    };
    filters?: {
        search?: string;
        filter?: string;
        per_page?: number;
    };
    retentionPolicies?: RetentionPolicyRow[];
    quarantinedFiles?: QuarantinedFileRow[];
    canManagePrivacy?: boolean;
}

export default function PrivacyAdmin({
    users,
    privacyPagination,
    privacyStats,
    filters = {},
    retentionPolicies = [],
    quarantinedFiles = [],
    canManagePrivacy = false,
}: Props) {
    const { props: shared } = usePage<SharedProps>();
    const currentUser = shared.auth.user;
    const actorLevel = currentUser?.role_level ?? 99;
    const [targetUser, setTargetUser] = useState<UserRow | null>(null);
    const [toggleActiveTarget, setToggleActiveTarget] = useState<UserRow | null>(null);
    const [savingPolicies, setSavingPolicies] = useState(false);
    const [purgePolicyTarget, setPurgePolicyTarget] = useState<RetentionPolicyRow | null>(null);
    const [deleteQuarantineTarget, setDeleteQuarantineTarget] = useState<QuarantinedFileRow | null>(null);
    const [search, setSearch] = useState(filters.search ?? '');
    const [filter, setFilter] = useState<'all' | 'pending_pdp' | 'inactive'>(
        (filters.filter as 'all' | 'pending_pdp' | 'inactive') ?? 'all',
    );
    const [policyDraft, setPolicyDraft] = useState<RetentionPolicyRow[]>(retentionPolicies);
    const isInitialMount = useRef(true);

    useEffect(() => {
        setPolicyDraft(retentionPolicies);
    }, [retentionPolicies]);

    const page = privacyPagination?.current_page ?? 1;
    const totalPages = privacyPagination?.last_page ?? 1;
    const pageSize = privacyPagination?.per_page ?? filters.per_page ?? 12;
    const totalItems = privacyPagination?.total ?? users.length;
    const statsTotal = privacyStats?.total ?? totalItems;
    const statsPendingPdp = privacyStats?.pending_pdp ?? users.filter((u) => !u.privacy_accepted_at).length;
    const statsInactive = privacyStats?.inactive ?? users.filter((u) => !u.is_active).length;

    const syncServerFilters = (
        nextSearch: string,
        nextFilter: 'all' | 'pending_pdp' | 'inactive',
        nextPage = 1,
        nextPerPage = pageSize,
    ) => {
        router.get(
            '/admin/privacy',
            {
                ...(nextSearch.trim() ? { search: nextSearch.trim() } : {}),
                ...(nextFilter !== 'all' ? { filter: nextFilter } : {}),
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
            syncServerFilters(search, filter, 1, pageSize);
        }, 250);
        return () => window.clearTimeout(timer);
    }, [search]);

    const pagedUsers = users;

    return (
        <AppShell>
            <Head title="Privasi Data (UU PDP 2022)" />

            <div className="space-y-6 py-2">
                <PageHeader
                    breadcrumbs={[
                        { label: 'Beranda', href: '/dashboard' },
                        { label: 'Privasi Data' },
                    ]}
                    title="Privasi & Hak Subjek Data"
                    description="Kelola kepatuhan UU PDP 2022, hak portabilitas & anonimisasi PII, kebijakan retensi otomatis, dan brankas karantina berkas."
                />

                <SectionCard
                    title={`Daftar Akun & Status Privasi (${totalItems}/${statsTotal})`}
                    subtitle="Cari civitas berdasarkan NIM, NIDN, nama, atau filter kepatuhan UU PDP (pencarian otomatis)"
                >
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5">
                        <div className="relative min-w-0 flex-1 sm:max-w-sm">
                            <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-[var(--text-3)]" />
                            <input
                                type="search"
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') e.preventDefault();
                                }}
                                placeholder="Cari NIM, NIDN, nama, atau email..."
                                className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] pr-3 pl-8.5 text-xs focus:border-[var(--accent)] focus:outline-none"
                            />
                        </div>
                        <div className="flex flex-wrap gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/70 p-1">
                            {[
                                { id: 'all' as const, label: `Semua (${statsTotal})` },
                                {
                                    id: 'pending_pdp' as const,
                                    label: `Belum Setuju PDP (${statsPendingPdp})`,
                                },
                                {
                                    id: 'inactive' as const,
                                    label: `Nonaktif (${statsInactive})`,
                                },
                            ].map((t) => (
                                <button
                                    key={t.id}
                                    type="button"
                                    onClick={() => {
                                        setFilter(t.id);
                                        syncServerFilters(search, t.id, 1, pageSize);
                                    }}
                                    className={cn(
                                        'rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors',
                                        filter === t.id ? 'bg-[var(--surface)] text-[var(--accent-fg)] shadow-2xs' : 'text-[var(--text-2)]',
                                    )}
                                >
                                    {t.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Mobile Cards */}
                    <div className="space-y-3 md:hidden">
                        {pagedUsers.map((u) => (
                            <div key={u.id} className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5">
                                <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-2">
                                            <span className="font-mono text-xs font-semibold text-[var(--accent-fg)]">{u.identifier}</span>
                                            <span className="font-mono text-[10px] uppercase text-[var(--text-3)]">{u.role}</span>
                                        </div>
                                        <div className="mt-1 truncate text-sm font-semibold text-[var(--text)]">{u.name}</div>
                                        <div className="truncate font-mono text-[11px] text-[var(--text-3)]">{u.email}</div>
                                    </div>
                                    <StatusBadge status={u.is_active ? 'aktif' : 'nonaktif'} />
                                </div>

                                <div className="mt-2.5 text-[11px]">
                                    {u.privacy_accepted_at ? (
                                        <span className="font-mono text-[var(--success)]">
                                            Disetujui ({formatDateTimeId(u.privacy_accepted_at)})
                                        </span>
                                    ) : (
                                        <StatusBadge status="diajukan" labelOverride="Menunggu Persetujuan Awal" />
                                    )}
                                </div>

                                {canManagePrivacy && (
                                    <div className="mt-3 flex flex-wrap gap-2 border-t border-[var(--border)] pt-2.5">
                                        <a
                                            href={`/admin/privacy/users/${u.id}/export`}
                                            className="inline-flex h-8 items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11px] font-medium"
                                        >
                                            <Download className="h-3 w-3" />
                                            Ekspor JSON
                                        </a>
                                        {u.role !== 'admin_sistem' && u.id !== currentUser?.id && (
                                            <>
                                                <button
                                                    type="button"
                                                    onClick={() => setToggleActiveTarget(u)}
                                                    className="inline-flex h-8 items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11px]"
                                                >
                                                    <Power className="h-3 w-3" />
                                                    {u.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                                                </button>
                                                {!u.anonymized_at && (
                                                    <button
                                                        type="button"
                                                        onClick={() => setTargetUser(u)}
                                                        className="inline-flex h-8 items-center gap-1 rounded-md border border-[var(--danger)] bg-[var(--danger-soft)] px-2.5 text-[11px] text-[var(--danger)]"
                                                    >
                                                        <ShieldAlert className="h-3 w-3" />
                                                        Anonimkan
                                                    </button>
                                                )}
                                            </>
                                        )}
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>

                    {/* Desktop Table */}
                    <div className="hidden overflow-x-auto md:block">
                        <table className="w-full text-left text-xs">
                            <thead>
                                <tr className="border-b border-[var(--border)] text-[11px] text-[var(--text-3)]">
                                    <th className="py-2.5 pr-3">ID / NIM / NIDN</th>
                                    <th className="py-2.5 pr-3">Nama & Email</th>
                                    <th className="py-2.5 pr-3">Peran</th>
                                    <th className="py-2.5 pr-3">Persetujuan UU PDP</th>
                                    <th className="py-2.5 pr-3">Status</th>
                                    <th className="py-2.5 text-right">Hak Subjek Data</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-[var(--border)]">
                                {pagedUsers.map((u) => (
                                    <tr key={u.id}>
                                        <td className="py-3 pr-3 font-mono font-semibold text-[var(--accent-fg)]">{u.identifier}</td>
                                        <td className="py-3 pr-3">
                                            <div className="font-medium text-[var(--text)]">{u.name}</div>
                                            <div className="font-mono text-[11px] text-[var(--text-3)]">{u.email}</div>
                                        </td>
                                        <td className="py-3 pr-3 font-mono text-[11px] uppercase text-[var(--text-2)]">{u.role}</td>
                                        <td className="py-3 pr-3">
                                            {u.privacy_accepted_at ? (
                                                <span className="font-mono text-[11px] text-[var(--success)]">
                                                    Setuju ({formatDateTimeId(u.privacy_accepted_at)})
                                                </span>
                                            ) : (
                                                <StatusBadge status="diajukan" labelOverride="Menunggu Login Pertama" />
                                            )}
                                        </td>
                                        <td className="py-3 pr-3">
                                            <StatusBadge status={u.is_active ? 'aktif' : 'nonaktif'} />
                                        </td>
                                        <td className="py-3 text-right">
                                            {canManagePrivacy ? (
                                                <div className="flex justify-end gap-1.5">
                                                    <a
                                                        href={`/admin/privacy/users/${u.id}/export`}
                                                        className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--border)] px-2 text-[11px] hover:border-[var(--accent)]"
                                                    >
                                                        <Download className="h-3 w-3" />
                                                        JSON
                                                    </a>
                                                    {u.role !== 'admin_sistem' && u.id !== currentUser?.id && (
                                                        <>
                                                            <button
                                                                type="button"
                                                                onClick={() => setToggleActiveTarget(u)}
                                                                className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--border)] px-2 text-[11px] hover:border-[var(--accent)]"
                                                            >
                                                                <Power className="h-3 w-3" />
                                                                {u.is_active ? 'Nonaktif' : 'Aktif'}
                                                            </button>
                                                            {!u.anonymized_at && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setTargetUser(u)}
                                                                    className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--danger)] bg-[var(--danger-soft)] px-2 text-[11px] text-[var(--danger)]"
                                                                >
                                                                    <ShieldAlert className="h-3 w-3" />
                                                                    Anonimkan
                                                                </button>
                                                            )}
                                                        </>
                                                    )}
                                                </div>
                                            ) : (
                                                <span className="text-[11px] text-[var(--text-3)]">Hanya Lihat ({actorLevel})</span>
                                            )}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    <Pagination
                        page={page}
                        totalPages={totalPages}
                        totalItems={totalItems}
                        pageSize={pageSize}
                        onPageChange={(nextPage) => syncServerFilters(search, filter, nextPage, pageSize)}
                        onPageSizeChange={(nextSize) => syncServerFilters(search, filter, 1, nextSize)}
                        pageSizeOptions={[10, 12, 25, 50]}
                        itemLabel="akun"
                    />
                </SectionCard>

                <SectionCard
                    title="Kebijakan Retensi Data (UU PDP)"
                    subtitle="Tetapkan masa simpan tiap kategori data akademik dan bersihkan data yang melewati batas retensi"
                    action={
                        canManagePrivacy && policyDraft.length > 0 ? (
                            <button
                                type="button"
                                disabled={savingPolicies}
                                onClick={() =>
                                    router.post(
                                        '/admin/privacy/retention',
                                        {
                                            policies: policyDraft.map((p) => ({
                                                id: p.id,
                                                retention_days: p.retention_days,
                                                auto_purge: p.auto_purge,
                                            })),
                                        },
                                        {
                                            preserveScroll: true,
                                            onStart: () => setSavingPolicies(true),
                                            onFinish: () => setSavingPolicies(false),
                                        },
                                    )
                                }
                                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
                            >
                                {savingPolicies ? 'Menyimpan...' : 'Simpan Kebijakan Retensi'}
                            </button>
                        ) : null
                    }
                >
                    <div className="grid gap-3 md:grid-cols-2">
                        {policyDraft.map((pol, idx) => (
                            <div key={pol.id} className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3.5 text-xs">
                                <div className="flex items-start justify-between gap-2">
                                    <div>
                                        <div className="font-semibold text-[var(--text)]">{pol.label}</div>
                                        <div className="font-mono text-[10.5px] text-[var(--text-3)]">{pol.data_type}</div>
                                    </div>
                                    {canManagePrivacy && (
                                        <button
                                            type="button"
                                            onClick={() => setPurgePolicyTarget(pol)}
                                            className="h-7 shrink-0 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11px] font-medium hover:border-[var(--accent)]"
                                        >
                                            Evaluasi Sekarang
                                        </button>
                                    )}
                                </div>
                                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                                    <div className="flex items-center gap-2">
                                        <span className="text-[11px] text-[var(--text-2)]">Masa simpan (hari):</span>
                                        <input
                                            type="number"
                                            min={7}
                                            max={3650}
                                            disabled={!canManagePrivacy}
                                            value={pol.retention_days}
                                            onChange={(e) => {
                                                const next = [...policyDraft];
                                                next[idx] = { ...pol, retention_days: Number(e.target.value) };
                                                setPolicyDraft(next);
                                            }}
                                            className="h-8 w-20 rounded border border-[var(--border)] bg-[var(--surface)] px-2 font-mono text-xs disabled:opacity-60"
                                        />
                                    </div>
                                    <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-[var(--text-2)]">
                                        <input
                                            type="checkbox"
                                            disabled={!canManagePrivacy}
                                            checked={pol.auto_purge}
                                            onChange={(e) => {
                                                const next = [...policyDraft];
                                                next[idx] = { ...pol, auto_purge: e.target.checked };
                                                setPolicyDraft(next);
                                            }}
                                            className="h-3.5 w-3.5 accent-[var(--accent)]"
                                        />
                                        <span>Otomatisasi pembersihan</span>
                                    </label>
                                </div>
                                {pol.last_purged_at && (
                                    <div className="mt-1.5 font-mono text-[10px] text-[var(--text-3)]">
                                        Terakhir dievaluasi: {formatDateTimeId(pol.last_purged_at)}
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                </SectionCard>

                {/* Quarantine Vault */}
                <SectionCard
                    title={`Brankas Karantina Berkas Berisiko (${quarantinedFiles.length})`}
                    subtitle="Unggahan yang ditolak pemindai keamanan diisolasi untuk peninjauan dan pemusnahan"
                >
                    {quarantinedFiles.length === 0 ? (
                        <div className="rounded-lg border border-dashed border-[var(--border)] p-6 text-center text-xs text-[var(--text-3)]">
                            Belum ada berkas mencurigakan yang dikarantina.
                        </div>
                    ) : (
                        <div className="space-y-2.5">
                            {quarantinedFiles.map((qf) => (
                                <div
                                    key={qf.id}
                                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 text-xs"
                                >
                                    <div className="min-w-0 flex-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="truncate font-mono font-semibold text-[var(--text)]">
                                                {qf.original_filename}
                                            </span>
                                            <StatusBadge
                                                status={qf.status === 'deleted' ? 'disetujui' : 'ditolak'}
                                                labelOverride={qf.status === 'deleted' ? 'Dimusnahkan' : 'Dikarantina'}
                                            />
                                        </div>
                                        <div className="mt-1 text-[11px] text-[var(--danger)]">{qf.reason}</div>
                                        <div className="mt-0.5 font-mono text-[10.5px] text-[var(--text-3)]">
                                            Pengunggah: {qf.uploader ? `${qf.uploader.name} (${qf.uploader.identifier})` : 'Tamu/Sistem'} ·{' '}
                                            {Math.max(1, Math.round((qf.size_bytes || 0) / 1024))} KB · {formatDateTimeId(qf.created_at)}
                                        </div>
                                    </div>
                                    {canManagePrivacy && qf.status !== 'deleted' && (
                                        <button
                                            type="button"
                                            onClick={() => setDeleteQuarantineTarget(qf)}
                                            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-[var(--danger)]/40 bg-[var(--surface)] px-3 text-[11px] font-medium text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                                        >
                                            <Trash2 className="h-3.5 w-3.5" />
                                            Musnahkan Permanen
                                        </button>
                                    )}
                                </div>
                            ))}
                        </div>
                    )}
                </SectionCard>

                <ConfirmDialog
                    open={purgePolicyTarget !== null}
                    danger
                    title="Jalankan Pembersihan Retensi Sekarang?"
                    description={`Data kadaluarsa untuk "${purgePolicyTarget?.label ?? ''}" (lebih dari ${purgePolicyTarget?.retention_days ?? 0} hari) akan segera dievaluasi dan dibersihkan sesuai UU PDP 2022.`}
                    confirmLabel="Ya, Evaluasi & Bersihkan"
                    onConfirm={() => {
                        if (purgePolicyTarget) {
                            router.post(`/admin/privacy/retention/${purgePolicyTarget.id}/purge`, {}, { preserveScroll: true });
                            setPurgePolicyTarget(null);
                        }
                    }}
                    onCancel={() => setPurgePolicyTarget(null)}
                />

                <ConfirmDialog
                    open={deleteQuarantineTarget !== null}
                    danger
                    title="Musnahkan Berkas Karantina Permanen?"
                    description={`Berkas "${deleteQuarantineTarget?.original_filename ?? ''}" akan dimusnahkan permanen dari brankas karantina dan tidak dapat dipulihkan.`}
                    confirmLabel="Ya, Musnahkan Permanen"
                    onConfirm={() => {
                        if (deleteQuarantineTarget) {
                            router.delete(`/admin/privacy/quarantine/${deleteQuarantineTarget.id}`, { preserveScroll: true });
                            setDeleteQuarantineTarget(null);
                        }
                    }}
                    onCancel={() => setDeleteQuarantineTarget(null)}
                />

                <ConfirmDialog
                    open={targetUser !== null}
                    danger
                    title="Anonimkan Data Pribadi Akun?"
                    description={`Identitas pribadi (nama & email) milik ${targetUser?.name ?? ''} (${targetUser?.identifier ?? ''}) akan dianonimkan secara permanen dan aksesnya dinonaktifkan sesuai hak penghapusan UU PDP 2022. Jejak audit agregat tetap terjaga.`}
                    confirmLabel="Ya, Anonimkan Sekarang"
                    onConfirm={() => {
                        if (targetUser) {
                            router.post(`/admin/privacy/users/${targetUser.id}/anonymize`, {}, { preserveScroll: true });
                        }
                        setTargetUser(null);
                    }}
                    onCancel={() => setTargetUser(null)}
                />

                <ConfirmDialog
                    open={toggleActiveTarget !== null}
                    danger={Boolean(toggleActiveTarget?.is_active)}
                    title={toggleActiveTarget?.is_active ? 'Nonaktifkan Akun Pengguna?' : 'Aktifkan Kembali Akun?'}
                    description={
                        toggleActiveTarget?.is_active
                            ? `Akun ${toggleActiveTarget.name} (${toggleActiveTarget.identifier}) akan langsung dikeluarkan dari seluruh sesi aktif dan tidak dapat masuk SSO hingga diaktifkan kembali.`
                            : `Akun ${toggleActiveTarget?.name ?? ''} (${toggleActiveTarget?.identifier ?? ''}) akan diaktifkan kembali sehingga dapat masuk ke portal PANDU.`
                    }
                    confirmLabel={toggleActiveTarget?.is_active ? 'Ya, Nonaktifkan' : 'Ya, Aktifkan'}
                    onConfirm={() => {
                        if (toggleActiveTarget) {
                            router.post(`/admin/privacy/users/${toggleActiveTarget.id}/toggle-active`, {}, { preserveScroll: true });
                        }
                        setToggleActiveTarget(null);
                    }}
                    onCancel={() => setToggleActiveTarget(null)}
                />
            </div>
        </AppShell>
    );
}
