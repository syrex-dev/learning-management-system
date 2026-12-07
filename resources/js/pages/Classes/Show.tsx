import React, { useEffect, useRef, useState } from 'react';
import { Head, Link, router, useForm, usePage } from '@inertiajs/react';
import {
    Award,
    BarChart3,
    BookOpen,
    Calendar,
    CheckCircle2,
    ChevronDown,
    ChevronLeft,
    ChevronRight,
    ChevronUp,
    ClipboardCheck,
    Clock,
    Code2,
    Download,
    ExternalLink,
    Eye,
    FileText,
    Headphones,
    Image as ImageIcon,
    Link2,
    Lock,
    MessageSquare,
    Paperclip,
    Pencil,
    Pin,
    Play,
    PlayCircle,
    Plus,
    Presentation,
    Printer,
    Reply,
    Search,
    ShieldAlert,
    ShieldCheck,
    Trash2,
    Users,
    Video,
    X,
} from 'lucide-react';
import AppShell from '@/layouts/AppShell';
import DocumentViewer, { type DocumentPreviewData } from '@/components/DocumentViewer';
import AnnouncementsPanel from '@/components/classroom/AnnouncementsPanel';
import EdomTab, { type EdomData } from '@/components/classroom/EdomTab';
import GamificationTab from '@/components/classroom/GamificationTab';
import QuizzesTab from '@/components/classroom/QuizzesTab';
import RosterAnalyticsTab from '@/components/classroom/RosterAnalyticsTab';
import {
    ConfirmDialog,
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
    myViewedMaterialIds?: number[];
    materialViewCounts?: Record<number, number>;
    programLos?: Array<{ id: number; code: string; description: string }>;
    gamification?: {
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
    };
    edomData?: EdomData;
    openAttendance: {
        id: number;
        session_number: number;
        session_title: string;
        token_code: string;
        checked_in: boolean;
    } | null;
    canEditClass: boolean;
    canUpdateRps?: boolean;
    canReviewRps: boolean;
    isSupervisorView?: boolean;
    canCreateAssignment?: boolean;
    canCreateQuiz?: boolean;
    canCreateAnnouncement?: boolean;
    canParticipateForum?: boolean;
    canCheckInAttendance?: boolean;
    canViewRosterAnalytics?: boolean;
    isStudentView?: boolean;
    initialTab: string;
    classAnalytics: {
        enrolled_count: number;
        avg_score: number;
        avg_attendance: number;
        distribution: Record<string, number>;
        materials_count?: number;
        sessions_with_materials?: number;
        ungraded_submissions_count?: number;
        pending_essays_count?: number;
        attention_count?: number;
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
    rubricTemplates?: Array<{
        id: number;
        user_id: number;
        name: string;
        criteria: Array<{ criteria: string; weight: number }>;
        is_shared: boolean;
    }>;
}

export default function ClassShow({
    courseClass,
    completedSessionIds,
    myViewedMaterialIds = [],
    materialViewCounts = {},
    programLos = [],
    openAttendance,
    canEditClass,
    canUpdateRps = false,
    canReviewRps,
    isSupervisorView = false,
    canCreateAssignment = false,
    canCreateQuiz = false,
    canCreateAnnouncement = false,
    canParticipateForum = false,
    canCheckInAttendance = false,
    canViewRosterAnalytics = false,
    gamification,
    edomData,
    isStudentView,
    initialTab,
    classAnalytics,
    rosterAnalytics = [],
    sessionPolls = {},
    mySessionNotes = {},
    rubricTemplates = [],
}: Props) {
    const { props } = usePage<SharedProps>();
    const user = props.auth.user!;
    const isStudentRole = isStudentView ?? user.role === 'mahasiswa';

    const [activeTab, setActiveTab] = useState<string>(initialTab || 'sesi');
    const [expandedSession, setExpandedSession] = useState<number>(
        courseClass.sessions?.[0]?.id ?? 0,
    );
    const focusStageBodyRef = useRef<HTMLDivElement | null>(null);
    const [signedModal, setSignedModal] = useState<{
        materialId: number;
        url: string;
        expires_at: string;
        label: string;
    } | null>(null);
    const [signedError, setSignedError] = useState<string | null>(null);
    const [copiedSigned, setCopiedSigned] = useState(false);
    const [loadingSignedId, setLoadingSignedId] = useState<number | null>(null);
    const [loadingViewerId, setLoadingViewerId] = useState<number | null>(null);
    const [loadingDownloadId, setLoadingDownloadId] = useState<number | null>(null);
    const [inlineAttToken, setInlineAttToken] = useState('');
    const [checkingInAtt, setCheckingInAtt] = useState(false);
    const [deleteMaterialTarget, setDeleteMaterialTarget] = useState<any | null>(null);
    const [deletePollTarget, setDeletePollTarget] = useState<any | null>(null);
    const [deleteTemplateTarget, setDeleteTemplateTarget] = useState<any | null>(null);
    const [viewerModal, setViewerModal] = useState<{
        material: any;
        previewUrl: string;
        inlineFileUrl?: string | null;
        downloadUrl?: string | null;
        documentPreview?: DocumentPreviewData | null;
    } | null>(null);

    useEffect(() => {
        if (!viewerModal) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                setViewerModal(null);
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [viewerModal]);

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
    const [replyMap, setReplyMap] = useState<Record<number, string>>({});
    const [replyParentMap, setReplyParentMap] = useState<Record<number, { id: number; authorName: string } | null>>({});
    const [replyCodeMap, setReplyCodeMap] = useState<Record<number, string>>({});
    const [replyCodeOpenMap, setReplyCodeOpenMap] = useState<Record<number, boolean>>({});
    const [replyFileMap, setReplyFileMap] = useState<Record<number, File | null>>({});
    const [deleteForumTarget, setDeleteForumTarget] = useState<{
        kind: 'thread' | 'reply';
        id: number;
        label: string;
    } | null>(null);
    const [threadFilter, setThreadFilter] = useState<'semua' | 'disematkan' | 'belum_dibalas'>('semua');
    const [sessionSearch, setSessionSearch] = useState('');
    const [sessionFilter, setSessionFilter] = useState<'all' | 'materials' | 'todo' | 'done'>('all');
    const [studyMode, setStudyMode] = useState<'list' | 'focus'>('list');
    const [focusSessionId, setFocusSessionId] = useState<number>(courseClass.sessions?.[0]?.id ?? 0);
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
    const [showAsgForm, setShowAsgForm] = useState(false);
    const [showThreadForm, setShowThreadForm] = useState(false);

    // New Assignment Form (with Custom Rubric Builder)
    const asgForm = useForm<{
        title: string;
        description: string;
        due_at: string;
        max_score: number;
        attachment: File | null;
        course_session_id: number | string;
        allow_reupload: boolean;
        allow_late: boolean;
        is_group_assignment: boolean;
        rubric: Array<{ criteria: string; weight: number }>;
    }>({
        title: '',
        description: '',
        due_at: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 16),
        max_score: 100,
        attachment: null,
        course_session_id: courseClass.sessions?.[4]?.id ?? '',
        allow_reupload: true,
        allow_late: true,
        is_group_assignment: false,
        rubric: [
            { criteria: 'Ketepatan Konsep & Analisis', weight: 50 },
            { criteria: 'Kelengkapan Implementasi / Bukti', weight: 50 },
        ],
    });

    const totalAsgRubricWeight = asgForm.data.rubric.reduce((sum, r) => sum + Number(r.weight || 0), 0);
    const [rubricTplName, setRubricTplName] = useState('');
    const [rubricTplShared, setRubricTplShared] = useState(true);
    const [savingRubricTpl, setSavingRubricTpl] = useState(false);

    const handleOpenMaterialViewer = async (materialId: number) => {
        setLoadingViewerId(materialId);
        setSignedError(null);
        try {
            const xsrf = getXsrfToken();
            const linkRes = await fetch(`/materials/${materialId}/signed-link`, {
                method: 'POST',
                credentials: 'same-origin',
                headers: {
                    'Content-Type': 'application/json',
                    'X-XSRF-TOKEN': xsrf,
                    'X-Requested-With': 'XMLHttpRequest',
                    Accept: 'application/json',
                },
            });
            if (!linkRes.ok) {
                setSignedError(`Gagal menyiapkan pratinjau materi (HTTP ${linkRes.status}). Silakan muat ulang halaman.`);
                return;
            }
            const linkData = await linkRes.json();
            if (!linkData?.viewer_url) {
                if (linkData?.url) {
                    window.open(linkData.url, '_blank', 'noopener,noreferrer');
                } else {
                    setSignedError('Tautan pratinjau materi tidak tersedia.');
                }
                return;
            }

            const viewerRes = await fetch(linkData.viewer_url, {
                credentials: 'same-origin',
                headers: {
                    'X-Requested-With': 'XMLHttpRequest',
                    Accept: 'application/json',
                },
            });
            if (!viewerRes.ok) {
                setSignedError(`Gagal memuat konten dokumen (HTTP ${viewerRes.status}).`);
                return;
            }
            const payload = await viewerRes.json();
            setViewerModal({
                material: payload.material,
                previewUrl: payload.previewUrl ?? linkData.url,
                inlineFileUrl: payload.inlineFileUrl ?? linkData.inline_url ?? null,
                downloadUrl: payload.downloadUrl ?? linkData.download_url ?? null,
                documentPreview: payload.documentPreview ?? null,
            });
        } catch {
            setSignedError('Koneksi gagal saat membuka pratinjau dokumen.');
        } finally {
            setLoadingViewerId(null);
        }
    };

    const handleDownloadMaterial = async (materialId: number) => {
        setLoadingDownloadId(materialId);
        setSignedError(null);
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
                setSignedError(`Gagal menyiapkan unduhan (HTTP ${res.status}).`);
                return;
            }
            const data = await res.json();
            if (data?.download_url) {
                window.location.href = data.download_url;
            } else if (data?.url) {
                window.open(data.url, '_blank', 'noopener,noreferrer');
            }
        } catch {
            setSignedError('Koneksi gagal saat mengunduh dokumen.');
        } finally {
            setLoadingDownloadId(null);
        }
    };

    const getMaterialMeta = (m: any) => {
        const raw = String(m.file_name || m.external_url || '').toLowerCase();
        const extMatch = raw.match(/\.([a-z0-9]{2,5})(?:$|\?)/i);
        const ext = extMatch ? extMatch[1] : '';

        if (extractYouTubeEmbedUrl(m.external_url) || m.type === 'video' || ['mp4', 'webm', 'ogg'].includes(ext)) {
            return {
                label: 'VIDEO',
                chipCls: 'bg-[var(--surface-2)] text-[var(--text-2)]',
                badgeCls: 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-2)]',
                isDocument: false,
                icon: Video,
            };
        }
        if (m.type === 'audio' || ['mp3', 'wav', 'm4a'].includes(ext)) {
            return {
                label: 'AUDIO',
                chipCls: 'bg-[var(--surface-2)] text-[var(--text-2)]',
                badgeCls: 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-2)]',
                isDocument: false,
                icon: Headphones,
            };
        }
        if (ext === 'pdf' || m.type === 'pdf') {
            return {
                label: 'PDF',
                chipCls: 'bg-[var(--surface-2)] text-[var(--text-2)]',
                badgeCls: 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-2)]',
                isDocument: true,
                icon: FileText,
            };
        }
        if (ext === 'docx' || ext === 'doc' || m.type === 'doc') {
            return {
                label: ext === 'doc' ? 'DOC' : 'DOCX',
                chipCls: 'bg-[var(--surface-2)] text-[var(--text-2)]',
                badgeCls: 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-2)]',
                isDocument: true,
                icon: FileText,
            };
        }
        if (ext === 'pptx' || ext === 'ppt' || m.type === 'slide') {
            return {
                label: ext === 'ppt' ? 'PPT' : 'PPTX',
                chipCls: 'bg-[var(--surface-2)] text-[var(--text-2)]',
                badgeCls: 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-2)]',
                isDocument: true,
                icon: Presentation,
            };
        }
        if (m.type === 'link') {
            return {
                label: 'TAUTAN',
                chipCls: 'bg-[var(--surface-2)] text-[var(--text-2)]',
                badgeCls: 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-2)]',
                isDocument: false,
                icon: Link2,
            };
        }
        return {
            label: (ext || m.type || 'FILE').toUpperCase(),
            chipCls: 'bg-[var(--surface-2)] text-[var(--text-2)]',
            badgeCls: 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-2)]',
            isDocument: true,
            icon: FileText,
        };
    };

    const renderMaterialRow = (m: any, opts?: { showManageControls?: boolean; keyPrefix?: string }) => {
        const ytEmbed = extractYouTubeEmbedUrl(m.external_url);
        const meta = getMaterialMeta(m);
        const TypeIcon = ytEmbed ? PlayCircle : meta.icon;
        const isVideoItem = Boolean(ytEmbed) || meta.label === 'VIDEO';
        const showManage = Boolean(opts?.showManageControls && canEditClass);

        return (
            <div
                key={`${opts?.keyPrefix ?? 'mat'}-${m.id}`}
                className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5 transition-colors hover:border-[color-mix(in_srgb,var(--accent)_35%,var(--border))]"
            >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 flex-1 items-start gap-3 sm:items-center">
                        <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--border)]', meta.chipCls)}>
                            <TypeIcon className="h-4.5 w-4.5" />
                        </span>
                        <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-[var(--text)] sm:text-[13px]">
                                <span className="line-clamp-2 leading-snug">{m.title}</span>
                                <span className={cn('shrink-0 rounded border px-1.5 py-0.5 font-mono text-[9.5px] font-bold', meta.badgeCls)}>
                                    {meta.label}
                                </span>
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
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] text-[var(--text-3)]">
                                {m.file_size_kb > 0 && <span>{m.file_size_kb} KB ·</span>}
                                <span>{m.download_count} akses</span>
                                {isStudentRole && myViewedMaterialIds.includes(m.id) && (
                                    <span className="inline-flex items-center gap-0.5 rounded bg-[var(--success-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--success)]">
                                        <CheckCircle2 className="h-2.5 w-2.5" />
                                        Sudah Dibaca
                                    </span>
                                )}
                                {!isStudentRole && (materialViewCounts[m.id] ?? 0) > 0 && (
                                    <span className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-2)]">
                                        {materialViewCounts[m.id]} mhs membuka
                                    </span>
                                )}
                                {m.description && (
                                    <span className="hidden truncate text-[var(--text-2)] sm:inline">· {m.description}</span>
                                )}
                            </div>
                        </div>
                    </div>

                    <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:shrink-0 sm:gap-1.5">
                        <button
                            type="button"
                            onClick={() => handleOpenMaterialViewer(m.id)}
                            disabled={loadingViewerId === m.id}
                            className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-semibold text-white transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-60 sm:h-8 sm:flex-none"
                        >
                            {isVideoItem ? <PlayCircle className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                            {loadingViewerId === m.id ? 'Membuka...' : isVideoItem ? 'Tonton Video' : 'Lihat Langsung'}
                        </button>
                        {meta.isDocument && (
                            <button
                                type="button"
                                onClick={() => handleDownloadMaterial(m.id)}
                                disabled={loadingDownloadId === m.id}
                                title="Unduh berkas"
                                className="inline-flex h-9 items-center justify-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs font-medium text-[var(--text-2)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)] disabled:opacity-60 sm:h-8 sm:px-2.5"
                            >
                                <Download className="h-3.5 w-3.5" />
                                <span className="sm:inline">{loadingDownloadId === m.id ? '...' : 'Unduh'}</span>
                            </button>
                        )}
                        {canEditClass && (
                            <button
                                type="button"
                                onClick={() => handleRequestSignedUrl(m.id)}
                                disabled={loadingSignedId === m.id}
                                title="Tautan unduhan sementara (5 menit)"
                                className="inline-flex h-9 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs text-[var(--text-2)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)] sm:h-8 sm:px-2"
                            >
                                <ShieldCheck className="h-3.5 w-3.5" />
                            </button>
                        )}
                        {showManage && m.status !== 'terbit' && (
                            <button
                                type="button"
                                onClick={() =>
                                    router.post(`/materials/${m.id}/status`, { status: 'terbit' }, { preserveScroll: true })
                                }
                                className="inline-flex h-9 items-center gap-1 rounded-lg border border-[var(--success)] bg-[var(--success-soft)] px-2.5 text-xs font-medium text-[var(--success)] sm:h-8"
                            >
                                Terbitkan
                            </button>
                        )}
                        {showManage && (
                            <button
                                type="button"
                                onClick={() => setDeleteMaterialTarget(m)}
                                title="Hapus materi"
                                aria-label={`Hapus materi ${m.title}`}
                                className="inline-flex h-9 items-center gap-1 rounded-lg border border-[var(--border)] px-2.5 text-xs text-[var(--text-3)] hover:border-[var(--danger)] hover:text-[var(--danger)] sm:h-8 sm:px-2"
                            >
                                <Trash2 className="h-3.5 w-3.5" />
                            </button>
                        )}
                    </div>
                </div>

                {renderInlineSignedPanel(m.id)}
            </div>
        );
    };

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
                setSignedError(`Gagal membuat tautan unduhan (HTTP ${res.status}). Silakan muat ulang halaman.`);
                return;
            }
            const data = await res.json();
            if (!data?.url) {
                setSignedError('Tautan unduhan tidak valid.');
                return;
            }
            setSignedModal({
                materialId,
                url: data.url,
                expires_at: data.expires_at,
                label: data.label,
            });
        } catch {
            setSignedError('Koneksi gagal saat membuat tautan unduhan.');
        } finally {
            setLoadingSignedId(null);
        }
    };

    const renderInlineSignedPanel = (materialId: number) => {
        if (!signedModal || signedModal.materialId !== materialId) return null;
        const isStudent = isStudentRole;
        return (
            <div className="mt-3 rounded-xl border border-[color-mix(in_srgb,var(--accent)_35%,var(--border))] bg-[var(--accent-soft)]/50 p-3">
                <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-fg)]">
                            <ShieldCheck className="h-4 w-4 shrink-0" />
                            <span>
                                {isStudent
                                    ? 'Berkas siap diakses · tautan aktif selama 5 menit'
                                    : 'Tautan dokumen sementara · berlaku 5 menit'}
                            </span>
                        </div>
                        {!isStudent && (
                            <div className="mt-1 truncate font-mono text-[11px] text-[var(--text-2)]">{signedModal.url}</div>
                        )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                        <a
                            href={signedModal.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
                        >
                            <ExternalLink className="h-3.5 w-3.5" />
                            {isStudent ? 'Buka / Unduh Sekarang' : 'Buka Dokumen'}
                        </a>
                        {!isStudent && (
                            <button
                                type="button"
                                onClick={async () => {
                                    await navigator.clipboard?.writeText(signedModal.url);
                                    setCopiedSigned(true);
                                }}
                                className="h-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)]"
                            >
                                {copiedSigned ? 'Tersalin!' : 'Salin Link'}
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={() => setSignedModal(null)}
                            className="h-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs text-[var(--text-2)] hover:text-[var(--text)]"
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
        { id: 'rps', label: isStudentRole ? 'Silabus & Bobot Nilai' : 'RPS & Bobot Nilai' },
        { id: 'tugas', label: `Tugas (${courseClass.assignments?.length ?? 0})` },
        { id: 'kuis', label: `Kuis (${courseClass.quizzes?.length ?? 0})` },
        { id: 'forum', label: 'Pengumuman & Forum' },
        ...(canViewRosterAnalytics
            ? [{ id: 'peserta', label: `Peserta & Progres (${classAnalytics?.enrolled_count ?? rosterAnalytics.length})` }]
            : []),
        ...(gamification?.enabled || canEditClass
            ? [{ id: 'gamifikasi', label: gamification?.enabled ? 'Peringkat XP' : 'Gamifikasi (Nonaktif)' }]
            : []),
        ...(edomData?.can_submit || edomData?.can_view_summary
            ? [{ id: 'edom', label: 'Evaluasi EDOM' }]
            : []),
    ];

    return (
        <AppShell>
            <Head title={`${courseClass.code} - ${courseClass.course.name}`} />

            <div className="w-full min-w-0 space-y-4 py-1 sm:space-y-5 sm:py-2">
                <PageHeader
                    breadcrumbs={[
                        { label: 'Beranda', href: '/dashboard' },
                        { label: isStudentRole ? 'Mata Kuliah Saya' : 'Ruang Kuliah', href: '/classes' },
                        { label: `Kelas ${courseClass.code}` },
                    ]}
                    title={courseClass.course.name}
                    description={`${courseClass.dosen.name} · ${courseClass.schedule_day}, ${courseClass.schedule_time} · ${courseClass.room}`}
                    showDescription
                    actions={
                        <div className="flex flex-wrap items-center gap-2">
                            {Object.keys(mySessionNotes ?? {}).length > 0 && (
                                <a
                                    href={`/classes/${courseClass.id}/notes/export`}
                                    className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-2)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                >
                                    <Download className="h-3.5 w-3.5" />
                                    Unduh Catatan (.md)
                                </a>
                            )}
                            <span className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-mono text-xs text-[var(--text-2)] tabular-nums">
                                {courseClass.course.sks} SKS
                            </span>
                            {!isStudentRole && <StatusBadge status={courseClass.rps?.status ?? 'draf'} />}
                        </div>
                    }
                />

                {isSupervisorView && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[color-mix(in_srgb,var(--accent)_35%,var(--border))] bg-[var(--accent-soft)]/40 px-4 py-2.5 text-xs">
                        <div className="flex min-w-0 items-center gap-2.5 text-[var(--text)]">
                            <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--accent-fg)]" />
                            <span>
                                <strong className="font-semibold text-[var(--accent-fg)]">
                                    {activeTab === 'rps' ? 'Mode Validasi RPS (Kaprodi):' : 'Mode Supervisi Kaprodi:'}
                                </strong>{' '}
                                {activeTab === 'rps' ? (
                                    <>
                                        Periksa ringkasan RPS, bobot penilaian <strong>100%</strong>, CPMK, &amp; 16 pertemuan kelas{' '}
                                        <strong>{courseClass.code}</strong>, lalu tetapkan keputusan di panel kanan.
                                    </>
                                ) : (
                                    <>
                                        Meninjau kelas binaan <strong>{courseClass.dosen?.name}</strong> (audit pertemuan, peserta, &amp; capaian mutu).
                                    </>
                                )}
                            </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                            <Link
                                href="/classes"
                                className="inline-flex h-7.5 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11px] font-medium text-[var(--text)] hover:border-[var(--accent)]"
                            >
                                <ChevronLeft className="h-3.5 w-3.5" />
                                Antrean Validasi
                            </Link>
                            {activeTab !== 'rps' && (
                                <button
                                    type="button"
                                    onClick={() => setActiveTab('rps')}
                                    className="inline-flex h-7.5 items-center gap-1 rounded-lg bg-[var(--accent)] px-3 text-[11px] font-semibold text-white hover:bg-[var(--accent-hover)]"
                                >
                                    Buka Validasi RPS →
                                </button>
                            )}
                        </div>
                    </div>
                )}

                {/* Analitik Kelas Ringkas (disembunyikan di tab RPS Kaprodi agar fokus ke dokumen & keputusan validasi) */}
                {canViewRosterAnalytics && classAnalytics && !(isSupervisorView && activeTab === 'rps') && (() => {
                    const sessionsMat = classAnalytics.sessions_with_materials ?? 0;
                    const matPct = Math.min(100, Math.round((sessionsMat / Math.max(1, totalSessions)) * 100));
                    const pendingQueue =
                        (classAnalytics.ungraded_submissions_count ?? 0) + (classAnalytics.pending_essays_count ?? 0);
                    const totalGradedDist = Object.values(classAnalytics.distribution ?? {}).reduce(
                        (sum, v) => sum + Number(v || 0),
                        0,
                    );
                    const scoreColor =
                        classAnalytics.avg_score >= 75
                            ? 'bg-[var(--success)]'
                            : classAnalytics.avg_score >= 60
                              ? 'bg-[var(--accent)]'
                              : 'bg-[var(--warning)]';
                    const scoreLabel =
                        classAnalytics.avg_score >= 75
                            ? 'Mutu kelas baik'
                            : classAnalytics.avg_score >= 60
                              ? 'Capaian cukup'
                              : 'Perlu pendampingan';
                    const attPct = Math.min(100, Math.max(0, Number(classAnalytics.avg_attendance || 0)));

                    return (
                        <div className="card-surface grid divide-y divide-[var(--border)] overflow-hidden rounded-xl sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4">
                            {/* 1. Peserta & Kesiapan Materi */}
                            <div className="flex flex-col justify-between gap-3 p-4">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-3)]">
                                        <Users className="h-3.5 w-3.5 text-[var(--accent-fg)]" />
                                        Peserta Aktif
                                    </span>
                                    {(classAnalytics.attention_count ?? 0) > 0 && (
                                        <button
                                            type="button"
                                            onClick={() => setActiveTab('peserta')}
                                            className="rounded-md bg-[var(--warning-soft)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--warning)] transition-colors hover:brightness-95"
                                        >
                                            {classAnalytics.attention_count} perlu pantau
                                        </button>
                                    )}
                                </div>
                                <div className="flex items-baseline gap-1.5">
                                    <span className="font-mono text-2xl font-bold tracking-tight text-[var(--text)] tabular-nums">
                                        {classAnalytics.enrolled_count}
                                    </span>
                                    <span className="text-xs font-medium text-[var(--text-3)]">Mahasiswa</span>
                                </div>
                                <div className="space-y-1.5">
                                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-2)]">
                                        <div
                                            className="h-full rounded-full bg-[var(--accent)] transition-all"
                                            style={{ width: `${matPct}%` }}
                                        />
                                    </div>
                                    <div className="flex items-center justify-between text-[10.5px] text-[var(--text-3)] tabular-nums">
                                        <span>Sesi bermateri</span>
                                        <span className="font-mono font-medium text-[var(--text-2)]">
                                            {sessionsMat}/{totalSessions} ({matPct}%)
                                        </span>
                                    </div>
                                </div>
                            </div>

                            {/* 2. Rata-rata Nilai & Antrean */}
                            <div className="flex flex-col justify-between gap-3 p-4">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-3)]">
                                        <Award className="h-3.5 w-3.5 text-[var(--info)]" />
                                        Rata-rata Nilai
                                    </span>
                                    {pendingQueue > 0 && (
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setActiveTab((classAnalytics.ungraded_submissions_count ?? 0) > 0 ? 'tugas' : 'kuis')
                                            }
                                            className="rounded-md bg-[var(--accent-soft)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--accent-fg)] transition-colors hover:underline"
                                        >
                                            {pendingQueue} antrean nilai
                                        </button>
                                    )}
                                </div>
                                <div className="flex items-baseline gap-1.5">
                                    <span className="font-mono text-2xl font-bold tracking-tight text-[var(--text)] tabular-nums">
                                        {classAnalytics.avg_score}
                                    </span>
                                    <span className="font-mono text-xs text-[var(--text-3)]">/ 100</span>
                                </div>
                                <div className="space-y-1.5">
                                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-2)]">
                                        <div
                                            className={cn('h-full rounded-full transition-all', scoreColor)}
                                            style={{ width: `${Math.min(100, Math.max(0, Number(classAnalytics.avg_score || 0)))}%` }}
                                        />
                                    </div>
                                    <div className="flex items-center justify-between text-[10.5px] text-[var(--text-3)]">
                                        <span>{scoreLabel}</span>
                                        <span className="font-mono text-[var(--text-2)]">Bobot RPS</span>
                                    </div>
                                </div>
                            </div>

                            {/* 3. Kehadiran Kelas */}
                            <div className="flex flex-col justify-between gap-3 p-4">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-3)]">
                                        <CheckCircle2 className="h-3.5 w-3.5 text-[var(--success)]" />
                                        Rata-rata Kehadiran
                                    </span>
                                    {openAttendance && (
                                        <Link
                                            href="/attendance"
                                            className="inline-flex items-center gap-1 rounded-md bg-[var(--success-soft)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--success)] hover:underline"
                                        >
                                            <span className="h-1.5 w-1.5 rounded-full bg-[var(--success)]" />
                                            Sesi {openAttendance.session_number} aktif
                                        </Link>
                                    )}
                                </div>
                                <div className="flex items-baseline justify-between gap-2">
                                    <span className="font-mono text-2xl font-bold tracking-tight text-[var(--text)] tabular-nums">
                                        {attPct}%
                                    </span>
                                    {!isSupervisorView && (
                                        <Link
                                            href="/attendance"
                                            className="rounded-md border border-[var(--border)] bg-[var(--bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-fg)] transition-colors hover:border-[var(--accent)]"
                                        >
                                            Presensi →
                                        </Link>
                                    )}
                                </div>
                                <div className="space-y-1.5">
                                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-2)]">
                                        <div
                                            className={cn(
                                                'h-full rounded-full transition-all',
                                                attPct >= 75 ? 'bg-[var(--success)]' : 'bg-[var(--warning)]',
                                            )}
                                            style={{ width: `${attPct}%` }}
                                        />
                                    </div>
                                    <div className="flex items-center justify-between text-[10.5px] text-[var(--text-3)] tabular-nums">
                                        <span>Target minimal</span>
                                        <span className={cn('font-mono font-medium', attPct >= 75 ? 'text-[var(--success)]' : 'text-[var(--warning)]')}>
                                            {attPct >= 75 ? 'Memenuhi (≥75%)' : 'Di bawah 75%'}
                                        </span>
                                    </div>
                                </div>
                            </div>

                            {/* 4. Sebaran Mutu Kelas */}
                            <div className="flex flex-col justify-between gap-2 p-4">
                                <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-[var(--text-3)]">
                                    <span className="inline-flex items-center gap-1.5">
                                        <BarChart3 className="h-3.5 w-3.5 text-[var(--accent-fg)]" />
                                        Sebaran Mutu
                                    </span>
                                    <span className="font-mono text-[10.5px] text-[var(--text-3)] tabular-nums">
                                        {totalGradedDist} nilai
                                    </span>
                                </div>
                                <GradeDistributionBars distribution={classAnalytics.distribution} />
                            </div>
                        </div>
                    );
                })()}

                {signedError && (
                    <div className="rounded-lg border border-[color-mix(in_srgb,var(--danger)_35%,transparent)] bg-[var(--danger-soft)] px-4 py-2.5 text-xs font-medium text-[var(--danger)]">
                        {signedError}
                    </div>
                )}

                {/* Open Attendance Quick Banner for Student */}
                {openAttendance && canCheckInAttendance && (
                    <div className="flex flex-col gap-3 rounded-xl border border-[color-mix(in_srgb,var(--accent)_35%,var(--border))] bg-[var(--accent-soft)]/35 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0 text-xs">
                            <strong className="text-[var(--text)]">
                                Presensi Sesi {openAttendance.session_number} sedang dibuka:
                            </strong>{' '}
                            <span className="text-[var(--text-2)]">{openAttendance.session_title}</span>
                        </div>
                        {openAttendance.checked_in ? (
                            <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold text-[var(--success)]">
                                <CheckCircle2 className="h-4 w-4" /> Hadir Tercatat
                            </span>
                        ) : (
                            <div className="flex flex-wrap items-center gap-2">
                                <input
                                    type="text"
                                    value={inlineAttToken}
                                    onChange={(e) => setInlineAttToken(e.target.value.toUpperCase())}
                                    placeholder="Masukkan token dosen..."
                                    aria-label="Kode token presensi"
                                    className="h-9 min-w-0 flex-1 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 font-mono text-xs uppercase focus:border-[var(--accent)] focus:outline-none sm:w-44 sm:flex-none"
                                />
                                {openAttendance.token_code && (
                                    <button
                                        type="button"
                                        onClick={() => setInlineAttToken(String(openAttendance.token_code))}
                                        className="h-9 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 font-mono text-[11px] font-semibold text-[var(--accent-fg)] hover:border-[var(--accent)]"
                                    >
                                        Demo: {openAttendance.token_code}
                                    </button>
                                )}
                                <button
                                    type="button"
                                    disabled={checkingInAtt || !inlineAttToken.trim()}
                                    onClick={() =>
                                        router.post(
                                            `/attendance/${openAttendance.id}/checkin`,
                                            { token_code: inlineAttToken.trim() },
                                            {
                                                preserveScroll: true,
                                                onStart: () => setCheckingInAtt(true),
                                                onFinish: () => setCheckingInAtt(false),
                                            },
                                        )
                                    }
                                    className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
                                >
                                    {checkingInAtt ? 'Mencatat...' : 'Catat Hadir'}
                                </button>
                            </div>
                        )}
                    </div>
                )}

                {/* Underline Tab Bar */}
                <div className="flex gap-1 overflow-x-auto border-b border-[var(--border)] pb-px">
                    {tabs.map((tab) => (
                        <button
                            key={tab.id}
                            type="button"
                            onClick={() => setActiveTab(tab.id)}
                            className={cn(
                                'shrink-0 border-b-2 px-3.5 py-2.5 text-xs whitespace-nowrap transition-colors',
                                activeTab === tab.id
                                    ? 'border-[var(--accent)] font-semibold text-[var(--accent-fg)]'
                                    : 'border-transparent font-medium text-[var(--text-2)] hover:text-[var(--text)]',
                            )}
                        >
                            {tab.label}
                        </button>
                    ))}
                </div>

                {/* TAB 1: 16 PERTEMUAN & MATERI */}
                {activeTab === 'sesi' && (() => {
                    const showPhaseHeaders = !sessionSearch.trim() && sessionFilter === 'all';
                    const phaseTitleFor = (num: number): string | null => {
                        if (!showPhaseHeaders) return null;
                        if (num === 1) return 'Bagian 1 · Materi Dasar & Praktikum (Sesi 1-7)';
                        if (num === 8) return 'Evaluasi Tengah Semester (UTS)';
                        if (num === 9) return 'Bagian 2 · Penerapan & Proyek (Sesi 9-15)';
                        if (num === 16) return 'Evaluasi Akhir Semester (UAS)';
                        return null;
                    };

                    const visibleSessions = (courseClass.sessions ?? []).filter((s: any) => {
                        const q = sessionSearch.toLowerCase().trim();
                        const matchesQ =
                            !q ||
                            String(s.title ?? '').toLowerCase().includes(q) ||
                            String(s.sub_cpmk ?? '').toLowerCase().includes(q) ||
                            (s.materials ?? []).some((m: any) => String(m.title ?? '').toLowerCase().includes(q));
                        if (!matchesQ) return false;
                        if (sessionFilter === 'materials') return (s.materials ?? []).length > 0;
                        if (sessionFilter === 'done') return completedSessionIds.includes(s.id);
                        if (sessionFilter === 'todo') return !completedSessionIds.includes(s.id);
                        return true;
                    });

                    return (
                    <div className="space-y-3">
                        {user.role === 'mahasiswa' && (
                            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-4">
                                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-center justify-between gap-2 text-xs">
                                            <span className="font-semibold text-[var(--text)]">
                                                Progres Pembelajaran ({completedCount}/{totalSessions} Sesi)
                                            </span>
                                            <span className="font-mono font-bold text-[var(--accent-fg)] tabular-nums">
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
                                            onClick={() => {
                                                setExpandedSession(nextUncompletedSession.id);
                                                setFocusSessionId(nextUncompletedSession.id);
                                                if (studyMode === 'list') {
                                                    setTimeout(() => {
                                                        document
                                                            .getElementById(`session-${nextUncompletedSession.id}`)
                                                            ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                                                    }, 60);
                                                }
                                            }}
                                            className="inline-flex h-9 w-full shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)] sm:w-auto"
                                        >
                                            <Play className="h-3.5 w-3.5" />
                                            {studyMode === 'focus' && focusSessionId === nextUncompletedSession.id
                                                ? `Aktif: Sesi ${nextUncompletedSession.session_number}`
                                                : `Lanjutkan Sesi ${nextUncompletedSession.session_number}`}
                                        </button>
                                    ) : (
                                        <span className="inline-flex h-9 w-full shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[var(--success-soft)] px-3 text-xs font-semibold text-[var(--success)] sm:w-auto">
                                            <CheckCircle2 className="h-4 w-4" />
                                            Seluruh 16 Sesi Tuntas!
                                        </span>
                                    )}
                                </div>
                            </div>
                        )}

                        <div className="flex flex-col gap-2.5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3">
                            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                                <div className="relative w-full sm:max-w-xs">
                                    <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-[var(--text-3)]" />
                                    <input
                                        type="search"
                                        value={sessionSearch}
                                        onChange={(e) => setSessionSearch(e.target.value)}
                                        placeholder="Cari topik atau materi pertemuan..."
                                        className="h-9 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] pr-3 pl-8.5 text-xs text-[var(--text)] focus:border-[var(--accent)] focus:outline-none sm:h-8.5"
                                    />
                                </div>

                                <div className="grid w-full grid-cols-2 rounded-xl border border-[var(--border)] bg-[var(--surface-2)]/70 p-0.5 text-[11px] sm:inline-flex sm:w-auto">
                                    <button
                                        type="button"
                                        onClick={() => setStudyMode('list')}
                                        className={cn(
                                            'rounded-lg px-2.5 py-1.5 font-semibold transition-colors sm:py-1',
                                            studyMode === 'list' ? 'bg-[var(--surface)] text-[var(--accent-fg)] shadow-2xs' : 'text-[var(--text-2)]',
                                        )}
                                    >
                                        Semua Pertemuan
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
                                            'rounded-lg px-2.5 py-1.5 font-semibold transition-colors sm:py-1',
                                            studyMode === 'focus' ? 'bg-[var(--surface)] text-[var(--accent-fg)] shadow-2xs' : 'text-[var(--text-2)]',
                                        )}
                                    >
                                        Fokus Per Sesi
                                    </button>
                                </div>
                            </div>

                            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible sm:pb-0">
                                {(
                                    [
                                        ['all', 'Semua'],
                                        ['materials', 'Ada Materi'],
                                        ...(user.role === 'mahasiswa'
                                            ? [
                                                  ['todo', 'Belum Selesai'] as const,
                                                  ['done', 'Selesai'] as const,
                                              ]
                                            : []),
                                    ] as Array<['all' | 'materials' | 'todo' | 'done', string]>
                                ).map(([fId, fLabel]) => (
                                    <button
                                        key={fId}
                                        type="button"
                                        onClick={() => setSessionFilter(fId)}
                                        className={cn(
                                            'h-8 shrink-0 rounded-lg px-2.5 text-[11px] font-semibold transition-colors',
                                            sessionFilter === fId
                                                ? 'bg-[var(--accent)] text-white'
                                                : 'border border-[var(--border)] bg-[var(--bg)] text-[var(--text-2)] hover:text-[var(--text)]',
                                        )}
                                    >
                                        {fLabel}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {studyMode === 'focus' && (() => {
                            const activeSess =
                                courseClass.sessions.find((x: any) => x.id === focusSessionId) ??
                                visibleSessions[0] ??
                                courseClass.sessions[0];
                            if (!activeSess) return null;
                            const isDoneFocus = completedSessionIds.includes(activeSess.id);
                            const isExamFocus = activeSess.session_number === 8 || activeSess.session_number === 16;
                            const prevFocus = courseClass.sessions.find((ps: any) => ps.session_number === activeSess.session_number - 1) ?? null;
                            const nextFocus = courseClass.sessions.find((ns: any) => ns.session_number === activeSess.session_number + 1) ?? null;
                            const isLockedFocus =
                                user.role === 'mahasiswa' &&
                                Boolean(activeSess.requires_previous && prevFocus && !completedSessionIds.includes(prevFocus.id));
                            const linkedAsg = (courseClass.assignments ?? []).filter((a: any) => Number(a.course_session_id) === Number(activeSess.id));
                            const linkedQuiz = (courseClass.quizzes ?? []).filter((q: any) => Number(q.course_session_id) === Number(activeSess.id));
                            const pollsForFocus = sessionPolls[activeSess.id] ?? [];
                            const draftFocus = noteDrafts[activeSess.id] ?? { reaction: null, note: '' };
                            const activeMats = activeSess.materials ?? [];
                            const focusStageLabel =
                                activeSess.session_number <= 7
                                    ? 'Bagian 1 · Materi Dasar'
                                    : activeSess.session_number === 8
                                      ? 'Evaluasi Tengah Semester'
                                      : activeSess.session_number <= 15
                                        ? 'Bagian 2 · Penerapan'
                                        : 'Evaluasi Akhir Semester';

                            return (
                                <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-stretch [&>*]:min-w-0">
                                    {/* Mobile Compact Session Picker */}
                                    <div className="lg:hidden">
                                        <Select
                                            value={activeSess.id}
                                            onChange={(e) => setFocusSessionId(Number(e.target.value))}
                                            aria-label="Pilih pertemuan"
                                            className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium"
                                        >
                                            {(visibleSessions.length > 0 ? visibleSessions : courseClass.sessions).map((item: any) => (
                                                <option key={`m-focus-${item.id}`} value={item.id}>
                                                    Sesi {String(item.session_number).padStart(2, '0')}: {item.title}
                                                    {completedSessionIds.includes(item.id) ? ' (Selesai)' : ''}
                                                </option>
                                            ))}
                                        </Select>
                                    </div>

                                    {/* Left Rail: Grouped 16-Session Curriculum Navigator */}
                                    <div className="hidden lg:col-span-4 lg:flex lg:flex-col">
                                        <section className="card-surface flex flex-col overflow-hidden rounded-xl lg:h-[660px]">
                                            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border)] px-4 py-3">
                                                <div className="min-w-0">
                                                    <h2 className="text-sm font-semibold text-[var(--text)]">
                                                        Daftar Pertemuan
                                                    </h2>
                                                    <p className="mt-0.5 text-[11px] text-[var(--text-3)]">
                                                        {user.role === 'mahasiswa'
                                                            ? `${completedCount} dari ${totalSessions} sesi selesai`
                                                            : `${courseClass.sessions.length} pertemuan terstruktur`}
                                                    </p>
                                                </div>
                                                <span className="rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--text-2)]">
                                                    {visibleSessions.length}/{courseClass.sessions.length}
                                                </span>
                                            </div>

                                            <div className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2.5">
                                                {visibleSessions.length === 0 ? (
                                                    <div className="rounded-xl border border-dashed border-[var(--border)] p-4 text-center text-xs text-[var(--text-3)]">
                                                        Tidak ada pertemuan yang cocok dengan filter.
                                                    </div>
                                                ) : (
                                                    visibleSessions.map((item: any) => {
                                                        const isSelected = activeSess.id === item.id;
                                                        const doneItem = completedSessionIds.includes(item.id);
                                                        const itemPrev = courseClass.sessions.find((ps: any) => ps.session_number === item.session_number - 1) ?? null;
                                                        const itemLocked =
                                                            user.role === 'mahasiswa' &&
                                                            Boolean(item.requires_previous && itemPrev && !completedSessionIds.includes(itemPrev.id));
                                                        const isExamItem = item.session_number === 8 || item.session_number === 16;
                                                        const matCount = (item.materials ?? []).length;
                                                        const hasEval =
                                                            (courseClass.assignments ?? []).some((a: any) => Number(a.course_session_id) === Number(item.id)) ||
                                                            (courseClass.quizzes ?? []).some((q: any) => Number(q.course_session_id) === Number(item.id));
                                                        const phase = phaseTitleFor(item.session_number);

                                                        return (
                                                            <React.Fragment key={`focus-nav-${item.id}`}>
                                                                {phase && (
                                                                    <div className="px-2 pt-2.5 pb-1 text-[11px] font-medium text-[var(--text-3)] first:pt-0.5">
                                                                        {phase}
                                                                    </div>
                                                                )}
                                                                <button
                                                                    type="button"
                                                                    onClick={() => {
                                                                        setFocusSessionId(item.id);
                                                                        focusStageBodyRef.current?.scrollTo({ top: 0 });
                                                                    }}
                                                                    className={cn(
                                                                        'group flex w-full items-start justify-between gap-2 rounded-xl border px-2.5 py-2 text-left text-xs transition-all',
                                                                        isSelected
                                                                            ? 'border-[var(--accent)] bg-[var(--accent-soft)]/60 shadow-2xs'
                                                                            : 'border-transparent hover:border-[var(--border)] hover:bg-[var(--bg)]',
                                                                    )}
                                                                >
                                                                    <div className="flex min-w-0 items-start gap-2.5">
                                                                        <span
                                                                            className={cn(
                                                                                'mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg font-mono text-[10.5px] font-bold transition-colors',
                                                                                isSelected
                                                                                    ? 'bg-[var(--accent)] text-white'
                                                                                    : doneItem
                                                                                      ? 'bg-[var(--success-soft)] text-[var(--success)]'
                                                                                      : itemLocked
                                                                                        ? 'bg-[var(--surface-2)] text-[var(--text-3)]'
                                                                                        : isExamItem
                                                                                          ? 'bg-[var(--warning-soft)] text-[var(--warning)]'
                                                                                          : 'bg-[var(--surface-2)] text-[var(--text-2)]',
                                                                            )}
                                                                        >
                                                                            {itemLocked ? (
                                                                                <Lock className="h-3 w-3" />
                                                                            ) : (
                                                                                String(item.session_number).padStart(2, '0')
                                                                            )}
                                                                        </span>
                                                                        <div className="min-w-0 flex-1">
                                                                            <div
                                                                                className={cn(
                                                                                    'line-clamp-2 leading-snug',
                                                                                    isSelected
                                                                                        ? 'font-semibold text-[var(--accent-fg)]'
                                                                                        : 'font-medium text-[var(--text)]',
                                                                                )}
                                                                            >
                                                                                {item.title}
                                                                            </div>
                                                                            {(matCount > 0 || hasEval) && (
                                                                                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-[var(--text-3)]">
                                                                                    {matCount > 0 && <span>{matCount} materi</span>}
                                                                                    {hasEval && (
                                                                                        <span className="rounded bg-[var(--warning-soft)] px-1.5 py-0.5 font-semibold text-[var(--warning)]">
                                                                                            Evaluasi
                                                                                        </span>
                                                                                    )}
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                    </div>
                                                                    {doneItem && (
                                                                        <CheckCircle2 className="mt-1 h-3.5 w-3.5 shrink-0 text-[var(--success)]" />
                                                                    )}
                                                                </button>
                                                            </React.Fragment>
                                                        );
                                                    })
                                                )}
                                            </div>
                                        </section>
                                    </div>

                                    {/* Right Workspace: Structured Focus Learning Stage */}
                                    <div className="lg:col-span-8 lg:flex lg:flex-col">
                                        <section className="card-surface flex flex-col overflow-hidden rounded-xl lg:h-[660px]">
                                            {/* Stage Header */}
                                            <div className="shrink-0 border-b border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
                                                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                                                    <div className="min-w-0 flex-1">
                                                        <div className="flex flex-wrap items-center gap-1.5">
                                                            <span
                                                                className={cn(
                                                                    'rounded-md px-2 py-0.5 text-[11px] font-semibold',
                                                                    isExamFocus
                                                                        ? 'bg-[var(--warning-soft)] text-[var(--warning)]'
                                                                        : 'bg-[var(--accent-soft)] text-[var(--accent-fg)]',
                                                                )}
                                                            >
                                                                {focusStageLabel} · {activeSess.session_number}/{totalSessions}
                                                            </span>
                                                            {isDoneFocus && (
                                                                <span className="inline-flex items-center gap-1 rounded-md bg-[var(--success-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--success)]">
                                                                    <CheckCircle2 className="h-3 w-3" />
                                                                    Selesai
                                                                </span>
                                                            )}
                                                            {isLockedFocus && (
                                                                <span className="inline-flex items-center gap-1 rounded-md bg-[var(--warning-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--warning)]">
                                                                    <Lock className="h-3 w-3" />
                                                                    Terkunci
                                                                </span>
                                                            )}
                                                        </div>

                                                        <h3 className="mt-2 text-base font-semibold leading-snug text-[var(--text)] sm:text-lg">
                                                            Pertemuan {activeSess.session_number}: {activeSess.title}
                                                        </h3>

                                                        <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[var(--text-3)]">
                                                            <span className="inline-flex items-center gap-1.5 text-[var(--text-2)]">
                                                                <BookOpen className="h-3.5 w-3.5 text-[var(--text-3)]" />
                                                                {activeSess.learning_method}
                                                            </span>
                                                            {activeSess.session_date && (
                                                                <span className="inline-flex items-center gap-1.5">
                                                                    <span>·</span>
                                                                    <Calendar className="h-3.5 w-3.5 text-[var(--text-3)]" />
                                                                    {formatDateId(activeSess.session_date)}
                                                                </span>
                                                            )}
                                                            <span>· {activeMats.length} materi</span>
                                                            {linkedAsg.length + linkedQuiz.length > 0 && (
                                                                <span className="font-medium text-[var(--warning)]">
                                                                    · {linkedAsg.length + linkedQuiz.length} tugas/kuis
                                                                </span>
                                                            )}
                                                            {pollsForFocus.length > 0 && (
                                                                <span>· {pollsForFocus.length} polling</span>
                                                            )}
                                                        </div>
                                                    </div>

                                                    <div className="flex w-full flex-col gap-2 sm:w-auto sm:shrink-0 sm:flex-row sm:flex-wrap sm:items-center">
                                                        {activeSess.virtual_meet_url && (
                                                            <a
                                                                href={activeSess.virtual_meet_url}
                                                                target="_blank"
                                                                rel="noreferrer"
                                                                className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)] sm:h-8.5 sm:w-auto"
                                                            >
                                                                <Video className="h-3.5 w-3.5 text-[var(--info)]" />
                                                                Kelas Virtual
                                                            </a>
                                                        )}
                                                        {user.role === 'mahasiswa' ? (
                                                            <button
                                                                type="button"
                                                                disabled={isLockedFocus}
                                                                onClick={() => handleToggleDone(activeSess.id)}
                                                                className={cn(
                                                                    'inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold transition-colors disabled:opacity-50 sm:h-8.5 sm:w-auto',
                                                                    isDoneFocus
                                                                        ? 'border-[var(--success)] bg-[var(--success-soft)] text-[var(--success)]'
                                                                        : 'border-transparent bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)]',
                                                                )}
                                                            >
                                                                {isLockedFocus ? (
                                                                    <Lock className="h-3.5 w-3.5" />
                                                                ) : (
                                                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                                                )}
                                                                {isDoneFocus ? 'Selesai Dipelajari' : 'Tandai Selesai'}
                                                            </button>
                                                        ) : canEditClass ? (
                                                            <div className="flex flex-wrap items-center gap-1.5">
                                                                <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                        setAddingMaterialSessionId(
                                                                            addingMaterialSessionId === activeSess.id ? null : activeSess.id,
                                                                        )
                                                                    }
                                                                    className="inline-flex h-8.5 items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
                                                                >
                                                                    <Plus className="h-3.5 w-3.5" />
                                                                    Tambah Materi
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                        setPollComposerSessionId(
                                                                            pollComposerSessionId === activeSess.id ? null : activeSess.id,
                                                                        )
                                                                    }
                                                                    className="inline-flex h-8.5 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)]"
                                                                >
                                                                    <Plus className="h-3.5 w-3.5" />
                                                                    Polling
                                                                </button>
                                                            </div>
                                                        ) : null}
                                                    </div>
                                                </div>
                                            </div>

                                            <div
                                                ref={focusStageBodyRef}
                                                className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4 sm:p-5"
                                            >
                                                {isLockedFocus && prevFocus && (
                                                    <div className="flex items-center gap-2.5 rounded-xl border border-[color-mix(in_srgb,var(--warning)_35%,transparent)] bg-[var(--warning-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--warning)]">
                                                        <Lock className="h-4 w-4 shrink-0" />
                                                        <span>
                                                            Selesaikan <strong className="font-semibold">Pertemuan {prevFocus.session_number} ({prevFocus.title})</strong> terlebih dahulu sebelum menandai pertemuan ini selesai.
                                                        </span>
                                                    </div>
                                                )}

                                                {(activeSess.summary || activeSess.sub_cpmk) && (
                                                    <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5 text-xs">
                                                        <div className="text-[11px] font-semibold text-[var(--accent-fg)]">
                                                            Ringkasan &amp; Capaian Pembelajaran
                                                        </div>
                                                        {activeSess.summary && (
                                                            <p className="mt-1 leading-relaxed text-[var(--text)]">{activeSess.summary}</p>
                                                        )}
                                                        {activeSess.sub_cpmk && (
                                                            <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-3)]">
                                                                {activeSess.sub_cpmk}
                                                            </p>
                                                        )}
                                                    </div>
                                                )}

                                                {canEditClass && addingMaterialSessionId === activeSess.id && (
                                                    <form
                                                        onSubmit={(e) => {
                                                            e.preventDefault();
                                                            matForm.post(`/sessions/${activeSess.id}/materials`, {
                                                                forceFormData: true,
                                                                preserveScroll: true,
                                                                onSuccess: () => {
                                                                    matForm.reset();
                                                                    setAddingMaterialSessionId(null);
                                                                },
                                                            });
                                                        }}
                                                        className="grid gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5 sm:grid-cols-4"
                                                    >
                                                        <div className="sm:col-span-2">
                                                            <label className="mb-1 block text-[11px] font-semibold text-[var(--text-2)]">
                                                                Judul Materi <span className="text-[var(--danger)]">*</span>
                                                            </label>
                                                            <input
                                                                type="text"
                                                                required
                                                                placeholder="Contoh: Modul 1 Rekayasa Kebutuhan"
                                                                value={matForm.data.title}
                                                                onChange={(e) => matForm.setData('title', e.target.value)}
                                                                className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs"
                                                            />
                                                        </div>
                                                        <div>
                                                            <label className="mb-1 block text-[11px] font-semibold text-[var(--text-2)]">
                                                                Jenis / Format Materi
                                                            </label>
                                                            <Select
                                                                value={matForm.data.type}
                                                                onChange={(e) => matForm.setData('type', e.target.value)}
                                                                className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs"
                                                            >
                                                                <option value="pdf">Dokumen PDF (.pdf)</option>
                                                                <option value="doc">Dokumen Word (.doc / .docx)</option>
                                                                <option value="slide">Presentasi (.ppt / .pptx)</option>
                                                                <option value="video">Video YouTube / Rekaman</option>
                                                                <option value="audio">Audio Pembelajaran (.mp3 / .wav / .m4a)</option>
                                                                <option value="link">Tautan Eksternal</option>
                                                            </Select>
                                                        </div>
                                                        <div className="flex items-end">
                                                            <button
                                                                type="submit"
                                                                disabled={matForm.processing}
                                                                className="h-9 w-full rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                                                            >
                                                                Unggah Materi
                                                            </button>
                                                        </div>
                                                        <div className="sm:col-span-2">
                                                            <label className="mb-1 block text-[11px] font-semibold text-[var(--text-2)]">
                                                                Tautan Video / URL Referensi (Opsional)
                                                            </label>
                                                            <input
                                                                type="url"
                                                                placeholder="https://youtube.com/watch?v=... atau tautan luar"
                                                                value={matForm.data.external_url}
                                                                onChange={(e) => matForm.setData('external_url', e.target.value)}
                                                                className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs"
                                                            />
                                                        </div>
                                                        <div className="sm:col-span-2">
                                                            <label className="mb-1 block text-[11px] font-semibold text-[var(--text-2)]">
                                                                Berkas Dokumen / Video (Opsional)
                                                            </label>
                                                            <label className="flex h-9 cursor-pointer items-center rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs text-[var(--text-2)] hover:border-[var(--accent)]">
                                                                <input
                                                                    type="file"
                                                                    accept=".pdf,.doc,.docx,.ppt,.pptx,.mp4,.webm,.mp3,.wav,.m4a,.png,.jpg,.jpeg,.webp"
                                                                    onChange={(e) => {
                                                                        const chosen = e.target.files?.[0] ?? null;
                                                                        matForm.setData('file', chosen);
                                                                        if (chosen) {
                                                                            const lname = chosen.name.toLowerCase();
                                                                            if (lname.endsWith('.pdf')) matForm.setData('type', 'pdf');
                                                                            else if (lname.endsWith('.doc') || lname.endsWith('.docx')) matForm.setData('type', 'doc');
                                                                            else if (lname.endsWith('.ppt') || lname.endsWith('.pptx')) matForm.setData('type', 'slide');
                                                                            else if (lname.endsWith('.mp4') || lname.endsWith('.webm')) matForm.setData('type', 'video');
                                                                            else if (lname.endsWith('.mp3') || lname.endsWith('.wav') || lname.endsWith('.m4a')) matForm.setData('type', 'audio');
                                                                            if (!matForm.data.title.trim()) {
                                                                                matForm.setData('title', chosen.name.replace(/\.[^/.]+$/, ''));
                                                                            }
                                                                        }
                                                                    }}
                                                                    className="w-full cursor-pointer text-xs file:mr-2.5 file:cursor-pointer file:rounded file:border-0 file:bg-[var(--accent-soft)] file:px-2 file:py-1 file:text-[11px] file:font-medium file:text-[var(--accent-fg)]"
                                                                />
                                                            </label>
                                                        </div>
                                                    </form>
                                                )}

                                                {/* Materials & Video */}
                                                <div className="space-y-2.5">
                                                    <div className="flex items-center justify-between">
                                                        <span className="text-xs font-semibold text-[var(--text-2)]">
                                                            Materi &amp; Video Pembelajaran ({activeMats.length})
                                                        </span>
                                                    </div>
                                                    {activeMats.length === 0 ? (
                                                        <p className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--bg)] p-4 text-center text-xs text-[var(--text-3)]">
                                                            Belum ada materi diunggah pada pertemuan ini.
                                                        </p>
                                                    ) : (
                                                        activeMats.map((m: any) =>
                                                            renderMaterialRow(m, { showManageControls: true, keyPrefix: 'fm' }),
                                                        )
                                                    )}
                                                </div>

                                                {/* Linked Assignments & Quizzes */}
                                                {(linkedAsg.length > 0 || linkedQuiz.length > 0) && (
                                                    <div className="space-y-2.5">
                                                        <div className="text-xs font-semibold text-[var(--text-2)]">
                                                            Evaluasi &amp; Aktivitas Sesi ({linkedAsg.length + linkedQuiz.length})
                                                        </div>
                                                        <div className="grid gap-2.5 sm:grid-cols-2">
                                                            {linkedAsg.map((a: any) => {
                                                                const submitted = (a.submissions ?? []).length > 0;
                                                                return (
                                                                    <Link
                                                                        key={`fa-${a.id}`}
                                                                        href={`/classes/${courseClass.id}/assignments/${a.id}`}
                                                                        className="interactive-card group flex flex-col justify-between rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5 hover:border-[var(--accent)]"
                                                                    >
                                                                        <div className="flex items-start justify-between gap-2">
                                                                            <span className="inline-flex items-center gap-1 rounded bg-[var(--accent-soft)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--accent-fg)]">
                                                                                <FileText className="h-3 w-3" />
                                                                                TUGAS
                                                                            </span>
                                                                            {user.role === 'mahasiswa' && (
                                                                                <StatusBadge status={submitted ? 'dikumpulkan' : 'belum'} />
                                                                            )}
                                                                        </div>
                                                                        <div className="mt-2 text-xs font-semibold text-[var(--text)] group-hover:text-[var(--accent-fg)]">
                                                                            {a.title}
                                                                        </div>
                                                                        <div className="mt-2 flex items-center justify-between text-[11px] text-[var(--text-3)]">
                                                                            <span className="inline-flex items-center gap-1">
                                                                                <Clock className="h-3 w-3" />
                                                                                {formatDateTimeId(a.due_at)}
                                                                            </span>
                                                                            <span className="font-semibold text-[var(--accent-fg)]">Buka →</span>
                                                                        </div>
                                                                    </Link>
                                                                );
                                                            })}
                                                            {linkedQuiz.map((q: any) => {
                                                                const attempted = (q.attempts ?? []).length > 0;
                                                                const qCount = (q.questions ?? []).length;
                                                                return (
                                                                    <Link
                                                                        key={`fq-${q.id}`}
                                                                        href={`/classes/${courseClass.id}/quizzes/${q.id}`}
                                                                        className="interactive-card group flex flex-col justify-between rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5 hover:border-[var(--info)]"
                                                                    >
                                                                        <div className="flex items-start justify-between gap-2">
                                                                            <span className="inline-flex items-center gap-1 rounded bg-[var(--info-soft)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--info)]">
                                                                                <ClipboardCheck className="h-3 w-3" />
                                                                                KUIS DARING
                                                                            </span>
                                                                            {user.role === 'mahasiswa' && (
                                                                                <StatusBadge
                                                                                    status={attempted ? 'selesai' : 'siap_dikerjakan'}
                                                                                    labelOverride={attempted ? 'Selesai' : 'Belum Dikerjakan'}
                                                                                />
                                                                            )}
                                                                        </div>
                                                                        <div className="mt-2 text-xs font-semibold text-[var(--text)] group-hover:text-[var(--accent-fg)]">
                                                                            {q.title}
                                                                        </div>
                                                                        <div className="mt-2 flex items-center justify-between text-[11px] text-[var(--text-3)]">
                                                                            <span>
                                                                                {q.duration_minutes} menit · {qCount} soal
                                                                            </span>
                                                                            <span className="font-semibold text-[var(--info)]">Kerjakan →</span>
                                                                        </div>
                                                                    </Link>
                                                                );
                                                            })}
                                                        </div>
                                                    </div>
                                                )}

                                                {/* Poll Composer & Interactive Polls in Focus Mode */}
                                                {canEditClass && pollComposerSessionId === activeSess.id && (
                                                    <form
                                                        onSubmit={(e) => {
                                                            e.preventDefault();
                                                            router.post(
                                                                `/sessions/${activeSess.id}/polls`,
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
                                                        className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5 text-xs"
                                                    >
                                                        <div>
                                                            <label className="mb-1 block text-[11px] font-semibold text-[var(--text-2)]">
                                                                Pertanyaan Polling / Cek Pemahaman <span className="text-[var(--danger)]">*</span>
                                                            </label>
                                                            <input
                                                                type="text"
                                                                required
                                                                placeholder="Tulis pertanyaan singkat untuk dijawab mahasiswa..."
                                                                value={pollQuestion}
                                                                onChange={(e) => setPollQuestion(e.target.value)}
                                                                className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs"
                                                            />
                                                        </div>
                                                        <div className="grid gap-2 sm:grid-cols-3">
                                                            {pollOptions.map((opt, idx) => (
                                                                <div key={idx}>
                                                                    <label className="mb-1 block text-[11px] font-medium text-[var(--text-3)]">
                                                                        Opsi Jawaban {idx + 1}
                                                                    </label>
                                                                    <input
                                                                        type="text"
                                                                        value={opt}
                                                                        onChange={(e) => {
                                                                            const next = [...pollOptions];
                                                                            next[idx] = e.target.value;
                                                                            setPollOptions(next);
                                                                        }}
                                                                        placeholder={`Pilihan ${idx + 1}`}
                                                                        className="h-8 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-xs"
                                                                    />
                                                                </div>
                                                            ))}
                                                        </div>
                                                        <div className="flex justify-end gap-2">
                                                            <button
                                                                type="button"
                                                                onClick={() => setPollComposerSessionId(null)}
                                                                className="h-7.5 rounded-lg border border-[var(--border)] px-3 text-xs"
                                                            >
                                                                Batal
                                                            </button>
                                                            <button
                                                                type="submit"
                                                                className="h-7.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white"
                                                            >
                                                                Terbitkan Polling
                                                            </button>
                                                        </div>
                                                    </form>
                                                )}

                                                {pollsForFocus.map((poll) => (
                                                    <div key={`fp-${poll.id}`} className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5">
                                                        <div className="flex items-center justify-between gap-2">
                                                            <span className="text-[11px] font-semibold text-[var(--accent-fg)]">
                                                                Polling Kelas · {poll.total_votes} Suara
                                                            </span>
                                                            {canEditClass && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setDeletePollTarget(poll)}
                                                                    title="Hapus polling"
                                                                    aria-label="Hapus polling"
                                                                    className="rounded p-1 text-[var(--text-3)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                                                                >
                                                                    <Trash2 className="h-3.5 w-3.5" />
                                                                </button>
                                                            )}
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

                                                {/* Collapsible Personal Study Note (Students or existing note only) */}
                                                {(isStudentRole || Boolean(draftFocus.note)) && (
                                                <details className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5">
                                                    <summary className="flex cursor-pointer items-center justify-between text-xs font-semibold text-[var(--text)]">
                                                        <span>Catatan Belajar Pribadi (Opsional)</span>
                                                        <span className="font-mono text-[10.5px] font-normal text-[var(--text-3)]">
                                                            {draftFocus.note ? 'Tersimpan' : 'Belum ada catatan'}
                                                        </span>
                                                    </summary>
                                                    <div className="mt-3">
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
                                                                        'rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors',
                                                                        draftFocus.reaction === rx.id ? 'bg-[var(--accent)] text-white' : 'border border-[var(--border)] bg-[var(--surface)] text-[var(--text-2)]',
                                                                    )}
                                                                >
                                                                    {rx.label}
                                                                </button>
                                                            ))}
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
                                                            className="mt-2.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2.5 text-xs"
                                                        />
                                                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    threadForm.setData('title', `[Sesi ${activeSess.session_number}] `);
                                                                    setActiveTab('forum');
                                                                }}
                                                                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-fg)] hover:underline"
                                                            >
                                                                <MessageSquare className="h-3.5 w-3.5" />
                                                                Tanyakan di Forum Kelas →
                                                            </button>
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
                                                        </div>
                                                    </div>
                                                </details>
                                                )}
                                            </div>

                                            {/* Pinned Stage Footer Navigation (always fixed at bottom of box) */}
                                            {(prevFocus || nextFocus) && (
                                                <div className="shrink-0 border-t border-[var(--border)] bg-[var(--surface)] px-4 py-3 sm:px-5 sm:py-3.5">
                                                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                                        {prevFocus ? (
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    setFocusSessionId(prevFocus.id);
                                                                    focusStageBodyRef.current?.scrollTo({ top: 0 });
                                                                }}
                                                                className="flex items-center gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-left transition-colors hover:border-[var(--accent)]"
                                                            >
                                                                <ChevronLeft className="h-4 w-4 shrink-0 text-[var(--text-3)]" />
                                                                <div className="min-w-0">
                                                                    <div className="text-[11px] font-medium text-[var(--text-3)]">
                                                                        Sebelumnya · Sesi {prevFocus.session_number}
                                                                    </div>
                                                                    <div className="truncate text-xs font-semibold text-[var(--text)]">
                                                                        {prevFocus.title}
                                                                    </div>
                                                                </div>
                                                            </button>
                                                        ) : (
                                                            <div className="hidden sm:block" />
                                                        )}
                                                        {nextFocus && (
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    setFocusSessionId(nextFocus.id);
                                                                    focusStageBodyRef.current?.scrollTo({ top: 0 });
                                                                }}
                                                                className="flex items-center justify-between gap-2.5 rounded-xl border border-[color-mix(in_srgb,var(--accent)_35%,var(--border))] bg-[var(--accent-soft)]/35 px-3.5 py-2.5 text-right transition-colors hover:border-[var(--accent)]"
                                                            >
                                                                <div className="min-w-0 flex-1">
                                                                    <div className="text-[11px] font-medium text-[var(--accent-fg)]">
                                                                        Berikutnya · Sesi {nextFocus.session_number}
                                                                    </div>
                                                                    <div className="truncate text-xs font-semibold text-[var(--text)]">
                                                                        {nextFocus.title}
                                                                    </div>
                                                                </div>
                                                                <ChevronRight className="h-4 w-4 shrink-0 text-[var(--accent-fg)]" />
                                                            </button>
                                                        )}
                                                    </div>
                                                </div>
                                            )}
                                        </section>
                                    </div>
                                </div>
                            );
                        })()}

                        {studyMode === 'list' && (() => {
                            if (visibleSessions.length === 0) {
                                return (
                                    <div className="card-surface rounded-2xl p-8 text-center">
                                        <p className="text-xs font-medium text-[var(--text-2)]">
                                            Tidak ada pertemuan yang sesuai dengan filter atau pencarian.
                                        </p>
                                    </div>
                                );
                            }

                            return (
                                <div className="space-y-2.5">
                                    {visibleSessions.map((s: any) => {
                                        const isOpen = expandedSession === s.id;
                                        const isDone = completedSessionIds.includes(s.id);
                                        const isExam = s.session_number === 8 || s.session_number === 16;
                                        const prevSession = courseClass.sessions.find((ps: any) => ps.session_number === s.session_number - 1) ?? null;
                                        const isLockedForStudent =
                                            user.role === 'mahasiswa' &&
                                            Boolean(s.requires_previous && prevSession && !completedSessionIds.includes(prevSession.id));
                                        const matCount = (s.materials ?? []).length;
                                        const hasVideo = (s.materials ?? []).some((m: any) => Boolean(extractYouTubeEmbedUrl(m.external_url)));
                                        const relAsg = (courseClass.assignments ?? []).filter((a: any) => Number(a.course_session_id) === Number(s.id));
                                        const relQuiz = (courseClass.quizzes ?? []).filter((q: any) => Number(q.course_session_id) === Number(s.id));
                                        const sessionPollList = sessionPolls[s.id] ?? [];
                                        const phaseLabel = phaseTitleFor(s.session_number);

                                        return (
                                            <React.Fragment key={s.id}>
                                                {phaseLabel && (
                                                    <div className="flex items-center gap-2 pt-2 first:pt-0">
                                                        <span
                                                            className={cn(
                                                                'rounded-md px-2.5 py-1 text-xs font-semibold',
                                                                isExam
                                                                    ? 'bg-[var(--warning-soft)] text-[var(--warning)]'
                                                                    : 'bg-[var(--accent-soft)] text-[var(--accent-fg)]',
                                                            )}
                                                        >
                                                            {phaseLabel}
                                                        </span>
                                                        <div className="h-px flex-1 bg-[var(--border)]" />
                                                    </div>
                                                )}

                                                <div
                                                    id={`session-${s.id}`}
                                                    className={cn(
                                                        'card-surface scroll-mt-20 overflow-hidden rounded-xl transition-colors',
                                                        isOpen && 'border-[color-mix(in_srgb,var(--accent)_45%,var(--border))]',
                                                    )}
                                                >
                                                    <button
                                                        type="button"
                                                        onClick={() => setExpandedSession(isOpen ? 0 : s.id)}
                                                        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--surface-2)]/40"
                                                    >
                                                        <div className="flex min-w-0 items-center gap-3">
                                                            <span
                                                                className={cn(
                                                                    'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg font-mono text-xs font-bold',
                                                                    isDone
                                                                        ? 'bg-[var(--success-soft)] text-[var(--success)]'
                                                                        : isOpen
                                                                          ? 'bg-[var(--accent)] text-white'
                                                                          : isExam
                                                                            ? 'bg-[var(--warning-soft)] text-[var(--warning)]'
                                                                            : isLockedForStudent
                                                                              ? 'bg-[var(--surface-2)] text-[var(--text-3)]'
                                                                              : 'bg-[var(--surface-2)] text-[var(--text)]',
                                                                )}
                                                            >
                                                                {isLockedForStudent ? (
                                                                    <Lock className="h-3.5 w-3.5" />
                                                                ) : (
                                                                    String(s.session_number).padStart(2, '0')
                                                                )}
                                                            </span>
                                                            <div className="min-w-0">
                                                                <div className="truncate text-sm font-semibold text-[var(--text)]">
                                                                    {s.title}
                                                                </div>
                                                                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[var(--text-3)]">
                                                                    <span>{s.learning_method}</span>
                                                                    {s.session_date && <span>· {formatDateId(s.session_date)}</span>}
                                                                    {matCount > 0 && <span>· {matCount} materi</span>}
                                                                    {hasVideo && <span>· video</span>}
                                                                    {(relAsg.length > 0 || relQuiz.length > 0) && (
                                                                        <span className="font-medium text-[var(--warning)]">
                                                                            · {relAsg.length + relQuiz.length} tugas/kuis
                                                                        </span>
                                                                    )}
                                                                    {sessionPollList.length > 0 && <span>· polling</span>}
                                                                </div>
                                                            </div>
                                                        </div>

                                                        <div className="flex shrink-0 items-center gap-2">
                                                            {isDone && (
                                                                <span className="hidden items-center gap-1 rounded-full bg-[var(--success-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--success)] sm:inline-flex">
                                                                    <CheckCircle2 className="h-3 w-3" />
                                                                    Selesai
                                                                </span>
                                                            )}
                                                            {isLockedForStudent && (
                                                                <span className="hidden rounded-full bg-[var(--warning-soft)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--warning)] sm:inline-flex">
                                                                    Terkunci
                                                                </span>
                                                            )}
                                                            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--surface-2)] text-[var(--text-2)]">
                                                                {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                                                            </span>
                                                        </div>
                                                    </button>

                                                    {isOpen && (
                                                        <div className="border-t border-[var(--border)] bg-[var(--bg)]/55 p-4 sm:p-5">
                                                            {isLockedForStudent && (
                                                                <div className="mb-4 flex items-center gap-2 rounded-xl border border-[color-mix(in_srgb,var(--warning)_35%,transparent)] bg-[var(--warning-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--warning)]">
                                                                    <Lock className="h-4 w-4 shrink-0" />
                                                                    <span>
                                                                        Selesaikan Pertemuan {prevSession.session_number} ({prevSession.title}) terlebih dahulu sebelum menandai pertemuan ini selesai.
                                                                    </span>
                                                                </div>
                                                            )}

                                                            <div className="space-y-4">
                                                                {/* ROW 1: Unified Session Header + Role-aware Actions */}
                                                                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5 text-xs">
                                                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                                                        <span className="font-semibold text-[var(--accent-fg)]">
                                                                            Ringkasan &amp; Capaian Sesi
                                                                        </span>
                                                                        <div className="flex flex-wrap items-center gap-2">
                                                                            {user.role === 'mahasiswa' && (
                                                                                <button
                                                                                    type="button"
                                                                                    disabled={isLockedForStudent}
                                                                                    onClick={() => handleToggleDone(s.id)}
                                                                                    className={cn(
                                                                                        'inline-flex h-7.5 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors disabled:opacity-50',
                                                                                        isDone
                                                                                            ? 'border-[var(--success)] bg-[var(--success-soft)] text-[var(--success)]'
                                                                                            : 'border-transparent bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)]',
                                                                                    )}
                                                                                >
                                                                                    {isLockedForStudent ? (
                                                                                        <Lock className="h-3 w-3" />
                                                                                    ) : (
                                                                                        <CheckCircle2 className="h-3 w-3" />
                                                                                    )}
                                                                                    {isDone ? 'Selesai Dipelajari' : isLockedForStudent ? 'Prasyarat Terkunci' : 'Tandai Selesai'}
                                                                                </button>
                                                                            )}
                                                                            {canEditClass && (
                                                                                <>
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
                                                                                        className="inline-flex h-7.5 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-[11px] font-medium text-[var(--text-2)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                                                                    >
                                                                                        <Pencil className="h-3 w-3" />
                                                                                        Edit Sesi
                                                                                    </button>
                                                                                    <button
                                                                                        type="button"
                                                                                        onClick={() =>
                                                                                            setAddingMaterialSessionId(
                                                                                                addingMaterialSessionId === s.id ? null : s.id,
                                                                                            )
                                                                                        }
                                                                                        className="inline-flex h-7.5 items-center gap-1 rounded-lg bg-[var(--accent)] px-2.5 text-[11px] font-medium text-white hover:bg-[var(--accent-hover)]"
                                                                                    >
                                                                                        <Plus className="h-3 w-3" />
                                                                                        Tambah Materi
                                                                                    </button>
                                                                                    <button
                                                                                        type="button"
                                                                                        onClick={() =>
                                                                                            setPollComposerSessionId(
                                                                                                pollComposerSessionId === s.id ? null : s.id,
                                                                                            )
                                                                                        }
                                                                                        className="inline-flex h-7.5 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-[11px] font-medium text-[var(--text-2)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                                                                    >
                                                                                        <Plus className="h-3 w-3" />
                                                                                        Polling
                                                                                    </button>
                                                                                </>
                                                                            )}
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => {
                                                                                    threadForm.setData('title', `[Sesi ${s.session_number}] `);
                                                                                    setActiveTab('forum');
                                                                                }}
                                                                                className="inline-flex h-7.5 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-[11px] font-medium text-[var(--text-2)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                                                            >
                                                                                <MessageSquare className="h-3 w-3" />
                                                                                Forum
                                                                            </button>
                                                                        </div>
                                                                    </div>
                                                                    <p className="mt-2 leading-relaxed text-[var(--text-2)]">
                                                                        {s.summary || s.sub_cpmk}
                                                                    </p>
                                                                    {user.role !== 'mahasiswa' && s.sub_cpmk && (
                                                                        <div className="mt-1 text-[11.5px] text-[var(--text-3)]">
                                                                            {s.sub_cpmk}
                                                                        </div>
                                                                    )}
                                                                    {s.virtual_meet_url && (
                                                                        <a
                                                                            href={s.virtual_meet_url}
                                                                            target="_blank"
                                                                            rel="noreferrer"
                                                                            className="mt-2.5 inline-flex w-fit items-center gap-1.5 rounded-lg bg-[var(--accent-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-fg)] hover:underline"
                                                                        >
                                                                            <Video className="h-3.5 w-3.5" />
                                                                            Gabung Kelas Virtual ↗
                                                                        </a>
                                                                    )}
                                                                </div>

                                                                {canEditClass && editingSessionId === s.id && (
                                                                    <form
                                                                        onSubmit={(e) => {
                                                                            e.preventDefault();
                                                                            sessionEditForm.post(`/sessions/${s.id}/update`, {
                                                                                preserveScroll: true,
                                                                                onSuccess: () => setEditingSessionId(null),
                                                                            });
                                                                        }}
                                                                        className="grid gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:grid-cols-2"
                                                                    >
                                                                        <div className="sm:col-span-2 flex items-center justify-between border-b border-[var(--border)] pb-2">
                                                                            <span className="text-xs font-semibold text-[var(--text)]">
                                                                                Ubah Detail Pertemuan {s.session_number}
                                                                            </span>
                                                                            <span className="text-[11px] text-[var(--text-3)]">
                                                                                Kolom bertanda * wajib diisi
                                                                            </span>
                                                                        </div>
                                                                        <div>
                                                                            <label className="mb-1 block text-[11px] font-semibold text-[var(--text-2)]">
                                                                                Judul Topik Pertemuan <span className="text-[var(--danger)]">*</span>
                                                                            </label>
                                                                            <input
                                                                                type="text"
                                                                                required
                                                                                placeholder="Contoh: Kontrak Kuliah & Kerangka Rekayasa Kebutuhan"
                                                                                value={sessionEditForm.data.title}
                                                                                onChange={(e) => sessionEditForm.setData('title', e.target.value)}
                                                                                className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs"
                                                                            />
                                                                        </div>
                                                                        <div>
                                                                            <label className="mb-1 block text-[11px] font-semibold text-[var(--text-2)]">
                                                                                Metode Pembelajaran <span className="text-[var(--danger)]">*</span>
                                                                            </label>
                                                                            <input
                                                                                type="text"
                                                                                required
                                                                                placeholder="Contoh: Kuliah Interaktif & Diskusi / Praktikum Lab"
                                                                                value={sessionEditForm.data.learning_method}
                                                                                onChange={(e) => sessionEditForm.setData('learning_method', e.target.value)}
                                                                                className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs"
                                                                            />
                                                                        </div>
                                                                        <div>
                                                                            <label className="mb-1 block text-[11px] font-semibold text-[var(--text-2)]">
                                                                                Sub-CPMK / Capaian Pertemuan
                                                                            </label>
                                                                            <input
                                                                                type="text"
                                                                                placeholder="Contoh: Sub-CPMK 1: Mahasiswa mampu merumuskan..."
                                                                                value={sessionEditForm.data.sub_cpmk}
                                                                                onChange={(e) => sessionEditForm.setData('sub_cpmk', e.target.value)}
                                                                                className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs"
                                                                            />
                                                                        </div>
                                                                        <div>
                                                                            <label className="mb-1 block text-[11px] font-semibold text-[var(--text-2)]">
                                                                                Tautan Kelas Virtual / Video Conference (Opsional)
                                                                            </label>
                                                                            <input
                                                                                type="url"
                                                                                placeholder="https://meet.google.com/... atau https://zoom.us/..."
                                                                                value={sessionEditForm.data.virtual_meet_url}
                                                                                onChange={(e) => sessionEditForm.setData('virtual_meet_url', e.target.value)}
                                                                                className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs"
                                                                            />
                                                                        </div>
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
                                                                        <div className="flex justify-end gap-2 sm:col-span-2">
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => setEditingSessionId(null)}
                                                                                className="h-8 rounded-lg border border-[var(--border)] px-3 text-xs"
                                                                            >
                                                                                Batal
                                                                            </button>
                                                                            <button
                                                                                type="submit"
                                                                                disabled={sessionEditForm.processing}
                                                                                className="h-8 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white"
                                                                            >
                                                                                Simpan Sesi
                                                                            </button>
                                                                        </div>
                                                                    </form>
                                                                )}

                                                                {canEditClass && addingMaterialSessionId === s.id && (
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
                                                                        className="grid gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:grid-cols-4"
                                                                    >
                                                                        <div className="sm:col-span-2">
                                                                            <label className="mb-1 block text-[11px] font-semibold text-[var(--text-2)]">
                                                                                Judul Materi <span className="text-[var(--danger)]">*</span>
                                                                            </label>
                                                                            <input
                                                                                type="text"
                                                                                required
                                                                                placeholder="Contoh: Slide Kuliah Pertemuan 1"
                                                                                value={matForm.data.title}
                                                                                onChange={(e) => matForm.setData('title', e.target.value)}
                                                                                className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs"
                                                                            />
                                                                        </div>
                                                                        <div>
                                                                            <label className="mb-1 block text-[11px] font-semibold text-[var(--text-2)]">
                                                                                Format Materi
                                                                            </label>
                                                                            <Select
                                                                                value={matForm.data.type}
                                                                                onChange={(e) => matForm.setData('type', e.target.value)}
                                                                                className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs"
                                                                            >
                                                                                <option value="pdf">Dokumen PDF (.pdf)</option>
                                                                                <option value="doc">Dokumen Word (.doc / .docx)</option>
                                                                                <option value="slide">Presentasi (.ppt / .pptx)</option>
                                                                                <option value="video">Video YouTube / Rekaman</option>
                                                                                <option value="audio">Audio Pembelajaran (.mp3 / .wav / .m4a)</option>
                                                                                <option value="link">Tautan Eksternal</option>
                                                                            </Select>
                                                                        </div>
                                                                        <div>
                                                                            <label className="mb-1 block text-[11px] font-semibold text-[var(--text-2)]">
                                                                                Status Publikasi
                                                                            </label>
                                                                            <Select
                                                                                value={matForm.data.status}
                                                                                onChange={(e) =>
                                                                                    matForm.setData('status', e.target.value as 'terbit' | 'terjadwal' | 'draf')
                                                                                }
                                                                                className="h-9 w-full"
                                                                            >
                                                                                <option value="terbit">Langsung Terbit</option>
                                                                                <option value="terjadwal">Terjadwal Otomatis</option>
                                                                                <option value="draf">Simpan Sebagai Draf</option>
                                                                            </Select>
                                                                        </div>
                                                                        <div className="sm:col-span-2">
                                                                            <label className="mb-1 block text-[11px] font-semibold text-[var(--text-2)]">
                                                                                Tautan Video / URL Referensi (Opsional)
                                                                            </label>
                                                                            <input
                                                                                type="url"
                                                                                placeholder="https://youtube.com/watch?v=... atau tautan eksternal"
                                                                                value={matForm.data.external_url}
                                                                                onChange={(e) => matForm.setData('external_url', e.target.value)}
                                                                                className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs"
                                                                            />
                                                                        </div>
                                                                        <div className="sm:col-span-2">
                                                                            <label className="mb-1 block text-[11px] font-semibold text-[var(--text-2)]">
                                                                                Unggah Berkas (PDF / DOCX / PPTX / Video / Audio)
                                                                            </label>
                                                                            <label className="flex h-9 cursor-pointer items-center rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs text-[var(--text-2)] hover:border-[var(--accent)]">
                                                                                <input
                                                                                    type="file"
                                                                                    accept=".pdf,.doc,.docx,.ppt,.pptx,.mp4,.webm,.mp3,.wav,.m4a,.png,.jpg,.jpeg,.webp"
                                                                                    onChange={(e) => {
                                                                                        const chosen = e.target.files?.[0] ?? null;
                                                                                        matForm.setData('file', chosen);
                                                                                        if (chosen) {
                                                                                            const lname = chosen.name.toLowerCase();
                                                                                            if (lname.endsWith('.pdf')) matForm.setData('type', 'pdf');
                                                                                            else if (lname.endsWith('.doc') || lname.endsWith('.docx')) matForm.setData('type', 'doc');
                                                                                            else if (lname.endsWith('.ppt') || lname.endsWith('.pptx')) matForm.setData('type', 'slide');
                                                                                            else if (lname.endsWith('.mp4') || lname.endsWith('.webm')) matForm.setData('type', 'video');
                                                                                            else if (lname.endsWith('.mp3') || lname.endsWith('.wav') || lname.endsWith('.m4a')) matForm.setData('type', 'audio');
                                                                                            if (!matForm.data.title.trim()) {
                                                                                                matForm.setData('title', chosen.name.replace(/\.[^/.]+$/, ''));
                                                                                            }
                                                                                        }
                                                                                    }}
                                                                                    className="w-full cursor-pointer text-xs file:mr-2.5 file:cursor-pointer file:rounded file:border-0 file:bg-[var(--accent-soft)] file:px-2 file:py-1 file:text-[11px] file:font-medium file:text-[var(--accent-fg)]"
                                                                                />
                                                                            </label>
                                                                        </div>
                                                                        <div className={matForm.data.status === 'terjadwal' ? 'sm:col-span-2' : 'sm:col-span-3'}>
                                                                            <label className="mb-1 block text-[11px] font-semibold text-[var(--text-2)]">
                                                                                Ringkasan / Catatan Materi (Opsional)
                                                                            </label>
                                                                            <input
                                                                                type="text"
                                                                                placeholder="Keterangan singkat untuk mahasiswa..."
                                                                                value={matForm.data.description}
                                                                                onChange={(e) => matForm.setData('description', e.target.value)}
                                                                                className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs"
                                                                            />
                                                                        </div>
                                                                        {matForm.data.status === 'terjadwal' && (
                                                                            <div>
                                                                                <label className="mb-1 block text-[11px] font-semibold text-[var(--text-2)]">
                                                                                    Waktu Terbit Otomatis <span className="text-[var(--danger)]">*</span>
                                                                                </label>
                                                                                <input
                                                                                    type="datetime-local"
                                                                                    required
                                                                                    value={matForm.data.published_at}
                                                                                    onChange={(e) => matForm.setData('published_at', e.target.value)}
                                                                                    className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 font-mono text-xs"
                                                                                />
                                                                            </div>
                                                                        )}
                                                                        <div className="flex items-end justify-end gap-2 sm:col-span-1">
                                                                            <button
                                                                                type="submit"
                                                                                disabled={matForm.processing}
                                                                                className="h-9 w-full rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                                                                            >
                                                                                Unggah Materi
                                                                            </button>
                                                                        </div>
                                                                    </form>
                                                                )}

                                                                {canEditClass && pollComposerSessionId === s.id && (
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
                                                                        className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 text-xs"
                                                                    >
                                                                        <div>
                                                                            <label className="mb-1 block text-[11px] font-semibold text-[var(--text-2)]">
                                                                                Pertanyaan Polling Kelas <span className="text-[var(--danger)]">*</span>
                                                                            </label>
                                                                            <input
                                                                                type="text"
                                                                                required
                                                                                placeholder="Contoh: Bagian materi mana yang perlu diulas lebih dalam?"
                                                                                value={pollQuestion}
                                                                                onChange={(e) => setPollQuestion(e.target.value)}
                                                                                className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs"
                                                                            />
                                                                        </div>
                                                                        <div className="grid gap-2 sm:grid-cols-3">
                                                                            {pollOptions.map((opt, idx) => (
                                                                                <div key={idx}>
                                                                                    <label className="mb-1 block text-[11px] font-medium text-[var(--text-3)]">
                                                                                        Opsi Jawaban {idx + 1}
                                                                                    </label>
                                                                                    <input
                                                                                        type="text"
                                                                                        value={opt}
                                                                                        onChange={(e) => {
                                                                                            const next = [...pollOptions];
                                                                                            next[idx] = e.target.value;
                                                                                            setPollOptions(next);
                                                                                        }}
                                                                                        placeholder={`Pilihan ${idx + 1}`}
                                                                                        className="h-8 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 text-xs"
                                                                                    />
                                                                                </div>
                                                                            ))}
                                                                        </div>
                                                                        <div className="flex justify-end gap-2">
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => setPollComposerSessionId(null)}
                                                                                className="h-7.5 rounded-lg border border-[var(--border)] px-3 text-xs"
                                                                            >
                                                                                Batal
                                                                            </button>
                                                                            <button
                                                                                type="submit"
                                                                                className="h-7.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white"
                                                                            >
                                                                                Terbitkan
                                                                            </button>
                                                                        </div>
                                                                    </form>
                                                                )}

                                                                {/* ROW 2: Aligned Content Pair (Full-width Materials when staff has no polls/notes) */}
                                                                {(() => {
                                                                    const showRightColumn =
                                                                        sessionPollList.length > 0 ||
                                                                        isStudentRole ||
                                                                        Boolean(noteDrafts[s.id]?.note);
                                                                    return (
                                                                <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-stretch">
                                                                    <div
                                                                        className={cn(
                                                                            'flex h-full flex-col justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5',
                                                                            showRightColumn ? 'lg:col-span-7' : 'lg:col-span-12',
                                                                        )}
                                                                    >
                                                                        <div className="space-y-2.5">
                                                                            <div className="text-xs font-semibold text-[var(--text-2)]">
                                                                                Materi &amp; Video ({matCount})
                                                                            </div>
                                                                            {matCount === 0 ? (
                                                                                <p className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--bg)] p-3 text-xs text-[var(--text-3)]">
                                                                                    Belum ada materi yang diunggah pada pertemuan ini.
                                                                                </p>
                                                                            ) : (
                                                                                s.materials.map((m: any) =>
                                                                                    renderMaterialRow(m, { showManageControls: true, keyPrefix: 'lm' }),
                                                                                )
                                                                            )}
                                                                        </div>

                                                                        {(relAsg.length > 0 || relQuiz.length > 0) && (
                                                                            <div className="flex flex-wrap gap-2 border-t border-[var(--border)] pt-2.5">
                                                                                {relAsg.map((a: any) => (
                                                                                    <Link
                                                                                        key={`sa-${a.id}`}
                                                                                        href={`/classes/${courseClass.id}/assignments/${a.id}`}
                                                                                        className="interactive-row inline-flex items-center gap-1.5 rounded-xl border border-[var(--accent)]/35 bg-[var(--accent-soft)]/35 px-3 py-2 text-xs font-medium text-[var(--accent-fg)]"
                                                                                    >
                                                                                        Tugas: {a.title} →
                                                                                    </Link>
                                                                                ))}
                                                                                {relQuiz.map((q: any) => (
                                                                                    <Link
                                                                                        key={`sq-${q.id}`}
                                                                                        href={`/classes/${courseClass.id}/quizzes/${q.id}`}
                                                                                        className="interactive-row inline-flex items-center gap-1.5 rounded-xl border border-[var(--info)]/35 bg-[var(--info-soft)] px-3 py-2 text-xs font-medium text-[var(--info)]"
                                                                                    >
                                                                                        Kuis: {q.title} →
                                                                                    </Link>
                                                                                ))}
                                                                            </div>
                                                                        )}
                                                                    </div>

                                                                    {showRightColumn && (
                                                                    <div className="flex h-full flex-col gap-3 lg:col-span-5">
                                                                        {sessionPollList.map((poll) => (
                                                                            <div key={poll.id} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5">
                                                                                <div className="flex items-start justify-between gap-2">
                                                                                    <div>
                                                                                        <span className="text-[11px] font-semibold text-[var(--info)]">
                                                                                            Polling Kelas · {poll.total_votes} Suara
                                                                                        </span>
                                                                                        <div className="mt-0.5 text-xs font-semibold text-[var(--text)]">
                                                                                            {poll.question}
                                                                                        </div>
                                                                                    </div>
                                                                                    {canEditClass && (
                                                                                        <button
                                                                                            type="button"
                                                                                            onClick={() => setDeletePollTarget(poll)}
                                                                                            className="rounded p-1 text-[var(--text-3)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                                                                                            title="Hapus polling"
                                                                                            aria-label="Hapus polling"
                                                                                        >
                                                                                            <Trash2 className="h-3.5 w-3.5" />
                                                                                        </button>
                                                                                    )}
                                                                                </div>
                                                                                <div className="mt-2.5 space-y-1.5">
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
                                                                                                    'relative block w-full overflow-hidden rounded-lg border px-3 py-1.5 text-left text-xs transition-colors',
                                                                                                    picked
                                                                                                        ? 'border-[var(--accent)] bg-[var(--accent-soft)]/35 font-semibold text-[var(--accent-fg)]'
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

                                                                        {(isStudentRole || Boolean(noteDrafts[s.id]?.note)) && (
                                                                        <details className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5">
                                                                            <summary className="cursor-pointer text-xs font-semibold text-[var(--text)]">
                                                                                Catatan Belajar Pribadi (Opsional)
                                                                            </summary>
                                                                            <div className="mt-2.5 space-y-2">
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
                                                                                                    'rounded-md px-2 py-1 text-[10.5px] font-medium transition-colors',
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
                                                                                <div className="flex flex-col gap-2 sm:flex-row">
                                                                                    <input
                                                                                        type="text"
                                                                                        placeholder="Tulis catatan pribadi untuk sesi ini..."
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
                                                                                        className="h-8 flex-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs"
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
                                                                                        className="h-8 shrink-0 rounded-lg bg-[var(--accent)] px-3 text-xs font-semibold text-white"
                                                                                    >
                                                                                        Simpan
                                                                                    </button>
                                                                                </div>
                                                                            </div>
                                                                        </details>
                                                                        )}
                                                                    </div>
                                                                    )}
                                                                </div>
                                                                    );
                                                                })()}
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                            </React.Fragment>
                                        );
                                    })}
                                </div>
                            );
                        })()}
                    </div>
                    );
                })()}

                {/* TAB 2: RPS & BOBOT 100% + KAPRODI VALIDATION */}
                {activeTab === 'rps' && (() => {
                    const sessionsList: any[] = courseClass.sessions ?? [];
                    const sessionsWithMat = sessionsList.filter((s: any) => (s.materials?.length ?? 0) > 0).length;
                    const cpmkList: any[] = rpsForm.data.cpmk ?? [];
                    const mappedCplCount = cpmkList.filter(
                        (c: any) => Array.isArray(c.cpl_codes) && c.cpl_codes.length > 0,
                    ).length;

                    return (
                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-stretch [&>*]:min-w-0">
                        {/* Left Column: RPS Overview & Weights + 16-Session Syllabus Map */}
                        <div className="flex flex-col gap-4 lg:col-span-7 lg:h-[700px]">
                            <SectionCard
                                title="Rancangan Pembelajaran Semester (RPS) & Bobot Penilaian"
                                subtitle={
                                    canUpdateRps
                                        ? 'Atur komponen penilaian dengan total bobot tepat 100%.'
                                        : `Tinjau ringkasan RPS dan komposisi bobot kelas ${courseClass.code} (${courseClass.dosen?.name ?? ''}).`
                                }
                                className="shrink-0"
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
                                        <div className="rounded-lg border border-[color-mix(in_srgb,var(--warning)_35%,var(--border))] bg-[var(--warning-soft)]/45 p-3 text-xs">
                                            <strong className="text-[var(--text)]">Catatan Kaprodi:</strong>{' '}
                                            <span className="text-[var(--text-2)]">{courseClass.rps.reviewer_notes}</span>
                                        </div>
                                    )}

                                    <div>
                                        <label className="block text-[11px] font-semibold text-[var(--text-2)]">
                                            Ringkasan &amp; Deskripsi RPS
                                        </label>
                                        {canUpdateRps ? (
                                            <textarea
                                                rows={3}
                                                value={rpsForm.data.overview}
                                                onChange={(e) => rpsForm.setData('overview', e.target.value)}
                                                className="mt-1.5 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] p-2.5 text-xs text-[var(--text)]"
                                            />
                                        ) : (
                                            <div className="mt-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 text-xs leading-relaxed text-[var(--text)]">
                                                {rpsForm.data.overview || 'Belum ada ringkasan RPS.'}
                                            </div>
                                        )}
                                    </div>

                                    <div>
                                        <div className="flex items-center justify-between">
                                            <span className="text-[11px] font-semibold text-[var(--text-2)]">
                                                Komposisi Bobot Penilaian Akhir
                                            </span>
                                            <span
                                                className={cn(
                                                    'font-mono text-xs font-semibold tabular-nums',
                                                    totalWeight === 100 ? 'text-[var(--success)]' : 'text-[var(--danger)]',
                                                )}
                                            >
                                                Total: {totalWeight}%{totalWeight === 100 ? ' (Sesuai)' : ' (Harus 100%)'}
                                            </span>
                                        </div>
                                        <div className="mt-2 flex h-2 w-full overflow-hidden rounded-full bg-[var(--surface-2)]">
                                            {[
                                                { k: 'presensi' as const, color: 'bg-[var(--success)]' },
                                                { k: 'tugas' as const, color: 'bg-[var(--accent)]' },
                                                { k: 'kuis' as const, color: 'bg-[var(--info)]' },
                                                { k: 'uts' as const, color: 'bg-[var(--warning)]' },
                                                { k: 'uas' as const, color: 'bg-slate-600 dark:bg-slate-400' },
                                            ].map(({ k, color }) => {
                                                const val = Math.max(0, Number(rpsForm.data.weights[k] || 0));
                                                if (val === 0) return null;
                                                const widthPct = Math.min(100, (val / Math.max(100, totalWeight)) * 100);
                                                return (
                                                    <div
                                                        key={`bar-${k}`}
                                                        title={`${k.toUpperCase()}: ${val}%`}
                                                        className={cn('h-full transition-all', color)}
                                                        style={{ width: `${widthPct}%` }}
                                                    />
                                                );
                                            })}
                                        </div>
                                        <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                                            {(['presensi', 'tugas', 'kuis', 'uts', 'uas'] as const).map((key) => (
                                                <div key={key} className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2.5 last:col-span-2 sm:last:col-span-1">
                                                    <div className="text-[11px] font-medium text-[var(--text-3)] capitalize">
                                                        {key === 'uts' || key === 'uas' ? key.toUpperCase() : key}
                                                    </div>
                                                    {canUpdateRps ? (
                                                        <input
                                                            type="number"
                                                            min={0}
                                                            max={100}
                                                            aria-label={`Bobot ${key}`}
                                                            value={rpsForm.data.weights[key]}
                                                            onChange={(e) =>
                                                                rpsForm.setData('weights', {
                                                                    ...rpsForm.data.weights,
                                                                    [key]: Number(e.target.value),
                                                                })
                                                            }
                                                            className="mt-1 h-8 w-full rounded border border-[var(--border)] bg-[var(--surface)] px-2 font-mono text-sm font-semibold tabular-nums"
                                                        />
                                                    ) : (
                                                        <div className="mt-1 font-mono text-base font-bold text-[var(--text)] tabular-nums">
                                                            {rpsForm.data.weights[key]}%
                                                        </div>
                                                    )}
                                                </div>
                                            ))}
                                        </div>
                                        {rpsForm.errors.weights && (
                                            <p className="mt-1.5 text-xs text-[var(--danger)]">{rpsForm.errors.weights}</p>
                                        )}
                                    </div>

                                    {canUpdateRps && (
                                        <div className="flex flex-wrap gap-2 pt-1">
                                            <button
                                                type="button"
                                                disabled={rpsForm.processing || totalWeight !== 100}
                                                onClick={() => handleSaveRps(false)}
                                                className="h-9 flex-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-4 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)] disabled:opacity-50 sm:flex-none"
                                            >
                                                {canReviewRps ? 'Simpan Perubahan RPS' : 'Simpan Draf RPS'}
                                            </button>
                                            {!canReviewRps && (
                                                <button
                                                    type="button"
                                                    disabled={rpsForm.processing || totalWeight !== 100}
                                                    onClick={() => handleSaveRps(true)}
                                                    className="h-9 flex-1 rounded-md bg-[var(--accent)] px-4 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50 sm:flex-none"
                                                >
                                                    Ajukan Validasi ke Kaprodi
                                                </button>
                                            )}
                                        </div>
                                    )}
                                </div>
                            </SectionCard>

                            {/* Peta Silabus 16 Pertemuan */}
                            <section className="card-surface flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl">
                                <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface)] px-4 py-3">
                                    <div>
                                        <h3 className="text-sm font-semibold text-[var(--text)]">
                                            Peta Rencana 16 Pertemuan &amp; Kesiapan Materi
                                        </h3>
                                        <p className="mt-0.5 text-[11px] text-[var(--text-3)]">
                                            Keselarasan topik, sub-CPMK, dan ketersediaan bahan ajar tiap sesi.
                                        </p>
                                    </div>
                                    <span className="shrink-0 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--text-2)] tabular-nums">
                                        {sessionsWithMat}/{totalSessions} Sesi Bermateri
                                    </span>
                                </div>
                                <div className="min-h-0 flex-1 divide-y divide-[var(--border)] overflow-y-auto px-4">
                                    {sessionsList.map((s: any) => {
                                        const mCount = s.materials?.length ?? 0;
                                        return (
                                            <div key={`map-${s.id}`} className="flex items-start justify-between gap-3 py-2.5 text-xs">
                                                <div className="flex min-w-0 items-start gap-2.5">
                                                    <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded bg-[var(--surface-2)] font-mono text-[10.5px] font-bold text-[var(--text-2)]">
                                                        {String(s.session_number).padStart(2, '0')}
                                                    </span>
                                                    <div className="min-w-0">
                                                        <div className="truncate font-semibold text-[var(--text)]">{s.title}</div>
                                                        <div className="mt-0.5 line-clamp-1 text-[11px] text-[var(--text-3)]">
                                                            {s.sub_cpmk || s.learning_method}
                                                        </div>
                                                    </div>
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setFocusSessionId(s.id);
                                                        setStudyMode('focus');
                                                        setActiveTab('sesi');
                                                    }}
                                                    className={cn(
                                                        'shrink-0 rounded px-2 py-0.5 font-mono text-[10.5px] font-medium transition-colors',
                                                        mCount > 0
                                                            ? 'bg-[var(--success-soft)] text-[var(--success)] hover:underline'
                                                            : 'bg-[var(--surface-2)] text-[var(--text-3)] hover:text-[var(--accent-fg)]',
                                                    )}
                                                >
                                                    {mCount > 0 ? `${mCount} materi →` : 'Kosong →'}
                                                </button>
                                            </div>
                                        );
                                    })}
                                </div>
                            </section>
                        </div>

                        {/* Right Column: Kaprodi Decision Panel (Top) + Scrollable CPMK List */}
                        <div className="flex flex-col gap-4 lg:col-span-5 lg:h-[700px]">
                            {canReviewRps && (() => {
                                const rpsStatus = courseClass.rps?.status ?? 'draf';
                                const isApproved = rpsStatus === 'disetujui';
                                const isNeedsRevision = rpsStatus === 'perlu_revisi';
                                const isSubmitted = rpsStatus === 'diajukan';
                                return (
                                    <SectionCard
                                        title="Keputusan Validasi Kaprodi"
                                        subtitle="Periksa 3 indikator kesiapan berikut sebelum menetapkan persetujuan RPS"
                                        className="shrink-0"
                                        action={<StatusBadge status={rpsStatus} />}
                                    >
                                        <div className="space-y-3">
                                            <div className="grid grid-cols-3 gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2.5 text-center text-[11px]">
                                                <div>
                                                    <div className="text-[var(--text-3)]">Bobot Nilai</div>
                                                    <div
                                                        className={cn(
                                                            'mt-0.5 font-mono font-bold tabular-nums',
                                                            totalWeight === 100 ? 'text-[var(--success)]' : 'text-[var(--danger)]',
                                                        )}
                                                    >
                                                        {totalWeight}% {totalWeight === 100 ? '✓' : '✕'}
                                                    </div>
                                                    <div className="mt-0.5 text-[10px] text-[var(--text-3)]">
                                                        {totalWeight === 100 ? 'Sesuai standar' : 'Wajib tepat 100%'}
                                                    </div>
                                                </div>
                                                <div className="border-x border-[var(--border)] px-1">
                                                    <div className="text-[var(--text-3)]">CPMK Terisi</div>
                                                    <div
                                                        className={cn(
                                                            'mt-0.5 font-mono font-bold tabular-nums',
                                                            cpmkList.length > 0 ? 'text-[var(--success)]' : 'text-[var(--danger)]',
                                                        )}
                                                    >
                                                        {cpmkList.length} butir {cpmkList.length > 0 ? '✓' : '✕'}
                                                    </div>
                                                    <div className="mt-0.5 text-[10px] text-[var(--text-3)]">
                                                        {mappedCplCount > 0 ? `${mappedCplCount} terpetakan CPL` : 'Siap ditinjau'}
                                                    </div>
                                                </div>
                                                <div>
                                                    <div className="text-[var(--text-3)]">Rencana Sesi</div>
                                                    <div className="mt-0.5 font-mono font-bold text-[var(--text)] tabular-nums">
                                                        {sessionsList.length}/{totalSessions || 16}
                                                    </div>
                                                    <div className="mt-0.5 text-[10px] text-[var(--text-3)]">
                                                        {sessionsWithMat} sesi bermateri
                                                    </div>
                                                </div>
                                            </div>

                                            <div
                                                className={cn(
                                                    'flex items-start gap-2 rounded-lg border px-3 py-2 text-[11px] leading-relaxed',
                                                    isApproved
                                                        ? 'border-[color-mix(in_srgb,var(--success)_35%,var(--border))] bg-[var(--success-soft)]/50 text-[var(--success)]'
                                                        : isNeedsRevision
                                                          ? 'border-[color-mix(in_srgb,var(--danger)_35%,var(--border))] bg-[var(--danger-soft)]/50 text-[var(--danger)]'
                                                          : isSubmitted
                                                            ? 'border-[color-mix(in_srgb,var(--info)_35%,var(--border))] bg-[var(--info-soft)]/50 text-[var(--info)]'
                                                            : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-2)]',
                                                )}
                                            >
                                                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                                <span>
                                                    {isApproved
                                                        ? 'RPS telah disetujui. Anda tetap dapat memperbarui catatan atau meminta revisi bila ada pembaruan.'
                                                        : isNeedsRevision
                                                          ? 'Berstatus Perlu Revisi — sedang menunggu dosen pengampu memperbaiki dan mengajukan ulang.'
                                                          : isSubmitted
                                                            ? 'Siap diputuskan — klik Setujui RPS jika sudah memenuhi standar, atau Minta Revisi beserta arahan.'
                                                            : 'Masih berstatus draf dosen, namun dapat Anda tinjau atau validasi langsung.'}
                                                </span>
                                            </div>

                                            <div>
                                                <label className="mb-1 block text-[11px] font-semibold text-[var(--text-2)]">
                                                    Catatan Validasi / Arahan Revisi
                                                </label>
                                                <textarea
                                                    rows={2}
                                                    placeholder="Catatan persetujuan (opsional) atau arahan perbaikan (wajib diisi jika meminta revisi)..."
                                                    value={reviewForm.data.reviewer_notes}
                                                    onChange={(e) => reviewForm.setData('reviewer_notes', e.target.value)}
                                                    className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] p-2.5 text-xs"
                                                />
                                                {reviewForm.errors.reviewer_notes && (
                                                    <p className="mt-1 text-xs text-[var(--danger)]">{reviewForm.errors.reviewer_notes}</p>
                                                )}
                                            </div>
                                            <div className="grid grid-cols-2 gap-2">
                                                <button
                                                    type="button"
                                                    disabled={reviewForm.processing}
                                                    onClick={() => handleKaprodiReview('disetujui')}
                                                    className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md bg-[var(--success)] px-3 text-xs font-semibold text-white transition-opacity hover:opacity-95 disabled:opacity-60"
                                                >
                                                    <ShieldCheck className="h-3.5 w-3.5" />
                                                    {isApproved ? 'Setujui Ulang' : 'Setujui RPS'}
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={reviewForm.processing}
                                                    onClick={() => handleKaprodiReview('perlu_revisi')}
                                                    className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md border border-[var(--danger)] bg-[var(--danger-soft)] px-3 text-xs font-semibold text-[var(--danger)] transition-colors hover:bg-[var(--danger)] hover:text-white disabled:opacity-60"
                                                >
                                                    <ShieldAlert className="h-3.5 w-3.5" />
                                                    Minta Revisi
                                                </button>
                                            </div>
                                        </div>
                                    </SectionCard>
                                );
                            })()}

                            <section className="card-surface flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl">
                                <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface)] px-4 py-3">
                                    <div>
                                        <h3 className="text-sm font-semibold text-[var(--text)]">
                                            Daftar CPMK &amp; Pemetaan CPL ({cpmkList.length})
                                        </h3>
                                        <p className="mt-0.5 text-[11px] text-[var(--text-3)]">
                                            Capaian pembelajaran mata kuliah dan kontribusi terhadap CPL Prodi.
                                        </p>
                                    </div>
                                    {canUpdateRps && (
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
                                            className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-[var(--accent-fg)] hover:underline"
                                        >
                                            <Plus className="h-3.5 w-3.5" />
                                            Tambah CPMK
                                        </button>
                                    )}
                                </div>
                                <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-4">
                                    {cpmkList.map((item: any, idx: number) => {
                                        const matchedSessions = sessionsList.filter((s: any) =>
                                            String(s.sub_cpmk ?? '').toLowerCase().includes(String(item.code ?? '').toLowerCase()),
                                        );
                                        const linkedSessions =
                                            matchedSessions.length > 0
                                                ? matchedSessions
                                                : sessionsList.filter(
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
                                                {canUpdateRps ? (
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
                                                                className="h-7 w-28 rounded border border-[var(--border)] bg-[var(--surface)] px-2 font-mono text-[11px] font-semibold text-[var(--accent-fg)]"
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
                                                        {programLos.length > 0 && (
                                                            <div className="space-y-1 pt-1">
                                                                <div className="text-[10.5px] font-medium text-[var(--text-3)]">
                                                                    Pemetaan ke CPL Prodi:
                                                                </div>
                                                                <div className="flex flex-wrap gap-1.5">
                                                                    {programLos.map((lo) => {
                                                                        const selectedCodes: string[] = Array.isArray(item.cpl_codes)
                                                                            ? item.cpl_codes
                                                                            : [];
                                                                        const isChecked = selectedCodes.includes(lo.code);
                                                                        return (
                                                                            <button
                                                                                key={lo.id}
                                                                                type="button"
                                                                                title={lo.description}
                                                                                onClick={() => {
                                                                                    const nextCodes = isChecked
                                                                                        ? selectedCodes.filter((c) => c !== lo.code)
                                                                                        : [...selectedCodes, lo.code];
                                                                                    const next = [...rpsForm.data.cpmk];
                                                                                    next[idx] = { ...item, cpl_codes: nextCodes };
                                                                                    rpsForm.setData('cpmk', next);
                                                                                }}
                                                                                className={cn(
                                                                                    'rounded border px-2 py-0.5 font-mono text-[10.5px] font-medium transition-colors',
                                                                                    isChecked
                                                                                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-fg)]'
                                                                                        : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-3)] hover:border-[var(--accent)]',
                                                                                )}
                                                                            >
                                                                                {isChecked ? '✓ ' : '+ '}
                                                                                {lo.code}
                                                                            </button>
                                                                        );
                                                                    })}
                                                                </div>
                                                            </div>
                                                        )}
                                                    </div>
                                                ) : (
                                                    <>
                                                        <div className="flex items-center justify-between gap-2">
                                                            <div className="flex flex-wrap items-center gap-1.5">
                                                                <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-[var(--accent-fg)]">
                                                                    <Award className="h-3.5 w-3.5" />
                                                                    {item.code}
                                                                </span>
                                                                {(item.cpl_codes ?? []).map((cplCode: string) => (
                                                                    <span
                                                                        key={cplCode}
                                                                        title={programLos.find((l) => l.code === cplCode)?.description ?? cplCode}
                                                                        className="rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--text-2)]"
                                                                    >
                                                                        {cplCode}
                                                                    </span>
                                                                ))}
                                                            </div>
                                                            <span className="font-mono text-[10.5px] text-[var(--text-3)] tabular-nums">
                                                                {linkedSessions.length} Pertemuan
                                                            </span>
                                                        </div>
                                                        <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-2)]">{item.description}</p>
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
                            </section>
                        </div>
                    </div>
                    );
                })()}

                {/* TAB 3: TUGAS */}
                {activeTab === 'tugas' && (
                    <div className="space-y-4">
                        {canCreateAssignment && (
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-medium text-[var(--text-2)]">
                                    Daftar Tugas ({courseClass.assignments?.length ?? 0})
                                </span>
                                <button
                                    type="button"
                                    onClick={() => setShowAsgForm((v) => !v)}
                                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                                >
                                    <Plus className="h-3.5 w-3.5" />
                                    {showAsgForm ? 'Tutup Form Tugas' : 'Terbitkan Tugas'}
                                </button>
                            </div>
                        )}

                        {canCreateAssignment && (showAsgForm || Boolean(asgForm.errors.rubric)) && (
                            <SectionCard title="Terbitkan Tugas Baru">
                                <form
                                    onSubmit={(e) => {
                                        e.preventDefault();
                                        asgForm.post(`/classes/${courseClass.id}/assignments`, {
                                            forceFormData: true,
                                        });
                                    }}
                                    className="grid gap-3 sm:grid-cols-2"
                                >
                                    <div>
                                        <label className="mb-1 block text-[11px] font-semibold text-[var(--text-2)]">
                                            Judul Tugas <span className="text-[var(--danger)]">*</span>
                                        </label>
                                        <input
                                            type="text"
                                            required
                                            placeholder="Contoh: Analisis Problem Tree & Stakeholder LMS"
                                            value={asgForm.data.title}
                                            onChange={(e) => asgForm.setData('title', e.target.value)}
                                            className="h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 text-xs"
                                        />
                                    </div>
                                    <div>
                                        <label className="mb-1 block text-[11px] font-semibold text-[var(--text-2)]">
                                            Tenggat Pengumpulan <span className="text-[var(--danger)]">*</span>
                                        </label>
                                        <input
                                            type="datetime-local"
                                            required
                                            value={asgForm.data.due_at}
                                            onChange={(e) => asgForm.setData('due_at', e.target.value)}
                                            className="h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs"
                                        />
                                    </div>
                                    <div>
                                        <label className="mb-1 block text-[11px] font-semibold text-[var(--text-2)]">
                                            Nilai Maksimum
                                        </label>
                                        <input
                                            type="number"
                                            min={10}
                                            max={1000}
                                            required
                                            value={asgForm.data.max_score}
                                            onChange={(e) => asgForm.setData('max_score', Number(e.target.value) || 100)}
                                            className="h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs"
                                        />
                                    </div>
                                    <div>
                                        <label className="mb-1 block text-[11px] font-semibold text-[var(--text-2)]">
                                            Lampiran Soal / Panduan (opsional, maks 25 MB)
                                        </label>
                                        <label className="flex h-9 cursor-pointer items-center gap-1.5 rounded-md border border-dashed border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs text-[var(--text-2)] hover:border-[var(--accent)]">
                                            <Paperclip className="h-3.5 w-3.5 shrink-0 text-[var(--text-3)]" />
                                            <span className="truncate">
                                                {asgForm.data.attachment
                                                    ? asgForm.data.attachment.name
                                                    : 'Unggah PDF / DOCX / ZIP soal...'}
                                            </span>
                                            <input
                                                type="file"
                                                className="sr-only"
                                                onChange={(e) =>
                                                    asgForm.setData('attachment', e.target.files?.[0] ?? null)
                                                }
                                            />
                                        </label>
                                    </div>
                                    <div className="sm:col-span-2">
                                        <label className="mb-1 block text-[11px] font-semibold text-[var(--text-2)]">
                                            Instruksi Pengerjaan Tugas <span className="text-[var(--danger)]">*</span>
                                        </label>
                                        <textarea
                                            required
                                            rows={2}
                                            placeholder="Jelaskan ketentuan format berkas, ruang lingkup tugas, atau referensi..."
                                            value={asgForm.data.description}
                                            onChange={(e) => asgForm.setData('description', e.target.value)}
                                            className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] p-2.5 text-xs"
                                        />
                                    </div>
                                    <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--text-2)] sm:col-span-2">
                                        <input
                                            type="checkbox"
                                            checked={!asgForm.data.allow_late}
                                            onChange={(e) => asgForm.setData('allow_late', !e.target.checked)}
                                            className="h-4 w-4 accent-[var(--accent)]"
                                        />
                                        <span>Tenggat ketat (tolak pengumpulan setelah batas waktu)</span>
                                    </label>
                                    <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--text-2)] sm:col-span-2">
                                        <input
                                            type="checkbox"
                                            checked={asgForm.data.is_group_assignment}
                                            onChange={(e) => asgForm.setData('is_group_assignment', e.target.checked)}
                                            className="h-4 w-4 accent-[var(--accent)]"
                                        />
                                        <span>Tugas Kelompok (1 unggahan mewakili seluruh anggota kelompok)</span>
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
                                        {rubricTemplates.length > 0 && (
                                            <div className="flex flex-wrap items-center gap-1.5 rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5">
                                                <span className="text-[11px] font-medium text-[var(--text-3)]">Muat Template:</span>
                                                {rubricTemplates.map((tpl) => (
                                                    <span
                                                        key={tpl.id}
                                                        className="inline-flex items-center gap-1 rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-0.5 text-[11px]"
                                                    >
                                                        <button
                                                            type="button"
                                                            onClick={() => asgForm.setData('rubric', tpl.criteria.map((c) => ({ ...c })))}
                                                            className="font-medium text-[var(--accent-fg)] hover:underline"
                                                        >
                                                            {tpl.name}
                                                        </button>
                                                        {(tpl.user_id === user.id || user.role === 'admin_akademik' || user.role === 'admin_sistem') && (
                                                            <button
                                                                type="button"
                                                                title="Hapus template"
                                                                aria-label={`Hapus template ${tpl.name}`}
                                                                onClick={() => setDeleteTemplateTarget(tpl)}
                                                                className="px-0.5 text-[var(--text-3)] hover:text-[var(--danger)]"
                                                            >
                                                                ×
                                                            </button>
                                                        )}
                                                    </span>
                                                ))}
                                            </div>
                                        )}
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
                                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    asgForm.setData('rubric', [
                                                        ...asgForm.data.rubric,
                                                        { criteria: '', weight: Math.max(5, 100 - totalAsgRubricWeight) },
                                                    ])
                                                }
                                                className="inline-flex h-7 items-center gap-1 rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11px] font-medium text-[var(--accent-fg)]"
                                            >
                                                <Plus className="h-3 w-3" />
                                                Tambah Kriteria Rubrik
                                            </button>
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                <input
                                                    type="text"
                                                    value={rubricTplName}
                                                    onChange={(e) => setRubricTplName(e.target.value)}
                                                    placeholder="Nama template rubrik..."
                                                    className="h-7 w-40 rounded border border-[var(--border)] bg-[var(--surface)] px-2 text-[11px]"
                                                />
                                                <label className="inline-flex items-center gap-1 text-[11px] text-[var(--text-3)]">
                                                    <input
                                                        type="checkbox"
                                                        checked={rubricTplShared}
                                                        onChange={(e) => setRubricTplShared(e.target.checked)}
                                                        className="h-3 w-3 accent-[var(--accent)]"
                                                    />
                                                    Bagikan ke dosen
                                                </label>
                                                <button
                                                    type="button"
                                                    disabled={savingRubricTpl || !rubricTplName.trim() || totalAsgRubricWeight !== 100}
                                                    onClick={() => {
                                                        setSavingRubricTpl(true);
                                                        router.post(
                                                            '/rubric-templates',
                                                            {
                                                                name: rubricTplName.trim(),
                                                                criteria: asgForm.data.rubric,
                                                                is_shared: rubricTplShared,
                                                            },
                                                            {
                                                                preserveScroll: true,
                                                                onSuccess: () => setRubricTplName(''),
                                                                onFinish: () => setSavingRubricTpl(false),
                                                            },
                                                        );
                                                    }}
                                                    className="h-7 rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11px] font-medium text-[var(--text-2)] hover:border-[var(--accent)] disabled:opacity-40"
                                                >
                                                    Simpan Template
                                                </button>
                                            </div>
                                        </div>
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
                                const subs: any[] = asg.submissions ?? [];
                                const gradedSubs = subs.filter((s) => s.status === 'dinilai').length;
                                const ungradedSubs = subs.length - gradedSubs;
                                const totalEnrolled = classAnalytics?.enrolled_count ?? 0;
                                return (
                                    <Link
                                        key={asg.id}
                                        href={`/classes/${courseClass.id}/assignments/${asg.id}`}
                                        className="interactive-card group flex flex-col justify-between rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4"
                                    >
                                        <div>
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--text-3)]">
                                                    <Clock className="h-3 w-3" />
                                                    Tenggat: {formatDateTimeId(asg.due_at)}
                                                </span>
                                                <div className="flex items-center gap-1.5">
                                                    {asg.is_group_assignment && (
                                                        <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-fg)]">
                                                            Kelompok
                                                        </span>
                                                    )}
                                                    {isStudentRole ? (
                                                        mySub && <StatusBadge status={mySub.status} />
                                                    ) : ungradedSubs > 0 ? (
                                                        <span className="rounded bg-[var(--warning-soft)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--warning)] tabular-nums">
                                                            {ungradedSubs} perlu dinilai
                                                        </span>
                                                    ) : subs.length > 0 ? (
                                                        <span className="rounded bg-[var(--success-soft)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--success)]">
                                                            Semua dinilai
                                                        </span>
                                                    ) : null}
                                                </div>
                                            </div>
                                            <h3 className="mt-2 text-sm font-semibold text-[var(--text)] transition-colors group-hover:text-[var(--accent-fg)]">
                                                {asg.title}
                                            </h3>
                                            <p className="mt-1 line-clamp-2 text-xs text-[var(--text-2)]">{asg.description}</p>
                                        </div>
                                        <div className="mt-3">
                                            {!isStudentRole && (
                                                <div className="mb-2 flex items-center justify-between border-t border-[var(--border)] pt-2 font-mono text-[11px] text-[var(--text-3)] tabular-nums">
                                                    <span>
                                                        Terkumpul: {subs.length}{totalEnrolled > 0 ? `/${totalEnrolled}` : ''}
                                                    </span>
                                                    <span>
                                                        Dinilai: {gradedSubs}/{subs.length} · {asg.rubric?.length ?? 0} kriteria
                                                    </span>
                                                </div>
                                            )}
                                            <div className="text-xs font-medium text-[var(--accent-fg)] transition-transform group-hover:translate-x-0.5">
                                                {isStudentRole
                                                    ? 'Buka & Kumpulkan →'
                                                    : isSupervisorView
                                                      ? 'Tinjau Pengumpulan & Nilai →'
                                                      : 'Kelola & Nilai Rubrik →'}
                                            </div>
                                        </div>
                                    </Link>
                                );
                            })}
                        </div>
                    </div>
                )}

                {/* TAB 4: KUIS DARING */}
                {activeTab === 'kuis' && (
                    <QuizzesTab
                        courseClassId={courseClass.id}
                        quizzes={courseClass.quizzes ?? []}
                        defaultSessionId={courseClass.sessions?.[5]?.id ?? ''}
                        canCreateQuiz={canCreateQuiz}
                        isStudentRole={isStudentRole}
                        isSupervisorView={isSupervisorView}
                    />
                )}

                {/* TAB 5: PENGUMUMAN & FORUM DISKUSI */}
                {activeTab === 'forum' && (
                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start [&>*]:min-w-0">
                        <div className="space-y-4 lg:col-span-7">
                            <SectionCard
                                title="Diskusi Kelas"
                                action={
                                    canParticipateForum ? (
                                        <button
                                            type="button"
                                            onClick={() => setShowThreadForm((v) => !v)}
                                            className="inline-flex h-8 items-center gap-1 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                                        >
                                            <Plus className="h-3.5 w-3.5" />
                                            {showThreadForm ? 'Tutup Form' : 'Topik Baru'}
                                        </button>
                                    ) : null
                                }
                            >
                                {canParticipateForum && showThreadForm && (
                                <form
                                    onSubmit={(e) => {
                                        e.preventDefault();
                                        threadForm.post(`/classes/${courseClass.id}/threads`, {
                                            preserveScroll: true,
                                            onSuccess: () => {
                                                threadForm.reset();
                                                setShowThreadForm(false);
                                            },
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
                                )}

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
                                                        <MessageSquare className="h-4 w-4 shrink-0 text-[var(--accent-fg)]" />
                                                        <span>{t.title}</span>
                                                        {t.is_pinned && (
                                                            <span className="inline-flex items-center gap-1 rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-fg)]">
                                                                <Pin className="h-2.5 w-2.5" />
                                                                Disematkan
                                                            </span>
                                                        )}
                                                        {t.is_locked && (
                                                            <span className="inline-flex items-center gap-1 rounded bg-[var(--warning-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--warning)]">
                                                                <Lock className="h-2.5 w-2.5" />
                                                                Terkunci
                                                            </span>
                                                        )}
                                                    </div>
                                                    {(canEditClass || t.author_id === user.id) && (
                                                        <div className="flex flex-wrap items-center gap-1.5">
                                                            {canEditClass && (
                                                                <>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() =>
                                                                            router.post(`/threads/${t.id}/toggle-pin`, {}, { preserveScroll: true })
                                                                        }
                                                                        className="inline-flex h-6 items-center gap-1 rounded border border-[var(--border)] bg-[var(--surface)] px-2 text-[10px] font-medium text-[var(--text-2)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                                                    >
                                                                        <Pin className="h-2.5 w-2.5" />
                                                                        {t.is_pinned ? 'Lepas Sematan' : 'Sematkan'}
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() =>
                                                                            router.post(`/threads/${t.id}/toggle-lock`, {}, { preserveScroll: true })
                                                                        }
                                                                        className="inline-flex h-6 items-center gap-1 rounded border border-[var(--border)] bg-[var(--surface)] px-2 text-[10px] font-medium text-[var(--text-2)] hover:border-[var(--warning)] hover:text-[var(--warning)]"
                                                                    >
                                                                        <Lock className="h-2.5 w-2.5" />
                                                                        {t.is_locked ? 'Buka Kunci' : 'Kunci Utas'}
                                                                    </button>
                                                                </>
                                                            )}
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    setDeleteForumTarget({
                                                                        kind: 'thread',
                                                                        id: t.id,
                                                                        label: t.title,
                                                                    })
                                                                }
                                                                className="inline-flex h-6 items-center gap-1 rounded border border-[var(--border)] bg-[var(--surface)] px-2 text-[10px] font-medium text-[var(--danger)] hover:border-[var(--danger)]"
                                                            >
                                                                <Trash2 className="h-2.5 w-2.5" />
                                                                Hapus
                                                            </button>
                                                        </div>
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
                                                    {(() => {
                                                        const allReplies: any[] = t.replies ?? [];
                                                        const byId = new Map(allReplies.map((item: any) => [item.id, item]));
                                                        const topLevel = allReplies.filter(
                                                            (item: any) => !item.parent_id || !byId.has(item.parent_id),
                                                        );
                                                        const childrenOf = (pid: number) =>
                                                            allReplies.filter((item: any) => item.parent_id === pid);

                                                        const renderReplyCard = (r: any, depth = 0) => (
                                                            <div key={r.id} className={depth > 0 ? 'ml-4 border-l-2 border-[var(--border)] pl-2.5' : ''}>
                                                                <div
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
                                                                        <div className="flex flex-wrap items-center gap-1">
                                                                            {canParticipateForum && !t.is_locked && depth === 0 && (
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={() =>
                                                                                        setReplyParentMap({
                                                                                            ...replyParentMap,
                                                                                            [t.id]: { id: r.id, authorName: r.author.name },
                                                                                        })
                                                                                    }
                                                                                    className="inline-flex items-center gap-1 rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-2)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                                                                >
                                                                                    <Reply className="h-2.5 w-2.5" />
                                                                                    Balas
                                                                                </button>
                                                                            )}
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
                                                                            {(canEditClass || r.author_id === user.id) && (
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={() =>
                                                                                        setDeleteForumTarget({
                                                                                            kind: 'reply',
                                                                                            id: r.id,
                                                                                            label: `balasan dari ${r.author.name}`,
                                                                                        })
                                                                                    }
                                                                                    className="rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--danger)] hover:border-[var(--danger)]"
                                                                                    title="Hapus balasan"
                                                                                >
                                                                                    <Trash2 className="h-2.5 w-2.5" />
                                                                                </button>
                                                                            )}
                                                                        </div>
                                                                    </div>
                                                                    <p className="mt-1 whitespace-pre-line text-[var(--text-2)]">{r.body}</p>
                                                                    {r.code_snippet && (
                                                                        <pre className="mt-2 overflow-x-auto rounded-md border border-[var(--border)] bg-[var(--bg)] p-2.5 font-mono text-[11px] leading-relaxed text-[var(--text)]">
                                                                            <code>{r.code_snippet}</code>
                                                                        </pre>
                                                                    )}
                                                                    {r.attachment_path && (
                                                                        <a
                                                                            href={`/replies/${r.id}/attachment`}
                                                                            target="_blank"
                                                                            rel="noreferrer"
                                                                            className="mt-2 inline-block overflow-hidden rounded-md border border-[var(--border)]"
                                                                        >
                                                                            <img
                                                                                src={`/replies/${r.id}/attachment`}
                                                                                alt={r.attachment_name || 'Lampiran diskusi'}
                                                                                className="max-h-48 max-w-full object-contain"
                                                                            />
                                                                        </a>
                                                                    )}
                                                                </div>
                                                                {childrenOf(r.id).length > 0 && (
                                                                    <div className="mt-1.5 space-y-1.5">
                                                                        {childrenOf(r.id).map((child: any) => renderReplyCard(child, depth + 1))}
                                                                    </div>
                                                                )}
                                                            </div>
                                                        );

                                                        return topLevel.map((r: any) => renderReplyCard(r, 0));
                                                    })()}

                                                    {canParticipateForum && !t.is_locked && (
                                                        <div className="space-y-2 pt-1">
                                                            {replyParentMap[t.id] && (
                                                                <div className="flex items-center justify-between rounded bg-[var(--accent-soft)] px-2.5 py-1 text-[11px] text-[var(--accent-fg)]">
                                                                    <span>
                                                                        Membalas komentar <strong>{replyParentMap[t.id]?.authorName}</strong>
                                                                    </span>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() =>
                                                                            setReplyParentMap({ ...replyParentMap, [t.id]: null })
                                                                        }
                                                                        className="font-semibold hover:underline"
                                                                    >
                                                                        Batal
                                                                    </button>
                                                                </div>
                                                            )}
                                                            <div className="flex flex-wrap gap-2">
                                                                <input
                                                                    type="text"
                                                                    placeholder="Tulis balasan diskusi..."
                                                                    value={replyMap[t.id] ?? ''}
                                                                    onChange={(e) => setReplyMap({ ...replyMap, [t.id]: e.target.value })}
                                                                    className="h-8 min-w-[160px] flex-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs"
                                                                />
                                                                <button
                                                                    type="button"
                                                                    title="Sisipkan potongan kode"
                                                                    onClick={() =>
                                                                        setReplyCodeOpenMap({
                                                                            ...replyCodeOpenMap,
                                                                            [t.id]: !replyCodeOpenMap[t.id],
                                                                        })
                                                                    }
                                                                    className={cn(
                                                                        'inline-flex h-8 items-center gap-1 rounded-md border px-2 text-[11px]',
                                                                        replyCodeOpenMap[t.id]
                                                                            ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-fg)]'
                                                                            : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-2)]',
                                                                    )}
                                                                >
                                                                    <Code2 className="h-3.5 w-3.5" />
                                                                    <span className="hidden sm:inline">Kode</span>
                                                                </button>
                                                                <label
                                                                    title="Lampirkan gambar (PNG/JPG/WEBP)"
                                                                    className={cn(
                                                                        'inline-flex h-8 cursor-pointer items-center gap-1 rounded-md border px-2 text-[11px]',
                                                                        replyFileMap[t.id]
                                                                            ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-fg)]'
                                                                            : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-2)]',
                                                                    )}
                                                                >
                                                                    <ImageIcon className="h-3.5 w-3.5" />
                                                                    <span className="hidden max-w-[90px] truncate sm:inline">
                                                                        {replyFileMap[t.id] ? replyFileMap[t.id]?.name : 'Gambar'}
                                                                    </span>
                                                                    <input
                                                                        type="file"
                                                                        accept="image/png,image/jpeg,image/webp"
                                                                        className="sr-only"
                                                                        onChange={(e) =>
                                                                            setReplyFileMap({
                                                                                ...replyFileMap,
                                                                                [t.id]: e.target.files?.[0] ?? null,
                                                                            })
                                                                        }
                                                                    />
                                                                </label>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => {
                                                                        const text = replyMap[t.id] ?? '';
                                                                        if (!text.trim()) return;
                                                                        router.post(
                                                                            `/threads/${t.id}/replies`,
                                                                            {
                                                                                body: text,
                                                                                parent_id: replyParentMap[t.id]?.id ?? null,
                                                                                code_snippet: replyCodeMap[t.id] ?? '',
                                                                                attachment: replyFileMap[t.id] ?? null,
                                                                            },
                                                                            {
                                                                                forceFormData: true,
                                                                                preserveScroll: true,
                                                                                onSuccess: () => {
                                                                                    setReplyMap({ ...replyMap, [t.id]: '' });
                                                                                    setReplyParentMap({ ...replyParentMap, [t.id]: null });
                                                                                    setReplyCodeMap({ ...replyCodeMap, [t.id]: '' });
                                                                                    setReplyCodeOpenMap({ ...replyCodeOpenMap, [t.id]: false });
                                                                                    setReplyFileMap({ ...replyFileMap, [t.id]: null });
                                                                                },
                                                                            },
                                                                        );
                                                                    }}
                                                                    className="h-8 rounded-md bg-[var(--accent)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                                                                >
                                                                    Kirim
                                                                </button>
                                                            </div>
                                                            {replyCodeOpenMap[t.id] && (
                                                                <textarea
                                                                    rows={3}
                                                                    placeholder="Tempel potongan kode (SQL, PHP, Python, JS)..."
                                                                    value={replyCodeMap[t.id] ?? ''}
                                                                    onChange={(e) =>
                                                                        setReplyCodeMap({ ...replyCodeMap, [t.id]: e.target.value })
                                                                    }
                                                                    className="w-full rounded-md border border-[var(--border)] bg-[var(--surface)] p-2 font-mono text-[11px]"
                                                                />
                                                            )}
                                                        </div>
                                                    )}
                                                    {t.is_locked && (
                                                        <p className="pt-1 text-[11px] font-medium text-[var(--warning)]">
                                                            Utas diskusi telah dikunci oleh dosen pengampu.
                                                        </p>
                                                    )}
                                                </div>
                                            </div>
                                        ))
                                    )}
                                </div>
                                <ConfirmDialog
                                    open={Boolean(deleteForumTarget)}
                                    danger
                                    title={
                                        deleteForumTarget?.kind === 'thread'
                                            ? 'Hapus Topik Diskusi?'
                                            : 'Hapus Balasan Diskusi?'
                                    }
                                    description={`Yakin ingin menghapus ${deleteForumTarget?.label ?? ''}? Tindakan ini tidak dapat dibatalkan.`}
                                    confirmLabel="Ya, Hapus"
                                    onCancel={() => setDeleteForumTarget(null)}
                                    onConfirm={() => {
                                        if (!deleteForumTarget) return;
                                        const target = deleteForumTarget;
                                        setDeleteForumTarget(null);
                                        router.delete(
                                            target.kind === 'thread' ? `/threads/${target.id}` : `/replies/${target.id}`,
                                            { preserveScroll: true },
                                        );
                                    }}
                                />
                            </SectionCard>
                        </div>

                        <div className="lg:col-span-5">
                            <AnnouncementsPanel
                                classId={courseClass.id}
                                announcements={courseClass.announcements}
                                canCreateAnnouncement={Boolean(canCreateAnnouncement)}
                            />
                        </div>
                    </div>
                )}

                {/* TAB 6: PESERTA & PROGRES (ACTIVITY COMPLETION & ANALYTICS) */}
                {activeTab === 'peserta' && canViewRosterAnalytics && (
                    <RosterAnalyticsTab rosterAnalytics={rosterAnalytics} />
                )}

                {/* TAB 7: GAMIFIKASI & LEADERBOARD */}
                {activeTab === 'gamifikasi' && (gamification?.enabled || canEditClass) && (
                    <GamificationTab
                        courseClassId={courseClass.id}
                        currentUserId={user.id}
                        canEditClass={canEditClass}
                        gamification={gamification}
                    />
                )}

                {/* TAB 8: EVALUASI DOSEN OLEH MAHASISWA (EDOM) */}
                {activeTab === 'edom' && edomData && (
                    <EdomTab
                        courseClassId={courseClass.id}
                        classCode={courseClass.code}
                        courseName={courseClass.course?.name}
                        dosenName={courseClass.dosen?.name}
                        edomData={edomData}
                    />
                )}
            </div>

            {viewerModal && (
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-label={`Pratinjau ${viewerModal.material.title}`}
                    className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-2 backdrop-blur-sm sm:p-5"
                    onClick={() => setViewerModal(null)}
                >
                    <div
                        className="popover-surface flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-4 py-3">
                            <div className="min-w-0 flex-1">
                                <div className="truncate text-sm font-semibold text-[var(--text)]">
                                    {viewerModal.material.title}
                                </div>
                                <div className="truncate text-[11px] text-[var(--text-3)]">
                                    {viewerModal.material.file_name || viewerModal.material.type.toUpperCase()}
                                    {viewerModal.material.file_size_kb > 0 ? ` · ${viewerModal.material.file_size_kb} KB` : ''}
                                </div>
                            </div>
                            <div className="flex items-center gap-1.5">
                                {viewerModal.previewUrl && (
                                    <a
                                        href={viewerModal.previewUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                    >
                                        <ExternalLink className="h-3.5 w-3.5" />
                                        <span>Lihat di Tab Baru</span>
                                    </a>
                                )}
                                {viewerModal.downloadUrl && (
                                    <a
                                        href={viewerModal.downloadUrl}
                                        className="inline-flex h-8 items-center gap-1 rounded-lg bg-[var(--accent)] px-3 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
                                    >
                                        <Download className="h-3.5 w-3.5" />
                                        Unduh
                                    </a>
                                )}
                                <button
                                    type="button"
                                    onClick={() => setViewerModal(null)}
                                    aria-label="Tutup pratinjau"
                                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text-2)] hover:text-[var(--text)]"
                                >
                                    <X className="h-4 w-4" />
                                </button>
                            </div>
                        </div>
                        <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-5">
                            <DocumentViewer
                                title={viewerModal.material.title}
                                type={viewerModal.material.type}
                                fileName={viewerModal.material.file_name}
                                fileSizeKb={viewerModal.material.file_size_kb}
                                description={viewerModal.material.description}
                                previewContent={viewerModal.material.preview_content}
                                externalUrl={viewerModal.material.external_url}
                                inlineFileUrl={viewerModal.inlineFileUrl}
                                downloadUrl={viewerModal.downloadUrl}
                                documentPreview={viewerModal.documentPreview}
                                compactHeight
                            />
                        </div>
                    </div>
                </div>
            )}
            <ConfirmDialog
                open={Boolean(deleteMaterialTarget)}
                danger
                title="Hapus Materi Perkuliahan?"
                description={`Materi "${deleteMaterialTarget?.title ?? ''}" beserta tautan/berkas terkait akan dihapus dari pertemuan ini.`}
                confirmLabel="Ya, Hapus Materi"
                onCancel={() => setDeleteMaterialTarget(null)}
                onConfirm={() => {
                    if (!deleteMaterialTarget) return;
                    const id = deleteMaterialTarget.id;
                    setDeleteMaterialTarget(null);
                    router.delete(`/materials/${id}`, { preserveScroll: true });
                }}
            />

            <ConfirmDialog
                open={Boolean(deletePollTarget)}
                danger
                title="Hapus Polling Kelas?"
                description={`Polling "${deletePollTarget?.question ?? ''}" beserta seluruh suara mahasiswa (${deletePollTarget?.total_votes ?? 0} suara) akan dihapus permanen.`}
                confirmLabel="Ya, Hapus Polling"
                onCancel={() => setDeletePollTarget(null)}
                onConfirm={() => {
                    if (!deletePollTarget) return;
                    const id = deletePollTarget.id;
                    setDeletePollTarget(null);
                    router.delete(`/polls/${id}`, { preserveScroll: true });
                }}
            />

            <ConfirmDialog
                open={Boolean(deleteTemplateTarget)}
                danger
                title="Hapus Template Rubrik?"
                description={`Template rubrik "${deleteTemplateTarget?.name ?? ''}" akan dihapus dari pustaka rubrik Anda. Tugas yang sudah dibuat tidak terpengaruh.`}
                confirmLabel="Ya, Hapus Template"
                onCancel={() => setDeleteTemplateTarget(null)}
                onConfirm={() => {
                    if (!deleteTemplateTarget) return;
                    const id = deleteTemplateTarget.id;
                    setDeleteTemplateTarget(null);
                    router.delete(`/rubric-templates/${id}`, { preserveScroll: true });
                }}
            />
        </AppShell>
    );
}
