import React, { useEffect, useMemo, useState } from 'react';
import { Head, Link, router, useForm, usePage } from '@inertiajs/react';
import {
    ArrowRight,
    Award,
    CheckCircle2,
    ChevronLeft,
    ChevronRight,
    Clock,
    Download,
    ExternalLink,
    Eye,
    FileUp,
    FolderArchive,
    Paperclip,
    Pencil,
    Search,
    Send,
    ShieldCheck,
    Trash2,
    Upload,
    Users,
    X,
} from 'lucide-react';
import AppShell from '@/layouts/AppShell';
import DocumentViewer, { type DocumentPreviewData, type RenderedPdfPage } from '@/components/DocumentViewer';
import { ConfirmDialog, PageHeader, SectionCard, Select, StatusBadge, UserAvatar, cn, formatDateTimeId, getXsrfToken } from '@/components/ui';
import type { SharedProps } from '@/types/lms';

interface Props {
    courseClass: any;
    assignment: any;
    mySubmission: any;
    submissions: any[];
    similarityMap?: Record<
        number,
        {
            max_similarity: number;
            matched_student: string | null;
            matched_identifier: string | null;
        }
    >;
    assignmentGroups?: any[];
    myGroup?: any;
    enrolledStudents?: Array<{ id: number; name: string; identifier: string }>;
    overrides?: Array<{
        id: number;
        student_id: number;
        due_at: string;
        reason: string | null;
        student?: { id: number; name: string; identifier: string } | null;
    }>;
    myOverride?: { id: number; due_at: string; reason: string | null } | null;
    effectiveDueAt?: string;
    isPastDue: boolean;
    canGrade: boolean;
    canEditAssignment?: boolean;
    canSubmit?: boolean;
    unpublishedGradedCount?: number;
}

const RUBRIC_TIERS = [
    { label: 'Sangat Baik', score: 100 },
    { label: 'Baik', score: 85 },
    { label: 'Cukup', score: 70 },
    { label: 'Perlu Perbaikan', score: 50 },
];

