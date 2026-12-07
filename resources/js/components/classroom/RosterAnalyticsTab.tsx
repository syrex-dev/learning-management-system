import React, { useDeferredValue, useState } from 'react';
import { Search } from 'lucide-react';
import { Pagination, SectionCard, StatusBadge, UserAvatar, cn, useClientPagination } from '@/components/ui';

export interface RosterStudentRow {
    id: number;
    identifier: string;
    name: string;
    email: string;
    avatar_url?: string | null;
    sessions_done: number;
    total_sessions: number;
    progress_percent: number;
    submissions_count: number;
    total_assignments: number;
    attendance_percent: number;
    final_score: number;
    letter_grade: string;
    needs_attention: boolean;
}

interface Props {
    rosterAnalytics: RosterStudentRow[];
}

export default function RosterAnalyticsTab({ rosterAnalytics }: Props) {
    const [rosterSearch, setRosterSearch] = useState('');
    const deferredRosterSearch = useDeferredValue(rosterSearch);
    const [rosterFilter, setRosterFilter] = useState<'semua' | 'perhatian'>('semua');

    const visibleRoster = rosterAnalytics.filter((r) => {
        if (rosterFilter === 'perhatian' && !r.needs_attention) return false;
        if (!deferredRosterSearch.trim()) return true;
        const q = deferredRosterSearch.toLowerCase();
        return r.name.toLowerCase().includes(q) || r.identifier.toLowerCase().includes(q);
    });

    const {
        page,
        setPage,
        pageSize,
        setPageSize,
        totalItems,
        totalPages,
        pagedItems: pagedRoster,
    } = useClientPagination(visibleRoster, 12);

    return (
        <SectionCard
            title={`Peserta & Progres Pembelajaran Kelas (${rosterAnalytics.length} Mahasiswa)`}
            subtitle="Ringkasan progres pertemuan, tugas, presensi, dan nilai sementara mahasiswa."
        >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5">
                <div className="relative min-w-0 flex-1 sm:max-w-sm">
                    <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-[var(--text-3)]" />
                    <input
                        type="search"
                        value={rosterSearch}
                        onChange={(e) => {
                            setRosterSearch(e.target.value);
                            setPage(1);
                        }}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter') e.preventDefault();
                        }}
                        placeholder="Cari nama atau NIM mahasiswa..."
                        className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] pr-3 pl-8.5 text-xs focus:border-[var(--accent)] focus:outline-none"
                    />
                </div>
                <div className="flex gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/70 p-1">
                    {[
                        { id: 'semua' as const, label: 'Semua Peserta' },
                        {
                            id: 'perhatian' as const,
                            label: `Perlu Perhatian (${rosterAnalytics.filter((r) => r.needs_attention).length})`,
                        },
                    ].map((f) => (
                        <button
                            key={f.id}
                            type="button"
                            onClick={() => {
                                setRosterFilter(f.id);
                                setPage(1);
                            }}
                            className={cn(
                                'rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors',
                                rosterFilter === f.id
                                    ? 'bg-[var(--surface)] text-[var(--accent-fg)] shadow-2xs'
                                    : 'text-[var(--text-2)] hover:text-[var(--text)]',
                            )}
                        >
                            {f.label}
                        </button>
                    ))}
                </div>
            </div>

            {visibleRoster.length === 0 ? (
                <p className="text-xs text-[var(--text-3)]">
                    Tidak ada peserta kelas yang sesuai dengan pencarian atau filter.
                </p>
            ) : (
                <>
                    {/* Mobile Cards */}
                    <div className="space-y-2.5 md:hidden">
                        {pagedRoster.map((r) => (
                            <div key={`mob-${r.id}`} className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5">
                                <div className="flex items-start justify-between gap-2">
                                    <div className="flex min-w-0 items-center gap-2.5">
                                        <UserAvatar name={r.name} avatarUrl={r.avatar_url} size="sm" />
                                        <div className="min-w-0">
                                            <div className="font-mono text-[11px] font-semibold text-[var(--accent-fg)]">
                                                {r.identifier}
                                            </div>
                                            <div className="truncate text-sm font-semibold text-[var(--text)]">{r.name}</div>
                                        </div>
                                    </div>
                                    <StatusBadge
                                        status={r.needs_attention ? 'pantau' : 'aktif'}
                                        labelOverride={r.needs_attention ? 'Perlu Perhatian' : 'Sesuai Target'}
                                    />
                                </div>
                                <div className="mt-2.5">
                                    <div className="flex justify-between text-[11px] text-[var(--text-2)]">
                                        <span>Progres Sesi</span>
                                        <span className="font-mono font-semibold">
                                            {r.sessions_done}/{r.total_sessions} ({r.progress_percent}%)
                                        </span>
                                    </div>
                                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-3)]">
                                        <div
                                            className="h-full rounded-full bg-[var(--accent)]"
                                            style={{ width: `${r.progress_percent}%` }}
                                        />
                                    </div>
                                </div>
                                <div className="mt-2.5 grid grid-cols-3 gap-2 border-t border-[var(--border)] pt-2 text-[11px]">
                                    <div>
                                        <span className="text-[var(--text-3)]">Tugas</span>
                                        <div className="font-mono font-semibold text-[var(--text)]">
                                            {r.submissions_count}/{r.total_assignments}
                                        </div>
                                    </div>
                                    <div>
                                        <span className="text-[var(--text-3)]">Presensi</span>
                                        <div className="font-mono font-semibold text-[var(--text)]">{r.attendance_percent}%</div>
                                    </div>
                                    <div>
                                        <span className="text-[var(--text-3)]">Nilai</span>
                                        <div className="font-mono font-semibold text-[var(--accent-fg)]">
                                            {r.final_score} ({r.letter_grade})
                                        </div>
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>

                    {/* Desktop Table */}
                    <div className="hidden overflow-x-auto md:block">
                        <table className="w-full text-left text-xs">
                            <thead>
                                <tr className="border-b border-[var(--border)] text-[11px] text-[var(--text-3)]">
                                    <th className="py-2 pr-3">NIM</th>
                                    <th className="py-2 pr-3">Nama Mahasiswa</th>
                                    <th className="py-2 pr-3">Progres 16 Sesi</th>
                                    <th className="py-2 pr-3 text-right">Tugas</th>
                                    <th className="py-2 pr-3 text-right">Presensi</th>
                                    <th className="py-2 pr-3 text-right">Nilai Sementara</th>
                                    <th className="py-2 text-right">Status</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-[var(--border)]">
                                {pagedRoster.map((r) => (
                                    <tr key={r.id}>
                                        <td className="py-2.5 pr-3 font-mono font-semibold text-[var(--accent-fg)]">
                                            {r.identifier}
                                        </td>
                                        <td className="py-2.5 pr-3">
                                            <div className="flex items-center gap-2.5">
                                                <UserAvatar name={r.name} avatarUrl={r.avatar_url} size="sm" />
                                                <div>
                                                    <div className="font-medium text-[var(--text)]">{r.name}</div>
                                                    <div className="text-[11px] text-[var(--text-3)]">{r.email}</div>
                                                </div>
                                            </div>
                                        </td>
                                        <td className="w-48 py-2.5 pr-3">
                                            <div className="flex items-center justify-between text-[11px]">
                                                <span className="font-mono">
                                                    {r.sessions_done}/{r.total_sessions}
                                                </span>
                                                <span className="font-mono text-[var(--text-3)]">{r.progress_percent}%</span>
                                            </div>
                                            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-3)]">
                                                <div
                                                    className="h-full rounded-full bg-[var(--accent)]"
                                                    style={{ width: `${r.progress_percent}%` }}
                                                />
                                            </div>
                                        </td>
                                        <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                                            {r.submissions_count}/{r.total_assignments}
                                        </td>
                                        <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                                            {r.attendance_percent}%
                                        </td>
                                        <td className="py-2.5 pr-3 text-right font-mono font-semibold text-[var(--accent-fg)] tabular-nums">
                                            {r.final_score} ({r.letter_grade})
                                        </td>
                                        <td className="py-2.5 text-right">
                                            <StatusBadge
                                                status={r.needs_attention ? 'pantau' : 'aktif'}
                                                labelOverride={r.needs_attention ? 'Perlu Perhatian' : 'Sesuai Target'}
                                            />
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
                        onPageChange={setPage}
                        onPageSizeChange={setPageSize}
                        pageSizeOptions={[10, 12, 25, 50]}
                        itemLabel="peserta"
                    />
                </>
            )}
        </SectionCard>
    );
}
