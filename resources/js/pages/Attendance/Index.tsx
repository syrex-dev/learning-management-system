import React, { useDeferredValue, useMemo, useState } from 'react';
import { Head, Link, router, useForm, usePage } from '@inertiajs/react';
import {
    AlertCircle,
    ArrowRight,
    CalendarCheck,
    CheckCircle2,
    ChevronDown,
    Copy,
    FileText,
    ListChecks,
    Lock,
    Plus,
    Save,
    Search,
    Users,
    X,
} from 'lucide-react';
import AppShell from '@/layouts/AppShell';
import {
    ConfirmDialog,
    PageHeader,
    Pagination,
    Select,
    StatusBadge,
    cn,
    formatDateTimeId,
    useClientPagination,
} from '@/components/ui';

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
    min_attendance_percent?: number;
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
        min_attendance_percent?: number;
        total_sessions?: number;
        open_sessions?: number;
        avg_attendance?: number;
    };
    classes: any[];
    canManageAttendance?: boolean;
    canExportAttendance?: boolean;
    canCheckIn?: boolean;
}

const ROSTER_OPTIONS = [
    { value: 'hadir', short: 'H', label: 'Hadir', activeClass: 'bg-[var(--success)] text-white' },
    { value: 'izin', short: 'I', label: 'Izin', activeClass: 'bg-[var(--info)] text-white' },
    { value: 'sakit', short: 'S', label: 'Sakit', activeClass: 'bg-[var(--warning)] text-white' },
    { value: 'alpa', short: 'A', label: 'Alpa', activeClass: 'bg-[var(--danger)] text-white' },
] as const;