export default function AssignmentDetail({
    courseClass,
    assignment,
    mySubmission,
    submissions,
    similarityMap = {},
    assignmentGroups = [],
    myGroup = null,
    enrolledStudents = [],
    overrides = [],
    myOverride = null,
    effectiveDueAt,
    isPastDue,
    canGrade,
    canEditAssignment = false,
    canSubmit = false,
    unpublishedGradedCount = 0,
}: Props) {
    const { props } = usePage<SharedProps>();
    const user = props.auth.user!;

    const groupForm = useForm({
        name: '',
        member_ids: [] as number[],
    });

    const subForm = useForm<{
        text_answer: string;
        file: File | null;
        file_name_fallback: string;
    }>({
        text_answer: mySubmission?.text_answer ?? '',
        file: null,
        file_name_fallback: mySubmission?.file_name ?? `tugas-${user.identifier}.pdf`,
    });

    const [queueFilter, setQueueFilter] = useState<'semua' | 'belum' | 'dinilai' | 'terlambat'>('semua');
    const [queueSearch, setQueueSearch] = useState('');
    const [deleteGroupTarget, setDeleteGroupTarget] = useState<any | null>(null);
    const [deleteOverrideTarget, setDeleteOverrideTarget] = useState<any | null>(null);

    const filteredSubmissions = useMemo(() => {
        const q = queueSearch.trim().toLowerCase();
        return submissions.filter((s) => {
            if (queueFilter === 'belum' && s.status === 'dinilai') return false;
            if (queueFilter === 'dinilai' && s.status !== 'dinilai') return false;
            if (queueFilter === 'terlambat' && s.status !== 'terlambat') return false;
            if (q) {
                const name = String(s.student?.name ?? '').toLowerCase();
                const id = String(s.student?.identifier ?? '').toLowerCase();
                if (!name.includes(q) && !id.includes(q)) return false;
            }
            return true;
        });
    }, [submissions, queueFilter, queueSearch]);

    const [gradingId, setGradingId] = useState<number | null>(submissions[0]?.id ?? null);
    const activeSubmission =
        filteredSubmissions.find((s) => s.id === gradingId) ??
        filteredSubmissions[0] ??
        null;

    const [rubricScores, setRubricScores] = useState<number[]>(
        activeSubmission?.rubric_scores ?? (assignment.rubric ?? []).map(() => 85),
    );
    const [feedback, setFeedback] = useState<string>(activeSubmission?.feedback ?? '');
    const [saveAsDraft, setSaveAsDraft] = useState(false);
    const [savingGrade, setSavingGrade] = useState(false);
    const [editingAssignment, setEditingAssignment] = useState(false);
    const [confirmDeleteAsg, setConfirmDeleteAsg] = useState(false);
    const overrideForm = useForm({
        student_id: '',
        due_at: new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 16),
        reason: '',
    });
    const [loadingViewer, setLoadingViewer] = useState(false);
    const [viewerError, setViewerError] = useState<string | null>(null);
    const [renderedPdfPages, setRenderedPdfPages] = useState<RenderedPdfPage[]>([]);
    const [viewerModal, setViewerModal] = useState<{
        title: string;
        fileName: string;
        fileSizeKb?: number;
        textAnswer?: string | null;
        inlineFileUrl?: string | null;
        pdfBytes?: Uint8Array | null;
        downloadUrl?: string | null;
        newTabUrl?: string | null;
        documentPreview?: DocumentPreviewData | null;
    } | null>(null);

    const escapeHtml = (str: string) =>
        str
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');

    const handleOpenDraftInNewTab = () => {
        if (!viewerModal) return;
        const win = window.open('', '_blank');
        if (!win) {
            setViewerError('Pop-up diblokir browser. Izinkan tab baru untuk membuka pratinjau.');
            return;
        }

        const safeFileName = escapeHtml(viewerModal.fileName);
        const safeTitle = escapeHtml(viewerModal.title);
        const preview = viewerModal.documentPreview;
        let bodyHtml = '';

        if (renderedPdfPages.length > 0) {
            bodyHtml = renderedPdfPages
                .map(
                    (pg) =>
                        `<div class="page"><img src="${pg.dataUrl}" alt="${safeFileName} - Halaman ${pg.pageNum}" /></div>`,
                )
                .join('');
        } else if (preview?.format === 'docx' && Array.isArray(preview.blocks) && preview.blocks.length > 0) {
            const blocksHtml = preview.blocks
                .map((blk) => {
                    if (blk.type === 'image' && blk.data_uri && /^data:image\//i.test(blk.data_uri)) {
                        return `<p><img src="${blk.data_uri}" style="max-width:100%;height:auto;" /></p>`;
                    }
                    if (blk.type === 'table' && Array.isArray(blk.rows)) {
                        const rowsHtml = blk.rows
                            .map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join('')}</tr>`)
                            .join('');
                        return `<table><tbody>${rowsHtml}</tbody></table>`;
                    }
                    const inner =
                        blk.runs && blk.runs.length > 0
                            ? blk.runs
                                  .map((run) => {
                                      let txt = escapeHtml(run.text);
                                      if (run.bold) txt = `<strong>${txt}</strong>`;
                                      if (run.italic) txt = `<em>${txt}</em>`;
                                      if (run.underline) txt = `<u>${txt}</u>`;
                                      return txt;
                                  })
                                  .join('')
                            : escapeHtml(blk.text ?? '');
                    if (blk.type === 'heading') {
                        const tag = blk.level === 1 ? 'h1' : blk.level === 2 ? 'h2' : 'h3';
                        return `<${tag}>${inner}</${tag}>`;
                    }
                    if (blk.type === 'list_item') {
                        return `<p class="li">&bull; ${inner}</p>`;
                    }
                    return `<p>${inner || '&nbsp;'}</p>`;
                })
                .join('');
            bodyHtml = `<div class="paper">${blocksHtml}</div>`;
        } else if (preview?.format === 'pptx' && Array.isArray(preview.slides) && preview.slides.length > 0) {
            bodyHtml = preview.slides
                .map((sl) => {
                    const itemsHtml = sl.items
                        .map((it) => `<li>${escapeHtml(it.text)}</li>`)
                        .join('');
                    const notesHtml = sl.notes
                        ? `<div class="note"><strong>Catatan:</strong> ${escapeHtml(sl.notes)}</div>`
                        : '';
                    return `<div class="paper"><div class="badge">Slide ${sl.number}</div><h2>${escapeHtml(sl.title)}</h2><ul>${itemsHtml}</ul>${notesHtml}</div>`;
                })
                .join('');
        } else if (preview?.blocks && preview.blocks.length > 0) {
            bodyHtml = `<div class="paper">${preview.blocks
                .map((b) => `<p>${escapeHtml(b.text ?? '')}</p>`)
                .join('')}</div>`;
        } else {
            bodyHtml = `<div class="paper"><p>Halaman PDF sedang diproses atau format belum mendukung pratinjau tab baru.</p></div>`;
        }

        win.document.open();
        win.document.write(`<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${safeFileName}</title>
<style>
*{box-sizing:border-box}
body{margin:0;background:#f1f5f9;color:#0f172a;font-family:system-ui,-apple-system,sans-serif}
.bar{position:sticky;top:0;z-index:10;display:flex;align-items:center;justify-content:space-between;gap:12px;background:#fff;border-bottom:1px solid #e2e8f0;padding:12px 20px}
.meta{min-width:0}
.title{font-size:14px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sub{font-size:12px;color:#64748b;margin-top:2px}
.btn{height:34px;border:none;border-radius:8px;background:#2563eb;color:#fff;padding:0 14px;font-size:12px;font-weight:600;cursor:pointer;white-space:nowrap}
.wrap{max-width:900px;margin:0 auto;padding:20px 14px 40px;display:flex;flex-direction:column;gap:16px}
.page{background:#fff;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;box-shadow:0 1px 3px rgba(15,23,42,.06)}
.page img{display:block;width:100%;height:auto}
.paper{background:#fff;border:1px solid #e2e8f0;border-radius:10px;padding:32px;line-height:1.65;font-size:14px}
.paper h1,.paper h2,.paper h3{color:#0f172a;margin:16px 0 8px}
.paper p{margin:8px 0}
.paper .li{padding-left:16px}
.paper table{width:100%;border-collapse:collapse;margin:12px 0;font-size:12.5px}
.paper td{border:1px solid #cbd5e1;padding:6px 10px}
.badge{font-size:11px;font-weight:700;color:#2563eb;text-transform:uppercase;margin-bottom:6px}
.note{margin-top:14px;padding:10px 12px;background:#f8fafc;border-radius:8px;font-size:12px;color:#475569}
@media print{.bar{display:none}body{background:#fff}.wrap{padding:0;max-width:none}.page,.paper{border:none;box-shadow:none;border-radius:0}}
</style>
</head>
<body>
<div class="bar">
<div class="meta"><div class="title">${safeFileName}</div><div class="sub">${safeTitle}</div></div>
<button class="btn" onclick="window.print()">Cetak / PDF</button>
</div>
<div class="wrap">${bodyHtml}</div>
</body>
</html>`);
        win.document.close();
    };

    const handlePreviewLocalDraftFile = async (file: File) => {
        setLoadingViewer(true);
        setViewerError(null);
        try {
            const lname = file.name.toLowerCase();
            const sizeKb = Math.max(1, Math.round(file.size / 1024));
            if (lname.endsWith('.pdf')) {
                const buf = await file.arrayBuffer();
                setRenderedPdfPages([]);
                setViewerModal({
                    title: `${assignment.title} (Belum Dikirim)`,
                    fileName: file.name,
                    fileSizeKb: sizeKb,
                    pdfBytes: new Uint8Array(buf),
                    newTabUrl: null,
                    documentPreview: { format: 'pdf' },
                });
                return;
            }

            const formData = new FormData();
            formData.append('file', file);
            const res = await fetch('/submissions/preview-draft', {
                method: 'POST',
                credentials: 'same-origin',
                headers: {
                    'X-XSRF-TOKEN': getXsrfToken(),
                    'X-Requested-With': 'XMLHttpRequest',
                    Accept: 'application/json',
                },
                body: formData,
            });
            if (!res.ok) {
                setViewerError(`Gagal mempratinjau berkas (HTTP ${res.status}).`);
                return;
            }
            const data = await res.json();
            setRenderedPdfPages([]);
            setViewerModal({
                title: `${assignment.title} (Belum Dikirim)`,
                fileName: data.fileName ?? file.name,
                fileSizeKb: data.fileSizeKb ?? sizeKb,
                newTabUrl: null,
                documentPreview: data.documentPreview ?? null,
            });
        } catch {
            setViewerError('Gagal membaca berkas pratinjau.');
        } finally {
            setLoadingViewer(false);
        }
    };

    const isDraftPreviewable = Boolean(
        subForm.data.file && /\.(pdf|docx?|pptx?)$/i.test(subForm.data.file.name),
    );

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

    const handleOpenSubmissionViewer = async (submissionId: number) => {
        setLoadingViewer(true);
        setViewerError(null);
        try {
            const res = await fetch(`/submissions/${submissionId}/viewer`, {
                credentials: 'same-origin',
                headers: {
                    'X-Requested-With': 'XMLHttpRequest',
                    Accept: 'application/json',
                },
            });
            if (!res.ok) {
                setViewerError(`Gagal memuat pratinjau berkas (HTTP ${res.status}).`);
                return;
            }
            const data = await res.json();
            const sub = data.submission;
            setRenderedPdfPages([]);
            setViewerModal({
                title: sub?.assignment?.title ?? assignment.title,
                fileName: sub?.file_name ?? 'dokumen.pdf',
                fileSizeKb: sub?.file_size_kb,
                textAnswer: sub?.text_answer,
                inlineFileUrl: data.inlineFileUrl ?? null,
                downloadUrl: data.downloadUrl ?? null,
                newTabUrl: `/submissions/${submissionId}/tab`,
                documentPreview: data.documentPreview ?? null,
            });
        } catch {
            setViewerError('Koneksi gagal saat membuka pratinjau berkas.');
        } finally {
            setLoadingViewer(false);
        }
    };

    const editAsgForm = useForm<{
        title: string;
        description: string;
        due_at: string;
        max_score: number;
        attachment: File | null;
        remove_attachment: boolean;
        allow_reupload: boolean;
        allow_late: boolean;
        is_published: boolean;
    }>({
        title: assignment.title ?? '',
        description: assignment.description ?? '',
        due_at: assignment.due_at ? String(assignment.due_at).slice(0, 16) : '',
        max_score: Number(assignment.max_score ?? 100),
        attachment: null,
        remove_attachment: false,
        allow_reupload: Boolean(assignment.allow_reupload),
        allow_late: Boolean(assignment.allow_late ?? true),
        is_published: Boolean(assignment.is_published ?? true),
    });

    const selectSubmission = (s: any) => {
        if (!s) return;
        setGradingId(s.id);
        setRubricScores(s.rubric_scores ?? (assignment.rubric ?? []).map(() => 85));
        setFeedback(s.feedback ?? '');
    };

    const currentIdx = filteredSubmissions.findIndex((s) => s.id === activeSubmission?.id);
    const prevSubmission = currentIdx > 0 ? filteredSubmissions[currentIdx - 1] : null;
    const nextSubmission =
        currentIdx >= 0 && currentIdx < filteredSubmissions.length - 1 ? filteredSubmissions[currentIdx + 1] : null;

    // SpeedGrader keyboard navigation (Alt + Left/Right)
    useEffect(() => {
        if (!canGrade) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.altKey && e.key === 'ArrowLeft' && prevSubmission) {
                e.preventDefault();
                selectSubmission(prevSubmission);
            } else if (e.altKey && e.key === 'ArrowRight' && nextSubmission) {
                e.preventDefault();
                selectSubmission(nextSubmission);
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [canGrade, prevSubmission?.id, nextSubmission?.id]);

    const maxScore = Math.max(1, Number(assignment.max_score ?? 100));

    const liveWeightedScore = useMemo(() => {
        const rubric = assignment.rubric ?? [];
        let pct = 0;
        if (rubric.length === 0) {
            pct = Number(rubricScores[0] ?? 0);
        } else {
            let weighted = 0;
            let totalW = 0;
            rubric.forEach((item: any, idx: number) => {
                const w = Number(item.weight ?? 0);
                const s = Number(rubricScores[idx] ?? 0);
                weighted += s * w;
                totalW += w;
            });
            pct = totalW > 0 ? weighted / totalW : 0;
        }
        return Math.round((pct / 100) * maxScore * 100) / 100;
    }, [assignment.rubric, rubricScores, maxScore]);

    const gradedCount = submissions.filter((s) => s.status === 'dinilai').length;
    const avgAssignmentScore = useMemo(() => {
        const scored = submissions.filter((s) => s.status === 'dinilai' && s.score !== null && s.score !== undefined);
        if (scored.length === 0) return null;
        const sum = scored.reduce((acc, s) => acc + Number(s.score), 0);
        return (Math.round((sum / scored.length) * 10) / 10).toFixed(1);
    }, [submissions]);
    const similarityFlagCount = useMemo(
        () => submissions.filter((s) => (similarityMap[s.id]?.max_similarity ?? 0) >= 30).length,
        [submissions, similarityMap],
    );
    const unsubmittedStudents = useMemo(() => {
        if (!canGrade || enrolledStudents.length === 0) return [];
        const submittedIds = new Set(submissions.map((s) => Number(s.student?.id ?? s.student_id)));
        return enrolledStudents.filter((st) => !submittedIds.has(Number(st.id)));
    }, [canGrade, enrolledStudents, submissions]);

    const handleExportAssignmentCsv = () => {
        const escapeCell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
        const rows = [
            ['NIM', 'Nama Mahasiswa', 'Status', 'Nilai', 'Waktu Kumpul', 'Kemiripan (%)'].join(','),
            ...submissions.map((s) =>
                [
                    escapeCell(s.student?.identifier ?? ''),
                    escapeCell(s.student?.name ?? ''),
                    escapeCell(s.status ?? ''),
                    escapeCell(s.score ?? ''),
                    escapeCell(s.submitted_at ? formatDateTimeId(s.submitted_at) : ''),
                    escapeCell(similarityMap[s.id]?.max_similarity ?? 0),
                ].join(','),
            ),
            ...unsubmittedStudents.map((st) =>
                [escapeCell(st.identifier), escapeCell(st.name), escapeCell('belum_mengumpulkan'), '', '', ''].join(','),
            ),
        ];
        const blob = new Blob(['\uFEFF' + rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `nilai-${String(courseClass.code ?? 'kelas').toLowerCase()}-${assignment.id}.csv`;
        link.click();
        URL.revokeObjectURL(url);
    };

    const handleSubmitWork = (e: React.FormEvent) => {
        e.preventDefault();
        subForm.post(`/classes/${courseClass.id}/assignments/${assignment.id}/submit`, {
            forceFormData: true,
            preserveScroll: true,
        });
    };

    const saveGrade = (advanceNext: boolean) => {
        if (!activeSubmission || savingGrade) return;
        setSavingGrade(true);
        const upcomingUngraded =
            submissions.find((s) => s.id !== activeSubmission.id && s.status !== 'dinilai') ?? nextSubmission;

        router.post(
            `/submissions/${activeSubmission.id}/grade`,
            {
                rubric_scores: rubricScores,
                feedback,
                publish_grade: !saveAsDraft,
            },
            {
                preserveScroll: true,
                onSuccess: () => {
                    if (advanceNext && upcomingUngraded) {
                        selectSubmission(upcomingUngraded);
                    }
                },
                onFinish: () => setSavingGrade(false),
            },
        );
    };

    const handleSaveGrade = (e: React.FormEvent) => {
        e.preventDefault();
        saveGrade(false);
    };

    const isHardLocked = isPastDue && assignment.allow_late === false;
    const canReupload = !isPastDue && assignment.allow_reupload;
    const isFormLocked = isHardLocked || (Boolean(mySubmission) && !canReupload);

    return (
        <AppShell>
            <Head title={assignment.title} />

            <div className="space-y-4 py-1 sm:space-y-5 sm:py-2">
                <PageHeader
                    breadcrumbs={[
                        { label: 'Beranda', href: '/dashboard' },
                        { label: `Kelas ${courseClass.code}`, href: `/classes/${courseClass.id}?tab=tugas` },
                        { label: 'Detail Tugas' },
                    ]}
                    title={assignment.title}
                    description={assignment.description}
                    showDescription
                    actions={
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs text-[var(--text-2)] tabular-nums">
                                <Clock className="h-3.5 w-3.5 shrink-0" />
                                Tenggat: {formatDateTimeId(assignment.due_at)}
                            </span>
                            <StatusBadge
                                status={assignment.allow_late === false ? 'terlambat' : 'siap_dikerjakan'}
                                labelOverride={assignment.allow_late === false ? 'Tenggat Ketat' : 'Toleransi Terlambat'}
                            />
                            {canGrade && (
                                <>
                                    {unpublishedGradedCount > 0 && (
                                        <button
                                            type="button"
                                            onClick={() =>
                                                router.post(
                                                    `/classes/${courseClass.id}/assignments/${assignment.id}/release-grades`,
                                                    {},
                                                    { preserveScroll: true },
                                                )
                                            }
                                            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--success)] px-3 text-xs font-semibold text-white hover:opacity-90"
                                        >
                                            <Send className="h-3.5 w-3.5" />
                                            Rilis {unpublishedGradedCount} Nilai Draf
                                        </button>
                                    )}
                                    {submissions.length > 0 && (
                                        <a
                                            href={`/classes/${courseClass.id}/assignments/${assignment.id}/submissions-zip`}
                                            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)]"
                                        >
                                            <FolderArchive className="h-3.5 w-3.5" />
                                            Unduh ZIP
                                        </a>
                                    )}
                                    {(submissions.length > 0 || unsubmittedStudents.length > 0) && (
                                        <button
                                            type="button"
                                            onClick={handleExportAssignmentCsv}
                                            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)]"
                                        >
                                            <Download className="h-3.5 w-3.5" />
                                            Ekspor CSV
                                        </button>
                                    )}
                                </>
                            )}
                            {canEditAssignment && (
                                <>
                                    <button
                                        type="button"
                                        onClick={() => setEditingAssignment(!editingAssignment)}
                                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)]"
                                    >
                                        <Pencil className="h-3.5 w-3.5" />
                                        Edit Tugas
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setConfirmDeleteAsg(true)}
                                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-xs font-medium text-[var(--danger)] hover:border-[var(--danger)]"
                                        title="Hapus tugas"
                                    >
                                        <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                </>
                            )}
                            {mySubmission && <StatusBadge status={mySubmission.status} />}
                        </div>
                    }
                />

                {assignment.attachment_path && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-xs">
                        <div className="flex items-center gap-2 text-[var(--text)]">
                            <Paperclip className="h-4 w-4 shrink-0 text-[var(--accent)]" />
                            <div>
                                <span className="font-semibold">Lampiran Soal &amp; Panduan Dosen:</span>{' '}
                                <span className="font-mono text-[var(--text-2)]">
                                    {assignment.attachment_name || 'Lampiran Tugas'}
                                </span>
                            </div>
                        </div>
                        <a
                            href={`/assignments/${assignment.id}/attachment`}
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                        >
                            <Download className="h-3.5 w-3.5" />
                            Unduh Lampiran
                        </a>
                    </div>
                )}

                {canEditAssignment && editingAssignment && (
                    <SectionCard title="Pengaturan & Tenggat Tugas" subtitle="Perbarui judul, deskripsi, batas waktu, atau status publikasi">
                        <form
                            onSubmit={(e) => {
                                e.preventDefault();
                                editAsgForm.post(`/assignments/${assignment.id}/update`, {
                                    forceFormData: true,
                                    preserveScroll: true,
                                    onSuccess: () => setEditingAssignment(false),
                                });
                            }}
                            className="space-y-3"
                        >
                            <div className="grid gap-3 sm:grid-cols-2">
                                <div>
                                    <label className="block text-xs font-medium text-[var(--text)]">Judul Tugas</label>
                                    <input
                                        type="text"
                                        required
                                        value={editAsgForm.data.title}
                                        onChange={(e) => editAsgForm.setData('title', e.target.value)}
                                        className="mt-1 h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-medium text-[var(--text)]">Tenggat Waktu</label>
                                    <input
                                        type="datetime-local"
                                        required
                                        value={editAsgForm.data.due_at}
                                        onChange={(e) => editAsgForm.setData('due_at', e.target.value)}
                                        className="mt-1 h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-medium text-[var(--text)]">Nilai Maksimum</label>
                                    <input
                                        type="number"
                                        min={10}
                                        max={1000}
                                        required
                                        value={editAsgForm.data.max_score}
                                        onChange={(e) => editAsgForm.setData('max_score', Number(e.target.value) || 100)}
                                        className="mt-1 h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-medium text-[var(--text)]">
                                        Ganti / Tambah Lampiran Soal (opsional)
                                    </label>
                                    <input
                                        type="file"
                                        onChange={(e) => editAsgForm.setData('attachment', e.target.files?.[0] ?? null)}
                                        className="mt-1 h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 py-1.5 text-xs"
                                    />
                                </div>
                            </div>
                            <div>
                                <label className="block text-xs font-medium text-[var(--text)]">Instruksi / Deskripsi</label>
                                <textarea
                                    rows={3}
                                    required
                                    value={editAsgForm.data.description}
                                    onChange={(e) => editAsgForm.setData('description', e.target.value)}
                                    className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2.5 text-xs"
                                />
                            </div>
                            <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--text-2)]">
                                <label className="flex items-center gap-2">
                                    <input
                                        type="checkbox"
                                        checked={editAsgForm.data.allow_reupload}
                                        onChange={(e) => editAsgForm.setData('allow_reupload', e.target.checked)}
                                        className="h-4 w-4 accent-[var(--accent)]"
                                    />
                                    Izinkan mahasiswa unggah ulang sebelum tenggat
                                </label>
                                <label className="flex items-center gap-2">
                                    <input
                                        type="checkbox"
                                        checked={!editAsgForm.data.allow_late}
                                        onChange={(e) => editAsgForm.setData('allow_late', !e.target.checked)}
                                        className="h-4 w-4 accent-[var(--accent)]"
                                    />
                                    Tenggat ketat (tolak pengumpulan setelah batas waktu)
                                </label>
                                <label className="flex items-center gap-2">
                                    <input
                                        type="checkbox"
                                        checked={editAsgForm.data.is_published}
                                        onChange={(e) => editAsgForm.setData('is_published', e.target.checked)}
                                        className="h-4 w-4 accent-[var(--accent)]"
                                    />
                                    Dipublikasikan ke mahasiswa
                                </label>
                            </div>
                            <div className="flex justify-end gap-2">
                                <button
                                    type="button"
                                    onClick={() => setEditingAssignment(false)}
                                    className="h-9 rounded-lg border border-[var(--border)] px-3 text-xs"
                                >
                                    Batal
                                </button>
                                <button
                                    type="submit"
                                    disabled={editAsgForm.processing}
                                    className="h-9 rounded-lg bg-[var(--accent)] px-4 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                                >
                                    Simpan Perubahan Tugas
                                </button>
                            </div>
                        </form>
                    </SectionCard>
                )}

                <ConfirmDialog
                    open={confirmDeleteAsg}
                    danger
                    title="Hapus Tugas Ini?"
                    description={`Tugas "${assignment.title}" beserta seluruh data pengumpulannya akan dihapus permanen.`}
                    confirmLabel="Ya, Hapus Tugas"
                    onCancel={() => setConfirmDeleteAsg(false)}
                    onConfirm={() => router.delete(`/assignments/${assignment.id}`)}
                />

                {canGrade && (() => {
                    const totalEnrolled = Math.max(enrolledStudents.length, submissions.length);
                    const submitPct = totalEnrolled > 0 ? Math.min(100, Math.round((submissions.length / totalEnrolled) * 100)) : 0;
                    const gradePct = submissions.length > 0 ? Math.min(100, Math.round((gradedCount / submissions.length) * 100)) : 0;
                    const avgNum = avgAssignmentScore !== null ? Number(avgAssignmentScore) : 0;

                    return (
                        <div className="card-surface grid divide-y divide-[var(--border)] overflow-hidden rounded-xl sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4">
                            <div className="flex flex-col justify-between gap-2.5 p-4">
                                <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-[var(--text-3)]">
                                    <span className="inline-flex items-center gap-1.5">
                                        <Users className="h-3.5 w-3.5 text-[var(--accent-fg)]" />
                                        Progres Pengumpulan
                                    </span>
                                    <span className="font-mono text-[10.5px] font-semibold text-[var(--text-2)] tabular-nums">
                                        {submitPct}%
                                    </span>
                                </div>
                                <div className="flex items-baseline gap-1.5 font-mono text-2xl font-bold tracking-tight text-[var(--text)] tabular-nums">
                                    <span>{submissions.length}</span>
                                    {enrolledStudents.length > 0 && (
                                        <span className="text-xs font-normal text-[var(--text-3)]">/ {enrolledStudents.length} mhs</span>
                                    )}
                                </div>
                                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-2)]">
                                    <div className="h-full rounded-full bg-[var(--accent)] transition-all" style={{ width: `${submitPct}%` }} />
                                </div>
                            </div>

                            <div className="flex flex-col justify-between gap-2.5 p-4">
                                <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-[var(--text-3)]">
                                    <span className="inline-flex items-center gap-1.5">
                                        <CheckCircle2 className="h-3.5 w-3.5 text-[var(--success)]" />
                                        Status Penilaian
                                    </span>
                                    <span className="font-mono text-[10.5px] font-semibold text-[var(--text-2)] tabular-nums">
                                        {gradePct}%
                                    </span>
                                </div>
                                <div className="flex items-baseline gap-1.5 font-mono text-2xl font-bold tracking-tight tabular-nums">
                                    <span className={gradedCount === submissions.length && submissions.length > 0 ? 'text-[var(--success)]' : 'text-[var(--accent-fg)]'}>
                                        {gradedCount}
                                    </span>
                                    <span className="text-xs font-normal text-[var(--text-3)]">/ {submissions.length} berkas</span>
                                </div>
                                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-2)]">
                                    <div
                                        className={cn(
                                            'h-full rounded-full transition-all',
                                            gradePct === 100 && submissions.length > 0 ? 'bg-[var(--success)]' : 'bg-[var(--accent)]',
                                        )}
                                        style={{ width: `${gradePct}%` }}
                                    />
                                </div>
                            </div>

                            <div className="flex flex-col justify-between gap-2.5 p-4">
                                <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-[var(--text-3)]">
                                    <span className="inline-flex items-center gap-1.5">
                                        <Award className="h-3.5 w-3.5 text-[var(--info)]" />
                                        Rata-rata Nilai
                                    </span>
                                    <span className="text-[10.5px] text-[var(--text-3)]">skala 100</span>
                                </div>
                                <div className="flex items-baseline gap-1.5 font-mono text-2xl font-bold tracking-tight text-[var(--text)] tabular-nums">
                                    <span>{avgAssignmentScore ?? '-'}</span>
                                    {avgAssignmentScore !== null && (
                                        <span className="text-xs font-normal text-[var(--text-3)]">/ 100</span>
                                    )}
                                </div>
                                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-2)]">
                                    <div
                                        className={cn(
                                            'h-full rounded-full transition-all',
                                            avgNum >= 75 ? 'bg-[var(--success)]' : avgNum >= 60 ? 'bg-[var(--accent)]' : 'bg-[var(--warning)]',
                                        )}
                                        style={{ width: `${Math.min(100, Math.max(0, avgNum))}%` }}
                                    />
                                </div>
                            </div>

                            <div className="flex flex-col justify-between gap-2.5 p-4">
                                <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-[var(--text-3)]">
                                    <span className="inline-flex items-center gap-1.5">
                                        <ShieldCheck className="h-3.5 w-3.5 text-[var(--success)]" />
                                        Kemiripan Teks (≥30%)
                                    </span>
                                    <span
                                        className={cn(
                                            'rounded px-1.5 py-0.5 text-[10px] font-semibold',
                                            similarityFlagCount > 0
                                                ? 'bg-[var(--warning-soft)] text-[var(--warning)]'
                                                : 'bg-[var(--success-soft)] text-[var(--success)]',
                                        )}
                                    >
                                        {similarityFlagCount > 0 ? 'Perlu Tinjau' : 'Aman'}
                                    </span>
                                </div>
                                <div
                                    className={cn(
                                        'font-mono text-2xl font-bold tracking-tight tabular-nums',
                                        similarityFlagCount > 0 ? 'text-[var(--warning)]' : 'text-[var(--text)]',
                                    )}
                                >
                                    {similarityFlagCount}{' '}
                                    <span className="text-xs font-normal text-[var(--text-3)]">berkas</span>
                                </div>
                                <div className="text-[10.5px] text-[var(--text-3)]">
                                    Pemeriksaan kesamaan jawaban antar mahasiswa
                                </div>
                            </div>
                        </div>
                    );
                })()}

                {/* Canvas SpeedGrader-Style Navigation Toolbar for Dosen */}
                {canGrade && submissions.length > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                            {(
                                [
                                    ['semua', `Semua (${submissions.length})`],
                                    ['belum', `Belum Dinilai (${submissions.filter((s) => s.status !== 'dinilai').length})`],
                                    ['dinilai', `Dinilai (${gradedCount})`],
                                    ['terlambat', `Terlambat (${submissions.filter((s) => s.status === 'terlambat').length})`],
                                ] as const
                            ).map(([id, label]) => (
                                <button
                                    key={id}
                                    type="button"
                                    onClick={() => {
                                        setQueueFilter(id);
                                        const firstMatch = submissions.find((s) => {
                                            if (id === 'belum') return s.status !== 'dinilai';
                                            if (id === 'dinilai') return s.status === 'dinilai';
                                            if (id === 'terlambat') return s.status === 'terlambat';
                                            return true;
                                        });
                                        if (firstMatch) selectSubmission(firstMatch);
                                    }}
                                    className={cn(
                                        'h-8 rounded-lg px-2.5 text-xs font-medium transition-colors',
                                        queueFilter === id
                                            ? 'bg-[var(--accent)] text-white'
                                            : 'border border-[var(--border)] bg-[var(--bg)] text-[var(--text-2)] hover:text-[var(--text)]',
                                    )}
                                >
                                    {label}
                                </button>
                            ))}
                        </div>

                        <div className="flex w-full items-center gap-2 sm:w-auto">
                            <button
                                type="button"
                                disabled={!prevSubmission}
                                onClick={() => prevSubmission && selectSubmission(prevSubmission)}
                                title="Pintasan: Alt + Panah Kiri"
                                className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs font-medium text-[var(--text)] disabled:opacity-40 hover:border-[var(--accent)] sm:h-8"
                            >
                                <ChevronLeft className="h-3.5 w-3.5" />
                                <span className="hidden sm:inline">Sebelumnya</span>
                            </button>

                            <Select
                                value={activeSubmission?.id ?? ''}
                                onChange={(e) => {
                                    const found = filteredSubmissions.find((s) => s.id === Number(e.target.value));
                                    if (found) selectSubmission(found);
                                }}
                                aria-label="Pilih mahasiswa"
                                className="h-9 min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs font-medium text-[var(--text)] sm:h-8 sm:max-w-[220px]"
                            >
                                {filteredSubmissions.map((s) => (
                                    <option key={s.id} value={s.id}>
                                        {s.student.name} ({s.status === 'dinilai' ? `Skor ${s.score}` : 'Menunggu'})
                                    </option>
                                ))}
                            </Select>

                            <button
                                type="button"
                                disabled={!nextSubmission}
                                onClick={() => nextSubmission && selectSubmission(nextSubmission)}
                                title="Pintasan: Alt + Panah Kanan"
                                className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs font-medium text-[var(--text)] disabled:opacity-40 hover:border-[var(--accent)] sm:h-8"
                            >
                                <span className="hidden sm:inline">Berikutnya</span>
                                <ChevronRight className="h-3.5 w-3.5" />
                            </button>
                        </div>
                    </div>
                )}

                <div className={cn('grid grid-cols-1 gap-5 lg:grid-cols-12', canGrade && 'lg:items-stretch')}>
                    {assignment.is_group_assignment && (
                        <div className="lg:col-span-12">
                            <SectionCard
                                title="Mode Tugas Kelompok"
                                subtitle={
                                    canGrade
                                        ? 'Susun kelompok mahasiswa agar pengumpulan dan nilai otomatis tersinkron ke seluruh anggota.'
                                        : 'Satu pengumpulan dan nilai dari anggota kelompok berlaku untuk seluruh rekan kelompok.'
                                }
                            >
                                {!canGrade ? (
                                    myGroup ? (
                                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 text-xs">
                                            <div>
                                                <div className="font-semibold text-[var(--accent-fg)]">{myGroup.name}</div>
                                                <div className="mt-1 flex flex-wrap gap-1.5">
                                                    {(myGroup.members ?? []).map((m: any) => (
                                                        <span
                                                            key={m.id}
                                                            className="rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[11px]"
                                                        >
                                                            {m.identifier} · {m.name}
                                                        </span>
                                                    ))}
                                                </div>
                                            </div>
                                        </div>
                                    ) : (
                                        <p className="text-xs text-[var(--warning)]">
                                            Anda belum ditetapkan ke dalam kelompok oleh dosen pengampu. Pengumpulan saat ini berlaku sebagai individu.
                                        </p>
                                    )
                                ) : (
                                    <div className="space-y-3 text-xs">
                                        {assignmentGroups.length > 0 && (
                                            <div className="grid gap-2 sm:grid-cols-2">
                                                {assignmentGroups.map((g: any) => (
                                                    <div key={g.id} className="flex items-start justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3">
                                                        <div>
                                                            <div className="font-semibold text-[var(--accent-fg)]">{g.name}</div>
                                                            <div className="mt-1 flex flex-wrap gap-1">
                                                                {(g.members ?? []).map((m: any) => (
                                                                    <span key={m.id} className="rounded bg-[var(--surface)] px-1.5 py-0.5 text-[10.5px] text-[var(--text-2)]">
                                                                        {m.name}
                                                                    </span>
                                                                ))}
                                                            </div>
                                                        </div>
                                                        {canEditAssignment && (
                                                            <button
                                                                type="button"
                                                                onClick={() => setDeleteGroupTarget(g)}
                                                                className="text-[11px] text-[var(--danger)] hover:underline"
                                                            >
                                                                Hapus
                                                            </button>
                                                        )}
                                                    </div>
                                                ))}
                                            </div>
                                        )}

                                        {canEditAssignment && enrolledStudents.length > 0 && (
                                            <form
                                                onSubmit={(e) => {
                                                    e.preventDefault();
                                                    groupForm.post(`/classes/${courseClass.id}/assignments/${assignment.id}/groups`, {
                                                        preserveScroll: true,
                                                        onSuccess: () => groupForm.reset(),
                                                    });
                                                }}
                                                className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3"
                                            >
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <input
                                                        type="text"
                                                        required
                                                        placeholder="Nama kelompok (mis. Kelompok A)"
                                                        value={groupForm.data.name}
                                                        onChange={(e) => groupForm.setData('name', e.target.value)}
                                                        className="h-8 w-full rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs sm:min-w-[200px] sm:flex-1"
                                                    />
                                                    <button
                                                        type="submit"
                                                        disabled={groupForm.processing || groupForm.data.member_ids.length === 0}
                                                        className="h-8 rounded bg-[var(--accent)] px-3 text-xs font-medium text-white disabled:opacity-50"
                                                    >
                                                        Buat Kelompok ({groupForm.data.member_ids.length} Mhs)
                                                    </button>
                                                </div>
                                                <div className="flex max-h-32 flex-wrap gap-2 overflow-y-auto pt-1">
                                                    {enrolledStudents.map((st) => {
                                                        const checked = groupForm.data.member_ids.includes(st.id);
                                                        return (
                                                            <label key={st.id} className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[11px]">
                                                                <input
                                                                    type="checkbox"
                                                                    checked={checked}
                                                                    onChange={(e) =>
                                                                        groupForm.setData(
                                                                            'member_ids',
                                                                            e.target.checked
                                                                                ? [...groupForm.data.member_ids, st.id]
                                                                                : groupForm.data.member_ids.filter((id) => id !== st.id),
                                                                        )
                                                                    }
                                                                    className="accent-[var(--accent)]"
                                                                />
                                                                <span>{st.identifier} · {st.name}</span>
                                                            </label>
                                                        );
                                                    })}
                                                </div>
                                            </form>
                                        )}
                                    </div>
                                )}
                            </SectionCard>
                        </div>
                    )}

                    {/* Left: Student Submission or Dosen Queue */}
                    <div
                        className={cn(
                            'min-w-0 flex flex-col gap-4',
                            canGrade ? 'order-2 lg:order-1 lg:col-span-5 lg:h-[700px]' : 'lg:col-span-7',
                        )}
                    >
                        {!canGrade ? (
                            canSubmit ? (
                            <SectionCard
                                title={mySubmission ? 'Pengumpulan & Unggah Ulang Tugas' : 'Kumpulkan Tugas'}
                                subtitle={
                                    mySubmission
                                        ? `Percobaan unggah ke-${mySubmission.attempt_count} · Terakhir dikirim ${formatDateTimeId(mySubmission.submitted_at)}`
                                        : 'Unggah ringkasan jawaban dan lampiran berkas sebelum tenggat berakhir.'
                                }
                            >
                                {myOverride && effectiveDueAt && (
                                    <div className="mb-4 rounded-md border border-[var(--info)]/35 bg-[var(--info-soft)] p-3 text-xs text-[var(--text)]">
                                        <span className="font-semibold text-[var(--info)]">Perpanjangan Tenggat Individual:</span>{' '}
                                        Batas waktu khusus Anda berlaku hingga <strong>{formatDateTimeId(effectiveDueAt)}</strong>
                                        {myOverride.reason ? ` (${myOverride.reason})` : ''}.
                                    </div>
                                )}

                                {mySubmission && mySubmission.status === 'menunggu_rilis' && (
                                    <div className="mb-4 rounded-md border border-[color-mix(in_srgb,var(--info)_35%,transparent)] bg-[var(--info-soft)] p-3.5 text-xs text-[var(--info)]">
                                        Pengumpulan Anda sedang diproses atau menunggu rilis nilai resmi dari dosen pengampu.
                                    </div>
                                )}

                                {mySubmission && mySubmission.status === 'dinilai' && (
                                    <div className="mb-4 rounded-md border border-[color-mix(in_srgb,var(--success)_35%,transparent)] bg-[var(--success-soft)] p-3.5">
                                        <div className="flex items-center justify-between">
                                            <span className="text-xs font-semibold text-[var(--success)]">Nilai Resmi Diterbitkan</span>
                                            <span className="font-mono text-lg font-bold text-[var(--success)] tabular-nums">
                                                {mySubmission.score}/{maxScore}
                                            </span>
                                        </div>
                                        {mySubmission.feedback && (
                                            <p className="mt-1.5 text-xs text-[var(--text)]">
                                                Catatan Dosen: {mySubmission.feedback}
                                            </p>
                                        )}
                                    </div>
                                )}

                                <form onSubmit={handleSubmitWork} className="space-y-4">
                                    <div>
                                        <label className="block text-xs font-medium text-[var(--text)]">
                                            Ringkasan Jawaban / Catatan Pengumpulan
                                        </label>
                                        <textarea
                                            rows={4}
                                            required
                                            disabled={isFormLocked}
                                            value={subForm.data.text_answer}
                                            onChange={(e) => subForm.setData('text_answer', e.target.value)}
                                            placeholder="Tuliskan deskripsi ringkas pekerjaan Anda..."
                                            className="mt-1.5 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] p-3 text-xs"
                                        />
                                        {subForm.errors.text_answer && (
                                            <p className="mt-1 text-xs text-[var(--danger)]">{subForm.errors.text_answer}</p>
                                        )}
                                    </div>

                                    <div>
                                        <label className="block text-xs font-medium text-[var(--text)]">
                                            Lampiran Berkas (PDF / DOCX / PPTX / ZIP)
                                        </label>
                                        <div className="mt-1.5 flex flex-wrap items-center gap-3 rounded-md border border-dashed border-[var(--border-strong)] bg-[var(--bg)] p-3">
                                            <FileUp className="h-4 w-4 shrink-0 text-[var(--text-3)]" />
                                            <input
                                                type="file"
                                                accept=".pdf,.doc,.docx,.ppt,.pptx,.zip,.png,.jpg,.jpeg"
                                                disabled={isFormLocked}
                                                onChange={(e) => subForm.setData('file', e.target.files?.[0] ?? null)}
                                                className="min-w-0 flex-1 text-xs text-[var(--text-2)] file:mr-2 file:rounded file:border-0 file:bg-[var(--accent-soft)] file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-[var(--accent-fg)]"
                                            />
                                            {subForm.data.file && isDraftPreviewable && (
                                                <button
                                                    type="button"
                                                    disabled={loadingViewer}
                                                    onClick={() => handlePreviewLocalDraftFile(subForm.data.file!)}
                                                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--accent)] bg-[var(--accent-soft)] px-2.5 text-xs font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent)] hover:text-white disabled:opacity-60"
                                                >
                                                    <Eye className="h-3.5 w-3.5" />
                                                    {loadingViewer ? 'Membuka...' : 'Pratinjau Sebelum Kirim'}
                                                </button>
                                            )}
                                        </div>

                                        {mySubmission?.file_name && (
                                            <div className="mt-2.5 flex flex-col gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 sm:flex-row sm:items-center sm:justify-between">
                                                <div className="min-w-0 flex-1">
                                                    <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-[var(--text)]">
                                                        <span className="truncate">{mySubmission.file_name}</span>
                                                        <span className="rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-[var(--accent-fg)]">
                                                            {(mySubmission.file_name.split('.').pop() || 'FILE').toUpperCase()}
                                                        </span>
                                                    </div>
                                                    <div className="mt-0.5 font-mono text-[11px] text-[var(--text-3)]">
                                                        Berkas tersimpan · {mySubmission.file_size_kb} KB
                                                    </div>
                                                </div>
                                                <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:shrink-0">
                                                    <button
                                                        type="button"
                                                        disabled={loadingViewer}
                                                        onClick={() => handleOpenSubmissionViewer(mySubmission.id)}
                                                        className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-60 sm:flex-none"
                                                    >
                                                        <Eye className="h-3.5 w-3.5" />
                                                        {loadingViewer ? 'Membuka...' : 'Lihat Berkas'}
                                                    </button>
                                                    <a
                                                        href={`/submissions/${mySubmission.id}/tab`}
                                                        target="_blank"
                                                        rel="noreferrer"
                                                        className="inline-flex h-9 items-center justify-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)]"
                                                    >
                                                        <ExternalLink className="h-3.5 w-3.5" />
                                                        Tab Baru
                                                    </a>
                                                    <a
                                                        href={`/submissions/${mySubmission.id}/my-download`}
                                                        className="inline-flex h-9 items-center justify-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)]"
                                                    >
                                                        <Download className="h-3.5 w-3.5" />
                                                        Unduh
                                                    </a>
                                                </div>
                                            </div>
                                        )}
                                        {viewerError && (
                                            <p className="mt-1.5 text-xs text-[var(--danger)]">{viewerError}</p>
                                        )}
                                    </div>

                                    {!isHardLocked && (!mySubmission || canReupload) ? (
                                        <button
                                            type="submit"
                                            disabled={subForm.processing}
                                            className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 text-xs font-medium text-white hover:bg-[var(--accent-hover)] sm:w-auto"
                                        >
                                            <Upload className="h-3.5 w-3.5" />
                                            {mySubmission ? 'Unggah Ulang Sebelum Tenggat' : 'Kumpulkan Tugas'}
                                        </button>
                                    ) : (
                                        <p className="text-xs font-medium text-[var(--danger)]">
                                            {isHardLocked
                                                ? 'Tugas ini memakai kebijakan tenggat ketat dan batas waktu sudah berakhir.'
                                                : 'Batas waktu pengumpulan sudah lewat; unggah ulang tidak lagi tersedia.'}
                                        </p>
                                    )}
                                </form>

                                {Array.isArray(mySubmission?.versions) && mySubmission.versions.length > 0 && (
                                    <div className="mt-4 space-y-1.5 border-t border-[var(--border)] pt-3">
                                        <div className="text-[11px] font-semibold text-[var(--text-2)]">
                                            Riwayat Versi Pengumpulan ({mySubmission.versions.length})
                                        </div>
                                        {mySubmission.versions.map((v: any) => (
                                            <div key={v.id} className="flex flex-wrap items-center justify-between gap-2 rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-[11px]">
                                                <span className="font-mono font-semibold text-[var(--accent-fg)]">
                                                    v{v.attempt_number} · {v.file_name || 'Teks'}
                                                </span>
                                                <span className="text-[var(--text-3)]">{formatDateTimeId(v.submitted_at)}</span>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </SectionCard>
                            ) : (
                                <SectionCard
                                    title="Status Pengumpulan Tugas"
                                    subtitle="Peran Anda hanya memiliki izin melihat detail tugas dan rubrik tanpa hak pengumpulan."
                                >
                                    {mySubmission ? (
                                        <div className="space-y-2 text-xs text-[var(--text-2)]">
                                            <div>Berkas: <span className="font-mono font-medium text-[var(--text)]">{mySubmission.file_name}</span></div>
                                            <div>Dikirim: {formatDateTimeId(mySubmission.submitted_at)}</div>
                                            {mySubmission.status === 'dinilai' && (
                                                <div className="font-semibold text-[var(--success)]">Nilai: {mySubmission.score}/100</div>
                                            )}
                                        </div>
                                    ) : (
                                        <p className="text-xs text-[var(--text-3)]">Belum ada data pengumpulan untuk akun Anda.</p>
                                    )}
                                </SectionCard>
                            )
                        ) : (
                            <section className="card-surface flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl">
                                <div className="shrink-0 border-b border-[var(--border)] bg-[var(--surface)] p-4">
                                    <div className="flex items-center justify-between gap-2">
                                        <div>
                                            <h2 className="text-sm font-semibold text-[var(--text)]">
                                                Antrean Pengumpulan ({filteredSubmissions.length})
                                            </h2>
                                            <p className="mt-0.5 text-xs text-[var(--text-3)]">
                                                Pilih mahasiswa untuk memeriksa &amp; memberi nilai rubrik
                                            </p>
                                        </div>
                                    </div>
                                    {submissions.length > 0 && (
                                        <div className="relative mt-3">
                                            <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-[var(--text-3)]" />
                                            <input
                                                type="search"
                                                value={queueSearch}
                                                onChange={(e) => setQueueSearch(e.target.value)}
                                                placeholder="Cari nama atau NIM mahasiswa..."
                                                className="h-8.5 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] pr-3 pl-8.5 text-xs text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
                                            />
                                        </div>
                                    )}
                                </div>
                                <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3.5">
                                    {filteredSubmissions.length === 0 ? (
                                        <p className="py-4 text-center text-xs text-[var(--text-3)]">
                                            Tidak ada pengumpulan pada filter ini.
                                        </p>
                                    ) : (
                                        filteredSubmissions.map((s) => (
                                            <button
                                                key={s.id}
                                                type="button"
                                                onClick={() => selectSubmission(s)}
                                                className={cn(
                                                    'interactive-row flex w-full items-center justify-between gap-2.5 rounded-lg border p-2.5 text-left transition-colors',
                                                    activeSubmission?.id === s.id
                                                        ? 'border-[var(--accent)] bg-[var(--accent-soft)]/50'
                                                        : 'border-[var(--border)] bg-[var(--bg)]',
                                                )}
                                            >
                                                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                                                    <UserAvatar name={s.student.name} avatarUrl={s.student.avatar_url} size="sm" />
                                                    <div className="min-w-0 flex-1">
                                                        <div className="truncate text-xs font-semibold text-[var(--text)]">
                                                            {s.student.name}{' '}
                                                            <span className="font-mono text-[11px] font-normal text-[var(--text-3)]">
                                                                ({s.student.identifier})
                                                            </span>
                                                        </div>
                                                        <div className="mt-0.5 truncate text-[11px] text-[var(--text-3)]">
                                                            {s.file_name} · ke-{s.attempt_count} · {formatDateTimeId(s.submitted_at)}
                                                        </div>
                                                    </div>
                                                </div>
                                                <div className="flex shrink-0 items-center gap-1.5">
                                                    {(similarityMap[s.id]?.max_similarity ?? 0) >= 30 && (
                                                        <span className="rounded bg-[var(--warning-soft)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--warning)]">
                                                            {similarityMap[s.id].max_similarity}%
                                                        </span>
                                                    )}
                                                    {s.score !== null && (
                                                        <span className="font-mono text-xs font-bold text-[var(--success)] tabular-nums">
                                                            {s.score}
                                                        </span>
                                                    )}
                                                    <StatusBadge status={s.status} />
                                                </div>
                                            </button>
                                        ))
                                    )}
                                </div>
                                {unsubmittedStudents.length > 0 && (
                                    <details className="shrink-0 border-t border-[var(--border)] bg-[var(--bg)]/60 px-4 py-2.5 text-xs">
                                        <summary className="cursor-pointer font-medium text-[var(--text-2)]">
                                            Belum Mengumpulkan ({unsubmittedStudents.length} Mahasiswa)
                                        </summary>
                                        <div className="mt-2 flex max-h-24 flex-wrap gap-1.5 overflow-y-auto">
                                            {unsubmittedStudents.map((st) => (
                                                <span
                                                    key={st.id}
                                                    className="inline-flex items-center gap-1 rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[11px] text-[var(--text-2)]"
                                                >
                                                    <span className="font-mono text-[var(--text-3)]">{st.identifier}</span>
                                                    <span>{st.name}</span>
                                                </span>
                                            ))}
                                        </div>
                                    </details>
                                )}
                            </section>
                        )}
                        {canGrade && canEditAssignment && enrolledStudents.length > 0 && (
                            <SectionCard
                                title={`Perpanjangan Tenggat Individual (${overrides.length})`}
                                subtitle="Dispensasi tenggat khusus per mahasiswa tanpa mengubah batas kelas."
                                className="shrink-0"
                            >
                                <form
                                    onSubmit={(e) => {
                                        e.preventDefault();
                                        overrideForm.post(`/classes/${courseClass.id}/assignments/${assignment.id}/overrides`, {
                                            preserveScroll: true,
                                            onSuccess: () => overrideForm.reset('student_id', 'reason'),
                                        });
                                    }}
                                    className="grid gap-2 text-xs sm:grid-cols-2"
                                >
                                    <div>
                                        <label className="mb-1 block text-[11px] font-medium text-[var(--text-2)]">
                                            Mahasiswa Penerima Dispensasi
                                        </label>
                                        <Select
                                            value={overrideForm.data.student_id}
                                            onChange={(e) => overrideForm.setData('student_id', e.target.value)}
                                            className="h-8.5 w-full"
                                        >
                                            <option value="">-- Pilih Mahasiswa --</option>
                                            {enrolledStudents.map((st) => (
                                                <option key={st.id} value={st.id}>
                                                    {st.identifier} - {st.name}
                                                </option>
                                            ))}
                                        </Select>
                                    </div>
                                    <div>
                                        <label className="mb-1 block text-[11px] font-medium text-[var(--text-2)]">
                                            Batas Waktu Khusus
                                        </label>
                                        <input
                                            type="datetime-local"
                                            required
                                            value={overrideForm.data.due_at}
                                            onChange={(e) => overrideForm.setData('due_at', e.target.value)}
                                            className="h-8.5 w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 font-mono text-xs"
                                        />
                                    </div>
                                    <div className="flex gap-2 sm:col-span-2">
                                        <input
                                            type="text"
                                            placeholder="Alasan dispensasi (opsional, mis. Sakit / Tugas Lapangan)"
                                            value={overrideForm.data.reason}
                                            onChange={(e) => overrideForm.setData('reason', e.target.value)}
                                            className="h-8.5 flex-1 rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs"
                                        />
                                        <button
                                            type="submit"
                                            disabled={overrideForm.processing || !overrideForm.data.student_id}
                                            className="h-8.5 rounded bg-[var(--accent)] px-3.5 font-medium text-white disabled:opacity-50"
                                        >
                                            Simpan
                                        </button>
                                    </div>
                                </form>

                                {overrides.length > 0 && (
                                    <div className="mt-2.5 max-h-24 space-y-1.5 overflow-y-auto border-t border-[var(--border)] pt-2">
                                        {overrides.map((ov) => (
                                            <div key={ov.id} className="flex items-center justify-between gap-2 rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-[11px]">
                                                <div className="min-w-0">
                                                    <div className="truncate font-semibold text-[var(--text)]">
                                                        {ov.student?.name} ({ov.student?.identifier})
                                                    </div>
                                                    <div className="text-[var(--text-3)]">
                                                        s.d. {formatDateTimeId(ov.due_at)}
                                                        {ov.reason ? ` · ${ov.reason}` : ''}
                                                    </div>
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => setDeleteOverrideTarget(ov)}
                                                    className="shrink-0 text-[var(--danger)] hover:underline"
                                                >
                                                    Cabut
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </SectionCard>
                        )}
                    </div>

                    {/* Right: Rubric Breakdown or Grading Panel */}
                    <div className={cn('min-w-0', canGrade ? 'order-1 lg:order-2 lg:col-span-7' : 'lg:col-span-5')}>
                        {canGrade && activeSubmission ? (
                            <form
                                onSubmit={handleSaveGrade}
                                className="card-surface flex flex-col overflow-hidden rounded-xl lg:h-[700px]"
                            >
                                <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface)] px-4 py-3.5 sm:px-5">
                                    <div className="min-w-0">
                                        <h2 className="truncate text-sm font-semibold text-[var(--text)]">
                                            Penilaian - {activeSubmission.student.name}
                                        </h2>
                                        <p className="mt-0.5 text-xs text-[var(--text-3)]">
                                            NIM {activeSubmission.student.identifier} · Pilih predikat rubrik atau isi nilai manual
                                        </p>
                                    </div>
                                    <span className="inline-flex shrink-0 items-center rounded-md border border-[color-mix(in_srgb,var(--accent)_35%,var(--border))] bg-[var(--accent-soft)] px-2.5 py-1 font-mono text-xs font-bold text-[var(--accent-fg)] tabular-nums">
                                        {liveWeightedScore}/100
                                    </span>
                                </div>

                                <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto p-4 sm:p-5">
                                    <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 text-xs text-[var(--text-2)]">
                                        <div className="font-semibold text-[var(--text)]">Jawaban Mahasiswa:</div>
                                        <p className="mt-1 whitespace-pre-line">{activeSubmission.text_answer}</p>
                                        {(similarityMap[activeSubmission.id]?.max_similarity ?? 0) >= 30 && (
                                            <div className="mt-2.5 rounded-md border border-[var(--warning)]/40 bg-[var(--warning-soft)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--warning)]">
                                                Indikasi kemiripan teks{' '}
                                                <strong className="font-mono">{similarityMap[activeSubmission.id].max_similarity}%</strong>
                                                {similarityMap[activeSubmission.id].matched_student
                                                    ? ` dengan pengumpulan ${similarityMap[activeSubmission.id].matched_student} (${similarityMap[activeSubmission.id].matched_identifier ?? '-'})`
                                                    : ''}
                                                . Mohon periksa orisinalitas secara manual.
                                            </div>
                                        )}
                                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--accent-fg)]">
                                            <span className="truncate font-medium text-[var(--text-2)]">Berkas: {activeSubmission.file_name}</span>
                                            <div className="flex items-center gap-1.5">
                                                <button
                                                    type="button"
                                                    disabled={loadingViewer}
                                                    onClick={() => handleOpenSubmissionViewer(activeSubmission.id)}
                                                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--accent)] bg-[var(--accent-soft)] px-2.5 text-[11px] font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent)] hover:text-white disabled:opacity-60"
                                                >
                                                    <Eye className="h-3 w-3" />
                                                    {loadingViewer ? 'Membuka...' : 'Lihat Dokumen'}
                                                </button>
                                                <a
                                                    href={`/submissions/${activeSubmission.id}/download`}
                                                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11px] font-medium text-[var(--text)] hover:border-[var(--accent)]"
                                                >
                                                    <Download className="h-3 w-3" />
                                                    Unduh
                                                </a>
                                            </div>
                                        </div>
                                        {viewerError && (
                                            <p className="mt-1.5 font-sans text-xs text-[var(--danger)]">{viewerError}</p>
                                        )}
                                        {Array.isArray(activeSubmission.versions) && activeSubmission.versions.length > 1 && (
                                            <details className="mt-2.5 border-t border-[var(--border)] pt-2">
                                                <summary className="cursor-pointer text-[11px] font-medium text-[var(--text-2)]">
                                                    Riwayat Revisi ({activeSubmission.versions.length} versi)
                                                </summary>
                                                <div className="mt-1.5 space-y-1">
                                                    {activeSubmission.versions.map((v: any) => (
                                                        <div key={v.id} className="flex justify-between gap-2 rounded bg-[var(--surface)] px-2 py-1 text-[10.5px]">
                                                            <span className="font-mono">v{v.attempt_number} · {v.file_name}</span>
                                                            <span className="text-[var(--text-3)]">{formatDateTimeId(v.submitted_at)}</span>
                                                        </div>
                                                    ))}
                                                </div>
                                            </details>
                                        )}
                                    </div>

                                    {(assignment.rubric ?? []).map((item: any, idx: number) => (
                                        <div key={idx} className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3">
                                            <div className="flex items-center justify-between text-xs">
                                                <span className="font-medium text-[var(--text)]">{item.criteria}</span>
                                                <span className="font-mono text-[11px] text-[var(--text-3)]">
                                                    Bobot {item.weight}%
                                                </span>
                                            </div>
                                            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                                                <div className="flex flex-wrap gap-1.5">
                                                    {RUBRIC_TIERS.map((tier) => (
                                                        <button
                                                            key={tier.label}
                                                            type="button"
                                                            onClick={() => {
                                                                const next = [...rubricScores];
                                                                next[idx] = tier.score;
                                                                setRubricScores(next);
                                                            }}
                                                            className={cn(
                                                                'h-7.5 rounded-md px-2.5 text-[11px] font-medium transition-colors',
                                                                Number(rubricScores[idx]) === tier.score
                                                                    ? 'bg-[var(--accent)] text-white'
                                                                    : 'border border-[var(--border)] bg-[var(--surface)] text-[var(--text-2)] hover:border-[var(--accent)]',
                                                            )}
                                                        >
                                                            {tier.label} ({tier.score})
                                                        </button>
                                                    ))}
                                                </div>
                                                <div className="flex items-center gap-1.5">
                                                    <input
                                                        type="number"
                                                        min={0}
                                                        max={100}
                                                        aria-label={`Skor ${item.criteria}`}
                                                        value={rubricScores[idx] ?? 0}
                                                        onChange={(e) => {
                                                            const next = [...rubricScores];
                                                            next[idx] = Number(e.target.value);
                                                            setRubricScores(next);
                                                        }}
                                                        className="h-7.5 w-16 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 text-center font-mono text-xs font-semibold tabular-nums"
                                                    />
                                                    <span className="font-mono text-[11px] text-[var(--text-3)]">/100</span>
                                                </div>
                                            </div>
                                        </div>
                                    ))}

                                    <div>
                                        <label className="block text-xs font-medium text-[var(--text)]">
                                            Umpan Balik Dosen
                                        </label>
                                        <textarea
                                            rows={2}
                                            value={feedback}
                                            onChange={(e) => setFeedback(e.target.value)}
                                            placeholder="Berikan catatan perbaikan atau apresiasi..."
                                            className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2.5 text-xs"
                                        />
                                    </div>
                                </div>

                                <div className="shrink-0 space-y-2 border-t border-[var(--border)] bg-[var(--surface)] px-4 py-3 sm:px-5">
                                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                        <label className="flex cursor-pointer items-center gap-1.5 text-[var(--text-2)]">
                                            <input
                                                type="checkbox"
                                                checked={saveAsDraft}
                                                onChange={(e) => setSaveAsDraft(e.target.checked)}
                                                className="h-3.5 w-3.5 accent-[var(--accent)]"
                                            />
                                            Simpan sebagai draf nilai (tahan rilis ke mahasiswa)
                                        </label>
                                        {activeSubmission.status === 'dinilai' && activeSubmission.is_grade_published === false && (
                                            <span className="rounded bg-[var(--warning-soft)] px-2 py-0.5 font-semibold text-[var(--warning)]">
                                                Status: Draf Belum Dirilis
                                            </span>
                                        )}
                                    </div>
                                    <div className="grid gap-2 sm:grid-cols-2">
                                        <button
                                            type="submit"
                                            disabled={savingGrade}
                                            className="inline-flex h-9.5 items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)]"
                                        >
                                            <CheckCircle2 className="h-4 w-4 text-[var(--accent-fg)]" />
                                            {saveAsDraft ? 'Simpan Draf' : 'Simpan Nilai'} ({liveWeightedScore}/{maxScore})
                                        </button>
                                        <button
                                            type="button"
                                            disabled={savingGrade}
                                            onClick={() => saveGrade(true)}
                                            className="inline-flex h-9.5 items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                                        >
                                            {saveAsDraft ? 'Draf & Lanjut' : 'Simpan & Lanjut'}
                                            <ArrowRight className="h-3.5 w-3.5" />
                                        </button>
                                    </div>
                                </div>
                            </form>
                        ) : canGrade ? (
                            <SectionCard title="Panel Penilaian" className="lg:h-[700px]">
                                <p className="text-xs text-[var(--text-3)]">
                                    Pilih pengumpulan dari antrean atau ubah filter untuk melihat detail nilai mahasiswa.
                                </p>
                            </SectionCard>
                        ) : (
                            <SectionCard title="Rubrik Penilaian Tugas">
                                <div className="space-y-2.5">
                                    {(assignment.rubric ?? []).map((item: any, idx: number) => (
                                        <div
                                            key={idx}
                                            className="flex items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 text-xs"
                                        >
                                            <div>
                                                <div className="font-medium text-[var(--text)]">{item.criteria}</div>
                                                {mySubmission?.rubric_scores?.[idx] !== undefined && (
                                                    <div className="mt-0.5 text-[11px] font-medium text-[var(--success)] tabular-nums">
                                                        Skor diperoleh: {mySubmission.rubric_scores[idx]}/100
                                                    </div>
                                                )}
                                            </div>
                                            <span className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--accent-fg)]">
                                                {item.weight}%
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            </SectionCard>
                        )}
                        {!canGrade && canEditAssignment && enrolledStudents.length > 0 && (
                            <SectionCard
                                title={`Perpanjangan Tenggat Individual (${overrides.length})`}
                                subtitle="Berikan batas waktu khusus untuk mahasiswa dengan dispensasi resmi tanpa mengubah tenggat kelas."
                                className="mt-5"
                            >
                                <form
                                    onSubmit={(e) => {
                                        e.preventDefault();
                                        overrideForm.post(`/classes/${courseClass.id}/assignments/${assignment.id}/overrides`, {
                                            preserveScroll: true,
                                            onSuccess: () => overrideForm.reset('student_id', 'reason'),
                                        });
                                    }}
                                    className="space-y-2 text-xs"
                                >
                                    <Select
                                        value={overrideForm.data.student_id}
                                        onChange={(e) => overrideForm.setData('student_id', e.target.value)}
                                        className="h-8 w-full"
                                    >
                                        <option value="">-- Pilih Mahasiswa --</option>
                                        {enrolledStudents.map((st) => (
                                            <option key={st.id} value={st.id}>
                                                {st.identifier} - {st.name}
                                            </option>
                                        ))}
                                    </Select>
                                    <input
                                        type="datetime-local"
                                        required
                                        value={overrideForm.data.due_at}
                                        onChange={(e) => overrideForm.setData('due_at', e.target.value)}
                                        className="h-8 w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 font-mono text-xs"
                                    />
                                    <div className="flex gap-2">
                                        <input
                                            type="text"
                                            placeholder="Alasan (opsional, mis. Sakit / Tugas Lapangan)"
                                            value={overrideForm.data.reason}
                                            onChange={(e) => overrideForm.setData('reason', e.target.value)}
                                            className="h-8 flex-1 rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs"
                                        />
                                        <button
                                            type="submit"
                                            disabled={overrideForm.processing || !overrideForm.data.student_id}
                                            className="h-8 rounded bg-[var(--accent)] px-3 font-medium text-white disabled:opacity-50"
                                        >
                                            Simpan
                                        </button>
                                    </div>
                                </form>

                                {overrides.length > 0 && (
                                    <div className="mt-3 space-y-1.5 border-t border-[var(--border)] pt-2.5">
                                        {overrides.map((ov) => (
                                            <div key={ov.id} className="flex items-center justify-between gap-2 rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-[11px]">
                                                <div className="min-w-0">
                                                    <div className="truncate font-semibold text-[var(--text)]">
                                                        {ov.student?.name} ({ov.student?.identifier})
                                                    </div>
                                                    <div className="text-[var(--text-3)]">
                                                        s.d. {formatDateTimeId(ov.due_at)}
                                                        {ov.reason ? ` · ${ov.reason}` : ''}
                                                    </div>
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => setDeleteOverrideTarget(ov)}
                                                    className="shrink-0 text-[var(--danger)] hover:underline"
                                                >
                                                    Cabut
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </SectionCard>
                        )}
                    </div>
                </div>
            </div>

            {viewerModal && (
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-label={`Pratinjau ${viewerModal.fileName}`}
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
                                    {viewerModal.fileName}
                                </div>
                                <div className="truncate text-[11px] text-[var(--text-3)]">
                                    {viewerModal.title}
                                    {viewerModal.fileSizeKb ? ` · ${viewerModal.fileSizeKb} KB` : ''}
                                </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                                {viewerModal.newTabUrl ? (
                                    <a
                                        href={viewerModal.newTabUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                    >
                                        <ExternalLink className="h-3.5 w-3.5" />
                                        <span>Lihat di Tab Baru</span>
                                    </a>
                                ) : (
                                    <button
                                        type="button"
                                        onClick={handleOpenDraftInNewTab}
                                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                    >
                                        <ExternalLink className="h-3.5 w-3.5" />
                                        <span>Lihat di Tab Baru</span>
                                    </button>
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
                                title={viewerModal.fileName}
                                type={(viewerModal.fileName.split('.').pop() || 'pdf').toLowerCase()}
                                fileName={viewerModal.fileName}
                                fileSizeKb={viewerModal.fileSizeKb}
                                previewContent={viewerModal.textAnswer}
                                inlineFileUrl={viewerModal.inlineFileUrl}
                                pdfBytes={viewerModal.pdfBytes}
                                downloadUrl={viewerModal.downloadUrl}
                                documentPreview={viewerModal.documentPreview}
                                compactHeight
                                onPdfPagesRendered={setRenderedPdfPages}
                            />
                        </div>
                    </div>
                </div>
            )}
            <ConfirmDialog
                open={Boolean(deleteGroupTarget)}
                danger
                title="Hapus Kelompok Tugas?"
                description={`Kelompok "${deleteGroupTarget?.name ?? ''}" akan dihapus. Pengumpulan individu mahasiswa yang sudah tersimpan tetap dipertahankan.`}
                confirmLabel="Ya, Hapus Kelompok"
                onCancel={() => setDeleteGroupTarget(null)}
                onConfirm={() => {
                    if (!deleteGroupTarget) return;
                    const id = deleteGroupTarget.id;
                    setDeleteGroupTarget(null);
                    router.delete(`/assignment-groups/${id}`, { preserveScroll: true });
                }}
            />

            <ConfirmDialog
                open={Boolean(deleteOverrideTarget)}
                danger
                title="Cabut Dispensasi Tenggat?"
                description={`Perpanjangan tenggat individual untuk ${deleteOverrideTarget?.student?.name ?? 'mahasiswa'} akan dicabut dan kembali mengikuti tenggat standar kelas.`}
                confirmLabel="Ya, Cabut Dispensasi"
                onCancel={() => setDeleteOverrideTarget(null)}
                onConfirm={() => {
                    if (!deleteOverrideTarget) return;
                    const id = deleteOverrideTarget.id;
                    setDeleteOverrideTarget(null);
                    router.delete(`/assignment-overrides/${id}`, { preserveScroll: true });
                }}
            />
        </AppShell>
    );
}
