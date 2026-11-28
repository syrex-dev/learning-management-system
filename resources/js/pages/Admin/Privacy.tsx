import React, { useMemo, useState } from 'react';
import { Head, router } from '@inertiajs/react';
import { Download, Power, Search, ShieldAlert } from 'lucide-react';
import AppShell from '@/layouts/AppShell';
import { ConfirmDialog, PageHeader, SectionCard, StatusBadge, cn, formatDateTimeId } from '@/components/ui';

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

interface Props {
    users: UserRow[];
    retentionPolicies?: RetentionPolicyRow[];
}

export default function PrivacyAdmin({ users, retentionPolicies = [] }: Props) {
    const [targetUser, setTargetUser] = useState<UserRow | null>(null);
    const [search, setSearch] = useState('');
    const [filter, setFilter] = useState<'all' | 'pending_pdp' | 'inactive'>('all');
    const [policyDraft, setPolicyDraft] = useState<RetentionPolicyRow[]>(retentionPolicies);

    const filteredUsers = useMemo(() => {
        const q = search.trim().toLowerCase();
        return users.filter((u) => {
            if (filter === 'pending_pdp' && u.privacy_accepted_at) return false;
            if (filter === 'inactive' && u.is_active) return false;
            if (!q) return true;
            return (
                u.name.toLowerCase().includes(q) ||
                u.identifier.toLowerCase().includes(q) ||
                u.email.toLowerCase().includes(q) ||
                u.role.toLowerCase().includes(q)
            );
        });
    }, [users, search, filter]);

    return (
        <AppShell>
            <Head title="Privasi Data (UU PDP 2022)" />

            <div className="space-y-6 py-2">
                <PageHeader
                    breadcrumbs={[
                        { label: 'Beranda', href: '/dashboard' },
                        { label: 'Privasi Data (UU PDP)' },
                    ]}
                    eyebrow="Kepatuhan UU No. 27 Tahun 2022"
                    title="Pusat Kontrol Privasi & Hak Subjek Data"
                    description="Pantau persetujuan privasi akun, ekspor arsip data pribadi JSON, nonaktifkan akses, atau lakukan anonimisasi non-destruktif."
                />

                <SectionCard
                    title={`Daftar Akun & Status Privasi (${filteredUsers.length}/${users.length})`}
                    subtitle="Cari civitas berdasarkan NIM, NIDN, nama, atau filter kepatuhan UU PDP"
                >
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5">
                        <div className="relative min-w-0 flex-1 sm:max-w-sm">
                            <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-[var(--text-3)]" />
                            <input
                                type="search"
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                placeholder="Cari NIM, NIDN, nama, atau email..."
                                className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] pr-3 pl-8.5 text-xs focus:border-[var(--accent)] focus:outline-none"
                            />
                        </div>
                        <div className="flex flex-wrap gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/70 p-1">
                            {[
                                { id: 'all' as const, label: `Semua (${users.length})` },
                                {
                                    id: 'pending_pdp' as const,
                                    label: `Belum Setuju PDP (${users.filter((u) => !u.privacy_accepted_at).length})`,
                                },
                                {
                                    id: 'inactive' as const,
                                    label: `Nonaktif (${users.filter((u) => !u.is_active).length})`,
                                },
                            ].map((t) => (
                                <button
                                    key={t.id}
                                    type="button"
                                    onClick={() => setFilter(t.id)}
                                    className={cn(
                                        'rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors',
                                        filter === t.id ? 'bg-[var(--surface)] text-[var(--accent)] shadow-2xs' : 'text-[var(--text-2)]',
                                    )}
                                >
                                    {t.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Mobile Cards */}
                    <div className="space-y-3 md:hidden">
                        {filteredUsers.map((u) => (
                            <div key={u.id} className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5">
                                <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-2">
                                            <span className="font-mono text-xs font-semibold text-[var(--accent)]">{u.identifier}</span>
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

                                <div className="mt-3 flex flex-wrap gap-2 border-t border-[var(--border)] pt-2.5">
                                    <a
                                        href={`/admin/privacy/users/${u.id}/export`}
                                        className="inline-flex h-8 items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11px] font-medium"
                                    >
                                        <Download className="h-3 w-3" />
                                        Ekspor JSON
                                    </a>
                                    {u.role !== 'admin_sistem' && (
                                        <>
                                            <button
                                                type="button"
                                                onClick={() => router.post(`/admin/privacy/users/${u.id}/toggle-active`)}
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
                                {filteredUsers.map((u) => (
                                    <tr key={u.id}>
                                        <td className="py-3 pr-3 font-mono font-semibold text-[var(--accent)]">{u.identifier}</td>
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
                                            <div className="flex justify-end gap-1.5">
                                                <a
                                                    href={`/admin/privacy/users/${u.id}/export`}
                                                    className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--border)] px-2 text-[11px] hover:border-[var(--accent)]"
                                                >
                                                    <Download className="h-3 w-3" />
                                                    JSON
                                                </a>
                                                {u.role !== 'admin_sistem' && (
                                                    <>
                                                        <button
                                                            type="button"
                                                            onClick={() => router.post(`/admin/privacy/users/${u.id}/toggle-active`)}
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
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </SectionCard>

                <SectionCard
                    title="Kebijakan Retensi Data (FR-LOG-05 · UU PDP)"
                    subtitle="Tetapkan masa simpan tiap kategori data akademik & jalankan pembersihan data yang telah melewati masa retensi"
                    action={
                        policyDraft.length > 0 ? (
                            <button
                                type="button"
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
                                        { preserveScroll: true },
                                    )
                                }
                                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                            >
                                Simpan Kebijakan Retensi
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
                                    <button
                                        type="button"
                                        onClick={() =>
                                            router.post(`/admin/privacy/retention/${pol.id}/purge`, {}, { preserveScroll: true })
                                        }
                                        className="h-7 shrink-0 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11px] font-medium hover:border-[var(--accent)]"
                                    >
                                        Evaluasi Sekarang
                                    </button>
                                </div>
                                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                                    <div className="flex items-center gap-2">
                                        <span className="text-[11px] text-[var(--text-2)]">Masa simpan (hari):</span>
                                        <input
                                            type="number"
                                            min={7}
                                            max={3650}
                                            value={pol.retention_days}
                                            onChange={(e) => {
                                                const next = [...policyDraft];
                                                next[idx] = { ...pol, retention_days: Number(e.target.value) };
                                                setPolicyDraft(next);
                                            }}
                                            className="h-8 w-20 rounded border border-[var(--border)] bg-[var(--surface)] px-2 font-mono text-xs"
                                        />
                                    </div>
                                    <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-[var(--text-2)]">
                                        <input
                                            type="checkbox"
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
            </div>
        </AppShell>
    );
}
