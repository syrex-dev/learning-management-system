import React, { useState } from 'react';
import { Head, Link, router, usePage } from '@inertiajs/react';
import {
    AlertCircle,
    ArrowRight,
    Award,
    BookOpen,
    CalendarCheck,
    CheckCircle2,
    Clock,
    FileCheck2,
    Megaphone,
    ShieldCheck,
    Users,
} from 'lucide-react';
import AppShell from '@/layouts/AppShell';
import {
    PageHeader,
    ProgressRing,
    SectionCard,
    StatCard,
    StatusBadge,
    cn,
    formatDateTimeId,
    getCourseTone,
} from '@/components/ui';
import type { SharedProps } from '@/types/lms';

interface DashboardProps {
    role: string;
    stats: Array<{ label: string; value: string | number; sub?: string; tone?: 'default' | 'info' | 'warning' | 'success' }>;
    announcements: Array<{
        id: number;
        title: string;
        body: string;
        created_at: string;
        author: { name: string; role: string };
        course_class?: { code: string; course?: { name: string } } | null;
    }>;
    classes: Array<any>;
    deadlines: Array<any>;
    openAttendance: Array<any>;
    gradingQueue: Array<any>;
    essayQueue: Array<any>;
    rpsQueue: Array<any>;
    advisees: Array<any>;
    auditLogs: Array<any>;
    pendingPasswordRequests?: number;
}

const STAT_ICONS = [BookOpen, Clock, Award, ShieldCheck];

function getStatHref(role: string, idx: number): string | undefined {
    const map: Record<string, string[]> = {
        mahasiswa: ['/classes', '/calendar', '/attendance', '/grades'],
        dosen: ['/classes', '/classes', '/calendar', '/grades'],
        kaprodi: ['/classes', '/classes', '/grades', '/advising'],
        dosen_pa: ['/advising', '/advising', '/classes', '/grades'],
        admin_akademik: ['/admin/academic', '/admin/academic', '/admin/enrollment-import', '/admin/academic?tab=sandi'],
        admin_sistem: ['/admin/audit-logs', '/admin/privacy', '/admin/rbac', '/profile'],
    };
    return map[role]?.[idx];
}

