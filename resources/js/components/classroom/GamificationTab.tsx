import React from 'react';
import { router } from '@inertiajs/react';
import { Award, Trophy } from 'lucide-react';
import { EmptyState, SectionCard, cn } from '@/components/ui';

export interface GamificationData {
    enabled: boolean;
    my_summary: {
        xp: number;
        level: number;
        next_level_xp: number;
        rank: number | null;
        badges: Array<{ code: string; label: string; description: string }>;
    } | null;
    leaderboard: Array<{
        rank: number;
        student_id: number;
        name: string;
        identifier: string;
        xp: number;
        level: number;
        badges_count: number;
    }>;
}

interface Props {
    courseClassId: number;
    currentUserId: number;
    canEditClass: boolean;
    gamification?: GamificationData;
}

export default function GamificationTab({
    courseClassId,
    currentUserId,
    canEditClass,
    gamification,
}: Props) {
    return (
        <div className="space-y-4">
            <SectionCard
                title="Gamifikasi & Papan Peringkat Kelas"
                subtitle="Poin XP dihitung otomatis dari keterlibatan sesi, materi, ketepatan tugas, kuis, dan diskusi terverifikasi."
                action={
                    canEditClass ? (
                        <button
                            type="button"
                            onClick={() =>
                                router.post(`/classes/${courseClassId}/toggle-gamification`, {}, { preserveScroll: true })
                            }
                            className={cn(
                                'inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors',
                                gamification?.enabled
                                    ? 'border-[var(--warning)]/40 bg-[var(--warning-soft)] text-[var(--warning)]'
                                    : 'border-[var(--accent)] bg-[var(--accent)] text-white',
                            )}
                        >
                            <Award className="h-3.5 w-3.5" />
                            {gamification?.enabled ? 'Nonaktifkan Gamifikasi' : 'Aktifkan Gamifikasi Kelas'}
                        </button>
                    ) : null
                }
            >
                {!gamification?.enabled ? (
                    <p className="text-xs text-[var(--text-3)]">
                        Gamifikasi &amp; papan peringkat saat ini dinonaktifkan untuk kelas ini. Aktifkan agar mahasiswa dapat melihat XP dan lencana keterlibatan.
                    </p>
                ) : (
                    <div className="space-y-5">
                        {gamification.my_summary && (
                            <div className="grid gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4 sm:grid-cols-3">
                                <div>
                                    <div className="text-[11px] text-[var(--text-3)]">Perolehan XP &amp; Level</div>
                                    <div className="mt-1 flex items-baseline gap-2">
                                        <span className="font-mono text-2xl font-bold text-[var(--accent-fg)] tabular-nums">
                                            {gamification.my_summary.xp} XP
                                        </span>
                                        <span className="rounded bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-fg)]">
                                            Level {gamification.my_summary.level}
                                        </span>
                                    </div>
                                    <div className="mt-1 text-[11px] text-[var(--text-3)]">
                                        Peringkat kelas #{gamification.my_summary.rank ?? '-'} · Target Level {gamification.my_summary.level + 1}:{' '}
                                        <span className="font-mono font-semibold text-[var(--text-2)]">
                                            {gamification.my_summary.next_level_xp} XP
                                        </span>
                                    </div>
                                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-3)]">
                                        <div
                                            className="h-full rounded-full bg-[var(--accent)] transition-all"
                                            style={{
                                                width: `${Math.min(100, Math.max(5, Math.round((gamification.my_summary.xp / Math.max(1, gamification.my_summary.next_level_xp)) * 100)))}%`,
                                            }}
                                        />
                                    </div>
                                </div>
                                <div className="sm:col-span-2">
                                    <div className="text-[11px] font-medium text-[var(--text-3)]">Lencana Pencapaian</div>
                                    {gamification.my_summary.badges.length === 0 ? (
                                        <p className="mt-1 text-xs text-[var(--text-3)]">
                                            Selesaikan pertemuan, kumpulkan tugas tepat waktu, atau berkontribusi aktif di forum untuk meraih lencana.
                                        </p>
                                    ) : (
                                        <div className="mt-1.5 flex flex-wrap gap-2">
                                            {gamification.my_summary.badges.map((b) => (
                                                <span
                                                    key={b.code}
                                                    title={b.description}
                                                    className="inline-flex items-center gap-1 rounded-full border border-[var(--success)]/35 bg-[var(--success-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--success)]"
                                                >
                                                    <Award className="h-3 w-3" />
                                                    {b.label}
                                                </span>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}

                        {gamification.leaderboard.length === 0 ? (
                            <EmptyState
                                icon={Trophy}
                                title="Papan peringkat belum memiliki poin XP"
                                description="Poin XP mahasiswa akan muncul otomatis setelah menyelesaikan sesi materi, mengumpulkan tugas, atau aktif di forum diskusi."
                            />
                        ) : (
                            <>
                                {/* Mobile Leaderboard Cards */}
                                <div className="space-y-2 md:hidden">
                                    {gamification.leaderboard.map((entry) => {
                                        const isMe = entry.student_id === currentUserId;
                                        const rankTone =
                                            entry.rank === 1
                                                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                                : entry.rank === 2
                                                  ? 'bg-slate-400/20 text-[var(--text-2)]'
                                                  : entry.rank === 3
                                                    ? 'bg-orange-500/15 text-orange-600 dark:text-orange-400'
                                                    : 'bg-[var(--surface-2)] text-[var(--text-3)]';
                                        return (
                                            <div
                                                key={`mob-${entry.student_id}`}
                                                className={cn(
                                                    'flex items-center justify-between gap-3 rounded-xl border p-3 text-xs',
                                                    isMe
                                                        ? 'border-[var(--accent)]/40 bg-[var(--accent-soft)]/35'
                                                        : 'border-[var(--border)] bg-[var(--bg)]',
                                                )}
                                            >
                                                <div className="flex min-w-0 items-center gap-2.5">
                                                    <span className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-lg font-mono text-xs font-bold', rankTone)}>
                                                        #{entry.rank}
                                                    </span>
                                                    <div className="min-w-0">
                                                        <div className="truncate font-semibold text-[var(--text)]">
                                                            {entry.name} {isMe ? '(Anda)' : ''}
                                                        </div>
                                                        <div className="font-mono text-[10.5px] text-[var(--text-3)]">
                                                            {entry.identifier} · Lv.{entry.level} · {entry.badges_count} lencana
                                                        </div>
                                                    </div>
                                                </div>
                                                <span className="shrink-0 font-mono text-xs font-bold text-[var(--accent-fg)] tabular-nums">
                                                    {entry.xp} XP
                                                </span>
                                            </div>
                                        );
                                    })}
                                </div>

                                {/* Desktop Leaderboard Table */}
                                <div className="hidden overflow-x-auto md:block">
                                    <table className="w-full text-left text-xs">
                                        <thead>
                                            <tr className="border-b border-[var(--border)] text-[11px] text-[var(--text-3)]">
                                                <th className="py-2 pr-3">Peringkat</th>
                                                <th className="py-2 pr-3">NIM</th>
                                                <th className="py-2 pr-3">Mahasiswa</th>
                                                <th className="py-2 pr-3 text-right">Level</th>
                                                <th className="py-2 pr-3 text-right">Lencana</th>
                                                <th className="py-2 text-right">Total XP</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-[var(--border)]">
                                            {gamification.leaderboard.map((entry) => (
                                                <tr
                                                    key={entry.student_id}
                                                    className={entry.student_id === currentUserId ? 'bg-[var(--accent-soft)]/35 font-semibold' : ''}
                                                >
                                                    <td className="py-2 pr-3 font-mono font-bold text-[var(--accent-fg)]">#{entry.rank}</td>
                                                    <td className="py-2 pr-3 font-mono text-[11px] text-[var(--text-2)]">{entry.identifier}</td>
                                                    <td className="py-2 pr-3 text-[var(--text)]">{entry.name}</td>
                                                    <td className="py-2 pr-3 text-right font-mono">Lv.{entry.level}</td>
                                                    <td className="py-2 pr-3 text-right font-mono">{entry.badges_count}</td>
                                                    <td className="py-2 text-right font-mono font-bold text-[var(--accent-fg)] tabular-nums">
                                                        {entry.xp} XP
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </>
                        )}
                    </div>
                )}
            </SectionCard>
        </div>
    );
}
