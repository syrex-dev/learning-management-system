import React, { useMemo, useState } from 'react';
import { Head, Link, router, useForm } from '@inertiajs/react';
import {
    AlertCircle,
    ArrowRight,
    Award,
    CalendarCheck,
    CheckCircle2,
    Clock,
    Copy,
    FileSpreadsheet,
    FileText,
    Lock,
    Plus,
    Save,
    ShieldCheck,
    Users,
} from 'lucide-react';
import AppShell from '@/layouts/AppShell';
import { PageHeader, SectionCard, Select, StatCard, StatusBadge, cn, formatDateTimeId } from '@/components/ui';

interface AttendanceSummaryRow {
    class_id: number;
    class_code: string;
    course_name: string;
    total_sessions: number;
    hadir: number;
    izin: number;
    sakit: number;
    alpa: number;
    percentage: number;
    eligible_uas: boolean;
}

interface ClassSummaryRow {
    class_id: number;
    class_code: string;
    course_name: string;
    students_count: number;
    sessions_count: number;
    avg_attendance: number;
}

interface Props {
    role: string;
    sessions: any[];
    attendanceSummary?: AttendanceSummaryRow[];
    classSummary?: ClassSummaryRow[];
    attendanceStats?: {
        avg_percentage?: number;
        open_pending?: number;
        hadir_total?: number;
        sessions_total?: number;
        eligible_classes?: number;
        total_classes?: number;
        total_sessions?: number;
        open_sessions?: number;
        avg_attendance?: number;
    };
    classes: any[];
}

