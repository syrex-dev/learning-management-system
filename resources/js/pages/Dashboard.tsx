import React, { useMemo, useState } from 'react';
import { Head, Link, router, usePage } from '@inertiajs/react';
import {
    AlertTriangle,
    ArrowRight,
    Award,
    BarChart3,
    BookOpen,
    Calendar,
    CalendarCheck,
    CheckCircle2,
    ChevronRight,
    Clock,
    FileCheck2,
    FileSpreadsheet,
    KeyRound,
    Lock,
    Megaphone,
    ShieldAlert,
    ShieldCheck,
    Users,
} from 'lucide-react';
import AppShell from '@/layouts/AppShell';
import {
    CourseCodeBadge,
    ProgressRing,
    SectionCard,
    Select,
    StatCard,
    StatusBadge,
    UserAvatar,
    cn,
    formatDateTimeId,
} from '@/components/ui';
import type { SharedProps } from '@/types/lms';

interface DashboardProps {
    role: string;
    stats: Array<{ label: string; value: string | number; sub?: string; tone?: 'default' | 'info' | 'warning' | 'success' }>;
    announcements: Array<{
        id: number;
        title: string;
        body: string;
        is_pinned?: boolean;
        created_at: string;
        author: { name: string; role: string };
        course_class?: { code: string; course?: { name: string } } | null;
        program?: { id: number; code: string; name: string } | null;
    }>;
    programs?: Array<{ id: number; code: string; name: string; degree?: string }>;
    classes: Array<any>;
    deadlines: Array<any>;
    openAttendance: Array<any>;
    gradingQueue: Array<any>;
    essayQueue: Array<any>;
    rpsQueue: Array<any>;
    advisees: Array<any>;
    auditLogs: Array<any>;
    pendingPasswordRequests?: number;
    passwordResetQueue?: Array<{
        id: number;
        channel: string;
        reason: string | null;
        created_at: string;
        user?: { id: number; name: string; identifier: string; email: string; role: string } | null;
    }>;
    activePeriods?: Array<{
        id: number;
        code: string;
        name: string;
        classes_count: number;
        min_attendance_percent: number;
    }>;
    quarantinePendingCount?: number;
    pdpSummary?: {
        total_users: number;
        consented: number;
        pending_consent: number;
    } | null;
    susStats?: {
        count: number;
        avg_score: number | null;
        target: number;
    } | null;
}

const STAT_ICONS = [BookOpen, Clock, Award, ShieldCheck];