export default function AttendanceIndex({
    sessions,
    attendanceSummary,
    classSummary = [],
    attendanceStats,
    classes,
    canManageAttendance = false,
    canExportAttendance = false,
    canCheckIn = false,
}: Props) {
    const isStudentView = attendanceSummary !== undefined;
    const pageErrors = (usePage().props.errors ?? {}) as Record<string, string>;
    const [tokens, setTokens] = useState<Record<number, string>>({});
    const [expandedId, setExpandedId] = useState<number | null>(sessions[0]?.id ?? null);
    const [rosterDraft, setRosterDraft] = useState<Record<number, Record<number, string>>>({});
    const [classFilter, setClassFilter] = useState<string>('all');
    const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'hadir' | 'excuse' | 'alpa'>('all');
    const [excuseSessionId, setExcuseSessionId] = useState<number | null>(null);
    const [excuseStatus, setExcuseStatus] = useState<'izin' | 'sakit'>('izin');
    const [excuseNote, setExcuseNote] = useState('');
    const [copiedTokenId, setCopiedTokenId] = useState<number | null>(null);
    const [closeTarget, setCloseTarget] = useState<any | null>(null);
    const [showOpener, setShowOpener] = useState<boolean>(sessions.length === 0);
    const [sessionSearch, setSessionSearch] = useState('');
    const deferredSessionSearch = useDeferredValue(sessionSearch);

    const openForm = useForm({
        class_id: classes[0]?.id ?? '',
        course_session_id: classes[0]?.sessions?.[0]?.id ?? '',
        token_code: '',
        duration_minutes: 120,
    });

    const selectedOpenerClass = classes.find((c) => Number(c.id) === Number(openForm.data.class_id));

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
                onSuccess: () => {
                    openForm.setData('token_code', '');
                    setShowOpener(false);
                },
            },
        );
    };

    const getStudentStatus = (session: any, studentId: number, fallback: string) =>
        rosterDraft[session.id]?.[studentId] ?? fallback;

    const hasUnsavedRoster = (session: any) => {
        const draft = rosterDraft[session.id];
        if (!draft) return false;
        return (session.roster ?? []).some((r: any) => draft[r.student_id] !== undefined && draft[r.student_id] !== r.status);
    };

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

    const applyLmsRecommendations = (session: any) => {
        const suggested = new Set<number>((session.suggested_present_ids ?? []).map(Number));
        if (suggested.size === 0) return;
        const nextMap: Record<number, string> = { ...(rosterDraft[session.id] ?? {}) };
        (session.roster ?? []).forEach((r: any) => {
            if (suggested.has(Number(r.student_id)) && r.status !== 'izin' && r.status !== 'sakit') {
                nextMap[r.student_id] = 'hadir';
            }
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
        router.post(`/attendance/${session.id}/records`, { records }, {
            preserveScroll: true,
            onSuccess: () => {
                setRosterDraft((prev) => {
                    const copy = { ...prev };
                    delete copy[session.id];
                    return copy;
                });
            },
        });
    };

    const handleSubmitExcuse = (sessionId: number) => {
        if (excuseNote.trim().length < 5) return;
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

    const activeClassLabel = useMemo(() => {
        if (classFilter === 'all') return null;
        if (isStudentView) {
            const match = (attendanceSummary ?? []).find((r) => String(r.class_id) === classFilter);
            return match ? `${match.class_code}` : null;
        }
        const match = classSummary.find((r) => String(r.class_id) === classFilter);
        return match ? `${match.class_code}` : null;
    }, [classFilter, isStudentView, attendanceSummary, classSummary]);

    const filteredSessions = useMemo(() => {
        const q = deferredSessionSearch.trim().toLowerCase();
        const rows = sessions.filter((s) => {
            const cId = String(s.class_id ?? s.course_class?.id ?? '');
            if (classFilter !== 'all' && cId !== classFilter) return false;

            if (statusFilter === 'open') {
                if (!s.is_open) return false;
            } else if (isStudentView) {
                if (statusFilter === 'hadir' && s.my_status !== 'hadir') return false;
                if (statusFilter === 'excuse' && s.my_status !== 'izin' && s.my_status !== 'sakit') return false;
                if (statusFilter === 'alpa' && !((!s.my_status && !s.is_open) || s.my_status === 'alpa')) return false;
            }

            if (!q) return true;
            const hay = `${s.class_code ?? s.course_class?.code ?? ''} ${s.course_name ?? s.course_class?.course?.name ?? ''} ${s.session_title ?? s.session?.title ?? ''}`.toLowerCase();
            return hay.includes(q);
        });

        // Pin actionable open sessions first so nothing ever needs to be duplicated above the list
        return [...rows].sort((a, b) => {
            const aPending = a.is_open && (isStudentView ? !a.my_status : true) ? 1 : 0;
            const bPending = b.is_open && (isStudentView ? !b.my_status : true) ? 1 : 0;
            return bPending - aPending;
        });
    }, [sessions, classFilter, statusFilter, isStudentView, deferredSessionSearch]);

    const {
        page: sessionPage,
        setPage: setSessionPage,
        pageSize: sessionPageSize,
        setPageSize: setSessionPageSize,
        totalItems: sessionTotalItems,
        totalPages: sessionTotalPages,
        pagedItems: pagedSessions,
    } = useClientPagination(filteredSessions, 10);

    const minThreshold = attendanceStats?.min_attendance_percent ?? 75;

    return (
        <AppShell>
            <Head title="Presensi Kelas" />

            <div className="w-full min-w-0 space-y-5 py-1 sm:py-2">
                <PageHeader
                    breadcrumbs={[
                        { label: 'Beranda', href: '/dashboard' },
                        { label: 'Presensi Kelas' },
                    ]}
                    title="Presensi Mandiri & Daftar Hadir"
                    description={
                        isStudentView
                            ? 'Lakukan check-in dengan token dosen, ajukan izin/sakit, dan pantau syarat kelayakan kehadiran UAS.'
                            : 'Buka token sesi kehadiran, terapkan rekomendasi aktivitas LMS, dan kelola daftar hadir mahasiswa.'
                    }
                    actions={
                        !isStudentView && canManageAttendance && classes.length > 0 ? (
                            <button
                                type="button"
                                onClick={() => setShowOpener(!showOpener)}
                                className={cn(
                                    'inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-colors',
                                    showOpener
                                        ? 'border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text)]'
                                        : 'bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)]',
                                )}
                            >
                                {showOpener ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                                {showOpener ? 'Tutup Form Sesi' : 'Buka Sesi Presensi'}
                            </button>
                        ) : null
                    }
                />

                {/* Cohesive 4-Metric Attendance Bar */}
                {attendanceStats && (
                    <section className="card-surface overflow-hidden rounded-xl border">
                        {isStudentView ? (
                            <div className="grid grid-cols-2 divide-x divide-y divide-[var(--border)] lg:grid-cols-4 lg:divide-y-0">
                                <div className="p-4 sm:px-5">
                                    <div className="text-[11px] font-medium text-[var(--text-3)]">Rata-rata Kehadiran</div>
                                    <div className="mt-1 font-mono text-2xl font-bold text-[var(--text)] tabular-nums">
                                        {attendanceStats.sessions_total ? `${attendanceStats.avg_percentage ?? 100}%` : '-'}
                                    </div>
                                    <div className="mt-0.5 text-[11px] text-[var(--text-2)]">
                                        {attendanceStats.sessions_total
                                            ? `Minimum UAS ${minThreshold}%`
                                            : 'Belum ada sesi berjalan'}
                                    </div>
                                </div>
                                <div className="p-4 sm:px-5">
                                    <div className="text-[11px] font-medium text-[var(--text-3)]">Kelayakan Syarat UAS</div>
                                    <div className="mt-1 font-mono text-2xl font-bold text-[var(--text)] tabular-nums">
                                        {attendanceStats.eligible_classes ?? 0}/{attendanceStats.total_classes ?? 0}
                                    </div>
                                    <div className="mt-0.5 text-[11px] text-[var(--text-2)]">Kelas memenuhi syarat</div>
                                </div>
                                <div className="p-4 sm:px-5">
                                    <div className="text-[11px] font-medium text-[var(--text-3)]">Kehadiran Tercatat</div>
                                    <div className="mt-1 font-mono text-2xl font-bold text-[var(--text)] tabular-nums">
                                        {attendanceStats.hadir_total ?? 0}
                                        <span className="ml-1 text-sm font-normal text-[var(--text-3)]">
                                            / {attendanceStats.sessions_total ?? 0} sesi
                                        </span>
                                    </div>
                                    <div className="mt-0.5 text-[11px] text-[var(--text-2)]">Total pertemuan terlaksana</div>
                                </div>
                                <div className="p-4 sm:px-5">
                                    <div className="text-[11px] font-medium text-[var(--text-3)]">Sesi Butuh Check-In</div>
                                    <div
                                        className={cn(
                                            'mt-1 font-mono text-2xl font-bold tabular-nums',
                                            (attendanceStats.open_pending ?? 0) > 0
                                                ? 'text-[var(--accent-fg)]'
                                                : 'text-[var(--text)]',
                                        )}
                                    >
                                        {attendanceStats.open_pending ?? 0}
                                    </div>
                                    <div className="mt-0.5 text-[11px] text-[var(--text-2)]">
                                        {(attendanceStats.open_pending ?? 0) > 0
                                            ? 'Isi token pada daftar sesi di bawah'
                                            : 'Tidak ada sesi aktif tertunda'}
                                    </div>
                                </div>
                            </div>
                        ) : (
                            <div className="grid grid-cols-2 divide-x divide-y divide-[var(--border)] lg:grid-cols-4 lg:divide-y-0">
                                <div className="p-4 sm:px-5">
                                    <div className="text-[11px] font-medium text-[var(--text-3)]">Rata-rata Kehadiran Kelas</div>
                                    <div className="mt-1 font-mono text-2xl font-bold text-[var(--text)] tabular-nums">
                                        {attendanceStats.avg_attendance ?? 100}%
                                    </div>
                                    <div className="mt-0.5 text-[11px] text-[var(--text-2)]">Seluruh kelas aktif</div>
                                </div>
                                <div className="p-4 sm:px-5">
                                    <div className="text-[11px] font-medium text-[var(--text-3)]">Sesi Sedang Dibuka</div>
                                    <div className="mt-1 font-mono text-2xl font-bold text-[var(--accent-fg)] tabular-nums">
                                        {attendanceStats.open_sessions ?? 0}
                                    </div>
                                    <div className="mt-0.5 text-[11px] text-[var(--text-2)]">Token presensi aktif</div>
                                </div>
                                <div className="p-4 sm:px-5">
                                    <div className="text-[11px] font-medium text-[var(--text-3)]">Total Sesi Presensi</div>
                                    <div className="mt-1 font-mono text-2xl font-bold text-[var(--text)] tabular-nums">
                                        {attendanceStats.total_sessions ?? 0}
                                    </div>
                                    <div className="mt-0.5 text-[11px] text-[var(--text-2)]">Tercatat pada sistem</div>
                                </div>
                                <div className="p-4 sm:px-5">
                                    <div className="text-[11px] font-medium text-[var(--text-3)]">Kelas Terpantau</div>
                                    <div className="mt-1 font-mono text-2xl font-bold text-[var(--text)] tabular-nums">
                                        {attendanceStats.total_classes ?? 0}
                                    </div>
                                    <div className="mt-0.5 text-[11px] text-[var(--text-2)]">Periode akademik aktif</div>
                                </div>
                            </div>
                        )}
                    </section>
                )}

                {/* Collapsible Opener Panel for Lecturers */}
                {!isStudentView && canManageAttendance && showOpener && classes.length > 0 && (
                    <section className="card-surface overflow-hidden rounded-xl border border-[color-mix(in_srgb,var(--accent)_40%,var(--border))]">
                        <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface-2)]/60 px-5 py-3">
                            <div>
                                <h2 className="text-sm font-semibold text-[var(--text)]">Buka Sesi Presensi Baru</h2>
                                <p className="text-[11px] text-[var(--text-3)]">
                                    Pilih kelas dan pertemuan untuk menerbitkan token kehadiran sementara
                                </p>
                            </div>
                        </div>
                        <form onSubmit={handleOpen} className="grid gap-3 p-5 sm:grid-cols-12 sm:items-end">
                            <div className="sm:col-span-4">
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
                                    className="mt-1 h-9 w-full"
                                >
                                    {classes.map((c) => (
                                        <option key={c.id} value={c.id}>
                                            {c.code} - {c.course.name}
                                        </option>
                                    ))}
                                </Select>
                            </div>

                            <div className="sm:col-span-4">
                                <label className="block text-xs font-medium text-[var(--text)]">Pertemuan</label>
                                <Select
                                    value={openForm.data.course_session_id}
                                    onChange={(e) => openForm.setData('course_session_id', e.target.value)}
                                    className="mt-1 h-9 w-full"
                                >
                                    {(selectedOpenerClass?.sessions ?? []).map((s: any) => (
                                        <option key={s.id} value={s.id}>
                                            Pertemuan {s.session_number}: {s.title}
                                        </option>
                                    ))}
                                </Select>
                            </div>

                            <div className="sm:col-span-2">
                                <label className="block text-xs font-medium text-[var(--text)]">Token (Opsional)</label>
                                <input
                                    type="text"
                                    placeholder="Otomatis / WEB06"
                                    value={openForm.data.token_code}
                                    onChange={(e) => openForm.setData('token_code', e.target.value)}
                                    className="mt-1 h-9 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface-solid)] px-3 font-mono text-xs uppercase"
                                />
                            </div>

                            <div className="sm:col-span-2">
                                <label className="block text-xs font-medium text-[var(--text)]">Durasi</label>
                                <Select
                                    value={openForm.data.duration_minutes}
                                    onChange={(e) => openForm.setData('duration_minutes', Number(e.target.value))}
                                    className="mt-1 h-9 w-full"
                                >
                                    <option value={30}>30 Menit</option>
                                    <option value={60}>1 Jam</option>
                                    <option value={120}>2 Jam</option>
                                    <option value={240}>4 Jam</option>
                                </Select>
                            </div>

                            <div className="flex justify-end gap-2 sm:col-span-12">
                                <button
                                    type="button"
                                    onClick={() => setShowOpener(false)}
                                    className="h-9 rounded-lg border border-[var(--border)] px-3.5 text-xs font-medium text-[var(--text-2)]"
                                >
                                    Batal
                                </button>
                                <button
                                    type="submit"
                                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
                                >
                                    <Plus className="h-3.5 w-3.5" />
                                    Terbitkan Token Presensi
                                </button>
                            </div>
                        </form>
                    </section>
                )}

                {/* Unified 8 / 4 Asymmetric Workspace */}
                <div className="grid grid-cols-1 gap-5 lg:min-h-[420px] lg:grid-cols-12 lg:items-stretch [&>*]:min-w-0">
                    {/* LEFT (8): Single Unified Session Timeline (Check-in inline for pending + History + Roster) */}
                    <div className="lg:col-span-8">
                        <section className="card-surface flex h-full flex-col overflow-hidden rounded-xl border">
                            <div className="shrink-0 space-y-3 border-b border-[var(--border)] px-5 py-4">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div>
                                        <h2 className="text-sm font-semibold text-[var(--text)]">
                                            Sesi &amp; Riwayat Presensi ({filteredSessions.length})
                                        </h2>
                                        <p className="text-[11px] text-[var(--text-3)]">
                                            {isStudentView
                                                ? 'Sesi yang sedang dibuka muncul paling atas untuk check-in token atau izin/sakit'
                                                : 'Klik Roster untuk menandai kehadiran per mahasiswa atau menyalin token aktif'}
                                        </p>
                                    </div>
                                    {activeClassLabel && (
                                        <button
                                            type="button"
                                            onClick={() => setClassFilter('all')}
                                            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-2.5 py-1 font-mono text-[11px] font-medium text-[var(--accent-fg)]"
                                        >
                                            <span>Filter: {activeClassLabel}</span>
                                            <X className="h-3 w-3" />
                                        </button>
                                    )}
                                </div>

                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex flex-wrap gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/70 p-0.5 text-[11px]">
                                        {(isStudentView
                                            ? [
                                                  { id: 'all' as const, label: 'Semua' },
                                                  { id: 'open' as const, label: 'Dibuka' },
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
                                                onClick={() => {
                                                    setStatusFilter(tab.id);
                                                    setSessionPage(1);
                                                }}
                                                className={cn(
                                                    'rounded-md px-2.5 py-1 font-medium transition-colors',
                                                    statusFilter === tab.id
                                                        ? 'bg-[var(--surface-solid)] text-[var(--accent-fg)] shadow-2xs'
                                                        : 'text-[var(--text-2)] hover:text-[var(--text)]',
                                                )}
                                            >
                                                {tab.label}
                                            </button>
                                        ))}
                                    </div>

                                    <div className="relative">
                                        <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-[var(--text-3)]" />
                                        <input
                                            type="search"
                                            value={sessionSearch}
                                            onChange={(e) => {
                                                setSessionSearch(e.target.value);
                                                setSessionPage(1);
                                            }}
                                            onKeyDown={(e) => {
                                                if (e.key === 'Enter') e.preventDefault();
                                            }}
                                            placeholder="Cari topik atau kelas..."
                                            className="h-8 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] pr-2.5 pl-8 text-xs sm:w-52"
                                        />
                                    </div>
                                </div>
                            </div>

                            {filteredSessions.length === 0 ? (
                                <div className="px-5 py-12 text-center text-xs text-[var(--text-3)]">
                                    Tidak ada sesi presensi yang cocok dengan filter atau pencarian saat ini.
                                </div>
                            ) : (
                                <>
                                    <div className="divide-y divide-[var(--border)]">
                                        {pagedSessions.map((s) => {
                                            const isPendingCheckIn = isStudentView && canCheckIn && s.is_open && !s.my_status;
                                            const dirtyRoster = !isStudentView && hasUnsavedRoster(s);

                                            return (
                                                <div
                                                    key={s.id}
                                                    className={cn(
                                                        'px-5 py-4 transition-colors',
                                                        isPendingCheckIn
                                                            ? 'border-l-[3px] border-l-[var(--accent)] bg-[#f4f8ff] dark:bg-[#172133]'
                                                            : 'hover:bg-[var(--surface-2)]/30',
                                                    )}
                                                >
                                                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                                                        <div className="min-w-0">
                                                            <div className="flex flex-wrap items-center gap-2">
                                                                <span className="font-mono text-xs font-semibold text-[var(--accent-fg)]">
                                                                    {s.class_code ?? s.course_class?.code}
                                                                </span>
                                                                <span className="text-[11px] font-medium text-[var(--text-3)]">
                                                                    Pertemuan {s.session_number ?? s.session?.session_number}
                                                                </span>
                                                                <StatusBadge
                                                                    status={s.is_open ? 'aktif' : 'nonaktif'}
                                                                    labelOverride={s.is_open ? 'Dibuka' : 'Ditutup'}
                                                                />
                                                                {!isStudentView && s.counts && (
                                                                    <span className="rounded bg-[var(--surface-2)] px-2 py-0.5 font-mono text-[10.5px] text-[var(--text-2)] tabular-nums">
                                                                        H:{s.counts.hadir} · I:{s.counts.izin} · S:{s.counts.sakit} · A:{s.counts.alpa}
                                                                    </span>
                                                                )}
                                                            </div>
                                                            <div className="mt-1 text-sm font-semibold text-[var(--text)]">
                                                                {s.course_name ?? s.course_class?.course?.name}
                                                            </div>
                                                            <div className="mt-0.5 text-xs text-[var(--text-2)]">
                                                                {s.session_title ?? s.session?.title}
                                                                {isStudentView && s.dosen_name ? ` · ${s.dosen_name}` : ''}
                                                            </div>
                                                            <div className="mt-1 font-mono text-[10.5px] text-[var(--text-3)]">
                                                                Dibuka {formatDateTimeId(s.opened_at)}
                                                                {s.is_open && s.closes_at ? ` · Tutup ${formatDateTimeId(s.closes_at)}` : ''}
                                                                {!isStudentView && ` · Token: ${s.token_code}`}
                                                            </div>
                                                            {isStudentView && s.my_note && (
                                                                <p className="mt-1.5 border-l-2 border-[var(--border-strong)] pl-2.5 text-[11px] text-[var(--text-2)]">
                                                                    Keterangan: {s.my_note}
                                                                </p>
                                                            )}
                                                        </div>

                                                        {isStudentView ? (
                                                            <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-col sm:items-end">
                                                                <div className="flex items-center gap-2">
                                                                    {s.my_status ? (
                                                                        <StatusBadge status={s.my_status} />
                                                                    ) : s.is_open ? (
                                                                        <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-[var(--accent-fg)]">
                                                                            Butuh Check-In
                                                                        </span>
                                                                    ) : (
                                                                        <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--danger)]">
                                                                            <Lock className="h-3.5 w-3.5" /> Alpa
                                                                        </span>
                                                                    )}
                                                                    <Link
                                                                        href={`/classes/${s.class_id}`}
                                                                        className="inline-flex h-7 items-center gap-1 rounded border border-[var(--border)] bg-[var(--surface-solid)] px-2.5 text-[11px] font-medium text-[var(--text-2)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                                                    >
                                                                        Kelas
                                                                        <ArrowRight className="h-3 w-3" />
                                                                    </Link>
                                                                </div>
                                                                {s.my_status && s.checked_in_at && (
                                                                    <span className="font-mono text-[10.5px] text-[var(--text-3)]">
                                                                        {formatDateTimeId(s.checked_in_at)}
                                                                    </span>
                                                                )}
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
                                                                        className="inline-flex h-8 items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface-solid)] px-2.5 font-mono text-[11px] font-medium text-[var(--text)] hover:border-[var(--accent)]"
                                                                    >
                                                                        <Copy className="h-3 w-3" />
                                                                        {copiedTokenId === s.id ? 'Tersalin' : s.token_code}
                                                                    </button>
                                                                )}
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setExpandedId(expandedId === s.id ? null : s.id)}
                                                                    className={cn(
                                                                        'inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors',
                                                                        expandedId === s.id
                                                                            ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-fg)]'
                                                                            : 'border-[var(--border)] bg-[var(--surface-solid)] text-[var(--text)] hover:border-[var(--accent)]',
                                                                    )}
                                                                >
                                                                    <Users className="h-3.5 w-3.5" />
                                                                    Roster ({s.roster?.length ?? 0})
                                                                    <ChevronDown
                                                                        className={cn(
                                                                            'h-3.5 w-3.5 transition-transform',
                                                                            expandedId === s.id && 'rotate-180',
                                                                        )}
                                                                    />
                                                                </button>
                                                                {canManageAttendance && s.is_open && (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => setCloseTarget(s)}
                                                                        className="inline-flex h-8 items-center rounded-md border border-[var(--border)] bg-[var(--surface-solid)] px-2.5 text-xs font-medium text-[var(--text-2)] hover:border-[var(--danger)] hover:text-[var(--danger)]"
                                                                    >
                                                                        Tutup Sesi
                                                                    </button>
                                                                )}
                                                            </div>
                                                        )}
                                                    </div>

                                                    {/* Inline Student Check-In & Excuse (no duplicated card elsewhere) */}
                                                    {isPendingCheckIn && (
                                                        <div className="mt-3.5 border-t border-[var(--border)] pt-3">
                                                            <div className="flex flex-wrap items-center gap-2">
                                                                <input
                                                                    type="text"
                                                                    value={tokens[s.id] ?? ''}
                                                                    onChange={(e) =>
                                                                        setTokens({ ...tokens, [s.id]: e.target.value.toUpperCase() })
                                                                    }
                                                                    placeholder="Masukkan kode token dosen..."
                                                                    className="h-9 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface-solid)] px-3 font-mono text-xs uppercase focus:border-[var(--accent)] sm:w-52"
                                                                />
                                                                <button
                                                                    type="button"
                                                                    disabled={!(tokens[s.id] ?? '').trim()}
                                                                    onClick={() =>
                                                                        router.post(`/attendance/${s.id}/checkin`, {
                                                                            token_code: (tokens[s.id] ?? '').trim(),
                                                                        })
                                                                    }
                                                                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
                                                                >
                                                                    <CalendarCheck className="h-3.5 w-3.5" />
                                                                    Catat Hadir
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setExcuseSessionId(excuseSessionId === s.id ? null : s.id)}
                                                                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-solid)] px-3 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)]"
                                                                >
                                                                    <FileText className="h-3.5 w-3.5" />
                                                                    {excuseSessionId === s.id ? 'Tutup Form Izin' : 'Ajukan Izin / Sakit'}
                                                                </button>
                                                            </div>
                                                            {(pageErrors.token_code || pageErrors.note) && (
                                                                <p className="mt-2 text-xs font-medium text-[var(--danger)]">
                                                                    {pageErrors.token_code || pageErrors.note}
                                                                </p>
                                                            )}

                                                            {excuseSessionId === s.id && (
                                                                <div className="mt-3 space-y-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface-solid)] p-3.5">
                                                                    <div className="inline-flex rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] p-0.5">
                                                                        {(['izin', 'sakit'] as const).map((st) => (
                                                                            <button
                                                                                key={st}
                                                                                type="button"
                                                                                onClick={() => setExcuseStatus(st)}
                                                                                className={cn(
                                                                                    'rounded-md px-3 py-1 text-xs font-medium capitalize transition-colors',
                                                                                    excuseStatus === st
                                                                                        ? 'bg-[var(--accent)] text-white'
                                                                                        : 'text-[var(--text-2)]',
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
                                                                            className="h-8 rounded-md border border-[var(--border)] px-3 text-xs text-[var(--text-2)]"
                                                                        >
                                                                            Batal
                                                                        </button>
                                                                        <button
                                                                            type="button"
                                                                            disabled={excuseNote.trim().length < 5}
                                                                            onClick={() => handleSubmitExcuse(s.id)}
                                                                            className="h-8 rounded-md bg-[var(--accent)] px-3 text-xs font-semibold text-white disabled:opacity-50"
                                                                        >
                                                                            Kirim Pengajuan
                                                                        </button>
                                                                    </div>
                                                                </div>
                                                            )}
                                                        </div>
                                                    )}

                                                    {/* Expandable Lecturer Roster Management */}
                                                    {!isStudentView && expandedId === s.id && s.roster && (
                                                        <div className="mt-4 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5">
                                                            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                                                                <div className="flex items-center gap-2">
                                                                    <span className="text-xs font-semibold text-[var(--text)]">
                                                                        Daftar Hadir ({s.roster.length} Mahasiswa)
                                                                    </span>
                                                                    {dirtyRoster && (
                                                                        <span className="rounded bg-[var(--warning-soft)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--warning)]">
                                                                            Perubahan belum disimpan
                                                                        </span>
                                                                    )}
                                                                </div>
                                                                {canManageAttendance && (
                                                                    <div className="flex flex-wrap items-center gap-2">
                                                                        {Array.isArray(s.suggested_present_ids) && s.suggested_present_ids.length > 0 && (
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => applyLmsRecommendations(s)}
                                                                                title="Tandai hadir mahasiswa yang tercatat aktif di LMS (membaca materi/progres/tugas) dalam 48 jam terakhir"
                                                                                className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-2.5 text-[11px] font-medium text-[var(--accent-fg)] hover:border-[var(--accent)]"
                                                                            >
                                                                                <ListChecks className="h-3 w-3" />
                                                                                Rekomendasi LMS ({s.suggested_present_ids.length})
                                                                            </button>
                                                                        )}
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => markAllPresent(s)}
                                                                            className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--border-strong)] bg-[var(--surface-solid)] px-2.5 text-[11px] font-medium text-[var(--text)] hover:border-[var(--accent)]"
                                                                        >
                                                                            <CheckCircle2 className="h-3 w-3" />
                                                                            Tandai Semua Hadir
                                                                        </button>
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => handleSaveRoster(s)}
                                                                            className="inline-flex h-7 items-center gap-1 rounded-md bg-[var(--accent)] px-3 text-[11px] font-semibold text-white hover:bg-[var(--accent-hover)]"
                                                                        >
                                                                            <Save className="h-3 w-3" />
                                                                            Simpan Daftar Hadir
                                                                        </button>
                                                                    </div>
                                                                )}
                                                            </div>

                                                            <div className="divide-y divide-[var(--border)] overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface-solid)]">
                                                                {s.roster.map((r: any) => {
                                                                    const cur = getStudentStatus(s, r.student_id, r.status);
                                                                    return (
                                                                        <div
                                                                            key={r.student_id}
                                                                            className="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                                                                        >
                                                                            <div className="min-w-0">
                                                                                <div className="flex items-center gap-2">
                                                                                    <span className="font-mono text-[11px] text-[var(--text-3)]">
                                                                                        {r.identifier}
                                                                                    </span>
                                                                                    <span className="truncate text-xs font-medium text-[var(--text)]">
                                                                                        {r.name}
                                                                                    </span>
                                                                                </div>
                                                                                {r.note && (
                                                                                    <div className="mt-0.5 text-[11px] text-[var(--text-3)]">
                                                                                        Catatan: {r.note}
                                                                                    </div>
                                                                                )}
                                                                            </div>

                                                                            {canManageAttendance ? (
                                                                                <div className="inline-flex shrink-0 rounded-md border border-[var(--border-strong)] bg-[var(--bg)] p-0.5">
                                                                                    {ROSTER_OPTIONS.map((opt) => (
                                                                                        <button
                                                                                            key={opt.value}
                                                                                            type="button"
                                                                                            title={opt.label}
                                                                                            onClick={() => setStudentStatus(s.id, r.student_id, opt.value)}
                                                                                            className={cn(
                                                                                                'h-7 rounded px-2.5 text-[11px] font-medium transition-colors',
                                                                                                cur === opt.value
                                                                                                    ? opt.activeClass
                                                                                                    : 'text-[var(--text-2)] hover:text-[var(--text)]',
                                                                                            )}
                                                                                        >
                                                                                            <span className="sm:hidden">{opt.short}</span>
                                                                                            <span className="hidden sm:inline">{opt.label}</span>
                                                                                        </button>
                                                                                    ))}
                                                                                </div>
                                                                            ) : (
                                                                                <StatusBadge status={r.status} />
                                                                            )}
                                                                        </div>
                                                                    );
                                                                })}
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                    <div className="mt-auto shrink-0 border-t border-[var(--border)] px-5 py-3">
                                        <Pagination
                                            page={sessionPage}
                                            totalPages={sessionTotalPages}
                                            totalItems={sessionTotalItems}
                                            pageSize={sessionPageSize}
                                            onPageChange={setSessionPage}
                                            onPageSizeChange={setSessionPageSize}
                                            pageSizeOptions={[10, 20, 40]}
                                            itemLabel="sesi"
                                            className="mt-0 border-t-0 pt-0"
                                        />
                                    </div>
                                </>
                            )}
                        </section>
                    </div>

                    {/* RIGHT (4): Aligned Scrollable Class Filter & Summary (single authority for class filtering + export) */}
                    <div className="relative lg:col-span-4">
                        {isStudentView ? (
                            <section className="card-surface flex h-[380px] flex-col overflow-hidden rounded-xl border sm:h-[420px] lg:absolute lg:inset-x-0 lg:top-0 lg:h-full lg:max-h-[620px]">
                                <div className="flex shrink-0 items-center justify-between border-b border-[var(--border)] px-5 py-3.5">
                                    <div>
                                        <h2 className="text-sm font-semibold text-[var(--text)]">
                                            Syarat UAS per Mata Kuliah
                                        </h2>
                                        <p className="text-[11px] text-[var(--text-3)]">
                                            Pilih mata kuliah untuk menyaring sesi
                                        </p>
                                    </div>
                                </div>

                                {(attendanceSummary ?? []).length === 0 ? (
                                    <p className="flex flex-1 items-center justify-center px-5 py-8 text-center text-xs text-[var(--text-3)]">
                                        Belum ada mata kuliah terdaftar.
                                    </p>
                                ) : (
                                    <>
                                        <div className="min-h-0 flex-1 divide-y divide-[var(--border)] overflow-y-auto overscroll-contain">
                                            {(attendanceSummary ?? []).map((row) => {
                                                const isSelected = classFilter === String(row.class_id);
                                                const hasSessions = row.total_sessions > 0;
                                                const threshold = row.min_attendance_percent ?? minThreshold;
                                                return (
                                                    <button
                                                        key={row.class_id}
                                                        type="button"
                                                        onClick={() => {
                                                            setClassFilter(isSelected ? 'all' : String(row.class_id));
                                                            setSessionPage(1);
                                                        }}
                                                        className={cn(
                                                            'block w-full px-5 py-3.5 text-left transition-colors hover:bg-[var(--surface-2)]/50',
                                                            isSelected && 'border-l-[3px] border-l-[var(--accent)] bg-[var(--accent-soft)]/30',
                                                        )}
                                                    >
                                                        <div className="flex items-center justify-between gap-2">
                                                            <div className="flex items-center gap-2">
                                                                <span className="font-mono text-xs font-semibold text-[var(--accent-fg)]">
                                                                    {row.class_code}
                                                                </span>
                                                                <span className="text-[11px] text-[var(--text-3)]">
                                                                    {hasSessions ? `${row.total_sessions} sesi` : 'Belum ada sesi'}
                                                                </span>
                                                            </div>
                                                            <div className="flex items-center gap-2">
                                                                <span className="font-mono text-xs font-bold text-[var(--text)] tabular-nums">
                                                                    {hasSessions ? `${row.percentage}%` : '-'}
                                                                </span>
                                                                <StatusBadge
                                                                    status={hasSessions ? (row.eligible_uas ? 'aktif' : 'pantau') : 'nonaktif'}
                                                                    labelOverride={
                                                                        hasSessions
                                                                            ? row.eligible_uas
                                                                                ? 'Layak UAS'
                                                                                : `< ${threshold}%`
                                                                            : 'Belum Mulai'
                                                                    }
                                                                />
                                                            </div>
                                                        </div>

                                                        <div className="mt-1 truncate text-xs font-medium text-[var(--text)]">
                                                            {row.course_name}
                                                        </div>

                                                        {hasSessions && (
                                                            <>
                                                                <div className="relative mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-3)]">
                                                                    <div
                                                                        className={cn(
                                                                            'h-full rounded-full transition-all',
                                                                            row.eligible_uas ? 'bg-[var(--success)]' : 'bg-[var(--warning)]',
                                                                        )}
                                                                        style={{ width: `${Math.min(100, row.percentage)}%` }}
                                                                    />
                                                                    <div
                                                                        className="absolute top-0 bottom-0 w-px bg-[var(--text)]/40"
                                                                        style={{ left: `${threshold}%` }}
                                                                        title={`Ambang batas minimum ${threshold}%`}
                                                                    />
                                                                </div>
                                                                <div className="mt-1.5 flex items-center gap-3 font-mono text-[10.5px] text-[var(--text-3)] tabular-nums">
                                                                    <span>H: {row.hadir}</span>
                                                                    <span>I: {row.izin}</span>
                                                                    <span>S: {row.sakit}</span>
                                                                    <span>A: {row.alpa}</span>
                                                                </div>
                                                            </>
                                                        )}
                                                    </button>
                                                );
                                            })}
                                        </div>

                                        <div className="flex shrink-0 items-start gap-2 border-t border-[var(--border)] bg-[var(--surface-2)]/50 px-5 py-3 text-[11px] leading-relaxed text-[var(--text-2)]">
                                            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-fg)]" />
                                            <span>
                                                Status <strong>Hadir</strong>, <strong>Izin</strong>, dan <strong>Sakit</strong> terverifikasi dihitung menuju syarat minimum <strong>{minThreshold}%</strong> agar dapat mengikuti UAS.
                                            </span>
                                        </div>
                                    </>
                                )}
                            </section>
                        ) : (
                            <section className="card-surface flex h-[380px] flex-col overflow-hidden rounded-xl border sm:h-[420px] lg:absolute lg:inset-x-0 lg:top-0 lg:h-full lg:max-h-[620px]">
                                <div className="shrink-0 border-b border-[var(--border)] px-5 py-3.5">
                                    <h2 className="text-sm font-semibold text-[var(--text)]">Kelas Diampu &amp; Ekspor</h2>
                                    <p className="text-[11px] text-[var(--text-3)]">
                                        Pilih kelas untuk menyaring daftar sesi atau unduh rekap
                                    </p>
                                </div>

                                {classSummary.length === 0 ? (
                                    <p className="flex flex-1 items-center justify-center px-5 py-8 text-center text-xs text-[var(--text-3)]">
                                        Belum ada kelas aktif yang ditugaskan.
                                    </p>
                                ) : (
                                    <div className="min-h-0 flex-1 divide-y divide-[var(--border)] overflow-y-auto overscroll-contain">
                                        {classSummary.map((cs) => {
                                            const isSelected = classFilter === String(cs.class_id);
                                            return (
                                                <div
                                                    key={cs.class_id}
                                                    className={cn(
                                                        'px-5 py-3.5 text-xs transition-colors hover:bg-[var(--surface-2)]/40',
                                                        isSelected && 'border-l-[3px] border-l-[var(--accent)] bg-[var(--accent-soft)]/30',
                                                    )}
                                                >
                                                    <div className="flex items-center justify-between gap-2">
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                setClassFilter(isSelected ? 'all' : String(cs.class_id));
                                                                setSessionPage(1);
                                                            }}
                                                            className="font-mono font-semibold text-[var(--accent-fg)] hover:underline"
                                                        >
                                                            {cs.class_code}
                                                        </button>
                                                        <span className="font-mono font-bold text-[var(--text)] tabular-nums">
                                                            {cs.avg_attendance}%
                                                        </span>
                                                    </div>
                                                    <div className="mt-0.5 truncate font-medium text-[var(--text)]">{cs.course_name}</div>
                                                    <div className="mt-2 flex items-center justify-between gap-2">
                                                        <span className="text-[11px] text-[var(--text-3)]">
                                                            {cs.students_count} Mhs · {cs.sessions_count} Sesi
                                                        </span>
                                                        {canExportAttendance && (
                                                            <div className="flex gap-1.5">
                                                                <a
                                                                    href={`/classes/${cs.class_id}/attendance/export?format=xlsx`}
                                                                    className="rounded border border-[var(--border)] bg-[var(--surface-solid)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--text-2)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                                                >
                                                                    XLSX
                                                                </a>
                                                                <a
                                                                    href={`/classes/${cs.class_id}/attendance/export?format=csv`}
                                                                    className="rounded border border-[var(--border)] bg-[var(--surface-solid)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--text-2)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                                                >
                                                                    CSV
                                                                </a>
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </section>
                        )}
                    </div>
                </div>
            </div>

            <ConfirmDialog
                open={Boolean(closeTarget)}
                danger
                title="Tutup Sesi Presensi?"
                description={`Sesi Pertemuan ${closeTarget?.session_number ?? ''} (${closeTarget?.class_code ?? ''}) akan ditutup. Mahasiswa yang belum check-in tidak dapat memasukkan token lagi dan akan tercatat Alpa kecuali diperbarui manual.`}
                confirmLabel="Ya, Tutup Sesi"
                onCancel={() => setCloseTarget(null)}
                onConfirm={() => {
                    if (!closeTarget) return;
                    const id = closeTarget.id;
                    setCloseTarget(null);
                    router.post(`/attendance/${id}/close`, {}, { preserveScroll: true });
                }}
            />
        </AppShell>
    );
}