export default function Dashboard(props: DashboardProps) {
    const { props: shared } = usePage<SharedProps>();
    const user = shared.auth.user!;
    const [attTokens, setAttTokens] = useState<Record<number, string>>({});

    const handleCheckIn = (sessionId: number, fallbackToken?: string) => {
        const token = attTokens[sessionId] ?? fallbackToken ?? '';
        router.post(`/attendance/${sessionId}/checkin`, { token_code: token }, { preserveScroll: true });
    };

    return (
        <AppShell>
            <Head title="Beranda LMS" />

            <div className="w-full min-w-0 space-y-4 py-1 sm:space-y-6 sm:py-2">
                <PageHeader
                    eyebrow={`${user.role_label} · ${user.identifier}`}
                    title={`Selamat datang, ${user.name}`}
                    description={
                        props.role === 'mahasiswa'
                            ? 'Semua materi 16 pertemuan, pengumpulan tugas, kuis daring, presensi, dan nilai terpusat dalam satu portal.'
                            : props.role === 'dosen'
                                ? 'Kelola RPS 16 pertemuan, materi Signed URL, penilaian rubrik tugas, kuis daring, serta ekspor buku nilai.'
                                : props.role === 'kaprodi'
                                    ? 'Validasi kelengkapan RPS 16 sesi dan konsistensi bobot penilaian 100% lintas kelas program studi.'
                                    : props.role === 'dosen_pa'
                                        ? 'Pantau keterlibatan akademik mahasiswa bimbingan dan catat tindak lanjut perwalian.'
                                        : props.role === 'admin_akademik'
                                            ? 'Kelola periode akademik aktif tunggal, kelas perkuliahan, dan impor enrollment CSV tervalidasi.'
                                            : 'Pantau log audit immutable append-only dan kepatuhan privasi UU PDP 2022.'
                    }
                    actions={
                        <Link
                            href={
                                props.role === 'admin_akademik'
                                    ? '/admin/enrollment-import'
                                    : props.role === 'admin_sistem'
                                        ? '/admin/audit-logs'
                                        : '/classes'
                            }
                            className="inline-flex h-9 items-center gap-2 rounded-lg bg-[var(--accent)] px-3.5 text-xs font-medium text-white shadow-xs hover:bg-[var(--accent-hover)]"
                        >
                            <span>
                                {props.role === 'admin_akademik'
                                    ? 'Impor CSV Enrollment'
                                    : props.role === 'admin_sistem'
                                        ? 'Buka Audit Log'
                                        : 'Lihat Semua Kelas'}
                            </span>
                            <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                    }
                />

                {/* 4-column Stat Grid */}
                <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5 lg:grid-cols-4">
                    {props.stats.map((s, idx) => (
                        <StatCard
                            key={idx}
                            label={s.label}
                            value={s.value}
                            sub={s.sub}
                            tone={s.tone}
                            icon={STAT_ICONS[idx % STAT_ICONS.length]}
                            href={getStatHref(props.role, idx)}
                        />
                    ))}
                </div>

                {/* MAHASISWA WORKSPACE */}
                {props.role === 'mahasiswa' && (
                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start [&>*]:min-w-0">
                        <div className="space-y-5 lg:col-span-7">
                            {props.openAttendance.length > 0 && (
                                <SectionCard
                                    title="Presensi Aktif Sekarang"
                                    subtitle="Masukkan kode token sesi yang dibagikan dosen di kelas"
                                >
                                    <div className="space-y-3">
                                        {props.openAttendance.map((att) => (
                                            <div
                                                key={att.id}
                                                className="flex flex-col gap-3 rounded-lg border border-[color-mix(in_srgb,var(--accent)_35%,var(--border))] bg-[var(--accent-soft)]/50 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                                            >
                                                <div>
                                                    <div className="flex items-center gap-2">
                                                        <span className="font-mono text-xs font-semibold text-[var(--accent)]">
                                                            {att.class_code}
                                                        </span>
                                                        <span className="text-xs text-[var(--text-2)]">
                                                            Pertemuan {att.session_number}
                                                        </span>
                                                    </div>
                                                    <div className="mt-0.5 text-sm font-semibold text-[var(--text)]">
                                                        {att.course_name} — {att.session_title}
                                                    </div>
                                                    {!att.checked_in && (
                                                        <div className="mt-1 font-mono text-[11px] text-[var(--text-2)]">
                                                            Token aktif kelas:{' '}
                                                            <strong className="text-[var(--text)]">{att.token_hint}</strong>
                                                        </div>
                                                    )}
                                                </div>

                                                {att.checked_in ? (
                                                    <div className="inline-flex items-center gap-1.5 rounded-md bg-[var(--success-soft)] px-3 py-1.5 text-xs font-medium text-[var(--success)]">
                                                        <CheckCircle2 className="h-4 w-4" />
                                                        Tercatat Hadir
                                                    </div>
                                                ) : (
                                                    <div className="flex items-center gap-2">
                                                        <input
                                                            type="text"
                                                            value={attTokens[att.id] ?? att.token_hint ?? ''}
                                                            onChange={(e) => setAttTokens({ ...attTokens, [att.id]: e.target.value })}
                                                            placeholder="Kode token"
                                                            className="h-9 w-28 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 font-mono text-xs uppercase focus:border-[var(--accent)] focus:outline-none"
                                                        />
                                                        <button
                                                            type="button"
                                                            onClick={() => handleCheckIn(att.id, att.token_hint)}
                                                            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                                                        >
                                                            <CalendarCheck className="h-3.5 w-3.5" />
                                                            Hadir
                                                        </button>
                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                </SectionCard>
                            )}

                            {/* Enrolled Classes with Course Tone Strip & ProgressRing */}
                            <SectionCard
                                title="Mata Kuliah Terdaftar"
                                subtitle="Klik kelas untuk membuka RPS 16 pertemuan, materi, tugas, dan forum"
                            >
                                <div className="grid gap-3.5 sm:grid-cols-2">
                                    {props.classes.map((cls) => {
                                        const tone = getCourseTone(cls.code);
                                        return (
                                            <Link
                                                key={cls.id}
                                                href={`/classes/${cls.id}`}
                                                className="interactive-card group relative flex flex-col justify-between overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--bg)] hover:bg-[var(--surface)]"
                                            >
                                                <div className={cn('h-1 w-full', tone.bar)} />
                                                <div className="flex flex-1 flex-col justify-between p-4">
                                                    <div className="flex items-start justify-between gap-3">
                                                        <div className="min-w-0">
                                                            <div className="flex items-center gap-2">
                                                                <span className={cn('rounded px-1.5 py-0.5 font-mono text-[10.5px] font-semibold', tone.soft)}>
                                                                    {cls.code}
                                                                </span>
                                                                <span className="font-mono text-[11px] text-[var(--text-3)]">
                                                                    {cls.sks} SKS
                                                                </span>
                                                            </div>
                                                            <h3 className="mt-2 text-sm font-semibold leading-snug text-[var(--text)] transition-colors group-hover:text-[var(--accent)]">
                                                                {cls.course_name}
                                                            </h3>
                                                            <p className="mt-1 text-xs text-[var(--text-2)]">{cls.dosen_name}</p>
                                                            <p className="mt-0.5 text-[11px] text-[var(--text-3)]">
                                                                {cls.schedule} · {cls.room}
                                                            </p>
                                                        </div>
                                                        <ProgressRing percent={cls.progress_percent} color={tone.ring} />
                                                    </div>

                                                    <div className="mt-3.5 flex items-center justify-between border-t border-[var(--border)] pt-2.5 text-[11px] text-[var(--text-2)]">
                                                        <span className="font-mono tabular-nums">
                                                            {cls.completed_sessions}/{cls.total_sessions} Sesi Selesai
                                                        </span>
                                                        <span className="font-medium text-[var(--accent)] transition-transform group-hover:translate-x-0.5">
                                                            Buka Kelas →
                                                        </span>
                                                    </div>
                                                </div>
                                            </Link>
                                        );
                                    })}
                                </div>
                            </SectionCard>

                            <AnnouncementsPanel announcements={props.announcements} wide />
                        </div>

                        <div className="space-y-5 lg:sticky lg:top-20 lg:col-span-5">
                            <SectionCard
                                title="Tenggat Tugas & Kuis"
                                subtitle="Prioritas pekerjaan terdekat"
                                action={
                                    <Link href="/calendar" className="text-xs font-medium text-[var(--accent)] hover:underline">
                                        Lihat Kalender →
                                    </Link>
                                }
                            >
                                <div className="space-y-2.5">
                                    {props.deadlines.slice(0, 6).map((d, idx) => (
                                        <Link
                                            key={`${d.type}-${d.id}-${idx}`}
                                            href={d.url}
                                            className="interactive-row group block rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3"
                                        >
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="font-mono text-[10px] font-semibold text-[var(--text-2)] uppercase">
                                                    {d.type} · {d.class_code}
                                                </span>
                                                <StatusBadge status={d.status} />
                                            </div>
                                            <div className="mt-1 text-xs font-semibold text-[var(--text)] transition-colors group-hover:text-[var(--accent)]">
                                                {d.title}
                                            </div>
                                            <div className="mt-1.5 flex items-center justify-between text-[11px] text-[var(--text-3)]">
                                                <span className="inline-flex items-center gap-1">
                                                    <Clock className="h-3 w-3" />
                                                    {formatDateTimeId(d.due_at)}
                                                </span>
                                                {d.score !== null && d.score !== undefined ? (
                                                    <span className="font-mono font-semibold text-[var(--success)] tabular-nums">
                                                        Skor {d.score}
                                                    </span>
                                                ) : (
                                                    <span className="font-medium text-[var(--accent)] transition-transform group-hover:translate-x-0.5">
                                                        Buka →
                                                    </span>
                                                )}
                                            </div>
                                        </Link>
                                    ))}
                                </div>
                            </SectionCard>
                        </div>
                    </div>
                )}

                {/* DOSEN WORKSPACE */}
                {props.role === 'dosen' && (
                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start [&>*]:min-w-0">
                        <div className="space-y-5 lg:col-span-7">
                            <SectionCard title="Kelas Diampu Semester Ini">
                                <div className="grid gap-3.5 sm:grid-cols-2">
                                    {props.classes.map((cls) => {
                                        const tone = getCourseTone(cls.code);
                                        return (
                                            <Link
                                                key={cls.id}
                                                href={`/classes/${cls.id}`}
                                                className="interactive-card group overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--bg)] hover:bg-[var(--surface)]"
                                            >
                                                <div className={cn('h-1 w-full', tone.bar)} />
                                                <div className="p-4">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <span className={cn('rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold', tone.soft)}>
                                                            {cls.code}
                                                        </span>
                                                        <StatusBadge status={cls.rps_status} />
                                                    </div>
                                                    <h3 className="mt-2 text-sm font-semibold text-[var(--text)] transition-colors group-hover:text-[var(--accent)]">
                                                        {cls.course_name}
                                                    </h3>
                                                    <div className="mt-2 flex items-center justify-between text-xs text-[var(--text-2)]">
                                                        <span>{cls.schedule}</span>
                                                        <span className="font-mono">{cls.student_count} Mhs · Buka →</span>
                                                    </div>
                                                </div>
                                            </Link>
                                        );
                                    })}
                                </div>
                            </SectionCard>

                            <SectionCard
                                title="Antrean Penilaian Tugas & Esai Kuis"
                                subtitle="Klik entri untuk memberi skor rubrik atau koreksi esai"
                            >
                                <div className="space-y-2.5">
                                    {props.gradingQueue.map((sub) => (
                                        <Link
                                            key={`sub-${sub.id}`}
                                            href={`/classes/${sub.assignment.class_id}/assignments/${sub.assignment_id}`}
                                            className="interactive-row group flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3"
                                        >
                                            <div>
                                                <div className="text-xs font-semibold text-[var(--text)] transition-colors group-hover:text-[var(--accent)]">
                                                    {sub.student.name}{' '}
                                                    <span className="font-mono text-[11px] font-normal text-[var(--text-3)]">
                                                        ({sub.student.identifier})
                                                    </span>
                                                </div>
                                                <div className="mt-0.5 text-[11px] text-[var(--text-2)]">
                                                    {sub.assignment.course_class.code} — {sub.assignment.title}
                                                </div>
                                            </div>
                                            <StatusBadge status={sub.status} />
                                        </Link>
                                    ))}

                                    {props.essayQueue.map((att) => (
                                        <Link
                                            key={`essay-${att.id}`}
                                            href={`/classes/${att.quiz.class_id}/quizzes/${att.quiz_id}`}
                                            className="interactive-row group flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3"
                                        >
                                            <div>
                                                <div className="text-xs font-semibold text-[var(--text)] transition-colors group-hover:text-[var(--accent)]">
                                                    Koreksi Esai: {att.student.name}
                                                </div>
                                                <div className="mt-0.5 text-[11px] text-[var(--text-2)]">
                                                    {att.quiz.course_class.code} — {att.quiz.title} (Skor PG/BS: {att.auto_score})
                                                </div>
                                            </div>
                                            <StatusBadge status={att.status} />
                                        </Link>
                                    ))}

                                    {props.gradingQueue.length === 0 && props.essayQueue.length === 0 && (
                                        <p className="text-xs text-[var(--text-3)]">Seluruh tugas dan esai kuis telah selesai dinilai.</p>
                                    )}
                                </div>
                            </SectionCard>
                        </div>

                        <div className="lg:sticky lg:top-20 lg:col-span-5 lg:self-start">
                            <AnnouncementsPanel announcements={props.announcements} />
                        </div>
                    </div>
                )}

                {/* KAPRODI WORKSPACE */}
                {props.role === 'kaprodi' && (
                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start [&>*]:min-w-0">
                        <div className="lg:col-span-7">
                            <SectionCard
                                title="Antrean & Status Validasi RPS Program Studi"
                                subtitle="Klik kelas untuk meninjau 16 pertemuan, CPMK, dan menyetujui atau menolak RPS"
                            >
                                {/* Mobile Cards */}
                                <div className="space-y-2.5 md:hidden">
                                    {props.rpsQueue.map((r) => (
                                        <Link
                                            key={r.id}
                                            href={`/classes/${r.class_id}?tab=rps`}
                                            className="interactive-card group block rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3"
                                        >
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="font-mono text-xs font-semibold text-[var(--accent)]">
                                                    {r.course_class.code}
                                                </span>
                                                <StatusBadge status={r.status} />
                                            </div>
                                            <div className="mt-1 text-sm font-semibold text-[var(--text)] transition-colors group-hover:text-[var(--accent)]">
                                                {r.course_class.course.name}
                                            </div>
                                            <div className="mt-0.5 text-[11px] text-[var(--text-3)]">
                                                {r.course_class.dosen.name}
                                            </div>
                                            <div className="mt-2.5 flex items-center justify-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] py-1.5 text-xs font-medium text-[var(--accent)]">
                                                <FileCheck2 className="h-3.5 w-3.5" />
                                                Tinjau &amp; Validasi RPS →
                                            </div>
                                        </Link>
                                    ))}
                                </div>

                                {/* Desktop Table */}
                                <div className="hidden overflow-x-auto md:block">
                                    <table className="w-full text-left text-xs">
                                        <thead>
                                            <tr className="border-b border-[var(--border)] text-[11px] text-[var(--text-3)]">
                                                <th className="py-2.5 pr-3 font-medium">Kelas</th>
                                                <th className="py-2.5 pr-3 font-medium">Mata Kuliah &amp; Dosen</th>
                                                <th className="py-2.5 pr-3 font-medium">Status RPS</th>
                                                <th className="py-2.5 text-right font-medium">Tindakan</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-[var(--border)]">
                                            {props.rpsQueue.map((r) => (
                                                <tr key={r.id}>
                                                    <td className="py-3 pr-3 font-mono font-semibold text-[var(--accent)]">
                                                        {r.course_class.code}
                                                    </td>
                                                    <td className="py-3 pr-3">
                                                        <div className="font-medium text-[var(--text)]">{r.course_class.course.name}</div>
                                                        <div className="text-[11px] text-[var(--text-3)]">{r.course_class.dosen.name}</div>
                                                    </td>
                                                    <td className="py-3 pr-3">
                                                        <StatusBadge status={r.status} />
                                                    </td>
                                                    <td className="py-3 text-right">
                                                        <Link
                                                            href={`/classes/${r.class_id}?tab=rps`}
                                                            className="inline-flex h-8 items-center gap-1 rounded-md border border-[var(--border)] px-2.5 text-[11px] font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                                                        >
                                                            <FileCheck2 className="h-3.5 w-3.5" />
                                                            Tinjau RPS
                                                        </Link>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </SectionCard>
                        </div>
                        <div className="lg:sticky lg:top-20 lg:col-span-5 lg:self-start">
                            <AnnouncementsPanel announcements={props.announcements} />
                        </div>
                    </div>
                )}

                {/* DOSEN PA WORKSPACE */}
                {props.role === 'dosen_pa' && (
                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start [&>*]:min-w-0">
                        <div className="lg:col-span-7">
                            <SectionCard
                                title="Ringkasan Mahasiswa Bimbingan (Perwalian)"
                                action={
                                    <Link href="/advising" className="text-xs font-medium text-[var(--accent)] hover:underline">
                                        Kelola Catatan PA →
                                    </Link>
                                }
                            >
                                <div className="space-y-2.5">
                                    {props.advisees.map((mhs) => (
                                        <Link
                                            key={mhs.id}
                                            href="/advising"
                                            className="interactive-row group flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3.5"
                                        >
                                            <div>
                                                <div className="flex items-center gap-2">
                                                    <span className="text-sm font-semibold text-[var(--text)] group-hover:text-[var(--accent)]">{mhs.name}</span>
                                                    <span className="font-mono text-xs text-[var(--text-3)]">{mhs.identifier}</span>
                                                </div>
                                                <p className="mt-1 text-xs text-[var(--text-2)]">
                                                    {mhs.latest_note ?? 'Belum ada catatan perwalian terbaru.'}
                                                </p>
                                            </div>
                                            <div className="flex items-center gap-3">
                                                <div className="text-right font-mono text-xs tabular-nums">
                                                    <div className="text-[var(--text)]">Skor {mhs.avg_score}</div>
                                                    <div className="text-[11px] text-[var(--text-3)]">Hadir {mhs.avg_attendance}%</div>
                                                </div>
                                                <StatusBadge status={mhs.risk_level} />
                                            </div>
                                        </Link>
                                    ))}
                                </div>
                            </SectionCard>
                        </div>
                        <div className="lg:sticky lg:top-20 lg:col-span-5 lg:self-start">
                            <AnnouncementsPanel announcements={props.announcements} />
                        </div>
                    </div>
                )}

                {/* ADMIN AKADEMIK & ADMIN SISTEM WORKSPACE */}
                {(props.role === 'admin_akademik' || props.role === 'admin_sistem') && (
                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start [&>*]:min-w-0">
                        <div className="lg:col-span-7">
                            <SectionCard
                                title="Jejak Audit Sistem Terbaru (Append-Only)"
                                subtitle="Setiap aksi kritis tercatat kronologis dan tidak dapat diubah"
                                action={
                                    <Link
                                        href={props.role === 'admin_akademik' ? '/admin/academic' : '/admin/audit-logs'}
                                        className="text-xs font-medium text-[var(--accent)] hover:underline"
                                    >
                                        Lihat Selengkapnya →
                                    </Link>
                                }
                            >
                                <div className="divide-y divide-[var(--border)]">
                                    {props.auditLogs.map((log) => (
                                        <div key={log.id} className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                                            <div>
                                                <div className="flex items-center gap-2">
                                                    <span className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--accent)]">
                                                        {log.action}
                                                    </span>
                                                    <span className="font-mono text-[11px] text-[var(--text-3)]">
                                                        {log.actor_identifier} ({log.actor_role})
                                                    </span>
                                                </div>
                                                <p className="mt-1 text-xs text-[var(--text)]">{log.summary}</p>
                                            </div>
                                            <span className="shrink-0 font-mono text-[11px] text-[var(--text-3)]">
                                                {formatDateTimeId(log.created_at)}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            </SectionCard>
                        </div>

                        <div className="space-y-5 lg:sticky lg:top-20 lg:col-span-5 lg:self-start">
                            <SectionCard title="Aksi Cepat Pengelola">
                                <div className="space-y-2">
                                    {props.role === 'admin_akademik' ? (
                                        <>
                                            <Link
                                                href="/admin/academic"
                                                className="interactive-row group flex h-10 items-center justify-between rounded-lg border border-[var(--border)] px-3.5 text-xs font-medium"
                                            >
                                                <span className="group-hover:text-[var(--accent)]">Master Periode, MK &amp; Kelas</span>
                                                <BookOpen className="h-4 w-4 text-[var(--text-3)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--accent)]" />
                                            </Link>
                                            <Link
                                                href="/admin/enrollment-import"
                                                className="interactive-row group flex h-10 items-center justify-between rounded-lg border border-[var(--border)] px-3.5 text-xs font-medium"
                                            >
                                                <span className="group-hover:text-[var(--accent)]">Impor Massal Enrollment CSV</span>
                                                <Users className="h-4 w-4 text-[var(--text-3)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--accent)]" />
                                            </Link>
                                            <Link
                                                href="/admin/academic?tab=sandi"
                                                className="interactive-row group flex h-10 items-center justify-between rounded-lg border border-[var(--border)] px-3.5 text-xs font-medium"
                                            >
                                                <span className="flex items-center gap-2 group-hover:text-[var(--accent)]">
                                                    Pembaruan Sandi Mahasiswa
                                                    {(props.pendingPasswordRequests ?? 0) > 0 && (
                                                        <span className="rounded-full bg-[var(--warning-soft)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--warning)]">
                                                            {props.pendingPasswordRequests}
                                                        </span>
                                                    )}
                                                </span>
                                                <ShieldCheck className="h-4 w-4 text-[var(--text-3)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--accent)]" />
                                            </Link>
                                        </>
                                    ) : (
                                        <>
                                            <Link
                                                href="/admin/rbac"
                                                className="interactive-row group flex h-10 items-center justify-between rounded-lg border border-[var(--accent)]/40 bg-[var(--accent-soft)]/40 px-3.5 text-xs font-semibold text-[var(--accent)]"
                                            >
                                                <span>Manajemen Role &amp; Matriks RBAC</span>
                                                <ShieldCheck className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                                            </Link>
                                            <Link
                                                href="/admin/audit-logs"
                                                className="interactive-row group flex h-10 items-center justify-between rounded-lg border border-[var(--border)] px-3.5 text-xs font-medium"
                                            >
                                                <span className="group-hover:text-[var(--accent)]">Eksplorasi Log Audit Immutable</span>
                                                <ShieldCheck className="h-4 w-4 text-[var(--text-3)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--accent)]" />
                                            </Link>
                                            <Link
                                                href="/admin/privacy"
                                                className="interactive-row group flex h-10 items-center justify-between rounded-lg border border-[var(--border)] px-3.5 text-xs font-medium"
                                            >
                                                <span className="group-hover:text-[var(--accent)]">Kepatuhan UU PDP &amp; Anonimisasi</span>
                                                <AlertCircle className="h-4 w-4 text-[var(--text-3)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--accent)]" />
                                            </Link>
                                        </>
                                    )}
                                </div>
                            </SectionCard>
                            <AnnouncementsPanel announcements={props.announcements} />
                        </div>
                    </div>
                )}

                {!['mahasiswa', 'dosen', 'kaprodi', 'dosen_pa', 'admin_akademik', 'admin_sistem'].includes(props.role) && (
                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start [&>*]:min-w-0">
                        <div className="lg:col-span-7">
                            <SectionCard
                                title="Akses Peran Kustom Aktif"
                                subtitle="Seluruh menu di sidebar disaring otomatis sesuai izin RBAC yang diberikan oleh Admin Sistem."
                            >
                                <p className="text-xs leading-relaxed text-[var(--text-2)]">
                                    Gunakan menu navigasi di sebelah kiri atau pintasan{' '}
                                    <span className="rounded border border-[var(--border)] bg-[var(--surface-2)] px-1.5 py-0.5 font-mono text-[11px]">
                                        Ctrl+K
                                    </span>{' '}
                                    untuk berpindah ke modul yang diizinkan bagi peran Anda.
                                </p>
                            </SectionCard>
                        </div>
                        <div className="lg:col-span-5">
                            <AnnouncementsPanel announcements={props.announcements} />
                        </div>
                    </div>
                )}
            </div>
        </AppShell>
    );
}

function AnnouncementsPanel({
    announcements,
    wide = false,
}: {
    announcements: DashboardProps['announcements'];
    wide?: boolean;
}) {
    const { props } = usePage<SharedProps>();
    const canPublish =
        props.auth.user?.role === 'admin_sistem' ||
        (props.auth.user?.permissions ?? []).includes('announcements.create');
    const [composeOpen, setComposeOpen] = useState(false);
    const [title, setTitle] = useState('');
    const [body, setBody] = useState('');

    const handlePublish = (e: React.FormEvent) => {
        e.preventDefault();
        router.post(
            '/announcements',
            { title, body },
            {
                preserveScroll: true,
                onSuccess: () => {
                    setTitle('');
                    setBody('');
                    setComposeOpen(false);
                },
            },
        );
    };

    return (
        <SectionCard
            title="Pengumuman Terpadu"
            subtitle="Menggantikan broadcast grup pesan eksternal"
            action={
                canPublish && (
                    <button
                        type="button"
                        onClick={() => setComposeOpen(!composeOpen)}
                        className="text-[11px] font-medium text-[var(--accent)] hover:underline"
                    >
                        {composeOpen ? 'Tutup' : '+ Buat'}
                    </button>
                )
            }
        >
            {composeOpen && (
                <form onSubmit={handlePublish} className="mb-3 space-y-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3">
                    <input
                        type="text"
                        required
                        placeholder="Judul pengumuman kampus..."
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        className="h-8 w-full rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs"
                    />
                    <textarea
                        required
                        rows={2}
                        placeholder="Isi pengumuman resmi..."
                        value={body}
                        onChange={(e) => setBody(e.target.value)}
                        className="w-full rounded border border-[var(--border)] bg-[var(--surface)] p-2 text-xs"
                    />
                    <button
                        type="submit"
                        className="h-8 rounded-md bg-[var(--accent)] px-3 text-xs font-medium text-white"
                    >
                        Terbitkan
                    </button>
                </form>
            )}

            <div className={cn('grid gap-3', wide ? 'sm:grid-cols-2' : 'grid-cols-1')}>
                {announcements.length === 0 ? (
                    <p className="text-xs text-[var(--text-3)]">Belum ada pengumuman terbaru.</p>
                ) : (
                    announcements.slice(0, wide ? 4 : 5).map((a) => (
                        <div key={a.id} className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3">
                            <div className="flex items-center gap-1.5 font-mono text-[10px] text-[var(--accent)]">
                                <Megaphone className="h-3 w-3" />
                                <span>{a.course_class ? a.course_class.code : 'KAMPUS POLTEKMI'}</span>
                            </div>
                            <div className="mt-1 text-xs font-semibold text-[var(--text)]">{a.title}</div>
                            <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-2)]">{a.body}</p>
                            <div className="mt-2 text-[10px] text-[var(--text-3)]">
                                {a.author.name} · {formatDateTimeId(a.created_at)}
                            </div>
                        </div>
                    ))
                )}
            </div>
        </SectionCard>
    );
}