export default function Dashboard(props: DashboardProps) {
    const { props: shared } = usePage<SharedProps>();
    const user = shared.auth.user!;
    const [attTokens, setAttTokens] = useState<Record<number, string>>({});
    const [checkingInId, setCheckingInId] = useState<number | null>(null);
    const [gradingFilter, setGradingFilter] = useState<'all' | 'tugas' | 'esai'>('all');
    const [rpsFilter, setRpsFilter] = useState<'all' | 'diajukan' | 'perlu_revisi' | 'disetujui'>('all');
    const [paFilter, setPaFilter] = useState<'all' | 'pantau'>('all');

    const greetingByHour = useMemo(() => {
        const h = new Date().getHours();
        if (h < 11) return 'Selamat pagi';
        if (h < 15) return 'Selamat siang';
        if (h < 19) return 'Selamat sore';
        return 'Selamat malam';
    }, []);

    const todayFormatted = useMemo(
        () =>
            new Intl.DateTimeFormat('id-ID', {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
                year: 'numeric',
            }).format(new Date()),
        [],
    );

    const handleCheckIn = (sessionId: number) => {
        const token = (attTokens[sessionId] ?? '').trim();
        if (!token || checkingInId !== null) return;
        router.post(
            `/attendance/${sessionId}/checkin`,
            { token_code: token },
            {
                preserveScroll: true,
                onStart: () => setCheckingInId(sessionId),
                onFinish: () => setCheckingInId(null),
            },
        );
    };

    return (
        <AppShell>
            <Head title="Beranda PANDU" />

            <div className="w-full min-w-0 space-y-4 py-1 sm:space-y-5 sm:py-2">
                {/* Welcome Header */}
                <section className="card-surface rounded-2xl border border-l-4 border-l-[var(--accent)] p-5 shadow-xs sm:p-6">
                    <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                        <div className="flex min-w-0 items-start gap-4">
                            <UserAvatar
                                name={user.name}
                                avatarUrl={user.avatar_url}
                                size="lg"
                                className="hidden shrink-0 rounded-xl ring-1 ring-[var(--border)] sm:flex"
                            />
                            <div className="min-w-0 space-y-2">
                                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                                    <span className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent-soft)] px-2 py-0.5 font-semibold text-[var(--accent-fg)]">
                                        {user.role_label}
                                    </span>
                                    <span className="rounded-md border border-[var(--border)] bg-[var(--bg)] px-2 py-0.5 font-mono font-medium text-[var(--text-2)]">
                                        {user.identifier}
                                    </span>
                                    {shared.activePeriod && (
                                        <span className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2 py-0.5 font-medium text-[var(--text-2)]">
                                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                                            {shared.activePeriod.name}
                                        </span>
                                    )}
                                    <span className="inline-flex items-center gap-1 text-[var(--text-3)]">
                                        <Calendar className="h-3 w-3" />
                                        {todayFormatted}
                                    </span>
                                </div>

                                <div>
                                    <div className="text-xs font-medium text-[var(--text-3)]">{greetingByHour},</div>
                                    <h1 className="truncate text-xl font-bold tracking-tight text-[var(--text)] sm:text-2xl">
                                        {user.name}
                                    </h1>
                                </div>

                                <p className="max-w-2xl text-xs leading-relaxed text-[var(--text-2)]">
                                    {props.role === 'mahasiswa'
                                        ? 'Semua materi 16 pertemuan, pengumpulan tugas, kuis daring, presensi kelas, dan transkrip nilai terpusat dalam satu portal.'
                                        : props.role === 'dosen'
                                            ? 'Kelola RPS 16 pertemuan, materi pembelajaran, penilaian rubrik tugas, kuis daring, serta ekspor buku nilai kelas.'
                                            : props.role === 'kaprodi'
                                                ? 'Validasi kelengkapan RPS 16 sesi, pemetaan CPL-CPMK, dan konsistensi bobot penilaian 100% lintas kelas program studi.'
                                                : props.role === 'dosen_pa'
                                                    ? 'Pantau perkembangan akademik mahasiswa bimbingan, deteksi dini kehadiran, dan catat tindak lanjut perwalian.'
                                                    : props.role === 'admin_akademik'
                                                        ? 'Kelola periode akademik aktif, kelas perkuliahan, permintaan reset sandi, dan impor enrollment CSV tervalidasi.'
                                                        : props.role === 'admin_sistem'
                                                            ? 'Pantau catatan aktivitas sistem, karantina keamanan berkas, hak akses peran, dan kepatuhan privasi UU PDP 2022.'
                                                            : 'Ruang kerja terpadu sesuai hak akses peran yang ditetapkan untuk akun Anda.'}
                                </p>
                            </div>
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                            {(() => {
                                const firstPendingRps = props.role === 'kaprodi'
                                    ? props.rpsQueue.find((r) => r.status === 'diajukan') ?? props.rpsQueue.find((r) => r.status === 'perlu_revisi')
                                    : null;
                                const kaprodiPendingCount = props.role === 'kaprodi'
                                    ? props.rpsQueue.filter((r) => r.status === 'diajukan').length
                                    : 0;
                                const perms = user.permissions ?? [];
                                const firstPermittedRoute = perms.includes('classes.view')
                                    ? { href: '/classes', label: 'Lihat Semua Kelas' }
                                    : perms.includes('grades.view')
                                      ? { href: '/grades', label: 'Buka Buku Nilai' }
                                      : perms.includes('advising.view')
                                        ? { href: '/advising', label: 'Buka Perwalian' }
                                        : perms.includes('academic.view')
                                          ? { href: '/admin/academic', label: 'Kelola Akademik' }
                                          : perms.includes('rbac.manage')
                                            ? { href: '/admin/users', label: 'Kelola Akun Pengguna' }
                                            : perms.includes('audit.view')
                                              ? { href: '/admin/audit-logs', label: 'Buka Audit Log' }
                                              : { href: '/profile', label: 'Profil & Keamanan' };
                                const primaryHref =
                                    props.role === 'admin_akademik'
                                        ? '/admin/enrollment-import'
                                        : props.role === 'admin_sistem'
                                            ? '/admin/audit-logs'
                                            : props.role === 'dosen_pa'
                                                ? '/advising'
                                                : props.role === 'kaprodi'
                                                  ? firstPendingRps
                                                      ? `/classes/${firstPendingRps.class_id}?tab=rps`
                                                      : '/classes'
                                                  : props.role === 'mahasiswa' || props.role === 'dosen'
                                                    ? '/classes'
                                                    : firstPermittedRoute.href;
                                const primaryLabel =
                                    props.role === 'admin_akademik'
                                        ? 'Impor CSV Enrollment'
                                        : props.role === 'admin_sistem'
                                            ? 'Buka Audit Log'
                                            : props.role === 'dosen_pa'
                                                ? 'Kelola Perwalian'
                                                : props.role === 'kaprodi'
                                                  ? kaprodiPendingCount > 0
                                                      ? `Validasi RPS (${kaprodiPendingCount})`
                                                      : 'Pantau Kelas & RPS'
                                                  : props.role === 'mahasiswa' || props.role === 'dosen'
                                                    ? 'Lihat Semua Kelas'
                                                    : firstPermittedRoute.label;
                                return (
                                    <Link
                                        href={primaryHref}
                                        className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[var(--accent-hover)]"
                                    >
                                        <span>{primaryLabel}</span>
                                        <ArrowRight className="h-3.5 w-3.5" />
                                    </Link>
                                );
                            })()}
                            <Link
                                href={
                                    props.role === 'mahasiswa'
                                        ? '/calendar'
                                        : props.role === 'dosen' || props.role === 'kaprodi'
                                            ? '/evaluations'
                                            : props.role === 'dosen_pa'
                                                ? '/classes'
                                                : props.role === 'admin_akademik'
                                                    ? '/admin/academic'
                                                    : props.role === 'admin_sistem'
                                                        ? '/admin/privacy'
                                                        : '/profile'
                                }
                                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3.5 text-xs font-medium text-[var(--text)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                            >
                                {props.role === 'mahasiswa'
                                    ? 'Jadwal & Kalender'
                                    : props.role === 'dosen' || props.role === 'kaprodi'
                                        ? 'Rekap Evaluasi EDOM'
                                        : props.role === 'dosen_pa'
                                            ? 'Daftar Kelas'
                                            : props.role === 'admin_akademik'
                                                ? 'Kelola Akademik'
                                                : props.role === 'admin_sistem'
                                                    ? 'Privasi & UU PDP'
                                                    : 'Profil & Keamanan'}
                            </Link>
                        </div>
                    </div>
                </section>

                {/* 4-column Stat Grid (ringkasan angka murni, tanpa tautan ganda) */}
                <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5 lg:grid-cols-4">
                    {props.stats.map((s, idx) => (
                        <StatCard
                            key={idx}
                            label={s.label}
                            value={s.value}
                            sub={s.sub}
                            tone={s.tone}
                            icon={STAT_ICONS[idx % STAT_ICONS.length]}
                        />
                    ))}
                </div>

                {/* MAHASISWA WORKSPACE: 2x2 Sejajar & Rapi */}
                {props.role === 'mahasiswa' && (
                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 [&>*]:min-w-0">
                        {/* Row 1 Left: Presensi Aktif Sekarang */}
                        <div className="flex lg:col-span-7">
                            <SectionCard
                                title="Presensi Aktif Sekarang"
                                subtitle="Ketik kode token kehadiran yang dibagikan dosen saat kelas berlangsung"
                                className="flex h-full flex-col"
                                bodyClassName="flex flex-1 flex-col justify-center"
                                action={
                                    <Link href="/attendance" className="text-xs font-medium text-[var(--accent-fg)] hover:underline">
                                        Riwayat &amp; Izin →
                                    </Link>
                                }
                            >
                                {props.openAttendance.length === 0 ? (
                                    <div className="flex flex-col items-start justify-between gap-3 rounded-xl border border-dashed border-[var(--border)] bg-[var(--bg)] p-4 sm:flex-row sm:items-center">
                                        <div>
                                            <div className="text-xs font-semibold text-[var(--text)]">
                                                Tidak ada sesi presensi yang sedang dibuka
                                            </div>
                                            <p className="mt-0.5 text-[11px] text-[var(--text-3)]">
                                                Cek riwayat kehadiran atau tunggu dosen membuka token presensi kelas.
                                            </p>
                                        </div>
                                        <Link
                                            href="/attendance"
                                            className="shrink-0 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--accent-fg)] hover:border-[var(--accent)]"
                                        >
                                            Lihat Presensi →
                                        </Link>
                                    </div>
                                ) : (
                                    <div className="space-y-3">
                                        {props.openAttendance.map((att) => {
                                            const typedToken = attTokens[att.id] ?? '';
                                            return (
                                                <div
                                                    key={att.id}
                                                    className="rounded-xl border border-[color-mix(in_srgb,var(--accent)_35%,var(--border))] bg-[var(--accent-soft)]/45 p-3.5"
                                                >
                                                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                                                        <div className="min-w-0">
                                                            <div className="flex items-center gap-2">
                                                                <span className="font-mono text-xs font-semibold text-[var(--accent-fg)]">
                                                                    {att.class_code}
                                                                </span>
                                                                <span className="text-xs text-[var(--text-2)]">
                                                                    Pertemuan {att.session_number}
                                                                </span>
                                                            </div>
                                                            <div className="mt-0.5 text-sm font-semibold text-[var(--text)]">
                                                                {att.course_name} - {att.session_title}
                                                            </div>
                                                        </div>

                                                        {att.checked_in ? (
                                                            <div className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[var(--success-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--success)]">
                                                                <CheckCircle2 className="h-4 w-4" />
                                                                Tercatat Hadir
                                                            </div>
                                                        ) : (user.permissions ?? []).includes('attendance.checkin') ? (
                                                            <div className="w-full shrink-0 sm:w-auto">
                                                                <label className="mb-1 block text-[10.5px] font-semibold text-[var(--text-2)]">
                                                                    Kode Token dari Dosen
                                                                </label>
                                                                <div className="flex items-center gap-2">
                                                                    <input
                                                                        type="text"
                                                                        value={typedToken}
                                                                        onChange={(e) =>
                                                                            setAttTokens({
                                                                                ...attTokens,
                                                                                [att.id]: e.target.value.toUpperCase(),
                                                                            })
                                                                        }
                                                                        placeholder="Ketik token..."
                                                                        className="h-10 min-w-0 flex-1 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 font-mono text-xs uppercase focus:border-[var(--accent)] focus:outline-none sm:h-9 sm:w-36 sm:flex-none"
                                                                    />
                                                                    <button
                                                                        type="button"
                                                                        disabled={!typedToken.trim() || checkingInId === att.id}
                                                                        onClick={() => handleCheckIn(att.id)}
                                                                        className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-50 sm:h-9"
                                                                    >
                                                                        <CalendarCheck className="h-3.5 w-3.5" />
                                                                        {checkingInId === att.id ? 'Mencatat...' : 'Catat Hadir'}
                                                                    </button>
                                                                </div>
                                                            </div>
                                                        ) : null}
                                                    </div>

                                                    {!att.checked_in && att.token_hint && (
                                                        <div className="mt-2.5 flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border)] pt-2 text-[11px] text-[var(--text-2)]">
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    setAttTokens({
                                                                        ...attTokens,
                                                                        [att.id]: att.token_hint,
                                                                    })
                                                                }
                                                                className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-mono text-[10.5px] font-semibold text-[var(--accent-fg)] hover:border-[var(--accent)]"
                                                            >
                                                                Isi Token Demo: {att.token_hint}
                                                            </button>
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </SectionCard>
                        </div>

                        {/* Row 1 Right: Pengumuman Terpadu (1-Card Auto-Slide Carousel) */}
                        <div className="flex lg:col-span-5">
                            <AnnouncementsPanel announcements={props.announcements} className="flex h-full flex-col" />
                        </div>

                        {/* Row 2 Left: Mata Kuliah Terdaftar (4 matkul highlight + link Lihat Semua Mata Kuliah) */}
                        <div className="flex lg:col-span-7">
                            <SectionCard
                                title="Mata Kuliah Terdaftar"
                                subtitle="Klik kelas untuk membuka RPS 16 pertemuan, materi, tugas, dan forum"
                                className="flex h-full flex-col"
                                bodyClassName="flex-1"
                                action={
                                    <Link href="/classes" className="text-xs font-medium text-[var(--accent-fg)] hover:underline">
                                        Lihat Semua Mata Kuliah →
                                    </Link>
                                }
                            >
                                <div className="grid h-full gap-3.5 sm:grid-cols-2">
                                    {props.classes.slice(0, 4).map((cls) => (
                                        <Link
                                            key={cls.id}
                                            href={`/classes/${cls.id}`}
                                            className="interactive-card course-card group relative flex h-full flex-col rounded-xl border border-[var(--border)] bg-[var(--bg)] hover:bg-[var(--surface)]"
                                        >
                                            <div className="relative z-[1] flex flex-1 flex-col justify-between p-4">
                                                <div className="flex items-start justify-between gap-3">
                                                    <div className="min-w-0">
                                                        <div className="flex items-center gap-2">
                                                            <CourseCodeBadge code={cls.code} className="px-1.5 text-[10.5px]" />
                                                            <span className="font-mono text-[11px] text-[var(--text-3)]">
                                                                {cls.sks} SKS
                                                            </span>
                                                        </div>
                                                        <h3 className="mt-2 line-clamp-2 min-h-[2.35rem] text-sm font-semibold leading-snug text-[var(--text)] transition-colors group-hover:text-[var(--accent-fg)]">
                                                            {cls.course_name}
                                                        </h3>
                                                        <p className="mt-1 text-xs text-[var(--text-2)]">{cls.dosen_name}</p>
                                                        <p className="mt-0.5 text-[11px] text-[var(--text-3)]">
                                                            {cls.schedule} · {cls.room}
                                                        </p>
                                                    </div>
                                                    <ProgressRing percent={cls.progress_percent} color="var(--accent)" />
                                                </div>

                                                <div className="mt-3.5 flex items-center justify-between border-t border-[var(--border)] pt-2.5 text-[11px] text-[var(--text-2)]">
                                                    <span className="font-mono tabular-nums">
                                                        {cls.completed_sessions}/{cls.total_sessions} Sesi Selesai
                                                    </span>
                                                    <span className="font-medium text-[var(--accent-fg)] transition-transform group-hover:translate-x-0.5">
                                                        Buka Kelas →
                                                    </span>
                                                </div>
                                            </div>
                                        </Link>
                                    ))}
                                </div>
                            </SectionCard>
                        </div>

                        {/* Row 2 Right: Tenggat Tugas & Kuis */}
                        <div className="flex lg:col-span-5">
                            <SectionCard
                                title="Tenggat Tugas & Kuis"
                                subtitle="Prioritas pekerjaan terdekat"
                                className="flex h-full flex-col"
                                bodyClassName="flex-1"
                                action={
                                    <Link href="/calendar" className="text-xs font-medium text-[var(--accent-fg)] hover:underline">
                                        Lihat Kalender →
                                    </Link>
                                }
                            >
                                <div className="space-y-2.5">
                                    {props.deadlines.slice(0, 5).map((d, idx) => (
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
                                            <div className="mt-1 text-xs font-semibold text-[var(--text)] transition-colors group-hover:text-[var(--accent-fg)]">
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
                                                    <span className="font-medium text-[var(--accent-fg)] transition-transform group-hover:translate-x-0.5">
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
                {props.role === 'dosen' && (() => {
                    const totalEvalQueue = props.gradingQueue.length + props.essayQueue.length;
                    const visibleGrading = gradingFilter === 'esai' ? [] : props.gradingQueue;
                    const visibleEssay = gradingFilter === 'tugas' ? [] : props.essayQueue;

                    return (
                        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 [&>*]:min-w-0">
                            {/* Row 1 Left: Kelas Diampu */}
                            <div className="flex lg:col-span-7">
                                <SectionCard
                                    title={`Kelas Diampu Semester Ini (${props.classes.length})`}
                                    subtitle="Klik kelas untuk membuka 16 pertemuan, materi, tugas, dan presensi"
                                    className="flex h-full flex-col"
                                    bodyClassName="flex-1"
                                    action={
                                        <Link href="/classes" className="text-xs font-medium text-[var(--accent-fg)] hover:underline">
                                            Lihat Semua →
                                        </Link>
                                    }
                                >
                                    {props.classes.length === 0 ? (
                                        <p className="text-xs text-[var(--text-3)]">Belum ada kelas aktif yang diampu.</p>
                                    ) : (
                                        <div className="grid max-h-[360px] gap-3 overflow-y-auto pr-1 sm:grid-cols-2">
                                            {props.classes.map((cls) => (
                                                <Link
                                                    key={cls.id}
                                                    href={`/classes/${cls.id}`}
                                                    className="interactive-card course-card group flex flex-col justify-between rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4 hover:bg-[var(--surface)]"
                                                >
                                                    <div>
                                                        <div className="flex items-center justify-between gap-2">
                                                            <div className="flex items-center gap-1.5">
                                                                <CourseCodeBadge code={cls.code} className="px-1.5" />
                                                                {cls.sks && (
                                                                    <span className="font-mono text-[10.5px] text-[var(--text-3)]">
                                                                        {cls.sks} SKS
                                                                    </span>
                                                                )}
                                                            </div>
                                                            <StatusBadge status={cls.rps_status} />
                                                        </div>
                                                        <h3 className="mt-2 line-clamp-2 min-h-[2.35rem] text-sm font-semibold leading-snug text-[var(--text)] transition-colors group-hover:text-[var(--accent-fg)]">
                                                            {cls.course_name}
                                                        </h3>
                                                        <p className="mt-1 text-[11px] text-[var(--text-2)]">
                                                            {cls.schedule}{cls.room ? ` · ${cls.room}` : ''}
                                                        </p>
                                                    </div>
                                                    <div className="mt-3 flex items-center justify-between border-t border-[var(--border)]/70 pt-2 text-[11px] text-[var(--text-2)]">
                                                        <span className="font-mono">{cls.student_count} Mahasiswa</span>
                                                        <span className="font-medium text-[var(--accent-fg)]">Buka →</span>
                                                    </div>
                                                </Link>
                                            ))}
                                        </div>
                                    )}
                                </SectionCard>
                            </div>

                            {/* Row 1 Right: Multi-Card Announcements Feed */}
                            <div className="flex lg:col-span-5">
                                <AnnouncementsPanel
                                    announcements={props.announcements}
                                    className="flex h-full flex-col"
                                    feedMaxHeight="max-h-[360px]"
                                />
                            </div>

                            {/* Row 2 Left: Antrean Penilaian Tugas & Esai Kuis */}
                            <div className="flex lg:col-span-7">
                                <SectionCard
                                    title={`Antrean Penilaian (${totalEvalQueue})`}
                                    subtitle="Klik entri untuk memberi skor rubrik tugas atau koreksi esai kuis"
                                    className="flex h-full flex-col"
                                    bodyClassName="flex-1"
                                    action={
                                        totalEvalQueue > 0 ? (
                                            <div className="flex items-center gap-1">
                                                {(
                                                    [
                                                        ['all', `Semua (${totalEvalQueue})`],
                                                        ['tugas', `Tugas (${props.gradingQueue.length})`],
                                                        ['esai', `Esai (${props.essayQueue.length})`],
                                                    ] as const
                                                ).map(([key, label]) => (
                                                    <button
                                                        key={key}
                                                        type="button"
                                                        onClick={() => setGradingFilter(key)}
                                                        className={cn(
                                                            'rounded-md px-2 py-1 text-[10.5px] font-medium transition-colors',
                                                            gradingFilter === key
                                                                ? 'bg-[var(--accent)] text-white'
                                                                : 'bg-[var(--surface-2)] text-[var(--text-2)] hover:text-[var(--text)]',
                                                        )}
                                                    >
                                                        {label}
                                                    </button>
                                                ))}
                                            </div>
                                        ) : null
                                    }
                                >
                                    {visibleGrading.length === 0 && visibleEssay.length === 0 ? (
                                        <div className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--bg)] p-4 text-xs text-[var(--text-3)]">
                                            {totalEvalQueue === 0
                                                ? 'Seluruh tugas dan esai kuis pada kelas Anda telah selesai dinilai.'
                                                : 'Tidak ada item pada filter ini.'}
                                        </div>
                                    ) : (
                                        <div className="max-h-[300px] space-y-2.5 overflow-y-auto pr-1">
                                            {visibleGrading.map((sub) => (
                                                <Link
                                                    key={`sub-${sub.id}`}
                                                    href={`/classes/${sub.assignment.class_id}/assignments/${sub.assignment_id}`}
                                                    className="interactive-row group flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3"
                                                >
                                                    <div className="min-w-0 flex-1">
                                                        <div className="flex flex-wrap items-center gap-1.5">
                                                            <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--accent-fg)]">
                                                                {sub.assignment.course_class.code}
                                                            </span>
                                                            <span className="text-xs font-semibold text-[var(--text)] group-hover:text-[var(--accent-fg)]">
                                                                {sub.student.name}
                                                            </span>
                                                            <span className="font-mono text-[11px] text-[var(--text-3)]">
                                                                ({sub.student.identifier})
                                                            </span>
                                                        </div>
                                                        <div className="mt-1 truncate text-[11px] text-[var(--text-2)]">
                                                            Tugas: {sub.assignment.title}
                                                        </div>
                                                    </div>
                                                    <StatusBadge status={sub.status} />
                                                </Link>
                                            ))}

                                            {visibleEssay.map((att) => (
                                                <Link
                                                    key={`essay-${att.id}`}
                                                    href={`/classes/${att.quiz.class_id}/quizzes/${att.quiz_id}`}
                                                    className="interactive-row group flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3"
                                                >
                                                    <div className="min-w-0 flex-1">
                                                        <div className="flex flex-wrap items-center gap-1.5">
                                                            <span className="rounded bg-[var(--warning-soft)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--warning)]">
                                                                {att.quiz.course_class.code}
                                                            </span>
                                                            <span className="text-xs font-semibold text-[var(--text)] group-hover:text-[var(--accent-fg)]">
                                                                Esai: {att.student.name}
                                                            </span>
                                                        </div>
                                                        <div className="mt-1 truncate text-[11px] text-[var(--text-2)]">
                                                            {att.quiz.title} · Skor PG/BS sementara: {att.auto_score}
                                                        </div>
                                                    </div>
                                                    <StatusBadge status={att.status} />
                                                </Link>
                                            ))}
                                        </div>
                                    )}
                                </SectionCard>
                            </div>

                            {/* Row 2 Right: Presensi Sedang Dibuka & Pintasan Mengajar */}
                            <div className="flex lg:col-span-5">
                                <SectionCard
                                    title="Presensi Aktif &amp; Pintasan Dosen"
                                    subtitle="Pantau token kehadiran yang dibuka &amp; akses modul pengajaran"
                                    className="flex h-full flex-col"
                                    bodyClassName="flex flex-1 flex-col justify-between gap-3.5"
                                    action={
                                        <Link href="/attendance" className="text-xs font-medium text-[var(--accent-fg)] hover:underline">
                                            Kelola Presensi →
                                        </Link>
                                    }
                                >
                                    {props.openAttendance.length === 0 ? (
                                        <div className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--bg)] p-3.5 text-xs">
                                            <div className="font-semibold text-[var(--text)]">Belum ada sesi presensi aktif</div>
                                            <p className="mt-0.5 text-[11px] text-[var(--text-3)]">
                                                Buka token kehadiran baru dari menu Presensi saat perkuliahan dimulai.
                                            </p>
                                        </div>
                                    ) : (
                                        <div className="space-y-2">
                                            {props.openAttendance.map((att) => (
                                                <Link
                                                    key={att.id}
                                                    href="/attendance"
                                                    className="flex items-center justify-between gap-3 rounded-xl border border-[var(--success)]/35 bg-[var(--success-soft)]/30 p-3 text-xs transition-colors hover:border-[var(--success)]"
                                                >
                                                    <div className="min-w-0">
                                                        <div className="font-mono text-[10.5px] font-semibold text-[var(--success)]">
                                                            {att.class_code} · Pertemuan {att.session_number}
                                                        </div>
                                                        <div className="mt-0.5 truncate font-semibold text-[var(--text)]">
                                                            {att.course_name}
                                                        </div>
                                                        <div className="mt-0.5 text-[11px] text-[var(--text-2)]">
                                                            {att.records_count} mahasiswa sudah check-in
                                                        </div>
                                                    </div>
                                                    <span className="shrink-0 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-mono text-xs font-bold tracking-wider text-[var(--text)]">
                                                        {att.token_code}
                                                    </span>
                                                </Link>
                                            ))}
                                        </div>
                                    )}

                                    <div className="grid grid-cols-2 gap-2.5 border-t border-[var(--border)] pt-3 text-xs">
                                        <Link
                                            href="/grades"
                                            className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 font-medium text-[var(--text)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                        >
                                            <span>Buku Nilai</span>
                                            <ChevronRight className="h-3.5 w-3.5 text-[var(--text-3)]" />
                                        </Link>
                                        <Link
                                            href="/evaluations"
                                            className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 font-medium text-[var(--text)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                        >
                                            <span>Analitik EDOM</span>
                                            <ChevronRight className="h-3.5 w-3.5 text-[var(--text-3)]" />
                                        </Link>
                                    </div>
                                </SectionCard>
                            </div>
                        </div>
                    );
                })()}

                {/* KAPRODI WORKSPACE */}
                {props.role === 'kaprodi' && (() => {
                    const filteredRps = props.rpsQueue.filter((r) =>
                        rpsFilter === 'all' ? true : r.status === rpsFilter,
                    );
                    const diajukanCount = props.rpsQueue.filter((r) => r.status === 'diajukan').length;
                    const revisiCount = props.rpsQueue.filter((r) => r.status === 'perlu_revisi').length;
                    const disetujuiCount = props.rpsQueue.filter((r) => r.status === 'disetujui').length;

                    return (
                        <div className="space-y-4">
                            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                                <Link
                                    href="/classes"
                                    className="card-surface flex items-center justify-between gap-3 rounded-xl px-4 py-3 text-xs transition-colors hover:border-[var(--accent)]"
                                >
                                    <div className="min-w-0">
                                        <div className="font-mono text-[10.5px] font-semibold text-[var(--accent-fg)]">LANGKAH 1 · VALIDASI</div>
                                        <div className="mt-0.5 truncate font-semibold text-[var(--text)]">Validasi RPS &amp; Bobot Nilai</div>
                                    </div>
                                    <span className={cn(
                                        'shrink-0 rounded-md px-2 py-0.5 font-mono text-[10.5px] font-semibold',
                                        diajukanCount > 0
                                            ? 'bg-[var(--warning-soft)] text-[var(--warning)]'
                                            : 'bg-[var(--success-soft)] text-[var(--success)]',
                                    )}>
                                        {diajukanCount > 0 ? `${diajukanCount} tunggu` : 'Tuntas'}
                                    </span>
                                </Link>
                                <Link
                                    href="/advising"
                                    className="card-surface flex items-center justify-between gap-3 rounded-xl px-4 py-3 text-xs transition-colors hover:border-[var(--accent)]"
                                >
                                    <div className="min-w-0">
                                        <div className="font-mono text-[10.5px] font-semibold text-[var(--info)]">LANGKAH 2 · PENGAWASAN</div>
                                        <div className="mt-0.5 truncate font-semibold text-[var(--text)]">Perwalian &amp; Risiko Mahasiswa</div>
                                    </div>
                                    <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-3)]" />
                                </Link>
                                <Link
                                    href="/evaluations"
                                    className="card-surface flex items-center justify-between gap-3 rounded-xl px-4 py-3 text-xs transition-colors hover:border-[var(--accent)]"
                                >
                                    <div className="min-w-0">
                                        <div className="font-mono text-[10.5px] font-semibold text-[var(--success)]">LANGKAH 3 · EVALUASI</div>
                                        <div className="mt-0.5 truncate font-semibold text-[var(--text)]">Analitik EDOM &amp; Akreditasi</div>
                                    </div>
                                    <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-3)]" />
                                </Link>
                            </div>

                            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 [&>*]:min-w-0">
                            {/* Row 1 Left: Antrean Validasi RPS */}
                            <div className="flex lg:col-span-7">
                                <SectionCard
                                    title={`Validasi RPS Program Studi (${filteredRps.length})`}
                                    subtitle="Tinjau kelengkapan 16 pertemuan, CPMK, dan bobot penilaian 100%"
                                    className="flex h-full flex-col"
                                    bodyClassName="flex-1"
                                    action={
                                        <div className="flex flex-wrap items-center gap-1">
                                            {(
                                                [
                                                    ['all', `Semua (${props.rpsQueue.length})`],
                                                    ['diajukan', `Menunggu (${diajukanCount})`],
                                                    ['perlu_revisi', `Revisi (${revisiCount})`],
                                                    ['disetujui', `Disetujui (${disetujuiCount})`],
                                                ] as const
                                            ).map(([key, label]) => (
                                                <button
                                                    key={key}
                                                    type="button"
                                                    onClick={() => setRpsFilter(key)}
                                                    className={cn(
                                                        'rounded-md px-2 py-1 text-[10.5px] font-medium transition-colors',
                                                        rpsFilter === key
                                                            ? 'bg-[var(--accent)] text-white'
                                                            : 'bg-[var(--surface-2)] text-[var(--text-2)] hover:text-[var(--text)]',
                                                    )}
                                                >
                                                    {label}
                                                </button>
                                            ))}
                                        </div>
                                    }
                                >
                                    {filteredRps.length === 0 ? (
                                        <p className="text-xs text-[var(--text-3)]">Tidak ada RPS pada kategori filter ini.</p>
                                    ) : (
                                        <div className="max-h-[360px] overflow-y-auto pr-1">
                                            <div className="space-y-2.5 md:hidden">
                                                {filteredRps.map((r) => (
                                                    <Link
                                                        key={r.id}
                                                        href={`/classes/${r.class_id}?tab=rps`}
                                                        className="interactive-card group block rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3"
                                                    >
                                                        <div className="flex items-center justify-between gap-2">
                                                            <span className="font-mono text-xs font-semibold text-[var(--accent-fg)]">
                                                                {r.course_class.code}
                                                            </span>
                                                            <StatusBadge status={r.status} />
                                                        </div>
                                                        <div className="mt-1 text-sm font-semibold text-[var(--text)] group-hover:text-[var(--accent-fg)]">
                                                            {r.course_class.course.name}
                                                        </div>
                                                        <div className="mt-0.5 text-[11px] text-[var(--text-3)]">
                                                            {r.course_class.dosen.name}
                                                        </div>
                                                    </Link>
                                                ))}
                                            </div>

                                            <div className="hidden overflow-x-auto md:block">
                                                <table className="w-full text-left text-xs">
                                                    <thead>
                                                        <tr className="border-b border-[var(--border)] text-[11px] text-[var(--text-3)]">
                                                            <th className="py-2 pr-3 font-medium">Kelas</th>
                                                            <th className="py-2 pr-3 font-medium">Mata Kuliah &amp; Dosen</th>
                                                            <th className="py-2 pr-3 font-medium">Status</th>
                                                            <th className="py-2 text-right font-medium">Tindakan</th>
                                                        </tr>
                                                    </thead>
                                                    <tbody className="divide-y divide-[var(--border)]">
                                                        {filteredRps.map((r) => (
                                                            <tr key={r.id}>
                                                                <td className="py-2.5 pr-3 font-mono font-semibold text-[var(--accent-fg)]">
                                                                    {r.course_class.code}
                                                                </td>
                                                                <td className="py-2.5 pr-3">
                                                                    <div className="font-medium text-[var(--text)]">
                                                                        {r.course_class.course.name}
                                                                    </div>
                                                                    <div className="text-[11px] text-[var(--text-3)]">
                                                                        {r.course_class.dosen.name}
                                                                    </div>
                                                                </td>
                                                                <td className="py-2.5 pr-3">
                                                                    <StatusBadge status={r.status} />
                                                                </td>
                                                                <td className="py-2.5 text-right">
                                                                    <Link
                                                                        href={`/classes/${r.class_id}?tab=rps`}
                                                                        className={cn(
                                                                            'inline-flex h-8 items-center gap-1 rounded-md px-2.5 text-[11px] font-medium transition-colors',
                                                                            r.status === 'diajukan'
                                                                                ? 'bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)]'
                                                                                : r.status === 'perlu_revisi'
                                                                                  ? 'border border-[var(--warning)] bg-[var(--warning-soft)] text-[var(--warning)]'
                                                                                  : 'border border-[var(--border)] text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]',
                                                                        )}
                                                                    >
                                                                        <FileCheck2 className="h-3.5 w-3.5" />
                                                                        {r.status === 'diajukan' ? 'Validasi RPS' : r.status === 'perlu_revisi' ? 'Cek Revisi' : 'Tinjau'}
                                                                    </Link>
                                                                </td>
                                                            </tr>
                                                        ))}
                                                    </tbody>
                                                </table>
                                            </div>
                                        </div>
                                    )}
                                </SectionCard>
                            </div>

                            {/* Row 1 Right: Multi-card Pengumuman */}
                            <div className="flex lg:col-span-5">
                                <AnnouncementsPanel
                                    announcements={props.announcements}
                                    className="flex h-full flex-col"
                                    feedMaxHeight="max-h-[360px]"
                                />
                            </div>

                            {/* Row 2 Left: Daftar Kelas Prodi Aktif */}
                            <div className="flex lg:col-span-7">
                                <SectionCard
                                    title={`Monitoring Kelas Program Studi (${props.classes.length})`}
                                    subtitle="Distribusi pengampu mata kuliah dan peserta semester berjalan"
                                    className="flex h-full flex-col"
                                    bodyClassName="flex-1"
                                    action={
                                        <Link href="/classes" className="text-xs font-medium text-[var(--accent-fg)] hover:underline">
                                            Semua Kelas →
                                        </Link>
                                    }
                                >
                                    {props.classes.length === 0 ? (
                                        <p className="text-xs text-[var(--text-3)]">Belum ada kelas aktif pada prodi Anda.</p>
                                    ) : (
                                        <div className="grid max-h-[280px] gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2">
                                            {props.classes.map((cls) => (
                                                <Link
                                                    key={cls.id}
                                                    href={`/classes/${cls.id}`}
                                                    className="group flex flex-col justify-between rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 text-xs transition-colors hover:border-[var(--accent)]"
                                                >
                                                    <div>
                                                        <div className="flex items-center justify-between gap-2">
                                                            <CourseCodeBadge code={cls.code} className="px-1.5" />
                                                            <StatusBadge status={cls.rps_status} />
                                                        </div>
                                                        <div className="mt-1.5 line-clamp-1 font-semibold text-[var(--text)] group-hover:text-[var(--accent-fg)]">
                                                            {cls.course_name}
                                                        </div>
                                                        <div className="mt-0.5 truncate text-[11px] text-[var(--text-2)]">
                                                            {cls.dosen_name}
                                                        </div>
                                                    </div>
                                                    <div className="mt-2 flex items-center justify-between border-t border-[var(--border)]/60 pt-1.5 font-mono text-[10.5px] text-[var(--text-3)]">
                                                        <span>{cls.student_count} Mhs · {cls.sks} SKS</span>
                                                        <span className="text-[var(--accent-fg)]">Buka →</span>
                                                    </div>
                                                </Link>
                                            ))}
                                        </div>
                                    )}
                                </SectionCard>
                            </div>

                            {/* Row 2 Right: Kendali Mutu & Akses Cepat Kaprodi */}
                            <div className="flex lg:col-span-5">
                                <SectionCard
                                    title="Kendali Mutu &amp; Akreditasi Prodi"
                                    subtitle="Ringkasan kesiapan RPS serta ekspor bukti akreditasi"
                                    className="flex h-full flex-col"
                                    bodyClassName="flex flex-1 flex-col justify-between gap-3.5"
                                >
                                    <div className="space-y-2.5 text-xs">
                                        <div className="flex items-center justify-between">
                                            <span className="text-[var(--text-2)]">RPS Disetujui</span>
                                            <span className="font-mono font-semibold text-[var(--success)]">
                                                {disetujuiCount} dari {props.rpsQueue.length}
                                            </span>
                                        </div>
                                        <div className="grid grid-cols-3 gap-1.5 text-center text-[11px]">
                                            <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2">
                                                <div className="font-mono text-base font-bold text-amber-600 dark:text-amber-400">
                                                    {diajukanCount}
                                                </div>
                                                <div className="text-[var(--text-3)]">Menunggu</div>
                                            </div>
                                            <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2">
                                                <div className="font-mono text-base font-bold text-[var(--danger)]">{revisiCount}</div>
                                                <div className="text-[var(--text-3)]">Revisi</div>
                                            </div>
                                            <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2">
                                                <div className="font-mono text-base font-bold text-[var(--success)]">{disetujuiCount}</div>
                                                <div className="text-[var(--text-3)]">Disetujui</div>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 gap-2 border-t border-[var(--border)] pt-3 text-xs sm:grid-cols-2">
                                        <Link
                                            href="/advising"
                                            className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                        >
                                            <span>Perwalian Prodi</span>
                                            <ChevronRight className="h-3.5 w-3.5 text-[var(--text-3)]" />
                                        </Link>
                                        <Link
                                            href="/grades"
                                            className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                        >
                                            <span>Rekap Nilai Prodi</span>
                                            <ChevronRight className="h-3.5 w-3.5 text-[var(--text-3)]" />
                                        </Link>
                                        <Link
                                            href="/evaluations"
                                            className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                        >
                                            <span>Analitik EDOM &amp; CPL</span>
                                            <ChevronRight className="h-3.5 w-3.5 text-[var(--text-3)]" />
                                        </Link>
                                        <a
                                            href="/evaluations/accreditation-export"
                                            className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                        >
                                            <span>Ekspor Akreditasi XLSX</span>
                                            <FileSpreadsheet className="h-3.5 w-3.5 text-[var(--accent-fg)]" />
                                        </a>
                                    </div>
                                </SectionCard>
                            </div>
                        </div>
                        </div>
                    );
                })()}

                {/* DOSEN PA WORKSPACE */}
                {props.role === 'dosen_pa' && (() => {
                    const watchAdvisees = props.advisees.filter((m) => ['pantau', 'prioritas'].includes(m.risk_level));
                    const visibleAdvisees = paFilter === 'pantau' ? watchAdvisees : props.advisees;

                    return (
                        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 [&>*]:min-w-0">
                            {/* Row 1 Left: Mahasiswa Bimbingan */}
                            <div className="flex lg:col-span-7">
                                <SectionCard
                                    title={`Mahasiswa Bimbingan (${visibleAdvisees.length})`}
                                    subtitle="Pantau nilai rata-rata, kehadiran, dan status risiko peringatan dini"
                                    className="flex h-full flex-col"
                                    bodyClassName="flex-1"
                                    action={
                                        <div className="flex flex-wrap items-center gap-1.5">
                                            <button
                                                type="button"
                                                onClick={() => setPaFilter('all')}
                                                className={cn(
                                                    'rounded-md px-2 py-1 text-[10.5px] font-medium transition-colors',
                                                    paFilter === 'all'
                                                        ? 'bg-[var(--accent)] text-white'
                                                        : 'bg-[var(--surface-2)] text-[var(--text-2)]',
                                                )}
                                            >
                                                Semua ({props.advisees.length})
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setPaFilter('pantau')}
                                                className={cn(
                                                    'rounded-md px-2 py-1 text-[10.5px] font-medium transition-colors',
                                                    paFilter === 'pantau'
                                                        ? 'bg-[var(--accent)] text-white'
                                                        : 'bg-[var(--surface-2)] text-[var(--text-2)]',
                                                )}
                                            >
                                                Perlu Pantau ({watchAdvisees.length})
                                            </button>
                                        </div>
                                    }
                                >
                                    {visibleAdvisees.length === 0 ? (
                                        <p className="text-xs text-[var(--text-3)]">
                                            {paFilter === 'pantau'
                                                ? 'Seluruh mahasiswa bimbingan dalam kondisi aman.'
                                                : 'Belum ada mahasiswa bimbingan terdaftar.'}
                                        </p>
                                    ) : (
                                        <div className="max-h-[360px] space-y-2.5 overflow-y-auto pr-1">
                                            {visibleAdvisees.map((mhs) => (
                                                <Link
                                                    key={mhs.id}
                                                    href="/advising"
                                                    className="interactive-row group flex flex-col gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5 sm:flex-row sm:items-center sm:justify-between"
                                                >
                                                    <div className="min-w-0">
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            <span className="text-sm font-semibold text-[var(--text)] group-hover:text-[var(--accent-fg)]">
                                                                {mhs.name}
                                                            </span>
                                                            <span className="font-mono text-xs text-[var(--text-3)]">
                                                                {mhs.identifier}
                                                            </span>
                                                            {mhs.semester && (
                                                                <span className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-2)]">
                                                                    Sem {mhs.semester}
                                                                </span>
                                                            )}
                                                        </div>
                                                        <p className="mt-1 line-clamp-2 text-xs text-[var(--text-2)]">
                                                            {mhs.latest_note ?? 'Belum ada catatan perwalian terbaru.'}
                                                        </p>
                                                    </div>
                                                    <div className="flex items-center justify-between gap-3 border-t border-[var(--border)]/60 pt-2 sm:shrink-0 sm:justify-end sm:border-t-0 sm:pt-0">
                                                        <div className="flex items-center gap-3 font-mono text-xs tabular-nums sm:block sm:text-right">
                                                            <div className="text-[var(--text)]">Skor {mhs.avg_score}</div>
                                                            <div className="text-[11px] text-[var(--text-3)]">
                                                                Hadir {mhs.avg_attendance}%
                                                            </div>
                                                        </div>
                                                        <StatusBadge status={mhs.risk_level} />
                                                    </div>
                                                </Link>
                                            ))}
                                        </div>
                                    )}
                                </SectionCard>
                            </div>

                            {/* Row 1 Right: Multi-card Pengumuman */}
                            <div className="flex lg:col-span-5">
                                <AnnouncementsPanel
                                    announcements={props.announcements}
                                    className="flex h-full flex-col"
                                    feedMaxHeight="max-h-[360px]"
                                />
                            </div>

                            {/* Row 2 Left: Kelas Diampu */}
                            <div className="flex lg:col-span-7">
                                <SectionCard
                                    title={`Kelas Diampu Semester Ini (${props.classes.length})`}
                                    subtitle="Kelas pengajaran Anda selain tugas Dosen Pembimbing Akademik"
                                    className="flex h-full flex-col"
                                    bodyClassName="flex-1"
                                    action={
                                        <Link href="/classes" className="text-xs font-medium text-[var(--accent-fg)] hover:underline">
                                            Ruang Kuliah →
                                        </Link>
                                    }
                                >
                                    {props.classes.length === 0 ? (
                                        <p className="text-xs text-[var(--text-3)]">Belum ada kelas aktif yang diampu semester ini.</p>
                                    ) : (
                                        <div className="grid max-h-[260px] gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2">
                                            {props.classes.map((cls) => (
                                                <Link
                                                    key={cls.id}
                                                    href={`/classes/${cls.id}`}
                                                    className="group flex flex-col justify-between rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 text-xs hover:border-[var(--accent)]"
                                                >
                                                    <div>
                                                        <div className="flex items-center justify-between gap-2">
                                                            <CourseCodeBadge code={cls.code} className="px-1.5" />
                                                            <StatusBadge status={cls.rps_status} />
                                                        </div>
                                                        <div className="mt-1.5 line-clamp-1 font-semibold text-[var(--text)] group-hover:text-[var(--accent-fg)]">
                                                            {cls.course_name}
                                                        </div>
                                                        <div className="mt-0.5 text-[11px] text-[var(--text-2)]">
                                                            {cls.schedule}{cls.room ? ` · ${cls.room}` : ''}
                                                        </div>
                                                    </div>
                                                    <div className="mt-2 flex items-center justify-between border-t border-[var(--border)]/60 pt-1.5 font-mono text-[10.5px] text-[var(--text-3)]">
                                                        <span>{cls.student_count} Mahasiswa</span>
                                                        <span className="text-[var(--accent-fg)]">Buka →</span>
                                                    </div>
                                                </Link>
                                            ))}
                                        </div>
                                    )}
                                </SectionCard>
                            </div>

                            {/* Row 2 Right: Status Perwalian & Tindakan Cepat */}
                            <div className="flex lg:col-span-5">
                                <SectionCard
                                    title="Tindak Lanjut Perwalian"
                                    subtitle="Status peringatan dini &amp; akses modul pembimbingan"
                                    className="flex h-full flex-col"
                                    bodyClassName="flex flex-1 flex-col justify-between gap-3.5"
                                >
                                    <div className="grid grid-cols-2 gap-2.5 text-xs">
                                        <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3">
                                            <div className="text-[11px] text-[var(--text-3)]">Kondisi Normal</div>
                                            <div className="mt-1 font-mono text-xl font-bold text-[var(--success)]">
                                                {props.advisees.length - watchAdvisees.length}
                                            </div>
                                        </div>
                                        <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3">
                                            <div className="text-[11px] text-[var(--text-3)]">Perlu Pantau</div>
                                            <div className="mt-1 font-mono text-xl font-bold text-amber-600 dark:text-amber-400">
                                                {watchAdvisees.length}
                                            </div>
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-2 gap-2.5 border-t border-[var(--border)] pt-3 text-xs">
                                        <Link
                                            href="/advising"
                                            className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                        >
                                            <span>Portal Perwalian</span>
                                            <ChevronRight className="h-3.5 w-3.5 text-[var(--text-3)]" />
                                        </Link>
                                        <Link
                                            href="/attendance"
                                            className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                        >
                                            <span>Presensi Kelas</span>
                                            <ChevronRight className="h-3.5 w-3.5 text-[var(--text-3)]" />
                                        </Link>
                                    </div>
                                </SectionCard>
                            </div>
                        </div>
                    );
                })()}

                {/* ADMIN AKADEMIK WORKSPACE */}
                {props.role === 'admin_akademik' && (
                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 [&>*]:min-w-0">
                        {/* Row 1 Left: Antrean Reset Sandi & Periode Akademik */}
                        <div className="flex lg:col-span-7">
                            <SectionCard
                                title="Layanan Akun &amp; Periode Akademik Berjalan"
                                subtitle="Pantau permohonan pemulihan kata sandi dan semester yang diaktifkan"
                                className="flex h-full flex-col"
                                bodyClassName="flex flex-1 flex-col justify-between gap-4"
                                action={
                                    <Link href="/admin/academic" className="text-xs font-medium text-[var(--accent-fg)] hover:underline">
                                        Kelola Akademik →
                                    </Link>
                                }
                            >
                                <div className="space-y-2.5">
                                    <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--text-2)]">
                                        <span>Antrean Permintaan Reset Sandi ({props.pendingPasswordRequests ?? 0})</span>
                                        <Link href="/admin/academic?tab=sandi" className="text-[var(--accent-fg)] hover:underline">
                                            Tinjau Semua →
                                        </Link>
                                    </div>
                                    {(props.passwordResetQueue ?? []).length === 0 ? (
                                        <div className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--bg)] p-3 text-xs text-[var(--text-3)]">
                                            Tidak ada pengajuan pembaruan kata sandi yang menunggu diproses.
                                        </div>
                                    ) : (
                                        <div className="max-h-[190px] space-y-2 overflow-y-auto pr-1">
                                            {(props.passwordResetQueue ?? []).map((req) => (
                                                <Link
                                                    key={req.id}
                                                    href="/admin/academic?tab=sandi"
                                                    className="flex items-center justify-between gap-3 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs transition-colors hover:border-amber-500"
                                                >
                                                    <div className="min-w-0">
                                                        <div className="flex flex-wrap items-center gap-1.5 font-semibold text-[var(--text)]">
                                                            <span>{req.user?.name ?? 'Pengguna'}</span>
                                                            <span className="font-mono text-[11px] font-normal text-[var(--text-2)]">
                                                                ({req.user?.identifier ?? '-'})
                                                            </span>
                                                        </div>
                                                        <div className="mt-0.5 truncate text-[11px] text-[var(--text-2)]">
                                                            {req.reason || 'Permohonan pemulihan kata sandi SSO'}
                                                        </div>
                                                    </div>
                                                    <span className="shrink-0 font-mono text-[10.5px] text-[var(--text-3)]">
                                                        {formatDateTimeId(req.created_at)}
                                                    </span>
                                                </Link>
                                            ))}
                                        </div>
                                    )}
                                </div>

                                <div className="space-y-2 border-t border-[var(--border)] pt-3">
                                    <div className="text-[11px] font-semibold text-[var(--text-2)]">
                                        Periode Aktif ({(props.activePeriods ?? []).length})
                                    </div>
                                    <div className="grid gap-2 sm:grid-cols-2">
                                        {(props.activePeriods ?? []).map((p) => (
                                            <div
                                                key={p.id}
                                                className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs"
                                            >
                                                <div className="min-w-0">
                                                    <div className="truncate font-semibold text-[var(--text)]">{p.name}</div>
                                                    <div className="font-mono text-[10.5px] text-[var(--text-3)]">
                                                        {p.classes_count} kelas · Min UAS {p.min_attendance_percent}%
                                                    </div>
                                                </div>
                                                <span className="rounded bg-[var(--accent-soft)] px-2 py-0.5 font-mono text-[10.5px] font-semibold text-[var(--accent-fg)]">
                                                    {p.code}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            </SectionCard>
                        </div>

                        {/* Row 1 Right: Multi-card Pengumuman */}
                        <div className="flex lg:col-span-5">
                            <AnnouncementsPanel
                                announcements={props.announcements}
                                className="flex h-full flex-col"
                                feedMaxHeight="max-h-[360px]"
                            />
                        </div>

                        {/* Row 2 Left: Jejak Aktivitas Akademik */}
                        <div className="flex lg:col-span-7">
                            <SectionCard
                                title="Jejak Aktivitas Akademik Terbaru"
                                subtitle="Setiap aksi perubahan data tercatat kronologis dan tidak dapat diubah"
                                className="flex h-full flex-col"
                                bodyClassName="flex-1"
                            >
                                {props.auditLogs.length === 0 ? (
                                    <p className="text-xs text-[var(--text-3)]">Belum ada catatan aktivitas terbaru.</p>
                                ) : (
                                    <div className="max-h-[260px] divide-y divide-[var(--border)] overflow-y-auto pr-1">
                                        {props.auditLogs.map((log) => (
                                            <div key={log.id} className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                                                <div className="min-w-0">
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <span className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--accent-fg)]">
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
                                )}
                            </SectionCard>
                        </div>

                        {/* Row 2 Right: Operasi Cepat Admin Akademik */}
                        <div className="flex lg:col-span-5">
                            <SectionCard
                                title="Pusat Operasi Akademik"
                                subtitle="Pintasan kerja harian administrasi akademik"
                                className="flex h-full flex-col"
                                bodyClassName="flex-1"
                            >
                                <div className="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2">
                                    <Link
                                        href="/admin/enrollment-import"
                                        className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                    >
                                        <span>Impor CSV Enrollment</span>
                                        <ChevronRight className="h-3.5 w-3.5 text-[var(--text-3)]" />
                                    </Link>
                                    <Link
                                        href="/admin/academic"
                                        className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                    >
                                        <span>Kelola Kelas &amp; Kurikulum</span>
                                        <ChevronRight className="h-3.5 w-3.5 text-[var(--text-3)]" />
                                    </Link>
                                    <Link
                                        href="/calendar"
                                        className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                    >
                                        <span>Kalender Akademik</span>
                                        <ChevronRight className="h-3.5 w-3.5 text-[var(--text-3)]" />
                                    </Link>
                                    <Link
                                        href="/evaluations"
                                        className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                    >
                                        <span>Evaluasi &amp; Akreditasi</span>
                                        <ChevronRight className="h-3.5 w-3.5 text-[var(--text-3)]" />
                                    </Link>
                                </div>
                            </SectionCard>
                        </div>
                    </div>
                )}

                {/* ADMIN SISTEM WORKSPACE */}
                {props.role === 'admin_sistem' && (() => {
                    const totalUsers = props.pdpSummary?.total_users ?? 0;
                    const consented = props.pdpSummary?.consented ?? 0;
                    const consentPct = totalUsers > 0 ? Math.round((consented / totalUsers) * 100) : 100;
                    const quarantinePending = props.quarantinePendingCount ?? 0;
                    const susAvg = props.susStats?.avg_score;
                    const susTarget = props.susStats?.target ?? 75;

                    return (
                        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 [&>*]:min-w-0">
                            {/* Row 1 Left: Jejak Audit Sistem */}
                            <div className="flex lg:col-span-7">
                                <SectionCard
                                    title="Jejak Audit Sistem Terbaru"
                                    subtitle="Setiap aksi penting tercatat kronologis dan bersifat permanen"
                                    className="flex h-full flex-col"
                                    bodyClassName="flex-1"
                                    action={
                                        <Link
                                            href="/admin/audit-logs"
                                            className="text-xs font-medium text-[var(--accent-fg)] hover:underline"
                                        >
                                            Lihat Selengkapnya →
                                        </Link>
                                    }
                                >
                                    {props.auditLogs.length === 0 ? (
                                        <p className="text-xs text-[var(--text-3)]">Belum ada catatan aktivitas terbaru.</p>
                                    ) : (
                                        <div className="max-h-[360px] divide-y divide-[var(--border)] overflow-y-auto pr-1">
                                            {props.auditLogs.map((log) => (
                                                <div key={log.id} className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                                                    <div className="min-w-0">
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            <span className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--accent-fg)]">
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
                                    )}
                                </SectionCard>
                            </div>

                            {/* Row 1 Right: Multi-card Pengumuman */}
                            <div className="flex lg:col-span-5">
                                <AnnouncementsPanel
                                    announcements={props.announcements}
                                    className="flex h-full flex-col"
                                    feedMaxHeight="max-h-[360px]"
                                />
                            </div>

                            {/* Row 2 Left: Kepatuhan Privasi UU PDP & Karantina Keamanan */}
                            <div className="flex lg:col-span-7">
                                <SectionCard
                                    title="Kepatuhan UU PDP 2022 &amp; Keamanan Berkas"
                                    subtitle="Status persetujuan privasi pengguna serta antrean berkas terkarantina"
                                    className="flex h-full flex-col"
                                    bodyClassName="flex flex-1 flex-col justify-between gap-4"
                                    action={
                                        <Link href="/admin/privacy" className="text-xs font-medium text-[var(--accent-fg)] hover:underline">
                                            Kelola Privasi →
                                        </Link>
                                    }
                                >
                                    <div className="space-y-2 text-xs">
                                        <div className="flex items-center justify-between">
                                            <span className="font-medium text-[var(--text)]">
                                                Persetujuan Notice Privasi Pengguna
                                            </span>
                                            <span className="font-mono font-bold text-[var(--success)]">
                                                {consented}/{totalUsers} ({consentPct}%)
                                            </span>
                                        </div>
                                        <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-2)]">
                                            <div
                                                className="h-full rounded-full bg-[var(--accent)] transition-all"
                                                style={{ width: `${consentPct}%` }}
                                            />
                                        </div>
                                        <p className="text-[11px] text-[var(--text-3)]">
                                            {props.pdpSummary?.pending_consent ?? 0} akun belum menyelesaikan login perdana / persetujuan UU PDP.
                                        </p>
                                    </div>

                                    <div className="grid grid-cols-1 gap-2.5 border-t border-[var(--border)] pt-3 text-xs sm:grid-cols-2">
                                        <Link
                                            href="/admin/privacy"
                                            className={cn(
                                                'flex items-center justify-between rounded-xl border p-3',
                                                quarantinePending > 0
                                                    ? 'border-[var(--danger)]/40 bg-[var(--danger-soft)]/30 text-[var(--danger)]'
                                                    : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text)]',
                                            )}
                                        >
                                            <span className="flex items-center gap-2 font-medium">
                                                {quarantinePending > 0 ? (
                                                    <AlertTriangle className="h-4 w-4 shrink-0" />
                                                ) : (
                                                    <Lock className="h-4 w-4 shrink-0 text-[var(--success)]" />
                                                )}
                                                <span>Karantina Berkas: {quarantinePending}</span>
                                            </span>
                                            <ChevronRight className="h-3.5 w-3.5" />
                                        </Link>
                                        <Link
                                            href="/admin/rbac"
                                            className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                        >
                                            <span className="flex items-center gap-2">
                                                <Users className="h-4 w-4 text-[var(--accent-fg)]" />
                                                <span>Matriks Peran &amp; RBAC</span>
                                            </span>
                                            <ChevronRight className="h-3.5 w-3.5 text-[var(--text-3)]" />
                                        </Link>
                                    </div>
                                </SectionCard>
                            </div>

                            {/* Row 2 Right: Skor Kegunaan SUS & Tata Kelola Akun */}
                            <div className="flex lg:col-span-5">
                                <SectionCard
                                    title="Skor Kegunaan Portal (SUS)"
                                    subtitle="Evaluasi usabilitas dari responden civitas melalui halaman Profil"
                                    className="flex h-full flex-col"
                                    bodyClassName="flex flex-1 flex-col justify-between gap-4"
                                >
                                    <div className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4">
                                        <div>
                                            <div className="text-[11px] text-[var(--text-3)]">Rata-rata Skor SUS</div>
                                            <div className="mt-1 font-mono text-2xl font-bold text-[var(--text)]">
                                                {susAvg !== null && susAvg !== undefined ? `${susAvg} / 100` : 'Belum ada data'}
                                            </div>
                                            <div className="mt-0.5 text-[11px] text-[var(--text-2)]">
                                                {props.susStats?.count ?? 0} responden · Target institusi ≥ {susTarget}
                                            </div>
                                        </div>
                                        <BarChart3 className="h-8 w-8 text-[var(--accent-fg)]" />
                                    </div>

                                    <div className="grid grid-cols-2 gap-2.5 border-t border-[var(--border)] pt-3 text-xs">
                                        <Link
                                            href="/admin/users"
                                            className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                        >
                                            <span>Kelola Akun SSO</span>
                                            <ChevronRight className="h-3.5 w-3.5 text-[var(--text-3)]" />
                                        </Link>
                                        <Link
                                            href="/admin/audit-logs"
                                            className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                        >
                                            <span>Log Audit Lengkap</span>
                                            <ChevronRight className="h-3.5 w-3.5 text-[var(--text-3)]" />
                                        </Link>
                                    </div>
                                </SectionCard>
                            </div>
                        </div>
                    );
                })()}

                {!['mahasiswa', 'dosen', 'kaprodi', 'dosen_pa', 'admin_akademik', 'admin_sistem'].includes(props.role) && (
                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 [&>*]:min-w-0">
                        <div className="flex lg:col-span-7">
                            <SectionCard
                                title="Akses Peran Kustom Aktif"
                                subtitle="Seluruh menu di sidebar disaring otomatis sesuai izin RBAC yang diberikan oleh Admin Sistem."
                                className="flex h-full flex-col"
                                bodyClassName="flex flex-1 flex-col justify-center"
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
                        <div className="flex lg:col-span-5">
                            <AnnouncementsPanel
                                announcements={props.announcements}
                                className="flex h-full flex-col"
                            />
                        </div>
                    </div>
                )}
            </div>
        </AppShell>
    );
}

