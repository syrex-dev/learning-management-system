import React, { useState } from 'react';
import { Head, Link, router, useForm, usePage } from '@inertiajs/react';
import {
    Award,
    BarChart3,
    CheckCircle2,
    ChevronDown,
    ChevronUp,
    Clock,
    Download,
    ExternalLink,
    FileText,
    Link2,
    Lock,
    MessageSquare,
    Pencil,
    Pin,
    Play,
    PlayCircle,
    Plus,
    Printer,
    Search,
    ShieldAlert,
    ShieldCheck,
    Sparkles,
    Trash2,
    Users,
    Video,
} from 'lucide-react';
import AppShell from '@/layouts/AppShell';
import {
    PageHeader,
    SectionCard,
    Select,
    StatusBadge,
    UserAvatar,
    cn,
    extractYouTubeEmbedUrl,
    formatDateId,
    formatDateTimeId,
    getXsrfToken,
    GradeDistributionBars,
} from '@/components/ui';
import type { SharedProps } from '@/types/lms';

interface Props {
    courseClass: any;
    completedSessionIds: number[];
    openAttendance: {
        id: number;
        session_number: number;
        session_title: string;
        token_code: string;
        checked_in: boolean;
    } | null;
    canEditClass: boolean;
    canReviewRps: boolean;
    initialTab: string;
    classAnalytics: {
        enrolled_count: number;
        avg_score: number;
        avg_attendance: number;
        distribution: Record<string, number>;
    };
    rosterAnalytics?: Array<{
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
    }>;
    sessionPolls?: Record<
        number,
        Array<{
            id: number;
            question: string;
            options: string[];
            is_active: boolean;
            total_votes: number;
            counts: number[];
            my_vote: number | null;
        }>
    >;
    mySessionNotes?: Record<
        number,
        {
            reaction: 'paham' | 'seru' | 'butuh_penjelasan' | null;
            note: string | null;
            updated_at?: string | null;
        }
    >;
}

