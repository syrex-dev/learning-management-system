import React, { useEffect, useRef, useState } from 'react';
import { Head, router } from '@inertiajs/react';
import { Download, RotateCcw, Search, ShieldCheck } from 'lucide-react';
import AppShell from '@/layouts/AppShell';
import { PageHeader, Pagination, SectionCard, Select, formatDateTimeId } from '@/components/ui';

interface Props {
    logs: Array<{
        id: number;
        actor_identifier: string;
        actor_role: string;
        action: string;
        target_type: string | null;
        target_id: string | null;
        summary: string;
        ip_address: string | null;
        created_at: string;
    }>;
    logsPagination?: {
        current_page: number;
        last_page: number;
        per_page: number;
        total: number;
    };
    distinctActions: string[];
    canExportAuditLogs?: boolean;
    filters: { action: string; role: string; search?: string; per_page?: number };
}

export default function AuditLogs({ logs, logsPagination, distinctActions, canExportAuditLogs = false, filters }: Props) {
    const [action, setAction] = useState(filters.action);
    const [role, setRole] = useState(filters.role);
    const [search, setSearch] = useState(filters.search ?? '');
    const isInitialMount = useRef(true);

    const page = logsPagination?.current_page ?? 1;
    const totalPages = logsPagination?.last_page ?? 1;
    const pageSize = logsPagination?.per_page ?? filters.per_page ?? 15;
    const totalItems = logsPagination?.total ?? logs.length;

    const syncServerFilters = (
        nextAction: string,
        nextRole: string,
        nextSearch: string,
        nextPage = 1,
        nextPerPage = pageSize,
    ) => {
        router.get(
            '/admin/audit-logs',
            {
                ...(nextAction ? { action: nextAction } : {}),
                ...(nextRole ? { role: nextRole } : {}),
                ...(nextSearch.trim() ? { search: nextSearch.trim() } : {}),
                ...(nextPage > 1 ? { page: nextPage } : {}),
                ...(nextPerPage !== 15 ? { per_page: nextPerPage } : {}),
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
            syncServerFilters(action, role, search, 1, pageSize);
        }, 250);
        return () => window.clearTimeout(timer);
    }, [search]);

    const pagedLogs = logs;

    const exportBaseUrl = `/admin/audit-logs/export?action=${encodeURIComponent(action)}&role=${encodeURIComponent(role)}&search=${encodeURIComponent(search.trim())}`;

    return (
        <AppShell>
            <Head title="Catatan Aktivitas Sistem" />

            <div className="space-y-6 py-2">
                <PageHeader
                    breadcrumbs={[
                        { label: 'Beranda', href: '/dashboard' },
                        { label: 'Catatan Aktivitas' },
                    ]}
                    title="Log Audit Sistem"
                    description="Jejak kronologis permanen seluruh peristiwa keamanan, perubahan nilai, validasi RPS, dan tata kelola akun."
                    actions={
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--success)]">
                                <ShieldCheck className="h-3.5 w-3.5" />
                                Terkunci Permanen
                            </span>
                            {canExportAuditLogs && (
                                <>
                                    <a
                                        href={`${exportBaseUrl}&format=csv`}
                                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                    >
                                        <Download className="h-3.5 w-3.5" />
                                        Ekspor CSV
                                    </a>
                                    <a
                                        href={`${exportBaseUrl}&format=xlsx`}
                                        className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                                    >
                                        <Download className="h-3.5 w-3.5" />
                                        Ekspor XLSX
                                    </a>
                                </>
                            )}
                        </div>
                    }
                />

                <SectionCard
                    title="Filter Jejak Aktivitas"
                    subtitle="Pencarian dan filter diterapkan secara otomatis tanpa perlu menekan Enter"
                    action={
                        action || role || search ? (
                            <button
                                type="button"
                                onClick={() => {
                                    setAction('');
                                    setRole('');
                                    setSearch('');
                                    syncServerFilters('', '', '', 1, pageSize);
                                }}
                                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text-2)] hover:border-[var(--accent)] hover:text-[var(--text)]"
                            >
                                <RotateCcw className="h-3.5 w-3.5" />
                                Reset Filter
                            </button>
                        ) : null
                    }
                >
                    <div className="grid gap-3 sm:grid-cols-3">
                        <div className="relative">
                            <Search className="pointer-events-none absolute top-3 left-3 h-3.5 w-3.5 text-[var(--text-3)]" />
                            <input
                                type="search"
                                value={search}
                                onChange={(e) => {
                                    setSearch(e.target.value);
                                }}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') e.preventDefault();
                                }}
                                placeholder="Cari aktor, ringkasan, aksi, atau IP..."
                                className="h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] pr-3 pl-8.5 text-xs"
                            />
                        </div>

                        <Select
                            value={action}
                            onChange={(e) => {
                                const nextAction = e.target.value;
                                setAction(nextAction);
                                syncServerFilters(nextAction, role, search, 1, pageSize);
                            }}
                            className="h-10 w-full font-mono"
                        >
                            <option value="">Semua Jenis Aksi</option>
                            {distinctActions.map((act) => (
                                <option key={act} value={act}>
                                    {act}
                                </option>
                            ))}
                        </Select>

                        <Select
                            value={role}
                            onChange={(e) => {
                                const nextRole = e.target.value;
                                setRole(nextRole);
                                syncServerFilters(action, nextRole, search, 1, pageSize);
                            }}
                            className="h-10 w-full"
                        >
                            <option value="">Semua Peran Aktor</option>
                            <option value="mahasiswa">Mahasiswa</option>
                            <option value="dosen">Dosen Pengampu</option>
                            <option value="kaprodi">Kaprodi</option>
                            <option value="dosen_pa">Dosen PA</option>
                            <option value="admin_akademik">Admin Akademik</option>
                            <option value="admin_sistem">Admin Sistem</option>
                        </Select>
                    </div>
                </SectionCard>

                <SectionCard title={`Daftar Peristiwa Audit (${totalItems} catatan)`}>
                    {pagedLogs.length === 0 ? (
                        <div className="py-8 text-center text-xs text-[var(--text-3)]">
                            Tidak ada catatan audit yang sesuai dengan pencarian atau filter.
                        </div>
                    ) : (
                        <>
                    {/* Mobile Compact Audit Timeline */}
                    <div className="space-y-2.5 md:hidden">
                        {pagedLogs.map((l) => (
                            <div key={l.id} className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="rounded bg-[var(--surface)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--accent-fg)]">
                                        {l.action}
                                    </span>
                                    <span className="font-mono text-[10.5px] text-[var(--text-3)]">
                                        {formatDateTimeId(l.created_at)}
                                    </span>
                                </div>
                                <p className="mt-1.5 text-xs leading-relaxed text-[var(--text)]">{l.summary}</p>
                                <div className="mt-1.5 flex items-center justify-between font-mono text-[10.5px] text-[var(--text-3)]">
                                    <span>
                                        {l.actor_identifier} ({l.actor_role})
                                    </span>
                                    <span>{l.ip_address}</span>
                                </div>
                            </div>
                        ))}
                    </div>

                    {/* Desktop Table */}
                    <div className="hidden overflow-x-auto md:block">
                        <table className="w-full text-left text-xs">
                            <thead>
                                <tr className="border-b border-[var(--border)] text-[11px] text-[var(--text-3)]">
                                    <th className="py-2.5 pr-3">Waktu</th>
                                    <th className="py-2.5 pr-3">Aksi</th>
                                    <th className="py-2.5 pr-3">Aktor</th>
                                    <th className="py-2.5 pr-3">Ringkasan Peristiwa</th>
                                    <th className="py-2.5 text-right">IP</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-[var(--border)]">
                                {pagedLogs.map((l) => (
                                    <tr key={l.id}>
                                        <td className="py-2.5 pr-3 font-mono text-[11px] whitespace-nowrap text-[var(--text-3)]">
                                            {formatDateTimeId(l.created_at)}
                                        </td>
                                        <td className="py-2.5 pr-3">
                                            <span className="rounded bg-[var(--surface-2)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--accent-fg)]">
                                                {l.action}
                                            </span>
                                        </td>
                                        <td className="py-2.5 pr-3 font-mono text-[11px]">
                                            {l.actor_identifier} <span className="text-[var(--text-3)]">({l.actor_role})</span>
                                        </td>
                                        <td className="py-2.5 pr-3 text-[var(--text)]">{l.summary}</td>
                                        <td className="py-2.5 text-right font-mono text-[11px] text-[var(--text-3)]">
                                            {l.ip_address}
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
                        onPageChange={(nextPage) => syncServerFilters(action, role, search, nextPage, pageSize)}
                        onPageSizeChange={(nextSize) => syncServerFilters(action, role, search, 1, nextSize)}
                        pageSizeOptions={[15, 30, 50, 100]}
                        itemLabel="log"
                    />
                        </>
                    )}
                </SectionCard>
            </div>
        </AppShell>
    );
}