function AnnouncementsPanel({
    announcements,
    className,
    feedMaxHeight = 'max-h-[250px]',
}: {
    announcements: DashboardProps['announcements'];
    className?: string;
    feedMaxHeight?: string;
}) {
    const { props } = usePage<
        SharedProps & { programs?: Array<{ id: number; code: string; name: string; degree?: string }> }
    >();
    const availablePrograms = props.programs ?? [];
    const canPublish =
        props.auth.user?.role === 'admin_sistem' ||
        (props.auth.user?.permissions ?? []).includes('announcements.create');
    const [composeOpen, setComposeOpen] = useState(false);
    const [title, setTitle] = useState('');
    const [body, setBody] = useState('');
    const [programId, setProgramId] = useState('');

    const visibleAnnouncements = useMemo(() => announcements.slice(0, 8), [announcements]);

    const handlePublish = (e: React.FormEvent) => {
        e.preventDefault();
        router.post(
            '/announcements',
            { title, body, program_id: programId ? Number(programId) : null },
            {
                preserveScroll: true,
                onSuccess: () => {
                    setTitle('');
                    setBody('');
                    setProgramId('');
                    setComposeOpen(false);
                },
            },
        );
    };

    return (
        <SectionCard
            title="Pengumuman"
            subtitle={visibleAnnouncements.length > 0 ? `${visibleAnnouncements.length} pengumuman terbaru` : undefined}
            className={className}
            bodyClassName="flex flex-1 flex-col"
            action={
                canPublish ? (
                    <button
                        type="button"
                        onClick={() => setComposeOpen(!composeOpen)}
                        className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-fg)] hover:border-[var(--accent)]"
                    >
                        {composeOpen ? 'Tutup' : '+ Buat'}
                    </button>
                ) : null
            }
        >
            {composeOpen && (
                <form onSubmit={handlePublish} className="mb-3 space-y-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3">
                    <input
                        type="text"
                        required
                        placeholder="Judul pengumuman kampus..."
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        className="h-8 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs focus:border-[var(--accent)] focus:outline-none"
                    />
                    <textarea
                        required
                        rows={2}
                        placeholder="Isi pengumuman resmi..."
                        value={body}
                        onChange={(e) => setBody(e.target.value)}
                        className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2 text-xs focus:border-[var(--accent)] focus:outline-none"
                    />
                    {availablePrograms.length > 0 && (
                        <Select
                            value={programId}
                            onChange={(e) => setProgramId(e.target.value)}
                            aria-label="Target sasaran pengumuman"
                            className="h-8 w-full rounded-lg border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs"
                        >
                            <option value="">Sasaran: Seluruh Civitas Kampus</option>
                            {availablePrograms.map((p) => (
                                <option key={p.id} value={p.id}>
                                    Khusus Prodi: {p.degree ? `${p.degree} ` : ''}{p.name}
                                </option>
                            ))}
                        </Select>
                    )}
                    <button
                        type="submit"
                        className="h-8 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                    >
                        Terbitkan
                    </button>
                </form>
            )}

            {visibleAnnouncements.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--bg)] p-4 text-xs text-[var(--text-3)]">
                    Belum ada pengumuman terbaru.
                </div>
            ) : (
                <div className={cn('space-y-2.5 overflow-y-auto pr-1', feedMaxHeight)}>
                    {visibleAnnouncements.map((a) => (
                        <article
                            key={a.id}
                            className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5 transition-colors hover:border-[var(--border-strong)]"
                        >
                            <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent-soft)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--accent-fg)]">
                                    <Megaphone className="h-3 w-3 shrink-0" />
                                    <span>
                                        {a.course_class
                                            ? a.course_class.code
                                            : a.program
                                              ? `PRODI ${a.program.code}`
                                              : 'KAMPUS POLTEKMI'}
                                    </span>
                                </span>
                                <span className="shrink-0 font-mono text-[10.5px] text-[var(--text-3)]">
                                    {formatDateTimeId(a.created_at)}
                                </span>
                            </div>
                            <h3 className="mt-2 text-xs font-bold leading-snug text-[var(--text)] sm:text-[13px]">
                                {a.title}
                            </h3>
                            <p className="mt-1 line-clamp-3 text-[11.5px] leading-relaxed text-[var(--text-2)]">
                                {a.body}
                            </p>
                            <div className="mt-2 border-t border-[var(--border)]/60 pt-1.5 text-[10.5px] font-medium text-[var(--text-3)]">
                                {a.author.name}
                            </div>
                        </article>
                    ))}
                </div>
            )}
        </SectionCard>
    );
}
