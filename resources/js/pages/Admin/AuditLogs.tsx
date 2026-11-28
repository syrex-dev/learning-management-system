import React, { useState } from 'react';
import { Head, router } from '@inertiajs/react';
import { Download, Filter, ShieldCheck } from 'lucide-react';
import AppShell from '@/layouts/AppShell';
import { PageHeader, SectionCard, Select, formatDateTimeId } from '@/components/ui';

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
    distinctActions: string[];
    filters: { action: string; role: string };
}

export default function AuditLogs({ logs, distinctActions, filters }: Props) {
    const [action, setAction] = useState(filters.action);
    const [role, setRole] = useState(filters.role);

    const handleFilter = (e: React.FormEvent) => {
        e.preventDefault();
        router.get('/admin/audit-logs', { action, role }, { preserveState: true });
    };

    const exportUrl = `/admin/audit-logs/export?action=${encodeURIComponent(action)}&role=${encodeURIComponent(role)}`;

    return (
        <AppShell>
            <Head title="Catatan Aktivitas Sistem" />

            <div className="space-y-6 py-2">
                <PageHeader
                    breadcrumbs={[
                        { label: 'Beranda', href: '/dashboard' },
                        { label: 'Catatan Aktivitas' },
                    ]}
                    eyebrow="Keamanan & Tata Kelola Sistem"
                    title="Log Audit Sistem (Append-Only)"
                    description="Rekaman kronologis autentikasi SSO, validasi RPS, publikasi nilai, ekspor data, serta kepatuhan UU PDP yang tidak dapat diubah."
                    actions={
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 font-mono text-[11px] text-[var(--success)]">
                                <ShieldCheck className="h-4 w-4" />
                                Terkunci Permanen
                            </span>
                            <a
                                href={exportUrl}
                                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                            >
                                <Download className="h-3.5 w-3.5" />
                                Ekspor Log CSV
                            </a>
                        </div>
                    }
                />

                <SectionCard title="Filter Jejak Aktivitas">
                    <form onSubmit={handleFilter} className="grid gap-3 sm:grid-cols-3">
                        <Select
                            value={action}
                            onChange={(e) => setAction(e.target.value)}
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
                            onChange={(e) => setRole(e.target.value)}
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

                        <button
                            type="submit"
                            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 text-xs font-medium text-white"
                        >
                            <Filter className="h-3.5 w-3.5" />
                            Terapkan Filter
                        </button>
                    </form>
                </SectionCard>

                <SectionCard title={`Daftar Peristiwa Audit (${logs.length})`}>
                    {/* Mobile Compact Audit Timeline */}
                    <div className="space-y-2.5 md:hidden">
                        {logs.map((l) => (
                            <div key={l.id} className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="rounded bg-[var(--surface)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--accent)]">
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
                                {logs.map((l) => (
                                    <tr key={l.id}>
                                        <td className="py-2.5 pr-3 font-mono text-[11px] whitespace-nowrap text-[var(--text-3)]">
                                            {formatDateTimeId(l.created_at)}
                                        </td>
                                        <td className="py-2.5 pr-3">
                                            <span className="rounded bg-[var(--surface-2)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--accent)]">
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
                </SectionCard>
            </div>
        </AppShell>
    );
}