export default function ClassShow({
    courseClass,
    completedSessionIds,
    openAttendance,
    canEditClass,
    canReviewRps,
    initialTab,
    classAnalytics,
    rosterAnalytics = [],
    sessionPolls = {},
    mySessionNotes = {},
}: Props) {
    const { props } = usePage<SharedProps>();
    const user = props.auth.user!;

    const [activeTab, setActiveTab] = useState<string>(initialTab || 'sesi');
    const [expandedSession, setExpandedSession] = useState<number>(
        courseClass.sessions?.[0]?.id ?? 0,
    );
    const [signedModal, setSignedModal] = useState<{
        materialId: number;
        url: string;
        expires_at: string;
        label: string;
    } | null>(null);
    const [signedError, setSignedError] = useState<string | null>(null);
    const [copiedSigned, setCopiedSigned] = useState(false);
    const [loadingSignedId, setLoadingSignedId] = useState<number | null>(null);

    // RPS Editor Form
    const rpsForm = useForm({
        overview: courseClass.rps?.overview ?? '',
        cpmk: courseClass.rps?.cpmk ?? [{ code: 'CPMK-01', description: '' }],
        weights: courseClass.rps?.weights ?? {
            presensi: 10,
            tugas: 25,
            kuis: 15,
            uts: 25,
            uas: 25,
        },
        submit_for_review: false,
    });

    const totalWeight =
        Number(rpsForm.data.weights.presensi || 0) +
        Number(rpsForm.data.weights.tugas || 0) +
        Number(rpsForm.data.weights.kuis || 0) +
        Number(rpsForm.data.weights.uts || 0) +
        Number(rpsForm.data.weights.uas || 0);

    // Kaprodi review form
    const reviewForm = useForm({
        decision: 'disetujui' as 'disetujui' | 'perlu_revisi',
        reviewer_notes: '',
    });

    // Add Material per session form
    const [addingMaterialSessionId, setAddingMaterialSessionId] = useState<number | null>(null);
    const matForm = useForm<{
        title: string;
        type: string;
        description: string;
        external_url: string;
        status: 'terbit' | 'terjadwal' | 'draf';
        published_at: string;
        file: File | null;
    }>({
        title: '',
        type: 'pdf',
        description: '',
        external_url: '',
        status: 'terbit',
        published_at: '',
        file: null,
    });

    // Inline Edit Session
    const [editingSessionId, setEditingSessionId] = useState<number | null>(null);
    const sessionEditForm = useForm({
        title: '',
        sub_cpmk: '',
        learning_method: '',
        virtual_meet_url: '',
        requires_previous: false,
    });

    // New Forum Thread & Class Announcement
    const threadForm = useForm({ title: '', body: '' });
    const announcementForm = useForm({ title: '', body: '' });
    const [replyMap, setReplyMap] = useState<Record<number, string>>({});
    const [threadFilter, setThreadFilter] = useState<'semua' | 'disematkan' | 'belum_dibalas'>('semua');
    const [sessionSearch, setSessionSearch] = useState('');
    const [studyMode, setStudyMode] = useState<'list' | 'focus'>('list');
    const [focusSessionId, setFocusSessionId] = useState<number>(courseClass.sessions?.[0]?.id ?? 0);
    const [embeddedVideoId, setEmbeddedVideoId] = useState<number | null>(null);
    const [pollComposerSessionId, setPollComposerSessionId] = useState<number | null>(null);
    const [pollQuestion, setPollQuestion] = useState('');
    const [pollOptions, setPollOptions] = useState<string[]>(['Sangat Paham', 'Cukup Paham', 'Perlu Contoh Tambahan']);
    const [noteDrafts, setNoteDrafts] = useState<Record<number, { reaction: string | null; note: string }>>(() => {
        const init: Record<number, { reaction: string | null; note: string }> = {};
        Object.entries(mySessionNotes ?? {}).forEach(([sid, val]) => {
            init[Number(sid)] = { reaction: val?.reaction ?? null, note: val?.note ?? '' };
        });
        return init;
    });
    const [rosterSearch, setRosterSearch] = useState('');
    const [rosterFilter, setRosterFilter] = useState<'semua' | 'perhatian'>('semua');

    // New Quiz Form
    const quizForm = useForm({
        title: '',
        duration_minutes: 25,
        instructions: '',
        course_session_id: courseClass.sessions?.[5]?.id ?? '',
        shuffle_questions: false,
        shuffle_options: false,
    });

    // New Assignment Form (with Custom Rubric Builder)
    const asgForm = useForm<{
        title: string;
        description: string;
        due_at: string;
        course_session_id: number | string;
        allow_reupload: boolean;
        allow_late: boolean;
        rubric: Array<{ criteria: string; weight: number }>;
    }>({
        title: '',
        description: '',
        due_at: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 16),
        course_session_id: courseClass.sessions?.[4]?.id ?? '',
        allow_reupload: true,
        allow_late: true,
        rubric: [
            { criteria: 'Ketepatan Konsep & Analisis', weight: 50 },
            { criteria: 'Kelengkapan Implementasi / Bukti', weight: 50 },
        ],
    });

    const totalAsgRubricWeight = asgForm.data.rubric.reduce((sum, r) => sum + Number(r.weight || 0), 0);

    const handleRequestSignedUrl = async (materialId: number) => {
        if (signedModal?.materialId === materialId) {
            setSignedModal(null);
            return;
        }
        setLoadingSignedId(materialId);
        setSignedError(null);
        setCopiedSigned(false);
        try {
            const xsrf = getXsrfToken();
            const res = await fetch(`/materials/${materialId}/signed-link`, {
                method: 'POST',
                credentials: 'same-origin',
                headers: {
                    'Content-Type': 'application/json',
                    'X-XSRF-TOKEN': xsrf,
                    'X-Requested-With': 'XMLHttpRequest',
                    Accept: 'application/json',
                },
            });
            if (!res.ok) {
                setSignedError(`Gagal menerbitkan Signed URL (HTTP ${res.status}). Silakan muat ulang halaman.`);
                return;
            }
            const data = await res.json();
            if (!data?.url) {
                setSignedError('Respons Signed URL tidak valid.');
                return;
            }
            setSignedModal({
                materialId,
                url: data.url,
                expires_at: data.expires_at,
                label: data.label,
            });
        } catch {
            setSignedError('Koneksi gagal saat membuat Signed URL.');
        } finally {
            setLoadingSignedId(null);
        }
    };

    const renderInlineSignedPanel = (materialId: number) => {
        if (!signedModal || signedModal.materialId !== materialId) return null;
        return (
            <div className="mt-3 rounded-lg border border-[color-mix(in_srgb,var(--accent)_40%,var(--border))] bg-[var(--accent-soft)]/55 p-3">
                <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                        <div className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold text-[var(--accent)]">
                            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                            TAUTAN DOKUMEN AMAN · BERLAKU 5 MENIT
                        </div>
                        <div className="mt-1 truncate font-mono text-[11px] text-[var(--text-2)]">{signedModal.url}</div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                        <a
                            href={signedModal.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                        >
                            <ExternalLink className="h-3.5 w-3.5" />
                            Buka Dokumen Aman
                        </a>
                        <button
                            type="button"
                            onClick={async () => {
                                await navigator.clipboard?.writeText(signedModal.url);
                                setCopiedSigned(true);
                            }}
                            className="h-8 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)]"
                        >
                            {copiedSigned ? 'Tersalin!' : 'Salin Link'}
                        </button>
                        <a
                            href={`${signedModal.url}tampered`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex h-8 items-center rounded-md border border-[var(--danger)] bg-[var(--danger-soft)] px-2.5 text-[11px] font-medium text-[var(--danger)]"
                        >
                            Uji 403
                        </a>
                        <button
                            type="button"
                            onClick={() => setSignedModal(null)}
                            className="h-8 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs text-[var(--text-2)] hover:text-[var(--text)]"
                        >
                            Tutup
                        </button>
                    </div>
                </div>
            </div>
        );
    };

    const handleToggleDone = (sessionId: number) => {
        router.post(`/sessions/${sessionId}/toggle-progress`, {}, { preserveScroll: true });
    };

    const handleSaveRps = (submit: boolean) => {
        rpsForm.transform((data) => ({ ...data, submit_for_review: submit }));
        rpsForm.post(`/classes/${courseClass.id}/rps`, { preserveScroll: true });
    };

    const handleKaprodiReview = (decision: 'disetujui' | 'perlu_revisi') => {
        reviewForm.transform((data) => ({ ...data, decision }));
        reviewForm.post(`/classes/${courseClass.id}/rps/review`, { preserveScroll: true });
    };

    const completedCount = completedSessionIds.length;
    const totalSessions = courseClass.sessions?.length || 16;
    const completionPct = Math.round((completedCount / Math.max(1, totalSessions)) * 100);
    const nextUncompletedSession = courseClass.sessions?.find((s: any) => !completedSessionIds.includes(s.id)) ?? null;
    const filteredForumThreads = (courseClass.forum_threads ?? []).filter((t: any) => {
        if (threadFilter === 'disematkan') return Boolean(t.is_pinned);
        if (threadFilter === 'belum_dibalas') return (t.replies?.length ?? 0) === 0;
        return true;
    });

    const tabs = [
        { id: 'sesi', label: '16 Pertemuan' },
        { id: 'rps', label: 'RPS & Bobot 100%' },
        { id: 'tugas', label: `Tugas (${courseClass.assignments?.length ?? 0})` },
        { id: 'kuis', label: `Kuis (${courseClass.quizzes?.length ?? 0})` },
        { id: 'forum', label: 'Pengumuman & Forum' },
        ...(user.role !== 'mahasiswa'
            ? [{ id: 'peserta', label: `Peserta & Progres (${classAnalytics?.enrolled_count ?? rosterAnalytics.length})` }]
            : []),
    ];

    return (
        <AppShell>
            <Head title={`${courseClass.code} — ${courseClass.course.name}`} />

            <div className="w-full min-w-0 space-y-4 py-1 sm:space-y-5 sm:py-2">
                <PageHeader
                    breadcrumbs={[
                        { label: 'Beranda', href: '/dashboard' },
                        { label: 'Ruang Kuliah', href: '/classes' },
                        { label: courseClass.code },
                    ]}
                    eyebrow={`${courseClass.code} · ${courseClass.course.program.name} · ${courseClass.course.sks} SKS`}
                    title={courseClass.course.name}
                    description={`Dosen Pengampu: ${courseClass.dosen.name} · Jadwal: ${courseClass.schedule_day}, ${courseClass.schedule_time} (${courseClass.room})`}
                    actions={
                        <div className="flex items-center gap-2">
                            <StatusBadge status={courseClass.rps?.status ?? 'draf'} />
                            {user.role === 'mahasiswa' && (
                                <span className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-mono text-xs tabular-nums">
                                    Progres {completedCount}/{totalSessions}
                                </span>
                            )}
                        </div>
                    }
                />

                {/* Analitik Kelas Ringkas (ANL) */}
                {user.role !== 'mahasiswa' && classAnalytics && (
                    <div className="grid gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 sm:grid-cols-4">
                        <div>
                            <div className="text-[11px] text-[var(--text-3)]">Peserta Aktif</div>
                            <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums">{classAnalytics.enrolled_count} Mhs</div>
                        </div>
                        <div>
                            <div className="text-[11px] text-[var(--text-3)]">Rata-rata Nilai Kelas</div>
                            <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums">{classAnalytics.avg_score}</div>
                        </div>
                        <div>
                            <div className="text-[11px] text-[var(--text-3)]">Rata-rata Kehadiran</div>
                            <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums">{classAnalytics.avg_attendance}%</div>
                        </div>
                        <div>
                            <div className="flex items-center gap-1 text-[11px] text-[var(--text-3)]">
                                <BarChart3 className="h-3.5 w-3.5" />
                                Sebaran Mutu Kelas
                            </div>
                            <GradeDistributionBars distribution={classAnalytics.distribution} />
                        </div>
                    </div>
                )}

                {signedError && (
                    <div className="rounded-lg border border-[color-mix(in_srgb,var(--danger)_35%,transparent)] bg-[var(--danger-soft)] px-4 py-2.5 text-xs font-medium text-[var(--danger)]">
                        {signedError}
                    </div>
                )}

                {/* Open Attendance Quick Banner for Student */}
                {openAttendance && user.role === 'mahasiswa' && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
                        <div className="text-xs">
                            <strong className="text-[var(--text)]">
                                Presensi Sesi {openAttendance.session_number} sedang dibuka:
                            </strong>{' '}
                            <span className="text-[var(--text-2)]">{openAttendance.session_title}</span>
                        </div>
                        {openAttendance.checked_in ? (
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--success)]">
                                <CheckCircle2 className="h-4 w-4" /> Hadir Tercatat
                            </span>
                        ) : (
                            <button
                                type="button"
                                onClick={() =>
                                    router.post(`/attendance/${openAttendance.id}/checkin`, {
                                        token_code: openAttendance.token_code,
                                    })
                                }
                                className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 text-xs font-medium text-white"
                            >
                                Check-in Sekarang ({openAttendance.token_code})
                            </button>
                        )}
                    </div>
                )}

                {/* Horizontal Scrollable Tab Bar */}
                <div className="flex gap-1 overflow-x-auto border-b border-[var(--border)] pb-px">
                    {tabs.map((tab) => (
                        <button
                            key={tab.id}
                            type="button"
                            onClick={() => setActiveTab(tab.id)}
                            className={cn(
                                'shrink-0 border-b-2 px-3.5 py-2.5 text-xs font-medium transition-colors',
                                activeTab === tab.id
                                    ? 'border-[var(--accent)] text-[var(--accent)]'
                                    : 'border-transparent text-[var(--text-2)] hover:text-[var(--text)]',
                            )}
                        >
                            {tab.label}
                        </button>
                    ))}
                </div>

                {/* TAB 1: 16 PERTEMUAN & MATERI */}
                {activeTab === 'sesi' && (
                    <div className="space-y-3">
                        {user.role === 'mahasiswa' && (
                            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-center justify-between text-xs">
                                            <span className="font-semibold text-[var(--text)]">
                                                Progres Pembelajaran Kelas ({completedCount}/{totalSessions} Pertemuan)
                                            </span>
                                            <span className="font-mono font-bold text-[var(--accent)] tabular-nums">
                                                {completionPct}%
                                            </span>
                                        </div>
                                        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--surface-2)]">
                                            <div
                                                className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
                                                style={{ width: `${completionPct}%` }}
                                            />
                                        </div>
                                    </div>
                                    {nextUncompletedSession ? (
                                        <button
                                            type="button"
                                            onClick={() => setExpandedSession(nextUncompletedSession.id)}
                                            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                                        >
                                            <Play className="h-3.5 w-3.5" />
                                            Lanjutkan Sesi {nextUncompletedSession.session_number}
                                        </button>
                                    ) : (
                                        <span className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-[var(--success-soft)] px-3 text-xs font-semibold text-[var(--success)]">
                                            <CheckCircle2 className="h-4 w-4" />
                                            Seluruh 16 Sesi Tuntas!
                                        </span>
                                    )}
                                </div>
                            </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
                            <div className="relative min-w-0 flex-1 sm:max-w-sm">
                                <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-[var(--text-3)]" />
                                <input
                                    type="search"
                                    value={sessionSearch}
                                    onChange={(e) => setSessionSearch(e.target.value)}
                                    placeholder="Cari topik pertemuan, Sub-CPMK, atau materi..."
                                    className="h-8.5 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] pr-3 pl-8.5 text-xs text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
                                />
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                                <div className="flex rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/70 p-0.5 text-[11px]">
                                    <button
                                        type="button"
                                        onClick={() => setStudyMode('list')}
                                        className={cn(
                                            'rounded-md px-2.5 py-1 font-medium transition-colors',
                                            studyMode === 'list' ? 'bg-[var(--surface)] text-[var(--accent)] shadow-2xs' : 'text-[var(--text-2)]',
                                        )}
                                    >
                                        Daftar 16 Sesi
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setStudyMode('focus');
                                            if (!focusSessionId && courseClass.sessions?.[0]?.id) {
                                                setFocusSessionId(courseClass.sessions[0].id);
                                            }
                                        }}
                                        className={cn(
                                            'rounded-md px-2.5 py-1 font-medium transition-colors',
                                            studyMode === 'focus' ? 'bg-[var(--surface)] text-[var(--accent)] shadow-2xs' : 'text-[var(--text-2)]',
                                        )}
                                    >
                                        Mode Belajar Terfokus
                                    </button>
                                </div>
                                <span className="font-mono text-[11px] text-[var(--text-3)]">
                                    {
                                        courseClass.sessions.filter((s: any) => {
                                            if (!sessionSearch.trim()) return true;
                                            const q = sessionSearch.toLowerCase();
                                            return (
                                                String(s.title ?? '').toLowerCase().includes(q) ||
                                                String(s.sub_cpmk ?? '').toLowerCase().includes(q) ||
                                                (s.materials ?? []).some((m: any) => String(m.title ?? '').toLowerCase().includes(q))
                                            );
                                        }).length
                                    }
                                    /{courseClass.sessions.length} Sesi
                                </span>
                            </div>
                        </div>

                        {studyMode === 'focus' && (() => {
                            const activeSess =
                                courseClass.sessions.find((x: any) => x.id === focusSessionId) ??
                                courseClass.sessions[0];
                            if (!activeSess) return null;
                            const isDoneFocus = completedSessionIds.includes(activeSess.id);
                            const prevFocus = courseClass.sessions.find((ps: any) => ps.session_number === activeSess.session_number - 1) ?? null;
                            const nextFocus = courseClass.sessions.find((ns: any) => ns.session_number === activeSess.session_number + 1) ?? null;
                            const isLockedFocus =
                                user.role === 'mahasiswa' &&
                                Boolean(activeSess.requires_previous && prevFocus && !completedSessionIds.includes(prevFocus.id));
                            const linkedAsg = (courseClass.assignments ?? []).filter((a: any) => Number(a.course_session_id) === Number(activeSess.id));
                            const linkedQuiz = (courseClass.quizzes ?? []).filter((q: any) => Number(q.course_session_id) === Number(activeSess.id));
                            const pollsForFocus = sessionPolls[activeSess.id] ?? [];
                            const draftFocus = noteDrafts[activeSess.id] ?? { reaction: null, note: '' };

                            return (
                                <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start [&>*]:min-w-0">
                                    <div className="lg:sticky lg:top-20 lg:col-span-4 lg:self-start">
                                        <SectionCard title="Silabus Interaktif 16 Sesi" subtitle="Pilih pertemuan untuk dipelajari">
                                            <div className="max-h-[540px] space-y-1.5 overflow-y-auto pr-1">
                                                {courseClass.sessions.map((item: any) => {
                                                    const doneItem = completedSessionIds.includes(item.id);
                                                    const hasYt = (item.materials ?? []).some((m: any) => Boolean(extractYouTubeEmbedUrl(m.external_url)));
                                                    const hasPoll = (sessionPolls[item.id] ?? []).length > 0;
                                                    return (
                                                        <button
                                                            key={`focus-nav-${item.id}`}
                                                            type="button"
                                                            onClick={() => setFocusSessionId(item.id)}
                                                            className={cn(
                                                                'interactive-row flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs',
                                                                activeSess.id === item.id
                                                                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]/45 font-semibold text-[var(--accent)]'
                                                                    : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text)]',
                                                            )}
                                                        >
                                                            <div className="min-w-0">
                                                                <div className="truncate">
                                                                    <span className="mr-1.5 font-mono text-[11px]">{item.session_number}.</span>
                                                                    {item.title}
                                                                </div>
                                                                <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-[var(--text-3)]">
                                                                    {hasYt && <span className="text-[var(--accent)]">▶ Video</span>}
                                                                    {hasPoll && <span className="text-[var(--info)]">● Polling</span>}
                                                                    <span>{(item.materials ?? []).length} Materi</span>
                                                                </div>
                                                            </div>
                                                            {doneItem && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--success)]" />}
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        </SectionCard>
                                    </div>

                                    <div className="space-y-4 lg:col-span-8">
                                        <SectionCard
                                            title={`Pertemuan ${activeSess.session_number}: ${activeSess.title}`}
                                            subtitle={`${activeSess.learning_method}${activeSess.session_date ? ` · ${formatDateId(activeSess.session_date)}` : ''}`}
                                            action={
                                                user.role === 'mahasiswa' ? (
                                                    <button
                                                        type="button"
                                                        disabled={isLockedFocus}
                                                        onClick={() => handleToggleDone(activeSess.id)}
                                                        className={cn(
                                                            'inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium disabled:opacity-50',
                                                            isDoneFocus
                                                                ? 'border-[var(--success)] bg-[var(--success-soft)] text-[var(--success)]'
                                                                : 'bg-[var(--accent)] text-white border-transparent',
                                                        )}
                                                    >
                                                        <CheckCircle2 className="h-3.5 w-3.5" />
                                                        {isDoneFocus ? 'Selesai' : 'Tandai Selesai'}
                                                    </button>
                                                ) : null
                                            }
                                        >
                                            <div className="space-y-4">
                                                {activeSess.sub_cpmk && (
                                                    <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 text-xs">
                                                        <div className="font-semibold text-[var(--text)]">{activeSess.sub_cpmk}</div>
                                                        <p className="mt-1 text-[var(--text-2)]">{activeSess.summary}</p>
                                                    </div>
                                                )}

                                                {/* Embedded Video Player if available */}
                                                {(activeSess.materials ?? []).map((m: any) => {
                                                    const yt = extractYouTubeEmbedUrl(m.external_url);
                                                    if (!yt) return null;
                                                    return (
                                                        <div key={`focus-yt-${m.id}`} className="overflow-hidden rounded-xl border border-[var(--border)] bg-black">
                                                            <div className="flex items-center justify-between bg-[var(--surface-2)] px-3.5 py-2 text-xs font-medium text-[var(--text)]">
                                                                <span className="inline-flex items-center gap-1.5 text-[var(--accent)]">
                                                                    <PlayCircle className="h-4 w-4" />
                                                                    {m.title}
                                                                </span>
                                                                <a href={m.external_url} target="_blank" rel="noreferrer" className="text-[11px] text-[var(--text-3)] hover:text-[var(--accent)]">
                                                                    YouTube ↗
                                                                </a>
                                                            </div>
                                                            <div className="aspect-video w-full">
                                                                <iframe
                                                                    src={yt}
                                                                    title={m.title}
                                                                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                                                                    allowFullScreen
                                                                    className="h-full w-full border-0"
                                                                />
                                                            </div>
                                                        </div>
                                                    );
                                                })}

                                                {/* Materials list */}
                                                <div className="space-y-2">
                                                    <div className="font-mono text-[11px] font-semibold text-[var(--text-3)] uppercase">Materi &amp; Tautan Pertemuan</div>
                                                    {(activeSess.materials ?? []).map((m: any) => (
                                                        <div key={`fm-${m.id}`} className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 text-xs">
                                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                                <div className="min-w-0">
                                                                    <div className="font-semibold text-[var(--text)]">{m.title}</div>
                                                                    <div className="text-[11px] text-[var(--text-3)]">{m.type.toUpperCase()} · {m.download_count} akses</div>
                                                                </div>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleRequestSignedUrl(m.id)}
                                                                    disabled={loadingSignedId === m.id}
                                                                    className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium hover:border-[var(--accent)]"
                                                                >
                                                                    <Download className="h-3.5 w-3.5" />
                                                                    {loadingSignedId === m.id
                                                                        ? 'Membuat...'
                                                                        : signedModal?.materialId === m.id
                                                                          ? 'Tutup Signed URL'
                                                                          : 'Buka (Signed URL)'}
                                                                </button>
                                                            </div>
                                                            {renderInlineSignedPanel(m.id)}
                                                        </div>
                                                    ))}
                                                </div>

                                                {/* Linked Assignments & Quizzes */}
                                                {(linkedAsg.length > 0 || linkedQuiz.length > 0) && (
                                                    <div className="flex flex-wrap gap-2">
                                                        {linkedAsg.map((a: any) => (
                                                            <Link key={`fa-${a.id}`} href={`/classes/${courseClass.id}/assignments/${a.id}`} className="interactive-row inline-flex items-center gap-1.5 rounded-lg border border-[var(--accent)]/40 bg-[var(--accent-soft)]/35 px-3 py-2 text-xs font-medium text-[var(--accent)]">
                                                                Tugas: {a.title} →
                                                            </Link>
                                                        ))}
                                                        {linkedQuiz.map((q: any) => (
                                                            <Link key={`fq-${q.id}`} href={`/classes/${courseClass.id}/quizzes/${q.id}`} className="interactive-row inline-flex items-center gap-1.5 rounded-lg border border-[var(--info)]/40 bg-[var(--info-soft)] px-3 py-2 text-xs font-medium text-[var(--info)]">
                                                                Kuis: {q.title} →
                                                            </Link>
                                                        ))}
                                                    </div>
                                                )}

                                                {/* Interactive Polls in Focus Mode */}
                                                {pollsForFocus.map((poll) => (
                                                    <div key={`fp-${poll.id}`} className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5">
                                                        <div className="flex items-center justify-between gap-2">
                                                            <span className="font-mono text-[10.5px] font-semibold text-[var(--accent)] uppercase">
                                                                Polling Pemahaman Kelas · {poll.total_votes} Suara
                                                            </span>
                                                        </div>
                                                        <div className="mt-1 text-xs font-semibold text-[var(--text)]">{poll.question}</div>
                                                        <div className="mt-2.5 space-y-1.5">
                                                            {poll.options.map((opt, oIdx) => {
                                                                const cnt = poll.counts[oIdx] ?? 0;
                                                                const pct = poll.total_votes > 0 ? Math.round((cnt / poll.total_votes) * 100) : 0;
                                                                const picked = poll.my_vote === oIdx;
                                                                return (
                                                                    <button
                                                                        key={oIdx}
                                                                        type="button"
                                                                        onClick={() => router.post(`/polls/${poll.id}/vote`, { option_index: oIdx }, { preserveScroll: true })}
                                                                        className={cn(
                                                                            'relative block w-full overflow-hidden rounded-lg border px-3 py-2 text-left text-xs transition-colors',
                                                                            picked ? 'border-[var(--accent)] bg-[var(--accent-soft)]/35 font-semibold' : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--accent)]',
                                                                        )}
                                                                    >
                                                                        <div className="absolute inset-y-0 left-0 bg-[var(--accent)]/12 transition-all" style={{ width: `${pct}%` }} />
                                                                        <div className="relative flex items-center justify-between gap-2">
                                                                            <span>{opt}</span>
                                                                            <span className="font-mono text-[11px] tabular-nums">{pct}% ({cnt})</span>
                                                                        </div>
                                                                    </button>
                                                                );
                                                            })}
                                                        </div>
                                                    </div>
                                                ))}

                                                {/* Personal Study Note & Reaction */}
                                                <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5">
                                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                                        <span className="text-xs font-semibold text-[var(--text)]">Refleksi &amp; Catatan Belajar Pribadi</span>
                                                        <div className="flex flex-wrap gap-1">
                                                            {[
                                                                { id: 'paham', label: 'Paham' },
                                                                { id: 'seru', label: 'Menarik' },
                                                                { id: 'butuh_penjelasan', label: 'Butuh Penjelasan' },
                                                            ].map((rx) => (
                                                                <button
                                                                    key={rx.id}
                                                                    type="button"
                                                                    onClick={() =>
                                                                        setNoteDrafts((prev) => ({
                                                                            ...prev,
                                                                            [activeSess.id]: {
                                                                                ...(prev[activeSess.id] ?? { reaction: null, note: '' }),
                                                                                reaction: rx.id,
                                                                            },
                                                                        }))
                                                                    }
                                                                    className={cn(
                                                                        'rounded-md px-2 py-1 text-[10.5px] font-medium transition-colors',
                                                                        draftFocus.reaction === rx.id ? 'bg-[var(--accent)] text-white' : 'border border-[var(--border)] bg-[var(--surface)] text-[var(--text-2)]',
                                                                    )}
                                                                >
                                                                    {rx.label}
                                                                </button>
                                                            ))}
                                                        </div>
                                                    </div>
                                                    <textarea
                                                        rows={2}
                                                        value={draftFocus.note}
                                                        onChange={(e) =>
                                                            setNoteDrafts((prev) => ({
                                                                ...prev,
                                                                [activeSess.id]: {
                                                                    ...(prev[activeSess.id] ?? { reaction: null, note: '' }),
                                                                    note: e.target.value,
                                                                },
                                                            }))
                                                        }
                                                        placeholder="Tulis rangkuman penting atau pertanyaan untuk pertemuan ini..."
                                                        className="mt-2 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2.5 text-xs"
                                                    />
                                                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                threadForm.setData('title', `[Sesi ${activeSess.session_number}] `);
                                                                setActiveTab('forum');
                                                            }}
                                                            className="text-xs font-medium text-[var(--accent)] hover:underline"
                                                        >
                                                            Tanyakan di Forum Kelas →
                                                        </button>
                                                        <div className="flex gap-2">
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    router.post(
                                                                        `/sessions/${activeSess.id}/note`,
                                                                        { reaction: draftFocus.reaction, note: draftFocus.note },
                                                                        { preserveScroll: true },
                                                                    )
                                                                }
                                                                className="h-8 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white"
                                                            >
                                                                Simpan Catatan
                                                            </button>
                                                            {nextFocus && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setFocusSessionId(nextFocus.id)}
                                                                    className="h-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium hover:border-[var(--accent)]"
                                                                >
                                                                    Sesi {nextFocus.session_number} →
                                                                </button>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        </SectionCard>
                                    </div>
                                </div>
                            );
                        })()}

                        {studyMode === 'list' && courseClass.sessions
                            .filter((s: any) => {
                                if (!sessionSearch.trim()) return true;
                                const q = sessionSearch.toLowerCase();
                                return (
                                    String(s.title ?? '').toLowerCase().includes(q) ||
                                    String(s.sub_cpmk ?? '').toLowerCase().includes(q) ||
                                    (s.materials ?? []).some((m: any) => String(m.title ?? '').toLowerCase().includes(q))
                                );
                            })
                            .map((s: any) => {
                            const isOpen = expandedSession === s.id;
                            const isDone = completedSessionIds.includes(s.id);
                            const prevSession = courseClass.sessions.find((ps: any) => ps.session_number === s.session_number - 1) ?? null;
                            const isLockedForStudent =
                                user.role === 'mahasiswa' &&
                                Boolean(s.requires_previous && prevSession && !completedSessionIds.includes(prevSession.id));

                            return (
                                <div
                                    key={s.id}
                                    className="rounded-lg border border-[var(--border)] bg-[var(--surface)] transition-colors"
                                >
                                    <button
                                        type="button"
                                        onClick={() => setExpandedSession(isOpen ? 0 : s.id)}
                                        className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left"
                                    >
                                        <div className="flex min-w-0 items-center gap-3">
                                            <span
                                                className={cn(
                                                    'flex h-7 w-7 shrink-0 items-center justify-center rounded-md font-mono text-xs font-semibold',
                                                    isDone
                                                        ? 'bg-[var(--success-soft)] text-[var(--success)]'
                                                        : isLockedForStudent
                                                          ? 'bg-[var(--warning-soft)] text-[var(--warning)]'
                                                          : 'bg-[var(--surface-2)] text-[var(--text-2)]',
                                                )}
                                            >
                                                {isLockedForStudent ? <Lock className="h-3.5 w-3.5" /> : s.session_number}
                                            </span>
                                            <div className="min-w-0">
                                                <div className="truncate text-sm font-semibold text-[var(--text)]">{s.title}</div>
                                                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-3)]">
                                                    <span>{s.learning_method}</span>
                                                    {s.session_date && <span>· {formatDateId(s.session_date)}</span>}
                                                    <span>· {s.materials?.length ?? 0} Materi</span>
                                                    {(s.materials ?? []).some((m: any) => Boolean(extractYouTubeEmbedUrl(m.external_url))) && (
                                                        <span className="inline-flex items-center gap-1 rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent)]">
                                                            <PlayCircle className="h-3 w-3" /> Video YouTube
                                                        </span>
                                                    )}
                                                    {(sessionPolls[s.id] ?? []).length > 0 && (
                                                        <span className="inline-flex items-center gap-1 rounded bg-[var(--info-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--info)]">
                                                            <Sparkles className="h-3 w-3" /> Polling Interaktif
                                                        </span>
                                                    )}
                                                    {s.requires_previous && (
                                                        <span className="rounded bg-[var(--surface-2)] px-1.5 py-0.2 text-[10px] font-medium text-[var(--text-2)]">
                                                            Prasyarat Sesi {Math.max(1, s.session_number - 1)}
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                        </div>

                                        <div className="flex shrink-0 items-center gap-2">
                                            {isDone ? (
                                                <span className="hidden rounded bg-[var(--success-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--success)] sm:inline-flex">
                                                    Selesai
                                                </span>
                                            ) : isLockedForStudent ? (
                                                <span className="hidden rounded bg-[var(--warning-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--warning)] sm:inline-flex">
                                                    Terkunci
                                                </span>
                                            ) : null}
                                            {isOpen ? (
                                                <ChevronUp className="h-4 w-4 text-[var(--text-3)]" />
                                            ) : (
                                                <ChevronDown className="h-4 w-4 text-[var(--text-3)]" />
                                            )}
                                        </div>
                                    </button>

                                    {isOpen && (
                                        <div className="border-t border-[var(--border)] bg-[var(--bg)]/60 px-4 py-4">
                                            {isLockedForStudent && (
                                                <div className="mb-3 flex items-center gap-2 rounded-lg border border-[color-mix(in_srgb,var(--warning)_35%,transparent)] bg-[var(--warning-soft)] px-3 py-2 text-xs font-medium text-[var(--warning)]">
                                                    <Lock className="h-3.5 w-3.5 shrink-0" />
                                                    <span>
                                                        Prasyarat bertahap aktif: selesaikan Pertemuan {prevSession.session_number} ({prevSession.title}) terlebih dahulu sebelum menandai sesi ini selesai.
                                                    </span>
                                                </div>
                                            )}

                                            <div className="flex flex-wrap items-start justify-between gap-3">
                                                <div className="max-w-2xl space-y-1">
                                                    <div className="text-xs font-medium text-[var(--text)]">{s.sub_cpmk}</div>
                                                    <p className="text-xs text-[var(--text-2)]">{s.summary}</p>
                                                    {s.virtual_meet_url && (
                                                        <a
                                                            href={s.virtual_meet_url}
                                                            target="_blank"
                                                            rel="noreferrer"
                                                            className="mt-1 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent)] hover:underline"
                                                        >
                                                            <Video className="h-3.5 w-3.5" />
                                                            Tautan Kelas Virtual ({s.virtual_meet_url})
                                                        </a>
                                                    )}
                                                </div>

                                                {user.role === 'mahasiswa' && (
                                                    <button
                                                        type="button"
                                                        disabled={isLockedForStudent}
                                                        onClick={() => handleToggleDone(s.id)}
                                                        className={cn(
                                                            'inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-xs font-medium transition-colors disabled:opacity-50',
                                                            isDone
                                                                ? 'border-[var(--success)] bg-[var(--success-soft)] text-[var(--success)]'
                                                                : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[var(--accent)]',
                                                        )}
                                                    >
                                                        {isLockedForStudent ? <Lock className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                                                        {isDone ? 'Selesai Dipelajari' : isLockedForStudent ? 'Prasyarat Terkunci' : 'Tandai Selesai'}
                                                    </button>
                                                )}
                                            </div>

                                            {/* Materials */}
                                            <div className="mt-4 space-y-2">
                                                <div className="flex items-center justify-between">
                                                    <span className="font-mono text-[11px] font-medium text-[var(--text-3)] uppercase">
                                                        Materi Pertemuan
                                                    </span>
                                                    {canEditClass && (
                                                        <div className="flex items-center gap-3">
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    if (editingSessionId === s.id) {
                                                                        setEditingSessionId(null);
                                                                    } else {
                                                                        sessionEditForm.setData({
                                                                            title: s.title ?? '',
                                                                            sub_cpmk: s.sub_cpmk ?? '',
                                                                            learning_method: s.learning_method ?? 'Kuliah & Praktikum',
                                                                            virtual_meet_url: s.virtual_meet_url ?? '',
                                                                            requires_previous: Boolean(s.requires_previous),
                                                                        });
                                                                        setEditingSessionId(s.id);
                                                                    }
                                                                }}
                                                                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-2)] hover:text-[var(--accent)]"
                                                            >
                                                                <Pencil className="h-3.5 w-3.5" />
                                                                Edit Sesi
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    setAddingMaterialSessionId(
                                                                        addingMaterialSessionId === s.id ? null : s.id,
                                                                    )
                                                                }
                                                                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline"
                                                            >
                                                                <Plus className="h-3.5 w-3.5" />
                                                                Tambah Materi
                                                            </button>
                                                        </div>
                                                    )}
                                                </div>

                                                {editingSessionId === s.id && (
                                                    <form
                                                        onSubmit={(e) => {
                                                            e.preventDefault();
                                                            sessionEditForm.post(`/sessions/${s.id}/update`, {
                                                                preserveScroll: true,
                                                                onSuccess: () => setEditingSessionId(null),
                                                            });
                                                        }}
                                                        className="grid gap-2 rounded-md border border-[var(--border)] bg-[var(--surface)] p-3 sm:grid-cols-2"
                                                    >
                                                        <input
                                                            type="text"
                                                            required
                                                            placeholder="Judul topik pertemuan"
                                                            value={sessionEditForm.data.title}
                                                            onChange={(e) => sessionEditForm.setData('title', e.target.value)}
                                                            className="h-9 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs"
                                                        />
                                                        <input
                                                            type="text"
                                                            required
                                                            placeholder="Metode pembelajaran"
                                                            value={sessionEditForm.data.learning_method}
                                                            onChange={(e) => sessionEditForm.setData('learning_method', e.target.value)}
                                                            className="h-9 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs"
                                                        />
                                                        <input
                                                            type="text"
                                                            placeholder="Sub-CPMK"
                                                            value={sessionEditForm.data.sub_cpmk}
                                                            onChange={(e) => sessionEditForm.setData('sub_cpmk', e.target.value)}
                                                            className="h-9 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs"
                                                        />
                                                        <input
                                                            type="url"
                                                            placeholder="Tautan kelas virtual (https://meet...)"
                                                            value={sessionEditForm.data.virtual_meet_url}
                                                            onChange={(e) => sessionEditForm.setData('virtual_meet_url', e.target.value)}
                                                            className="h-9 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs"
                                                        />
                                                        {s.session_number > 1 && (
                                                            <label className="flex items-center gap-2 text-xs text-[var(--text-2)] sm:col-span-2">
                                                                <input
                                                                    type="checkbox"
                                                                    checked={sessionEditForm.data.requires_previous}
                                                                    onChange={(e) => sessionEditForm.setData('requires_previous', e.target.checked)}
                                                                    className="h-4 w-4 rounded accent-[var(--accent)]"
                                                                />
                                                                Prasyarat bertahap: mahasiswa wajib menyelesaikan Pertemuan {s.session_number - 1} terlebih dahulu
                                                            </label>
                                                        )}
                                                        <div className="sm:col-span-2 flex justify-end gap-2">
                                                            <button
                                                                type="button"
                                                                onClick={() => setEditingSessionId(null)}
                                                                className="h-8 rounded border border-[var(--border)] px-3 text-xs"
                                                            >
                                                                Batal
                                                            </button>
                                                            <button
                                                                type="submit"
                                                                disabled={sessionEditForm.processing}
                                                                className="h-8 rounded bg-[var(--accent)] px-3 text-xs font-medium text-white"
                                                            >
                                                                Simpan Sesi
                                                            </button>
                                                        </div>
                                                    </form>
                                                )}

                                                {addingMaterialSessionId === s.id && (
                                                    <form
                                                        onSubmit={(e) => {
                                                            e.preventDefault();
                                                            matForm.post(`/sessions/${s.id}/materials`, {
                                                                forceFormData: true,
                                                                preserveScroll: true,
                                                                onSuccess: () => {
                                                                    matForm.reset();
                                                                    setAddingMaterialSessionId(null);
                                                                },
                                                            });
                                                        }}
                                                        className="grid gap-2 rounded-md border border-[var(--border)] bg-[var(--surface)] p-3 sm:grid-cols-4"
                                                    >
                                                        <input
                                                            type="text"
                                                            required
                                                            placeholder="Judul materi PDF/Video"
                                                            value={matForm.data.title}
                                                            onChange={(e) => matForm.setData('title', e.target.value)}
                                                            className="h-9 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs sm:col-span-2"
                                                        />
                                                        <Select
                                                            value={matForm.data.type}
                                                            onChange={(e) => matForm.setData('type', e.target.value)}
                                                            className="h-9 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs"
                                                        >
                                                            <option value="pdf">Dokumen PDF</option>
                                                            <option value="slide">Slide Presentasi</option>
                                                            <option value="video">Video YouTube / Rekaman</option>
                                                            <option value="link">Tautan Eksternal</option>
                                                        </Select>
                                                        <button
                                                            type="submit"
                                                            disabled={matForm.processing}
                                                            className="h-9 rounded-md bg-[var(--accent)] px-3 text-xs font-medium text-white"
                                                        >
                                                            Unggah Materi
                                                        </button>
                                                        <input
                                                            type="url"
                                                            placeholder="Link Video YouTube (https://youtube.com/watch?v=... / youtu.be/...) atau URL referensi"
                                                            value={matForm.data.external_url}
                                                            onChange={(e) => matForm.setData('external_url', e.target.value)}
                                                            className="h-9 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs sm:col-span-4"
                                                        />
                                                        <input
                                                            type="text"
                                                            placeholder="Ringkasan atau catatan materi (opsional)"
                                                            value={matForm.data.description}
                                                            onChange={(e) => matForm.setData('description', e.target.value)}
                                                            className="h-9 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs sm:col-span-2"
                                                        />
                                                        <label className="flex h-9 cursor-pointer items-center rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs text-[var(--text-2)] hover:border-[var(--accent)] sm:col-span-2">
                                                            <input
                                                                type="file"
                                                                onChange={(e) => matForm.setData('file', e.target.files?.[0] ?? null)}
                                                                className="w-full cursor-pointer text-xs file:mr-2.5 file:cursor-pointer file:rounded file:border-0 file:bg-[var(--accent-soft)] file:px-2 file:py-1 file:text-[11px] file:font-medium file:text-[var(--accent)]"
                                                            />
                                                        </label>
                                                        <Select
                                                            value={matForm.data.status}
                                                            onChange={(e) =>
                                                                matForm.setData('status', e.target.value as 'terbit' | 'terjadwal' | 'draf')
                                                            }
                                                            className="h-9 sm:col-span-2"
                                                        >
                                                            <option value="terbit">Status: Langsung Terbit</option>
                                                            <option value="terjadwal">Status: Terjadwal Otomatis</option>
                                                            <option value="draf">Status: Simpan Sebagai Draf</option>
                                                        </Select>
                                                        {matForm.data.status === 'terjadwal' && (
                                                            <input
                                                                type="datetime-local"
                                                                required
                                                                value={matForm.data.published_at}
                                                                onChange={(e) => matForm.setData('published_at', e.target.value)}
                                                                className="h-9 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 font-mono text-xs sm:col-span-2"
                                                            />
                                                        )}
                                                    </form>
                                                )}

                                                {s.materials?.length === 0 ? (
                                                    <p className="text-xs text-[var(--text-3)]">
                                                        Belum ada berkas materi yang diunggah pada pertemuan ini.
                                                    </p>
                                                ) : (
                                                    s.materials.map((m: any) => {
                                                        const ytEmbed = extractYouTubeEmbedUrl(m.external_url);
                                                        const isEmbedOpen = embeddedVideoId === m.id;
                                                        return (
                                                            <div
                                                                key={m.id}
                                                                className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-3"
                                                            >
                                                                <div className="flex flex-wrap items-center justify-between gap-3">
                                                                    <div className="flex items-center gap-2.5">
                                                                        {m.type === 'video' || ytEmbed ? (
                                                                            <Video className="h-4 w-4 text-[var(--info)]" />
                                                                        ) : m.type === 'link' ? (
                                                                            <Link2 className="h-4 w-4 text-[var(--accent)]" />
                                                                        ) : (
                                                                            <FileText className="h-4 w-4 text-[var(--danger)]" />
                                                                        )}
                                                                        <div>
                                                                            <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-[var(--text)]">
                                                                                <span>{m.title}</span>
                                                                                {m.status && m.status !== 'terbit' && (
                                                                                    <StatusBadge
                                                                                        status={m.status === 'terjadwal' ? 'diajukan' : 'draf'}
                                                                                        labelOverride={
                                                                                            m.status === 'terjadwal' && m.published_at
                                                                                                ? `Terjadwal (${formatDateTimeId(m.published_at)})`
                                                                                                : 'Draf'
                                                                                        }
                                                                                    />
                                                                                )}
                                                                                {ytEmbed && (
                                                                                    <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--accent)]">
                                                                                        YouTube Embed
                                                                                    </span>
                                                                                )}
                                                                            </div>
                                                                            <div className="text-[11px] text-[var(--text-3)]">
                                                                                {m.type.toUpperCase()}
                                                                                {m.file_size_kb > 0 ? ` · ${m.file_size_kb} KB` : ''} ·{' '}
                                                                                {m.download_count} akses
                                                                            </div>
                                                                        </div>
                                                                    </div>

                                                                    <div className="flex flex-wrap items-center gap-2">
                                                                        {ytEmbed && (
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => setEmbeddedVideoId(isEmbedOpen ? null : m.id)}
                                                                                className={cn(
                                                                                    'inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors',
                                                                                    isEmbedOpen
                                                                                        ? 'bg-[var(--accent)] text-white'
                                                                                        : 'border border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] hover:bg-[var(--accent)] hover:text-white',
                                                                                )}
                                                                            >
                                                                                <PlayCircle className="h-3.5 w-3.5" />
                                                                                {isEmbedOpen ? 'Tutup Pemutar' : 'Tonton Video di LMS'}
                                                                            </button>
                                                                        )}
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => handleRequestSignedUrl(m.id)}
                                                                            disabled={loadingSignedId === m.id}
                                                                            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border)] px-3 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                                                                        >
                                                                            <Download className="h-3.5 w-3.5" />
                                                                            {loadingSignedId === m.id
                                                                                ? 'Membuat Signed URL...'
                                                                                : signedModal?.materialId === m.id
                                                                                  ? 'Tutup Signed URL'
                                                                                  : 'Buka (Signed URL 5m)'}
                                                                        </button>
                                                                        {canEditClass && m.status !== 'terbit' && (
                                                                            <button
                                                                                type="button"
                                                                                onClick={() =>
                                                                                    router.post(
                                                                                        `/materials/${m.id}/status`,
                                                                                        { status: 'terbit' },
                                                                                        { preserveScroll: true },
                                                                                    )
                                                                                }
                                                                                className="inline-flex h-8 items-center gap-1 rounded-md border border-[var(--success)] bg-[var(--success-soft)] px-2.5 text-xs font-medium text-[var(--success)]"
                                                                            >
                                                                                Terbitkan
                                                                            </button>
                                                                        )}
                                                                        {canEditClass && (
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => router.delete(`/materials/${m.id}`, { preserveScroll: true })}
                                                                                title="Hapus materi"
                                                                                className="inline-flex h-8 items-center gap-1 rounded-md border border-[var(--border)] px-2 text-xs text-[var(--text-3)] hover:border-[var(--danger)] hover:text-[var(--danger)]"
                                                                            >
                                                                                <Trash2 className="h-3.5 w-3.5" />
                                                                            </button>
                                                                        )}
                                                                    </div>
                                                                </div>

                                                                {renderInlineSignedPanel(m.id)}

                                                                {ytEmbed && isEmbedOpen && (
                                                                    <div className="mt-3 overflow-hidden rounded-lg border border-[var(--border)] bg-black">
                                                                        <div className="aspect-video w-full">
                                                                            <iframe
                                                                                src={ytEmbed}
                                                                                title={m.title}
                                                                                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                                                                                allowFullScreen
                                                                                className="h-full w-full border-0"
                                                                            />
                                                                        </div>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        );
                                                    })
                                                )}

                                                {/* Aktivitas Interaktif Pertemuan: Polling Kelas, Tugas/Kuis Terkait & Catatan Belajar */}
                                                <div className="mt-4 space-y-3 border-t border-[var(--border)] pt-3">
                                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                                        <span className="font-mono text-[11px] font-medium text-[var(--text-3)] uppercase">
                                                            Interaksi &amp; Cek Pemahaman Sesi
                                                        </span>
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            {canEditClass && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                        setPollComposerSessionId(
                                                                            pollComposerSessionId === s.id ? null : s.id,
                                                                        )
                                                                    }
                                                                    className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline"
                                                                >
                                                                    <Plus className="h-3.5 w-3.5" />
                                                                    Buat Polling Interaktif
                                                                </button>
                                                            )}
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    threadForm.setData('title', `[Sesi ${s.session_number}] `);
                                                                    setActiveTab('forum');
                                                                }}
                                                                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-2)] hover:text-[var(--accent)]"
                                                            >
                                                                <MessageSquare className="h-3.5 w-3.5" />
                                                                Diskusi Sesi di Forum
                                                            </button>
                                                        </div>
                                                    </div>

                                                    {pollComposerSessionId === s.id && (
                                                        <form
                                                            onSubmit={(e) => {
                                                                e.preventDefault();
                                                                router.post(
                                                                    `/sessions/${s.id}/polls`,
                                                                    {
                                                                        question: pollQuestion,
                                                                        options: pollOptions.filter((o) => o.trim() !== ''),
                                                                    },
                                                                    {
                                                                        preserveScroll: true,
                                                                        onSuccess: () => {
                                                                            setPollQuestion('');
                                                                            setPollComposerSessionId(null);
                                                                        },
                                                                    },
                                                                );
                                                            }}
                                                            className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3 text-xs"
                                                        >
                                                            <input
                                                                type="text"
                                                                required
                                                                placeholder="Pertanyaan polling / cek pemahaman kelas..."
                                                                value={pollQuestion}
                                                                onChange={(e) => setPollQuestion(e.target.value)}
                                                                className="h-8.5 w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs"
                                                            />
                                                            <div className="grid gap-1.5 sm:grid-cols-3">
                                                                {pollOptions.map((opt, idx) => (
                                                                    <input
                                                                        key={idx}
                                                                        type="text"
                                                                        value={opt}
                                                                        onChange={(e) => {
                                                                            const next = [...pollOptions];
                                                                            next[idx] = e.target.value;
                                                                            setPollOptions(next);
                                                                        }}
                                                                        placeholder={`Pilihan ${idx + 1}`}
                                                                        className="h-8 rounded border border-[var(--border)] bg-[var(--bg)] px-2 text-xs"
                                                                    />
                                                                ))}
                                                            </div>
                                                            <div className="flex justify-end gap-2">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setPollComposerSessionId(null)}
                                                                    className="h-7 rounded border border-[var(--border)] px-2.5 text-xs"
                                                                >
                                                                    Batal
                                                                </button>
                                                                <button
                                                                    type="submit"
                                                                    className="h-7 rounded bg-[var(--accent)] px-3 text-xs font-medium text-white"
                                                                >
                                                                    Terbitkan Polling
                                                                </button>
                                                            </div>
                                                        </form>
                                                    )}

                                                    {(sessionPolls[s.id] ?? []).map((poll) => (
                                                        <div key={poll.id} className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3">
                                                            <div className="flex items-start justify-between gap-2">
                                                                <div>
                                                                    <span className="font-mono text-[10px] font-semibold text-[var(--info)] uppercase">
                                                                        Polling Pemahaman · {poll.total_votes} Suara
                                                                    </span>
                                                                    <div className="mt-0.5 text-xs font-semibold text-[var(--text)]">
                                                                        {poll.question}
                                                                    </div>
                                                                </div>
                                                                {canEditClass && (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => router.delete(`/polls/${poll.id}`, { preserveScroll: true })}
                                                                        className="text-[var(--text-3)] hover:text-[var(--danger)]"
                                                                        title="Hapus polling"
                                                                    >
                                                                        <Trash2 className="h-3.5 w-3.5" />
                                                                    </button>
                                                                )}
                                                            </div>
                                                            <div className="mt-2 space-y-1.5">
                                                                {poll.options.map((opt, oIdx) => {
                                                                    const cnt = poll.counts[oIdx] ?? 0;
                                                                    const pct = poll.total_votes > 0 ? Math.round((cnt / poll.total_votes) * 100) : 0;
                                                                    const picked = poll.my_vote === oIdx;
                                                                    return (
                                                                        <button
                                                                            key={oIdx}
                                                                            type="button"
                                                                            onClick={() =>
                                                                                router.post(`/polls/${poll.id}/vote`, { option_index: oIdx }, { preserveScroll: true })
                                                                            }
                                                                            className={cn(
                                                                                'relative block w-full overflow-hidden rounded-md border px-3 py-1.5 text-left text-xs transition-colors',
                                                                                picked
                                                                                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]/35 font-semibold text-[var(--accent)]'
                                                                                    : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text)] hover:border-[var(--accent)]',
                                                                            )}
                                                                        >
                                                                            <div className="absolute inset-y-0 left-0 bg-[var(--accent)]/12 transition-all" style={{ width: `${pct}%` }} />
                                                                            <div className="relative flex items-center justify-between gap-2">
                                                                                <span>{opt}</span>
                                                                                <span className="font-mono text-[11px] tabular-nums">{pct}% ({cnt})</span>
                                                                            </div>
                                                                        </button>
                                                                    );
                                                                })}
                                                            </div>
                                                        </div>
                                                    ))}

                                                    {/* Tugas/Kuis terkait pertemuan ini */}
                                                    {(() => {
                                                        const relAsg = (courseClass.assignments ?? []).filter((a: any) => Number(a.course_session_id) === Number(s.id));
                                                        const relQuiz = (courseClass.quizzes ?? []).filter((q: any) => Number(q.course_session_id) === Number(s.id));
                                                        if (relAsg.length === 0 && relQuiz.length === 0) return null;
                                                        return (
                                                            <div className="flex flex-wrap gap-2">
                                                                {relAsg.map((a: any) => (
                                                                    <Link
                                                                        key={`sa-${a.id}`}
                                                                        href={`/classes/${courseClass.id}/assignments/${a.id}`}
                                                                        className="interactive-row inline-flex items-center gap-1.5 rounded-md border border-[var(--accent)]/35 bg-[var(--accent-soft)]/35 px-2.5 py-1.5 text-[11px] font-medium text-[var(--accent)]"
                                                                    >
                                                                        Tugas: {a.title} →
                                                                    </Link>
                                                                ))}
                                                                {relQuiz.map((q: any) => (
                                                                    <Link
                                                                        key={`sq-${q.id}`}
                                                                        href={`/classes/${courseClass.id}/quizzes/${q.id}`}
                                                                        className="interactive-row inline-flex items-center gap-1.5 rounded-md border border-[var(--info)]/35 bg-[var(--info-soft)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--info)]"
                                                                    >
                                                                        Kuis: {q.title} →
                                                                    </Link>
                                                                ))}
                                                            </div>
                                                        );
                                                    })()}

                                                    {/* Refleksi & Catatan Belajar Pribadi */}
                                                    <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3">
                                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                                            <span className="text-[11px] font-semibold text-[var(--text)]">
                                                                Refleksi &amp; Catatan Belajar Sesi {s.session_number}
                                                            </span>
                                                            <div className="flex flex-wrap gap-1">
                                                                {[
                                                                    { id: 'paham', label: 'Paham' },
                                                                    { id: 'seru', label: 'Menarik' },
                                                                    { id: 'butuh_penjelasan', label: 'Butuh Penjelasan' },
                                                                ].map((rx) => {
                                                                    const curRx = noteDrafts[s.id]?.reaction ?? null;
                                                                    return (
                                                                        <button
                                                                            key={rx.id}
                                                                            type="button"
                                                                            onClick={() =>
                                                                                setNoteDrafts((prev) => ({
                                                                                    ...prev,
                                                                                    [s.id]: {
                                                                                        ...(prev[s.id] ?? { reaction: null, note: '' }),
                                                                                        reaction: rx.id,
                                                                                    },
                                                                                }))
                                                                            }
                                                                            className={cn(
                                                                                'rounded px-2 py-0.5 text-[10.5px] font-medium transition-colors',
                                                                                curRx === rx.id
                                                                                    ? 'bg-[var(--accent)] text-white'
                                                                                    : 'border border-[var(--border)] bg-[var(--bg)] text-[var(--text-2)]',
                                                                            )}
                                                                        >
                                                                            {rx.label}
                                                                        </button>
                                                                    );
                                                                })}
                                                            </div>
                                                        </div>
                                                        <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                                                            <input
                                                                type="text"
                                                                placeholder="Tulis catatan belajar pribadi Anda untuk sesi ini..."
                                                                value={noteDrafts[s.id]?.note ?? ''}
                                                                onChange={(e) =>
                                                                    setNoteDrafts((prev) => ({
                                                                        ...prev,
                                                                        [s.id]: {
                                                                            ...(prev[s.id] ?? { reaction: null, note: '' }),
                                                                            note: e.target.value,
                                                                        },
                                                                    }))
                                                                }
                                                                className="h-8 flex-1 rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs"
                                                            />
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    const d = noteDrafts[s.id] ?? { reaction: null, note: '' };
                                                                    router.post(
                                                                        `/sessions/${s.id}/note`,
                                                                        { reaction: d.reaction, note: d.note },
                                                                        { preserveScroll: true },
                                                                    );
                                                                }}
                                                                className="h-8 shrink-0 rounded bg-[var(--accent)] px-3 text-xs font-medium text-white"
                                                            >
                                                                Simpan Catatan
                                                            </button>
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}

                {/* TAB 2: RPS & BOBOT 100% + KAPRODI VALIDATION */}
                {activeTab === 'rps' && (
                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start [&>*]:min-w-0">
                        <div className="lg:col-span-8">
                            <SectionCard
                                title="Rancangan Pembelajaran Semester (RPS) & Bobot Penilaian"
                                subtitle="Validasi otomatis menjamin total kumulatif bobot kategori tepat 100%"
                                action={
                                    <div className="no-print flex items-center gap-2">
                                        <button
                                            type="button"
                                            onClick={() => window.print()}
                                            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)]"
                                        >
                                            <Printer className="h-3.5 w-3.5" />
                                            Cetak RPS
                                        </button>
                                        <StatusBadge status={courseClass.rps?.status ?? 'draf'} />
                                    </div>
                                }
                            >
                                <div className="space-y-4">
                                    {courseClass.rps?.reviewer_notes && (
                                        <div className="rounded-md border border-[var(--border)] bg-[var(--surface-2)] p-3 text-xs">
                                            <strong className="text-[var(--text)]">Catatan Kaprodi:</strong>{' '}
                                            <span className="text-[var(--text-2)]">{courseClass.rps.reviewer_notes}</span>
                                        </div>
                                    )}

                                    <div>
                                        <label className="block text-xs font-medium text-[var(--text)]">Ringkasan RPS</label>
                                        <textarea
                                            rows={3}
                                            disabled={!canEditClass}
                                            value={rpsForm.data.overview}
                                            onChange={(e) => rpsForm.setData('overview', e.target.value)}
                                            className="mt-1.5 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] p-2.5 text-xs text-[var(--text)] disabled:opacity-75"
                                        />
                                    </div>

                                    <div>
                                        <div className="flex items-center justify-between">
                                            <span className="text-xs font-medium text-[var(--text)]">
                                                Komposisi Bobot Penilaian Akhir
                                            </span>
                                            <span
                                                className={cn(
                                                    'font-mono text-xs font-semibold tabular-nums',
                                                    totalWeight === 100 ? 'text-[var(--success)]' : 'text-[var(--danger)]',
                                                )}
                                            >
                                                Total: {totalWeight}% {totalWeight === 100 ? '✓ Valid' : '(Harus 100%)'}
                                            </span>
                                        </div>
                                        <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-5">
                                            {(['presensi', 'tugas', 'kuis', 'uts', 'uas'] as const).map((key) => (
                                                <div key={key} className="rounded-md border border-[var(--border)] bg-[var(--bg)] p-2.5">
                                                    <label className="block text-[11px] font-medium text-[var(--text-2)] uppercase">
                                                        {key} (%)
                                                    </label>
                                                    <input
                                                        type="number"
                                                        min={0}
                                                        max={100}
                                                        disabled={!canEditClass}
                                                        value={rpsForm.data.weights[key]}
                                                        onChange={(e) =>
                                                            rpsForm.setData('weights', {
                                                                ...rpsForm.data.weights,
                                                                [key]: Number(e.target.value),
                                                            })
                                                        }
                                                        className="mt-1 h-8 w-full rounded border border-[var(--border)] bg-[var(--surface)] px-2 font-mono text-sm font-semibold tabular-nums"
                                                    />
                                                </div>
                                            ))}
                                        </div>
                                        {rpsForm.errors.weights && (
                                            <p className="mt-1.5 text-xs text-[var(--danger)]">{rpsForm.errors.weights}</p>
                                        )}
                                    </div>

                                    {canEditClass && (
                                        <div className="flex flex-wrap gap-2 pt-2">
                                            <button
                                                type="button"
                                                disabled={rpsForm.processing || totalWeight !== 100}
                                                onClick={() => handleSaveRps(false)}
                                                className="h-9 rounded-md border border-[var(--border)] bg-[var(--surface)] px-4 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)] disabled:opacity-50"
                                            >
                                                Simpan Draf RPS
                                            </button>
                                            <button
                                                type="button"
                                                disabled={rpsForm.processing || totalWeight !== 100}
                                                onClick={() => handleSaveRps(true)}
                                                className="h-9 rounded-md bg-[var(--accent)] px-4 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
                                            >
                                                Ajukan Validasi ke Kaprodi
                                            </button>
                                        </div>
                                    )}
                                </div>
                            </SectionCard>
                        </div>

                        <div className="space-y-4 lg:sticky lg:top-20 lg:col-span-4">
                            <SectionCard
                                title="Daftar CPMK"
                                action={
                                    canEditClass && (
                                        <button
                                            type="button"
                                            onClick={() =>
                                                rpsForm.setData('cpmk', [
                                                    ...rpsForm.data.cpmk,
                                                    {
                                                        code: `CPMK-0${rpsForm.data.cpmk.length + 1}`,
                                                        description: '',
                                                    },
                                                ])
                                            }
                                            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline"
                                        >
                                            <Plus className="h-3.5 w-3.5" />
                                            Tambah CPMK
                                        </button>
                                    )
                                }
                            >
                                <div className="space-y-2.5">
                                    {(rpsForm.data.cpmk ?? []).map((item: any, idx: number) => {
                                        const cpmkList = rpsForm.data.cpmk ?? [];
                                        const sessionsAll = courseClass.sessions ?? [];
                                        const matchedSessions = sessionsAll.filter((s: any) =>
                                            String(s.sub_cpmk ?? '').toLowerCase().includes(String(item.code ?? '').toLowerCase()),
                                        );
                                        const linkedSessions =
                                            matchedSessions.length > 0
                                                ? matchedSessions
                                                : sessionsAll.filter(
                                                      (_: any, sIdx: number) => sIdx % Math.max(1, cpmkList.length) === idx,
                                                  );
                                        const doneLinked = linkedSessions.filter((s: any) =>
                                            completedSessionIds.includes(s.id),
                                        ).length;
                                        const cpmkPct =
                                            linkedSessions.length > 0
                                                ? Math.round((doneLinked / linkedSessions.length) * 100)
                                                : 0;

                                        return (
                                            <div key={idx} className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3">
                                                {canEditClass ? (
                                                    <div className="space-y-2">
                                                        <div className="flex items-center justify-between gap-2">
                                                            <input
                                                                type="text"
                                                                value={item.code}
                                                                onChange={(e) => {
                                                                    const next = [...rpsForm.data.cpmk];
                                                                    next[idx] = { ...item, code: e.target.value };
                                                                    rpsForm.setData('cpmk', next);
                                                                }}
                                                                className="h-7 w-28 rounded border border-[var(--border)] bg-[var(--surface)] px-2 font-mono text-[11px] font-semibold text-[var(--accent)]"
                                                            />
                                                            {rpsForm.data.cpmk.length > 1 && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                        rpsForm.setData(
                                                                            'cpmk',
                                                                            rpsForm.data.cpmk.filter((_: any, i: number) => i !== idx),
                                                                        )
                                                                    }
                                                                    className="text-[11px] text-[var(--danger)] hover:underline"
                                                                >
                                                                    Hapus
                                                                </button>
                                                            )}
                                                        </div>
                                                        <textarea
                                                            rows={2}
                                                            value={item.description}
                                                            onChange={(e) => {
                                                                const next = [...rpsForm.data.cpmk];
                                                                next[idx] = { ...item, description: e.target.value };
                                                                rpsForm.setData('cpmk', next);
                                                            }}
                                                            placeholder="Rumusan capaian pembelajaran mata kuliah..."
                                                            className="w-full rounded border border-[var(--border)] bg-[var(--surface)] p-2 text-xs text-[var(--text)]"
                                                        />
                                                    </div>
                                                ) : (
                                                    <>
                                                        <div className="flex items-center justify-between gap-2">
                                                            <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-[var(--accent)]">
                                                                <Award className="h-3.5 w-3.5" />
                                                                {item.code}
                                                            </span>
                                                            <span className="font-mono text-[10.5px] text-[var(--text-3)] tabular-nums">
                                                                {linkedSessions.length} Pertemuan
                                                            </span>
                                                        </div>
                                                        <p className="mt-1 text-xs text-[var(--text-2)]">{item.description}</p>
                                                    </>
                                                )}

                                                {user.role === 'mahasiswa' && linkedSessions.length > 0 && (
                                                    <div className="mt-2.5 border-t border-[var(--border)] pt-2">
                                                        <div className="flex items-center justify-between text-[10.5px] text-[var(--text-3)]">
                                                            <span>Ketercapaian Sesi</span>
                                                            <span className="font-mono font-semibold text-[var(--text-2)] tabular-nums">
                                                                {doneLinked}/{linkedSessions.length} ({cpmkPct}%)
                                                            </span>
                                                        </div>
                                                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-3)]">
                                                            <div
                                                                className="h-full rounded-full bg-[var(--success)] transition-all"
                                                                style={{ width: `${cpmkPct}%` }}
                                                            />
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            </SectionCard>

                            {canReviewRps && (
                                <SectionCard title="Keputusan Validasi Kaprodi" subtitle="Persetujuan atau arahan revisi RPS">
                                    <div className="space-y-3">
                                        <textarea
                                            rows={3}
                                            placeholder="Catatan validasi atau arahan revisi (wajib jika menolak)..."
                                            value={reviewForm.data.reviewer_notes}
                                            onChange={(e) => reviewForm.setData('reviewer_notes', e.target.value)}
                                            className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] p-2.5 text-xs"
                                        />
                                        {reviewForm.errors.reviewer_notes && (
                                            <p className="text-xs text-[var(--danger)]">{reviewForm.errors.reviewer_notes}</p>
                                        )}
                                        <div className="grid grid-cols-2 gap-2">
                                            <button
                                                type="button"
                                                onClick={() => handleKaprodiReview('disetujui')}
                                                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md bg-[var(--success)] px-3 text-xs font-medium text-white"
                                            >
                                                <ShieldCheck className="h-3.5 w-3.5" />
                                                Setujui RPS
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleKaprodiReview('perlu_revisi')}
                                                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md border border-[var(--danger)] bg-[var(--danger-soft)] px-3 text-xs font-medium text-[var(--danger)]"
                                            >
                                                <ShieldAlert className="h-3.5 w-3.5" />
                                                Minta Revisi
                                            </button>
                                        </div>
                                    </div>
                                </SectionCard>
                            )}
                        </div>
                    </div>
                )}

                {/* TAB 3: TUGAS */}
                {activeTab === 'tugas' && (
                    <div className="space-y-4">
                        {canEditClass && (
                            <SectionCard title="Terbitkan Tugas Baru">
                                <form
                                    onSubmit={(e) => {
                                        e.preventDefault();
                                        asgForm.post(`/classes/${courseClass.id}/assignments`);
                                    }}
                                    className="grid gap-3 sm:grid-cols-2"
                                >
                                    <input
                                        type="text"
                                        required
                                        placeholder="Judul tugas"
                                        value={asgForm.data.title}
                                        onChange={(e) => asgForm.setData('title', e.target.value)}
                                        className="h-9 rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 text-xs"
                                    />
                                    <input
                                        type="datetime-local"
                                        required
                                        value={asgForm.data.due_at}
                                        onChange={(e) => asgForm.setData('due_at', e.target.value)}
                                        className="h-9 rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs"
                                    />
                                    <textarea
                                        required
                                        rows={2}
                                        placeholder="Instruksi pengerjaan tugas..."
                                        value={asgForm.data.description}
                                        onChange={(e) => asgForm.setData('description', e.target.value)}
                                        className="rounded-md border border-[var(--border)] bg-[var(--bg)] p-2.5 text-xs sm:col-span-2"
                                    />
                                    <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--text-2)] sm:col-span-2">
                                        <input
                                            type="checkbox"
                                            checked={!asgForm.data.allow_late}
                                            onChange={(e) => asgForm.setData('allow_late', !e.target.checked)}
                                            className="h-4 w-4 accent-[var(--accent)]"
                                        />
                                        <span>Terapkan Tenggat Ketat / Hard Deadline (tolak unggahan lewat batas waktu)</span>
                                    </label>

                                    {/* Custom Rubric Builder */}
                                    <div className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 sm:col-span-2">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <span className="text-xs font-semibold text-[var(--text)]">
                                                Rubrik Penilaian Kustom (Total harus 100%)
                                            </span>
                                            <span
                                                className={cn(
                                                    'rounded px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums',
                                                    totalAsgRubricWeight === 100
                                                        ? 'bg-[var(--success-soft)] text-[var(--success)]'
                                                        : 'bg-[var(--danger-soft)] text-[var(--danger)]',
                                                )}
                                            >
                                                Total Bobot: {totalAsgRubricWeight}%
                                            </span>
                                        </div>
                                        {asgForm.data.rubric.map((row, idx) => (
                                            <div key={idx} className="grid grid-cols-1 items-center gap-2 sm:grid-cols-12">
                                                <input
                                                    type="text"
                                                    required
                                                    placeholder="Nama kriteria (mis. Ketepatan Arsitektur)"
                                                    value={row.criteria}
                                                    onChange={(e) => {
                                                        const next = [...asgForm.data.rubric];
                                                        next[idx] = { ...row, criteria: e.target.value };
                                                        asgForm.setData('rubric', next);
                                                    }}
                                                    className="h-9 rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs sm:col-span-8"
                                                />
                                                <div className="flex gap-2 sm:col-span-4">
                                                    <input
                                                        type="number"
                                                        min={1}
                                                        max={100}
                                                        required
                                                        value={row.weight}
                                                        onChange={(e) => {
                                                            const next = [...asgForm.data.rubric];
                                                            next[idx] = { ...row, weight: Number(e.target.value) };
                                                            asgForm.setData('rubric', next);
                                                        }}
                                                        className="h-9 flex-1 rounded border border-[var(--border)] bg-[var(--surface)] px-2 font-mono text-xs tabular-nums"
                                                    />
                                                    <button
                                                        type="button"
                                                        disabled={asgForm.data.rubric.length <= 1}
                                                        onClick={() => {
                                                            asgForm.setData(
                                                                'rubric',
                                                                asgForm.data.rubric.filter((_, i) => i !== idx),
                                                            );
                                                        }}
                                                        className="h-9 shrink-0 rounded border border-[var(--border)] px-3 text-[11px] text-[var(--danger)] disabled:opacity-40"
                                                    >
                                                        Hapus
                                                    </button>
                                                </div>
                                            </div>
                                        ))}
                                        <button
                                            type="button"
                                            onClick={() =>
                                                asgForm.setData('rubric', [
                                                    ...asgForm.data.rubric,
                                                    { criteria: '', weight: Math.max(5, 100 - totalAsgRubricWeight) },
                                                ])
                                            }
                                            className="inline-flex h-7 items-center gap-1 rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11px] font-medium text-[var(--accent)]"
                                        >
                                            <Plus className="h-3 w-3" />
                                            Tambah Kriteria Rubrik
                                        </button>
                                        {asgForm.errors.rubric && (
                                            <p className="text-xs text-[var(--danger)]">{asgForm.errors.rubric}</p>
                                        )}
                                    </div>

                                    <div className="sm:col-span-2">
                                        <button
                                            type="submit"
                                            disabled={asgForm.processing || totalAsgRubricWeight !== 100}
                                            className="h-9 rounded-md bg-[var(--accent)] px-4 text-xs font-medium text-white disabled:opacity-50"
                                        >
                                            Publikasikan Tugas
                                        </button>
                                    </div>
                                </form>
                            </SectionCard>
                        )}

                        <div className="grid gap-3 sm:grid-cols-2">
                            {courseClass.assignments.map((asg: any) => {
                                const mySub = asg.submissions?.[0];
                                return (
                                    <Link
                                        key={asg.id}
                                        href={`/classes/${courseClass.id}/assignments/${asg.id}`}
                                        className="interactive-card group rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4"
                                    >
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--text-3)]">
                                                <Clock className="h-3 w-3" />
                                                Tenggat: {formatDateTimeId(asg.due_at)}
                                            </span>
                                            {mySub && <StatusBadge status={mySub.status} />}
                                        </div>
                                        <h3 className="mt-2 text-sm font-semibold text-[var(--text)] transition-colors group-hover:text-[var(--accent)]">
                                            {asg.title}
                                        </h3>
                                        <p className="mt-1 line-clamp-2 text-xs text-[var(--text-2)]">{asg.description}</p>
                                        <div className="mt-3 text-xs font-medium text-[var(--accent)] transition-transform group-hover:translate-x-0.5">
                                            {user.role === 'mahasiswa' ? 'Buka & Unggah / Re-upload →' : 'Kelola & Nilai Rubrik →'}
                                        </div>
                                    </Link>
                                );
                            })}
                        </div>
                    </div>
                )}

                {/* TAB 4: KUIS DARING */}
                {activeTab === 'kuis' && (
                    <div className="space-y-4">
                        {canEditClass && (
                            <SectionCard title="Buat Kuis Daring Baru">
                                <form
                                    onSubmit={(e) => {
                                        e.preventDefault();
                                        quizForm.post(`/classes/${courseClass.id}/quizzes`, {
                                            onSuccess: () => quizForm.reset(),
                                        });
                                    }}
                                    className="grid gap-3 sm:grid-cols-4"
                                >
                                    <input
                                        type="text"
                                        required
                                        placeholder="Judul kuis..."
                                        value={quizForm.data.title}
                                        onChange={(e) => quizForm.setData('title', e.target.value)}
                                        className="h-9 rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 text-xs sm:col-span-2"
                                    />
                                    <input
                                        type="number"
                                        min={5}
                                        max={180}
                                        value={quizForm.data.duration_minutes}
                                        onChange={(e) => quizForm.setData('duration_minutes', Number(e.target.value))}
                                        placeholder="Durasi (menit)"
                                        className="h-9 rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs"
                                    />
                                    <button
                                        type="submit"
                                        disabled={quizForm.processing}
                                        className="h-9 rounded-md bg-[var(--accent)] px-4 text-xs font-medium text-white"
                                    >
                                        Buat & Isi Soal
                                    </button>
                                    <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--text-2)] sm:col-span-4">
                                        <label className="flex cursor-pointer items-center gap-2">
                                            <input
                                                type="checkbox"
                                                checked={quizForm.data.shuffle_questions}
                                                onChange={(e) => quizForm.setData('shuffle_questions', e.target.checked)}
                                                className="h-4 w-4 accent-[var(--accent)]"
                                            />
                                            <span>Acak urutan soal per mahasiswa</span>
                                        </label>
                                        <label className="flex cursor-pointer items-center gap-2">
                                            <input
                                                type="checkbox"
                                                checked={quizForm.data.shuffle_options}
                                                onChange={(e) => quizForm.setData('shuffle_options', e.target.checked)}
                                                className="h-4 w-4 accent-[var(--accent)]"
                                            />
                                            <span>Acak pilihan jawaban (PG)</span>
                                        </label>
                                    </div>
                                </form>
                            </SectionCard>
                        )}

                        <div className="grid gap-3 sm:grid-cols-2">
                            {courseClass.quizzes.map((q: any) => {
                                const attempt = q.attempts?.[0];
                                return (
                                    <Link
                                        key={q.id}
                                        href={`/classes/${courseClass.id}/quizzes/${q.id}`}
                                        className="interactive-card group rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4"
                                    >
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="font-mono text-[11px] text-[var(--text-2)]">
                                                Durasi {q.duration_minutes} Menit · {q.questions?.length ?? 0} Soal
                                            </span>
                                            {attempt && <StatusBadge status={attempt.status} />}
                                        </div>
                                        <h3 className="mt-2 text-sm font-semibold text-[var(--text)] transition-colors group-hover:text-[var(--accent)]">
                                            {q.title}
                                        </h3>
                                        <p className="mt-1 line-clamp-2 text-xs text-[var(--text-2)]">{q.instructions}</p>
                                        <div className="mt-3 text-xs font-medium text-[var(--accent)] transition-transform group-hover:translate-x-0.5">
                                            {user.role === 'mahasiswa'
                                                ? attempt?.submitted_at
                                                    ? `Lihat Hasil (Skor ${attempt.total_score}) →`
                                                    : 'Masuk Mode Fokus Kuis →'
                                                : 'Kelola Bank Soal & Koreksi Esai →'}
                                        </div>
                                    </Link>
                                );
                            })}
                        </div>
                    </div>
                )}

                {/* TAB 5: PENGUMUMAN & FORUM DISKUSI */}
                {activeTab === 'forum' && (
                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start [&>*]:min-w-0">
                        <div className="space-y-4 lg:col-span-7">
                            <SectionCard title="Diskusi Kelas">
                                <form
                                    onSubmit={(e) => {
                                        e.preventDefault();
                                        threadForm.post(`/classes/${courseClass.id}/threads`, {
                                            preserveScroll: true,
                                            onSuccess: () => threadForm.reset(),
                                        });
                                    }}
                                    className="mb-5 space-y-2 rounded-md border border-[var(--border)] bg-[var(--bg)] p-3"
                                >
                                    <input
                                        type="text"
                                        required
                                        placeholder="Judul topik diskusi baru..."
                                        value={threadForm.data.title}
                                        onChange={(e) => threadForm.setData('title', e.target.value)}
                                        className="h-9 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-xs"
                                    />
                                    <textarea
                                        required
                                        rows={2}
                                        placeholder="Tuliskan pertanyaan atau pembahasan materi..."
                                        value={threadForm.data.body}
                                        onChange={(e) => threadForm.setData('body', e.target.value)}
                                        className="w-full rounded-md border border-[var(--border)] bg-[var(--surface)] p-2.5 text-xs"
                                    />
                                    <button
                                        type="submit"
                                        disabled={threadForm.processing}
                                        className="h-8 rounded-md bg-[var(--accent)] px-3 text-xs font-medium text-white"
                                    >
                                        Buat Topik Diskusi
                                    </button>
                                </form>

                                <div className="mb-4 flex flex-wrap items-center gap-1.5">
                                    {(
                                        [
                                            ['semua', `Semua (${courseClass.forum_threads?.length ?? 0})`],
                                            ['disematkan', 'Disematkan'],
                                            ['belum_dibalas', 'Belum Terjawab'],
                                        ] as const
                                    ).map(([id, label]) => (
                                        <button
                                            key={id}
                                            type="button"
                                            onClick={() => setThreadFilter(id)}
                                            className={cn(
                                                'h-7 rounded-md px-2.5 text-[11px] font-medium transition-colors',
                                                threadFilter === id
                                                    ? 'bg-[var(--accent)] text-white'
                                                    : 'border border-[var(--border)] bg-[var(--bg)] text-[var(--text-2)] hover:text-[var(--text)]',
                                            )}
                                        >
                                            {label}
                                        </button>
                                    ))}
                                </div>

                                <div className="space-y-4">
                                    {filteredForumThreads.length === 0 ? (
                                        <p className="text-xs text-[var(--text-3)]">Tidak ada topik diskusi pada filter ini.</p>
                                    ) : (
                                        filteredForumThreads.map((t: any) => (
                                            <div
                                                key={t.id}
                                                className={cn(
                                                    'rounded-md border p-4',
                                                    t.is_pinned
                                                        ? 'border-[color-mix(in_srgb,var(--accent)_45%,var(--border))] bg-[var(--accent-soft)]/30'
                                                        : 'border-[var(--border)] bg-[var(--bg)]',
                                                )}
                                            >
                                                <div className="flex flex-wrap items-start justify-between gap-2">
                                                    <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text)]">
                                                        <MessageSquare className="h-4 w-4 shrink-0 text-[var(--accent)]" />
                                                        <span>{t.title}</span>
                                                        {t.is_pinned && (
                                                            <span className="inline-flex items-center gap-1 rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent)]">
                                                                <Pin className="h-2.5 w-2.5" />
                                                                Disematkan
                                                            </span>
                                                        )}
                                                    </div>
                                                    {canEditClass && (
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                router.post(`/threads/${t.id}/toggle-pin`, {}, { preserveScroll: true })
                                                            }
                                                            className="inline-flex h-6 items-center gap-1 rounded border border-[var(--border)] bg-[var(--surface)] px-2 text-[10px] font-medium text-[var(--text-2)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                                                        >
                                                            <Pin className="h-2.5 w-2.5" />
                                                            {t.is_pinned ? 'Lepas Sematan' : 'Sematkan'}
                                                        </button>
                                                    )}
                                                </div>
                                                <div className="mt-1.5 flex items-center gap-2 text-[11px] text-[var(--text-3)]">
                                                    <UserAvatar name={t.author.name} avatarUrl={t.author.avatar_url} size="xs" />
                                                    <span>
                                                        {t.author.name} · {formatDateTimeId(t.created_at)} · {t.replies?.length ?? 0} balasan
                                                    </span>
                                                </div>
                                                <p className="mt-2 text-xs leading-relaxed text-[var(--text-2)]">{t.body}</p>

                                                <div className="mt-3 space-y-2 border-l-2 border-[var(--border)] pl-3">
                                                    {t.replies?.map((r: any) => (
                                                        <div
                                                            key={r.id}
                                                            className={cn(
                                                                'rounded p-2.5 text-xs',
                                                                r.is_verified_answer
                                                                    ? 'border border-[color-mix(in_srgb,var(--success)_40%,transparent)] bg-[var(--success-soft)]/50'
                                                                    : 'bg-[var(--surface)]',
                                                            )}
                                                        >
                                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                                <div className="flex flex-wrap items-center gap-1.5">
                                                                    <UserAvatar name={r.author.name} avatarUrl={r.author.avatar_url} size="xs" />
                                                                    <span className="font-semibold text-[var(--text)]">{r.author.name}</span>
                                                                    {r.is_verified_answer && (
                                                                        <span className="inline-flex items-center gap-1 rounded bg-[var(--success-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--success)]">
                                                                            <CheckCircle2 className="h-2.5 w-2.5" />
                                                                            Jawaban Terverifikasi Dosen
                                                                        </span>
                                                                    )}
                                                                </div>
                                                                {canEditClass && (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() =>
                                                                            router.post(`/replies/${r.id}/toggle-verify`, {}, { preserveScroll: true })
                                                                        }
                                                                        className="rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-2)] hover:border-[var(--success)] hover:text-[var(--success)]"
                                                                    >
                                                                        {r.is_verified_answer ? 'Lepas Solusi' : 'Tandai Solusi'}
                                                                    </button>
                                                                )}
                                                            </div>
                                                            <p className="mt-1 text-[var(--text-2)]">{r.body}</p>
                                                        </div>
                                                    ))}

                                                    <div className="flex gap-2 pt-1">
                                                        <input
                                                            type="text"
                                                            placeholder="Tulis balasan..."
                                                            value={replyMap[t.id] ?? ''}
                                                            onChange={(e) => setReplyMap({ ...replyMap, [t.id]: e.target.value })}
                                                            className="h-8 flex-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs"
                                                        />
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                const text = replyMap[t.id] ?? '';
                                                                if (!text.trim()) return;
                                                                router.post(
                                                                    `/threads/${t.id}/replies`,
                                                                    { body: text },
                                                                    {
                                                                        preserveScroll: true,
                                                                        onSuccess: () => setReplyMap({ ...replyMap, [t.id]: '' }),
                                                                    },
                                                                );
                                                            }}
                                                            className="h-8 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium hover:border-[var(--accent)]"
                                                        >
                                                            Balas
                                                        </button>
                                                    </div>
                                                </div>
                                            </div>
                                        ))
                                    )}
                                </div>
                            </SectionCard>
                        </div>

                        <div className="lg:col-span-5">
                            <SectionCard title="Pengumuman Kelas">
                                {canEditClass && (
                                    <form
                                        onSubmit={(e) => {
                                            e.preventDefault();
                                            announcementForm.post(`/classes/${courseClass.id}/announcements`, {
                                                preserveScroll: true,
                                                onSuccess: () => announcementForm.reset(),
                                            });
                                        }}
                                        className="mb-4 space-y-2 rounded-md border border-[var(--border)] bg-[var(--bg)] p-3"
                                    >
                                        <input
                                            type="text"
                                            required
                                            placeholder="Judul pengumuman kelas..."
                                            value={announcementForm.data.title}
                                            onChange={(e) => announcementForm.setData('title', e.target.value)}
                                            className="h-9 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-xs"
                                        />
                                        <textarea
                                            required
                                            rows={2}
                                            placeholder="Isi pengumuman untuk seluruh peserta kelas..."
                                            value={announcementForm.data.body}
                                            onChange={(e) => announcementForm.setData('body', e.target.value)}
                                            className="w-full rounded-md border border-[var(--border)] bg-[var(--surface)] p-2.5 text-xs"
                                        />
                                        <button
                                            type="submit"
                                            disabled={announcementForm.processing}
                                            className="h-8 rounded-md bg-[var(--accent)] px-3 text-xs font-medium text-white"
                                        >
                                            Publikasikan Pengumuman
                                        </button>
                                    </form>
                                )}

                                <div className="space-y-3">
                                    {courseClass.announcements.map((a: any) => (
                                        <div key={a.id} className="rounded-md border border-[var(--border)] bg-[var(--bg)] p-3">
                                            <div className="text-xs font-semibold text-[var(--text)]">{a.title}</div>
                                            <p className="mt-1 text-xs text-[var(--text-2)]">{a.body}</p>
                                            <div className="mt-2 flex items-center gap-1.5 text-[10px] text-[var(--text-3)]">
                                                <UserAvatar name={a.author.name} avatarUrl={a.author.avatar_url} size="xs" />
                                                <span>
                                                    {a.author.name} · {formatDateTimeId(a.created_at)}
                                                </span>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </SectionCard>
                        </div>
                    </div>
                )}

                {/* TAB 6: PESERTA & PROGRES (ACTIVITY COMPLETION & ANALYTICS) */}
                {activeTab === 'peserta' && user.role !== 'mahasiswa' && (
                    <SectionCard
                        title={`Peserta & Progres Pembelajaran Kelas (${rosterAnalytics.length} Mahasiswa)`}
                        subtitle="Pantau ketuntasan 16 sesi, pengumpulan tugas, persentase kehadiran, dan deteksi dini peserta berisiko"
                    >
                        <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5">
                            <div className="relative min-w-0 flex-1 sm:max-w-sm">
                                <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-[var(--text-3)]" />
                                <input
                                    type="search"
                                    value={rosterSearch}
                                    onChange={(e) => setRosterSearch(e.target.value)}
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
                                        onClick={() => setRosterFilter(f.id)}
                                        className={cn(
                                            'rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors',
                                            rosterFilter === f.id
                                                ? 'bg-[var(--surface)] text-[var(--accent)] shadow-2xs'
                                                : 'text-[var(--text-2)] hover:text-[var(--text)]',
                                        )}
                                    >
                                        {f.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {(() => {
                            const visibleRoster = rosterAnalytics.filter((r) => {
                                if (rosterFilter === 'perhatian' && !r.needs_attention) return false;
                                if (!rosterSearch.trim()) return true;
                                const q = rosterSearch.toLowerCase();
                                return r.name.toLowerCase().includes(q) || r.identifier.toLowerCase().includes(q);
                            });

                            if (visibleRoster.length === 0) {
                                return (
                                    <p className="text-xs text-[var(--text-3)]">
                                        Tidak ada peserta kelas yang sesuai dengan pencarian atau filter.
                                    </p>
                                );
                            }

                            return (
                                <>
                                    {/* Mobile Stacked Cards */}
                                    <div className="space-y-2.5 md:hidden">
                                        {visibleRoster.map((r) => (
                                            <div key={r.id} className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5">
                                                <div className="flex items-start justify-between gap-2">
                                                    <div className="flex min-w-0 items-center gap-2.5">
                                                        <UserAvatar name={r.name} avatarUrl={r.avatar_url} size="sm" />
                                                        <div className="min-w-0">
                                                            <div className="font-mono text-[11px] font-semibold text-[var(--accent)]">
                                                                {r.identifier}
                                                            </div>
                                                            <div className="truncate text-sm font-semibold text-[var(--text)]">{r.name}</div>
                                                        </div>
                                                    </div>
                                                    <StatusBadge
                                                        status={r.needs_attention ? 'pantau' : 'aktif'}
                                                        labelOverride={r.needs_attention ? 'Perlu Perhatian' : 'On-Track'}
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
                                                        <div className="font-mono font-semibold text-[var(--accent)]">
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
                                                {visibleRoster.map((r) => (
                                                    <tr key={r.id}>
                                                        <td className="py-2.5 pr-3 font-mono font-semibold text-[var(--accent)]">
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
                                                        <td className="py-2.5 pr-3 text-right font-mono font-semibold text-[var(--accent)] tabular-nums">
                                                            {r.final_score} ({r.letter_grade})
                                                        </td>
                                                        <td className="py-2.5 text-right">
                                                            <StatusBadge
                                                                status={r.needs_attention ? 'pantau' : 'aktif'}
                                                                labelOverride={r.needs_attention ? 'Perlu Perhatian' : 'On-Track'}
                                                            />
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </>
                            );
                        })()}
                    </SectionCard>
                )}
            </div>
        </AppShell>
    );
}