export default function AttendanceIndex({
    role,
    sessions,
    attendanceSummary = [],
    classSummary = [],
    attendanceStats,
    classes,
}: Props) {
    const [tokens, setTokens] = useState<Record<number, string>>({});
    const [expandedId, setExpandedId] = useState<number | null>(sessions[0]?.id ?? null);
    const [rosterDraft, setRosterDraft] = useState<Record<number, Record<number, string>>>({});
    const [classFilter, setClassFilter] = useState<string>('all');
    const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'hadir' | 'excuse' | 'alpa'>('all');
    const [excuseSessionId, setExcuseSessionId] = useState<number | null>(null);
    const [excuseStatus, setExcuseStatus] = useState<'izin' | 'sakit'>('izin');
    const [excuseNote, setExcuseNote] = useState('');
    const [copiedTokenId, setCopiedTokenId] = useState<number | null>(null);

    const openForm = useForm({
        class_id: classes[0]?.id ?? '',
        course_session_id: classes[0]?.sessions?.[0]?.id ?? '',
        token_code: '',
        duration_minutes: 120,
    });

    const selectedClass = classes.find((c) => Number(c.id) === Number(openForm.data.class_id));

    const handleOpen = (e: React.FormEvent) => {
        e.preventDefault();
        router.post(
            `/classes/${openForm.data.class_id}/attendance`,
            {
                course_session_id: openForm.data.course_session_id,
                token_code: openForm.data.token_code,
                duration_minutes: openForm.data.duration_minutes,
            },
            {
                preserveScroll: true,
                onSuccess: () => openForm.setData('token_code', ''),
            },
        );
    };

    const getStudentStatus = (session: any, studentId: number, fallback: string) =>
        rosterDraft[session.id]?.[studentId] ?? fallback;

    const setStudentStatus = (sessionId: number, studentId: number, status: string) => {
        setRosterDraft((prev) => ({
            ...prev,
            [sessionId]: {
                ...(prev[sessionId] ?? {}),
                [studentId]: status,
            },
        }));
    };

    const markAllPresent = (session: any) => {
        const nextMap: Record<number, string> = {};
        (session.roster ?? []).forEach((r: any) => {
            nextMap[r.student_id] = 'hadir';
        });
        setRosterDraft((prev) => ({
            ...prev,
            [session.id]: nextMap,
        }));
    };

    const handleSaveRoster = (session: any) => {
        const records = (session.roster ?? []).map((r: any) => ({
            student_id: r.student_id,
            status: getStudentStatus(session, r.student_id, r.status),
        }));
        router.post(`/attendance/${session.id}/records`, { records }, { preserveScroll: true });
    };

    const handleSubmitExcuse = (sessionId: number) => {
        if (!excuseNote.trim()) return;
        router.post(
            `/attendance/${sessionId}/excuse`,
            { status: excuseStatus, note: excuseNote },
            {
                preserveScroll: true,
                onSuccess: () => {
                    setExcuseSessionId(null);
                    setExcuseNote('');
                },
            },
        );
    };

    const filteredSessions = useMemo(() => {
        return sessions.filter((s) => {
            const cId = String(s.class_id ?? s.course_class?.id ?? '');
            if (classFilter !== 'all' && cId !== classFilter) return false;

            if (statusFilter === 'open') return Boolean(s.is_open);
            if (role === 'mahasiswa') {
                if (statusFilter === 'hadir') return s.my_status === 'hadir';
                if (statusFilter === 'excuse') return s.my_status === 'izin' || s.my_status === 'sakit';
                if (statusFilter === 'alpa') return (!s.my_status && !s.is_open) || s.my_status === 'alpa';
            }
            return true;
        });
    }, [sessions, classFilter, statusFilter, role]);

    const pendingOpenSessions = useMemo(
        () => (role === 'mahasiswa' ? sessions.filter((s) => s.is_open && !s.my_status) : []),
        [sessions, role],
    );

    const uniqueClassesFromSessions = useMemo(() => {
        return Array.from(
            new Map(
                sessions.map((s) => [
                    String(s.class_id ?? s.course_class?.id ?? ''),
                    `${s.class_code ?? s.course_class?.code ?? ''} — ${s.course_name ?? s.course_class?.course?.name ?? ''}`,
                ]),
            ).entries(),
        );
    }, [sessions]);

    return (
        <AppShell>
            <Head title="Presensi Kelas" />

            <div className="w-full min-w-0 space-y-4 py-1 sm:space-y-6 sm:py-2">
                <PageHeader
                    breadcrumbs={[
                        { label: 'Beranda', href: '/dashboard' },
                        { label: 'Presensi Kelas' },
                    ]}
                    eyebrow="Kehadiran Perkuliahan"
                    title="Presensi Mandiri & Daftar Hadir"
                    description={
                        role === 'mahasiswa'
                            ? 'Catat kehadiran dengan token kelas, ajukan izin/sakit secara resmi, dan pantau ambang batas 75% syarat UAS.'
                            : 'Buka sesi token presensi, pantau ketuntasan roster real-time, serta ekspor rekap kehadiran format XLSX/CSV.'
                    }
                    actions={
                        role !== 'mahasiswa' && selectedClass ? (
                            <div className="flex flex-wrap items-center gap-2">
                                <a
                                    href={`/classes/${selectedClass.id}/attendance/export?format=xlsx`}
                                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)]"
                                >
                                    <FileSpreadsheet className="h-4 w-4 text-[var(--success)]" />
                                    Ekspor {selectedClass.code} XLSX
                                </a>
                                <a
                                    href={`/classes/${selectedClass.id}/attendance/export?format=csv`}
                                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)]"
                                >
                                    <FileSpreadsheet className="h-4 w-4 text-[var(--info)]" />
                                    CSV
                                </a>
                            </div>
                        ) : null
                    }
                />

                {/* Top KPI Strip */}
                {role === 'mahasiswa' && attendanceStats ? (
                    <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5 lg:grid-cols-4">
                        <StatCard
                            label="Rata-rata Kehadiran"
                            value={`${attendanceStats.avg_percentage ?? 100}%`}
                            sub="Minimal syarat UAS: 75%"
                            tone={(attendanceStats.avg_percentage ?? 100) >= 75 ? 'success' : 'warning'}
                            icon={ShieldCheck}
                        />
                        <StatCard
                            label="Presensi Dibuka"
                            value={attendanceStats.open_pending ?? 0}
                            sub="Menunggu check-in Anda"
                            tone={(attendanceStats.open_pending ?? 0) > 0 ? 'warning' : 'default'}
                            icon={Clock}
                        />
                        <StatCard
                            label="Total Sesi Hadir"
                            value={`${attendanceStats.hadir_total ?? 0}/${attendanceStats.sessions_total ?? 0}`}
                            sub="Akumulasi seluruh kelas"
                            tone="info"
                            icon={CalendarCheck}
                        />
                        <StatCard
                            label="Kelas Layak UAS"
                            value={`${attendanceStats.eligible_classes ?? 0}/${attendanceStats.total_classes ?? 0}`}
                            sub="Kehadiran ≥ 75% aktif"
                            tone="success"
                            icon={Award}
                        />
                    </div>
                ) : attendanceStats ? (
                    <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5 lg:grid-cols-4">
                        <StatCard
                            label="Total Sesi Dibuka"
                            value={attendanceStats.total_sessions ?? sessions.length}
                            sub="Rekaman sesi presensi"
                            icon={CalendarCheck}
                        />
                        <StatCard
                            label="Sesi Aktif Sekarang"
                            value={attendanceStats.open_sessions ?? 0}
                            sub="Menunggu check-in token"
                            tone={(attendanceStats.open_sessions ?? 0) > 0 ? 'info' : 'default'}
                            icon={Clock}
                        />
                        <StatCard
                            label="Kelas Diampu"
                            value={attendanceStats.total_classes ?? classes.length}
                            sub="Periode semester aktif"
                            tone="default"
                            icon={Users}
                        />
                        <StatCard
                            label="Rata-rata Hadir"
                            value={`${attendanceStats.avg_attendance ?? 100}%`}
                            sub="Kalkulasi bobot RPS"
                            tone="success"
                            icon={ShieldCheck}
                        />
                    </div>
                ) : null}

                {/* Balanced 7 / 5 Two-Column Layout */}
                <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start [&>*]:min-w-0">
                    {/* LEFT COLUMN (7): Check-in Spotlight + Session Timeline / Roster */}
                    <div className="space-y-5 lg:col-span-7">
                        {role === 'mahasiswa' && pendingOpenSessions.length > 0 && (
                            <SectionCard
                                title={`Presensi Aktif Menunggu Check-In (${pendingOpenSessions.length})`}
                                subtitle="Masukkan kode token dari dosen atau ajukan keterangan izin/sakit"
                            >
                                <div className="space-y-3">
                                    {pendingOpenSessions.map((s) => (
                                        <div
                                            key={`spotlight-${s.id}`}
                                            className="rounded-xl border border-[color-mix(in_srgb,var(--accent)_40%,var(--border))] bg-[var(--accent-soft)]/35 p-4"
                                        >
                                            <div className="flex flex-wrap items-start justify-between gap-2">
                                                <div>
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <span className="rounded bg-[var(--surface)] px-2 py-0.5 font-mono text-xs font-bold text-[var(--accent)]">
                                                            {s.class_code}
                                                        </span>
                                                        <StatusBadge status="aktif" labelOverride="Presensi Dibuka" />
                                                    </div>
                                                    <h3 className="mt-1.5 text-sm font-semibold text-[var(--text)]">
                                                        {s.course_name} — Pertemuan {s.session_number}
                                                    </h3>
                                                    <p className="text-[11px] text-[var(--text-2)]">
                                                        {s.session_title} · Dosen: {s.dosen_name}
                                                        {s.closes_at ? ` · Tutup ${formatDateTimeId(s.closes_at)}` : ''}
                                                    </p>
                                                </div>
                                            </div>

                                            <div className="mt-3 flex flex-wrap items-center gap-2">
                                                <input
                                                    type="text"
                                                    value={tokens[s.id] ?? s.token_hint ?? ''}
                                                    onChange={(e) => setTokens({ ...tokens, [s.id]: e.target.value })}
                                                    placeholder="Kode Token"
                                                    className="h-9 w-36 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 font-mono text-xs uppercase"
                                                />
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        router.post(`/attendance/${s.id}/checkin`, {
                                                            token_code: tokens[s.id] ?? s.token_hint ?? '',
                                                        })
                                                    }
                                                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                                                >
                                                    <CalendarCheck className="h-3.5 w-3.5" />
                                                    Catat Hadir
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setExcuseSessionId(excuseSessionId === s.id ? null : s.id)}
                                                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text-2)] hover:border-[var(--accent)] hover:text-[var(--text)]"
                                                >
                                                    <FileText className="h-3.5 w-3.5" />
                                                    Ajukan Izin / Sakit
                                                </button>
                                            </div>

                                            {excuseSessionId === s.id && (
                                                <div className="mt-3 space-y-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3">
                                                    <div className="grid grid-cols-2 gap-2">
                                                        {(['izin', 'sakit'] as const).map((st) => (
                                                            <button
                                                                key={st}
                                                                type="button"
                                                                onClick={() => setExcuseStatus(st)}
                                                                className={cn(
                                                                    'h-8 rounded-md text-xs font-medium capitalize transition-colors',
                                                                    excuseStatus === st
                                                                        ? 'bg-[var(--accent)] text-white'
                                                                        : 'border border-[var(--border)] bg-[var(--bg)] text-[var(--text-2)]',
                                                                )}
                                                            >
                                                                {st}
                                                            </button>
                                                        ))}
                                                    </div>
                                                    <textarea
                                                        rows={2}
                                                        value={excuseNote}
                                                        onChange={(e) => setExcuseNote(e.target.value)}
                                                        placeholder="Tuliskan alasan izin atau keterangan sakit secara jelas (min. 5 karakter)..."
                                                        className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2.5 text-xs"
                                                    />
                                                    <div className="flex justify-end gap-2">
                                                        <button
                                                            type="button"
                                                            onClick={() => setExcuseSessionId(null)}
                                                            className="h-8 rounded-md border border-[var(--border)] px-3 text-xs"
                                                        >
                                                            Batal
                                                        </button>
                                                        <button
                                                            type="button"
                                                            disabled={excuseNote.trim().length < 5}
                                                            onClick={() => handleSubmitExcuse(s.id)}
                                                            className="h-8 rounded-md bg-[var(--accent)] px-3 text-xs font-medium text-white disabled:opacity-50"
                                                        >
                                                            Kirim Pengajuan
                                                        </button>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            </SectionCard>
                        )}

                        <SectionCard
                            title={`Riwayat & Sesi Presensi (${filteredSessions.length})`}
                            subtitle={classFilter !== 'all' ? 'Menampilkan riwayat untuk kelas terpilih' : 'Seluruh sesi perkuliahan periode berjalan'}
                            action={
                                <Select
                                    value={classFilter}
                                    onChange={(e) => setClassFilter(e.target.value)}
                                    className="h-8 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs"
                                >
                                    <option value="all">Semua Mata Kuliah</option>
                                    {uniqueClassesFromSessions.map(([id, label]) => (
                                        <option key={id} value={id}>
                                            {label}
                                        </option>
                                    ))}
                                </Select>
                            }
                        >
                            {/* Quick Status Filter Pills */}
                            <div className="mb-3 flex flex-wrap gap-1.5">
                                {(role === 'mahasiswa'
                                    ? [
                                          { id: 'all' as const, label: 'Semua' },
                                          { id: 'open' as const, label: 'Sedang Dibuka' },
                                          { id: 'hadir' as const, label: 'Hadir' },
                                          { id: 'excuse' as const, label: 'Izin / Sakit' },
                                          { id: 'alpa' as const, label: 'Alpa' },
                                      ]
                                    : [
                                          { id: 'all' as const, label: 'Semua Sesi' },
                                          { id: 'open' as const, label: 'Sedang Dibuka' },
                                      ]
                                ).map((tab) => (
                                    <button
                                        key={tab.id}
                                        type="button"
                                        onClick={() => setStatusFilter(tab.id)}
                                        className={cn(
                                            'h-7 rounded-md px-2.5 text-[11px] font-medium transition-colors',
                                            statusFilter === tab.id
                                                ? 'bg-[var(--accent)] text-white'
                                                : 'border border-[var(--border)] bg-[var(--bg)] text-[var(--text-2)] hover:text-[var(--text)]',
                                        )}
                                    >
                                        {tab.label}
                                    </button>
                                ))}
                            </div>

                            {filteredSessions.length === 0 ? (
                                <p className="py-4 text-center text-xs text-[var(--text-3)]">
                                    Tidak ada sesi presensi yang sesuai filter saat ini.
                                </p>
                            ) : (
                                <div className="space-y-3">
                                    {filteredSessions.map((s) => (
                                        <div key={s.id} className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4">
                                            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                                                <div className="min-w-0">
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <span className="font-mono text-xs font-semibold text-[var(--accent)]">
                                                            {s.class_code ?? s.course_class?.code}
                                                        </span>
                                                        <StatusBadge
                                                            status={s.is_open ? 'aktif' : 'nonaktif'}
                                                            labelOverride={s.is_open ? 'Presensi Dibuka' : 'Sesi Ditutup'}
                                                        />
                                                        {role !== 'mahasiswa' && s.counts && (
                                                            <span className="rounded bg-[var(--surface)] px-2 py-0.5 font-mono text-[10.5px] text-[var(--text-2)]">
                                                                H:{s.counts.hadir} · I:{s.counts.izin} · S:{s.counts.sakit} · A:{s.counts.alpa}
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="mt-1 text-sm font-semibold text-[var(--text)]">
                                                        {s.course_name ?? s.course_class?.course?.name} — Pertemuan{' '}
                                                        {s.session_number ?? s.session?.session_number}
                                                    </div>
                                                    <div className="mt-0.5 text-[11px] text-[var(--text-3)]">
                                                        {s.session_title ?? s.session?.title} · Dibuka {formatDateTimeId(s.opened_at)}
                                                        {role !== 'mahasiswa' && ` · Token: ${s.token_code}`}
                                                    </div>
                                                    {role === 'mahasiswa' && s.my_note && (
                                                        <div className="mt-1.5 rounded bg-[var(--surface)] px-2.5 py-1 text-[11px] text-[var(--text-2)]">
                                                            Keterangan: {s.my_note}
                                                        </div>
                                                    )}
                                                </div>

                                                {role === 'mahasiswa' ? (
                                                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                                                        {s.my_status ? (
                                                            <>
                                                                <StatusBadge status={s.my_status} />
                                                                <span className="font-mono text-[11px] text-[var(--text-3)]">
                                                                    {formatDateTimeId(s.checked_in_at)}
                                                                </span>
                                                            </>
                                                        ) : s.is_open ? (
                                                            <span className="font-mono text-[11px] font-medium text-[var(--accent)]">
                                                                Menunggu check-in di atas
                                                            </span>
                                                        ) : (
                                                            <span className="inline-flex items-center gap-1 text-xs text-[var(--danger)]">
                                                                <Lock className="h-3.5 w-3.5" /> Alpa (Ditutup)
                                                            </span>
                                                        )}
                                                        <Link
                                                            href={`/classes/${s.class_id}`}
                                                            className="inline-flex h-7 items-center gap-1 rounded border border-[var(--border)] bg-[var(--surface)] px-2 text-[11px] font-medium text-[var(--text-2)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                                                        >
                                                            Kelas
                                                            <ArrowRight className="h-3 w-3" />
                                                        </Link>
                                                    </div>
                                                ) : (
                                                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                                                        {s.is_open && (
                                                            <button
                                                                type="button"
                                                                onClick={async () => {
                                                                    await navigator.clipboard?.writeText(s.token_code);
                                                                    setCopiedTokenId(s.id);
                                                                    setTimeout(() => setCopiedTokenId(null), 2000);
                                                                }}
                                                                className="inline-flex h-8 items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 font-mono text-[11px] font-medium hover:border-[var(--accent)]"
                                                            >
                                                                <Copy className="h-3 w-3" />
                                                                {copiedTokenId === s.id ? 'Tersalin' : s.token_code}
                                                            </button>
                                                        )}
                                                        <button
                                                            type="button"
                                                            onClick={() => setExpandedId(expandedId === s.id ? null : s.id)}
                                                            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium hover:border-[var(--accent)]"
                                                        >
                                                            <Users className="h-3.5 w-3.5" />
                                                            Roster ({s.roster?.length ?? 0})
                                                        </button>
                                                        {s.is_open && (
                                                            <button
                                                                type="button"
                                                                onClick={() => router.post(`/attendance/${s.id}/close`)}
                                                                className="inline-flex h-8 items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium hover:border-[var(--danger)] hover:text-[var(--danger)]"
                                                            >
                                                                <CheckCircle2 className="h-3.5 w-3.5" />
                                                                Tutup
                                                            </button>
                                                        )}
                                                    </div>
                                                )}
                                            </div>

                                            {role !== 'mahasiswa' && expandedId === s.id && s.roster && (
                                                <div className="mt-4 border-t border-[var(--border)] pt-3">
                                                    <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                                                        <span className="text-[11px] font-medium text-[var(--text-2)]">
                                                            Daftar Hadir Mahasiswa ({s.roster.length})
                                                        </span>
                                                        <button
                                                            type="button"
                                                            onClick={() => markAllPresent(s)}
                                                            className="inline-flex h-7 items-center gap-1 rounded border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-2.5 text-[11px] font-medium text-[var(--accent)] hover:bg-[var(--accent)] hover:text-white"
                                                        >
                                                            <CheckCircle2 className="h-3 w-3" />
                                                            Tandai Semua Hadir
                                                        </button>
                                                    </div>

                                                    {/* Mobile Segmented Roster */}
                                                    <div className="space-y-2.5 md:hidden">
                                                        {s.roster.map((r: any) => {
                                                            const cur = getStudentStatus(s, r.student_id, r.status);
                                                            return (
                                                                <div key={r.student_id} className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3">
                                                                    <div className="flex items-center justify-between gap-2">
                                                                        <div className="min-w-0">
                                                                            <div className="truncate text-xs font-semibold text-[var(--text)]">{r.name}</div>
                                                                            <div className="font-mono text-[11px] text-[var(--text-3)]">{r.identifier}</div>
                                                                        </div>
                                                                        <StatusBadge status={cur} />
                                                                    </div>
                                                                    {r.note && (
                                                                        <p className="mt-1.5 rounded bg-[var(--bg)] px-2 py-1 text-[11px] text-[var(--text-2)]">
                                                                            Catatan: {r.note}
                                                                        </p>
                                                                    )}
                                                                    <div className="mt-2.5 grid grid-cols-4 gap-1.5">
                                                                        {(
                                                                            [
                                                                                ['hadir', 'Hadir'],
                                                                                ['izin', 'Izin'],
                                                                                ['sakit', 'Sakit'],
                                                                                ['alpa', 'Alpa'],
                                                                            ] as const
                                                                        ).map(([val, lbl]) => (
                                                                            <button
                                                                                key={val}
                                                                                type="button"
                                                                                onClick={() => setStudentStatus(s.id, r.student_id, val)}
                                                                                className={`h-8 rounded-md text-[11px] font-medium transition-colors ${
                                                                                    cur === val
                                                                                        ? 'bg-[var(--accent)] text-white'
                                                                                        : 'border border-[var(--border)] bg-[var(--bg)] text-[var(--text-2)]'
                                                                                }`}
                                                                            >
                                                                                {lbl}
                                                                            </button>
                                                                        ))}
                                                                    </div>
                                                                </div>
                                                            );
                                                        })}
                                                    </div>

                                                    {/* Desktop Roster Table */}
                                                    <div className="hidden overflow-x-auto md:block">
                                                        <table className="w-full text-left text-xs">
                                                            <thead>
                                                                <tr className="border-b border-[var(--border)] text-[11px] text-[var(--text-3)]">
                                                                    <th className="py-2 pr-3">NIM</th>
                                                                    <th className="py-2 pr-3">Nama Mahasiswa</th>
                                                                    <th className="py-2 pr-3">Keterangan</th>
                                                                    <th className="py-2 text-right">Status</th>
                                                                </tr>
                                                            </thead>
                                                            <tbody className="divide-y divide-[var(--border)]">
                                                                {s.roster.map((r: any) => (
                                                                    <tr key={r.student_id}>
                                                                        <td className="py-2 pr-3 font-mono text-[11px]">{r.identifier}</td>
                                                                        <td className="py-2 pr-3 font-medium text-[var(--text)]">{r.name}</td>
                                                                        <td className="py-2 pr-3 text-[11px] text-[var(--text-3)]">
                                                                            {r.note ?? '-'}
                                                                        </td>
                                                                        <td className="py-2 text-right">
                                                                            <Select
                                                                                value={getStudentStatus(s, r.student_id, r.status)}
                                                                                onChange={(e) =>
                                                                                    setStudentStatus(s.id, r.student_id, e.target.value)
                                                                                }
                                                                                className="h-8 rounded border border-[var(--border)] bg-[var(--surface)] px-2 text-xs"
                                                                            >
                                                                                <option value="hadir">Hadir</option>
                                                                                <option value="izin">Izin</option>
                                                                                <option value="sakit">Sakit</option>
                                                                                <option value="alpa">Alpa</option>
                                                                            </Select>
                                                                        </td>
                                                                    </tr>
                                                                ))}
                                                            </tbody>
                                                        </table>
                                                    </div>
                                                    <div className="mt-3 flex justify-end">
                                                        <button
                                                            type="button"
                                                            onClick={() => handleSaveRoster(s)}
                                                            className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-md bg-[var(--accent)] px-3.5 text-xs font-medium text-white sm:w-auto"
                                                        >
                                                            <Save className="h-3.5 w-3.5" />
                                                            Simpan Daftar Hadir
                                                        </button>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            )}
                        </SectionCard>
                    </div>

                    {/* RIGHT STICKY COLUMN (5): Student Eligibility Cards OR Lecturer Session Opener + Class Summary */}
                    <div className="space-y-5 lg:sticky lg:top-20 lg:col-span-5 lg:self-start">
                        {role === 'mahasiswa' ? (
                            <SectionCard
                                title="Rekap Kehadiran & Syarat UAS"
                                subtitle="Klik mata kuliah untuk menyaring riwayat sesi di sebelah kiri"
                            >
                                {attendanceSummary.length === 0 ? (
                                    <p className="text-xs text-[var(--text-3)]">Belum ada mata kuliah terdaftar.</p>
                                ) : (
                                    <div className="space-y-2.5">
                                        {attendanceSummary.map((row) => {
                                            const isSelected = classFilter === String(row.class_id);
                                            return (
                                                <button
                                                    key={row.class_id}
                                                    type="button"
                                                    onClick={() => setClassFilter(isSelected ? 'all' : String(row.class_id))}
                                                    className={cn(
                                                        'interactive-card block w-full rounded-xl border p-3.5 text-left',
                                                        isSelected
                                                            ? 'border-[var(--accent)] bg-[var(--accent-soft)]/35'
                                                            : 'border-[var(--border)] bg-[var(--bg)]',
                                                    )}
                                                >
                                                    <div className="flex items-center justify-between gap-2">
                                                        <span className="font-mono text-xs font-semibold text-[var(--accent)]">
                                                            {row.class_code}
                                                        </span>
                                                        <StatusBadge
                                                            status={row.eligible_uas ? 'aktif' : 'pantau'}
                                                            labelOverride={row.eligible_uas ? 'Layak UAS' : 'Waspada <75%'}
                                                        />
                                                    </div>
                                                    <div className="mt-1 truncate text-xs font-semibold text-[var(--text)]">
                                                        {row.course_name}
                                                    </div>
                                                    <div className="mt-2 flex items-center justify-between text-[11px]">
                                                        <span className="text-[var(--text-3)]">{row.total_sessions} Sesi Terlaksana</span>
                                                        <span className="font-mono font-bold text-[var(--text)] tabular-nums">
                                                            {row.percentage}%
                                                        </span>
                                                    </div>
                                                    <div className="relative mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[var(--surface-3)]">
                                                        <div
                                                            className={cn(
                                                                'h-full rounded-full transition-all',
                                                                row.eligible_uas ? 'bg-[var(--success)]' : 'bg-[var(--warning)]',
                                                            )}
                                                            style={{ width: `${Math.min(100, row.percentage)}%` }}
                                                        />
                                                        <div
                                                            className="absolute top-0 bottom-0 w-0.5 bg-[var(--text)]/40"
                                                            style={{ left: '75%' }}
                                                            title="Ambang batas minimum 75%"
                                                        />
                                                    </div>
                                                    <div className="mt-2 flex items-center justify-between font-mono text-[10px] text-[var(--text-3)]">
                                                        <span>Hadir: {row.hadir}</span>
                                                        <span>Izin: {row.izin}</span>
                                                        <span>Sakit: {row.sakit}</span>
                                                        <span>Alpa: {row.alpa}</span>
                                                    </div>
                                                </button>
                                            );
                                        })}

                                        <div className="flex items-start gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/60 p-3 text-[11px] leading-relaxed text-[var(--text-2)]">
                                            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                                            <span>
                                                Status <strong>Hadir</strong>, <strong>Izin</strong>, dan <strong>Sakit</strong> terverifikasi dihitung ke persentase syarat kelayakan mengikuti UAS (minimal <strong>75%</strong>).
                                            </span>
                                        </div>
                                    </div>
                                )}
                            </SectionCard>
                        ) : (
                            <>
                                {classes.length > 0 && (
                                    <SectionCard
                                        title="Buka Sesi Presensi Baru"
                                        subtitle="Buat token kehadiran baru untuk mahasiswa di kelas"
                                    >
                                        <form onSubmit={handleOpen} className="space-y-3">
                                            <div>
                                                <label className="block text-xs font-medium text-[var(--text)]">Kelas</label>
                                                <Select
                                                    value={openForm.data.class_id}
                                                    onChange={(e) => {
                                                        const nextCls = classes.find((c) => Number(c.id) === Number(e.target.value));
                                                        openForm.setData({
                                                            ...openForm.data,
                                                            class_id: e.target.value,
                                                            course_session_id: nextCls?.sessions?.[0]?.id ?? '',
                                                        });
                                                    }}
                                                    className="mt-1 h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs"
                                                >
                                                    {classes.map((c) => (
                                                        <option key={c.id} value={c.id}>
                                                            {c.code} — {c.course.name}
                                                        </option>
                                                    ))}
                                                </Select>
                                            </div>

                                            <div>
                                                <label className="block text-xs font-medium text-[var(--text)]">Pertemuan</label>
                                                <Select
                                                    value={openForm.data.course_session_id}
                                                    onChange={(e) => openForm.setData('course_session_id', e.target.value)}
                                                    className="mt-1 h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs"
                                                >
                                                    {(selectedClass?.sessions ?? []).map((s: any) => (
                                                        <option key={s.id} value={s.id}>
                                                            Pertemuan {s.session_number}: {s.title}
                                                        </option>
                                                    ))}
                                                </Select>
                                            </div>

                                            <div className="grid grid-cols-2 gap-2.5">
                                                <div>
                                                    <label className="block text-xs font-medium text-[var(--text)]">Kode Token (Opsional)</label>
                                                    <input
                                                        type="text"
                                                        placeholder="Mis: WEB-06"
                                                        value={openForm.data.token_code}
                                                        onChange={(e) => openForm.setData('token_code', e.target.value)}
                                                        className="mt-1 h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs uppercase"
                                                    />
                                                </div>
                                                <div>
                                                    <label className="block text-xs font-medium text-[var(--text)]">Durasi Aktif</label>
                                                    <Select
                                                        value={openForm.data.duration_minutes}
                                                        onChange={(e) => openForm.setData('duration_minutes', Number(e.target.value))}
                                                        className="mt-1 h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs"
                                                    >
                                                        <option value={30}>30 Menit</option>
                                                        <option value={60}>1 Jam</option>
                                                        <option value={120}>2 Jam</option>
                                                        <option value={240}>4 Jam</option>
                                                    </Select>
                                                </div>
                                            </div>

                                            <button
                                                type="submit"
                                                className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                                            >
                                                <Plus className="h-3.5 w-3.5" />
                                                Buka Sesi Presensi
                                            </button>
                                        </form>
                                    </SectionCard>
                                )}

                                {classSummary.length > 0 && (
                                    <SectionCard title="Ringkasan Kehadiran Lintas Kelas" subtitle="Ekspor daftar hadir XLSX/CSV per kelas">
                                        <div className="space-y-2.5">
                                            {classSummary.map((cs) => (
                                                <div key={cs.class_id} className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 text-xs">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <span className="font-mono font-semibold text-[var(--accent)]">{cs.class_code}</span>
                                                        <span className="font-mono font-bold text-[var(--text)] tabular-nums">
                                                            {cs.avg_attendance}% Rata-rata
                                                        </span>
                                                    </div>
                                                    <div className="mt-0.5 truncate font-medium text-[var(--text)]">{cs.course_name}</div>
                                                    <div className="mt-2 flex items-center justify-between gap-2">
                                                        <span className="text-[11px] text-[var(--text-3)]">
                                                            {cs.students_count} Mhs · {cs.sessions_count} Sesi
                                                        </span>
                                                        <div className="flex gap-1.5">
                                                            <a
                                                                href={`/classes/${cs.class_id}/attendance/export?format=xlsx`}
                                                                className="rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[10.5px] font-medium hover:border-[var(--accent)]"
                                                            >
                                                                XLSX
                                                            </a>
                                                            <a
                                                                href={`/classes/${cs.class_id}/attendance/export?format=csv`}
                                                                className="rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[10.5px] font-medium hover:border-[var(--accent)]"
                                                            >
                                                                CSV
                                                            </a>
                                                        </div>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </SectionCard>
                                )}
                            </>
                        )}
                    </div>
                </div>
            </div>
        </AppShell>
    );
}
