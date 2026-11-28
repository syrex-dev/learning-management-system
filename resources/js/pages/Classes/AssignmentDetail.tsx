import React, { useEffect, useMemo, useState } from 'react';
import { Head, Link, router, useForm, usePage } from '@inertiajs/react';
import {
    ArrowLeft,
    ArrowRight,
    CheckCircle2,
    ChevronLeft,
    ChevronRight,
    Clock,
    Download,
    Eye,
    FileUp,
    Pencil,
    Sparkles,
    Trash2,
    Upload,
} from 'lucide-react';
import AppShell from '@/layouts/AppShell';
import { ConfirmDialog, PageHeader, SectionCard, Select, StatusBadge, cn, formatDateTimeId } from '@/components/ui';
import type { SharedProps } from '@/types/lms';

interface Props {
    courseClass: any;
    assignment: any;
    mySubmission: any;
    submissions: any[];
    isPastDue: boolean;
    canGrade: boolean;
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
    isPastDue,
    canGrade,
}: Props) {
    const { props } = usePage<SharedProps>();
    const user = props.auth.user!;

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

    const filteredSubmissions = useMemo(() => {
        return submissions.filter((s) => {
            if (queueFilter === 'belum') return s.status !== 'dinilai';
            if (queueFilter === 'dinilai') return s.status === 'dinilai';
            if (queueFilter === 'terlambat') return s.status === 'terlambat';
            return true;
        });
    }, [submissions, queueFilter]);

    const [gradingId, setGradingId] = useState<number | null>(submissions[0]?.id ?? null);
    const activeSubmission =
        filteredSubmissions.find((s) => s.id === gradingId) ??
        filteredSubmissions[0] ??
        submissions.find((s) => s.id === gradingId) ??
        submissions[0];

    const [rubricScores, setRubricScores] = useState<number[]>(
        activeSubmission?.rubric_scores ?? (assignment.rubric ?? []).map(() => 85),
    );
    const [feedback, setFeedback] = useState<string>(activeSubmission?.feedback ?? '');
    const [savingGrade, setSavingGrade] = useState(false);
    const [showPreview, setShowPreview] = useState(false);
    const [editingAssignment, setEditingAssignment] = useState(false);
    const [confirmDeleteAsg, setConfirmDeleteAsg] = useState(false);

    const editAsgForm = useForm({
        title: assignment.title ?? '',
        description: assignment.description ?? '',
        due_at: assignment.due_at ? String(assignment.due_at).slice(0, 16) : '',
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

    const liveWeightedScore = useMemo(() => {
        const rubric = assignment.rubric ?? [];
        if (rubric.length === 0) return Number(rubricScores[0] ?? 0);
        let weighted = 0;
        let totalW = 0;
        rubric.forEach((item: any, idx: number) => {
            const w = Number(item.weight ?? 0);
            const s = Number(rubricScores[idx] ?? 0);
            weighted += s * w;
            totalW += w;
        });
        return totalW > 0 ? Math.round((weighted / totalW) * 100) / 100 : 0;
    }, [assignment.rubric, rubricScores]);

    const gradedCount = submissions.filter((s) => s.status === 'dinilai').length;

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

            <div className="space-y-5 py-2">
                <Link
                    href={`/classes/${courseClass.id}?tab=tugas`}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-2)] hover:text-[var(--accent)]"
                >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Kembali ke {courseClass.code}
                </Link>

                <PageHeader
                    eyebrow={`${courseClass.code} · Tugas Terstruktur`}
                    title={assignment.title}
                    description={assignment.description}
                    actions={
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 font-mono text-xs text-[var(--text-2)]">
                                <Clock className="h-3.5 w-3.5 shrink-0" />
                                Tenggat: {formatDateTimeId(assignment.due_at)}
                            </span>
                            <StatusBadge
                                status={assignment.allow_late === false ? 'terlambat' : 'siap_dikerjakan'}
                                labelOverride={assignment.allow_late === false ? 'Tenggat Ketat (Hard Deadline)' : 'Toleransi Terlambat'}
                            />
                            {canGrade && (
                                <>
                                    <span className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[color-mix(in_srgb,var(--accent)_35%,var(--border))] bg-[var(--accent-soft)] px-3 font-mono text-xs font-semibold text-[var(--accent)] tabular-nums">
                                        SpeedGrader: {gradedCount}/{submissions.length} Dinilai
                                    </span>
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

                {canGrade && editingAssignment && (
                    <SectionCard title="Pengaturan & Tenggat Tugas" subtitle="Perbarui judul, deskripsi, batas waktu, atau status publikasi">
                        <form
                            onSubmit={(e) => {
                                e.preventDefault();
                                editAsgForm.post(`/assignments/${assignment.id}/update`, {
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
                                    Tenggat Ketat / Hard Deadline (tolak pengumpulan setelah tenggat)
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
                                    className="h-8.5 rounded-lg border border-[var(--border)] px-3 text-xs"
                                >
                                    Batal
                                </button>
                                <button
                                    type="submit"
                                    disabled={editAsgForm.processing}
                                    className="h-8.5 rounded-lg bg-[var(--accent)] px-4 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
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

                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                disabled={!prevSubmission}
                                onClick={() => prevSubmission && selectSubmission(prevSubmission)}
                                title="Pintasan: Alt + Panah Kiri"
                                className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs font-medium text-[var(--text)] disabled:opacity-40 hover:border-[var(--accent)]"
                            >
                                <ChevronLeft className="h-3.5 w-3.5" />
                                Sebelumnya
                            </button>

                            <Select
                                value={activeSubmission?.id ?? ''}
                                onChange={(e) => {
                                    const found = filteredSubmissions.find((s) => s.id === Number(e.target.value));
                                    if (found) selectSubmission(found);
                                }}
                                aria-label="Pilih mahasiswa dalam SpeedGrader"
                                className="h-8 max-w-[220px] rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs font-medium text-[var(--text)]"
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
                                className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs font-medium text-[var(--text)] disabled:opacity-40 hover:border-[var(--accent)]"
                            >
                                Berikutnya
                                <ChevronRight className="h-3.5 w-3.5" />
                            </button>
                        </div>
                    </div>
                )}

                <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                    {/* Left: Student Submission or Dosen Queue */}
                    <div className={cn('min-w-0 space-y-5 lg:col-span-7', canGrade && 'order-2 lg:order-1')}>
                        {!canGrade ? (
                            <SectionCard
                                title={mySubmission ? 'Pengumpulan & Unggah Ulang Tugas' : 'Kumpulkan Tugas'}
                                subtitle={
                                    mySubmission
                                        ? `Percobaan unggah ke-${mySubmission.attempt_count} · Terakhir dikirim ${formatDateTimeId(mySubmission.submitted_at)}`
                                        : 'Unggah ringkasan jawaban dan lampiran berkas sebelum tenggat berakhir.'
                                }
                            >
                                {mySubmission && mySubmission.status === 'dinilai' && (
                                    <div className="mb-4 rounded-md border border-[color-mix(in_srgb,var(--success)_35%,transparent)] bg-[var(--success-soft)] p-3.5">
                                        <div className="flex items-center justify-between">
                                            <span className="text-xs font-semibold text-[var(--success)]">Nilai Resmi Diterbitkan</span>
                                            <span className="font-mono text-lg font-bold text-[var(--success)] tabular-nums">
                                                {mySubmission.score}/100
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
                                            Lampiran Berkas (PDF / ZIP / DOCX)
                                        </label>
                                        <div className="mt-1.5 flex flex-wrap items-center gap-3 rounded-md border border-dashed border-[var(--border-strong)] bg-[var(--bg)] p-3">
                                            <FileUp className="h-4 w-4 text-[var(--text-3)]" />
                                            <input
                                                type="file"
                                                disabled={isFormLocked}
                                                onChange={(e) => subForm.setData('file', e.target.files?.[0] ?? null)}
                                                className="text-xs text-[var(--text-2)]"
                                            />
                                        </div>
                                        {mySubmission?.file_name && (
                                            <p className="mt-1 font-mono text-[11px] text-[var(--text-3)]">
                                                Berkas tersimpan: {mySubmission.file_name} ({mySubmission.file_size_kb} KB)
                                            </p>
                                        )}
                                    </div>

                                    {!isHardLocked && (!mySubmission || canReupload) ? (
                                        <button
                                            type="submit"
                                            disabled={subForm.processing}
                                            className="inline-flex h-10 items-center gap-2 rounded-md bg-[var(--accent)] px-4 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                                        >
                                            <Upload className="h-3.5 w-3.5" />
                                            {mySubmission ? 'Unggah Ulang (Re-Upload Sebelum Tenggat)' : 'Kumpulkan Tugas'}
                                        </button>
                                    ) : (
                                        <p className="text-xs font-medium text-[var(--danger)]">
                                            {isHardLocked
                                                ? 'Tugas ini memakai kebijakan tenggat ketat (Hard Deadline) dan batas waktu sudah berakhir.'
                                                : 'Batas waktu tenggat sudah lewat sehingga re-upload dikunci oleh sistem.'}
                                        </p>
                                    )}
                                </form>
                            </SectionCard>
                        ) : (
                            <SectionCard
                                title={`Antrean Pengumpulan (${filteredSubmissions.length})`}
                                subtitle="Gunakan Alt + Panah Kiri/Kanan untuk berpindah antar mahasiswa secara cepat."
                            >
                                <div className="space-y-2.5">
                                    {filteredSubmissions.length === 0 ? (
                                        <p className="text-xs text-[var(--text-3)]">Tidak ada pengumpulan pada filter ini.</p>
                                    ) : (
                                        filteredSubmissions.map((s) => (
                                            <button
                                                key={s.id}
                                                type="button"
                                                onClick={() => selectSubmission(s)}
                                                className={cn(
                                                    'interactive-row flex w-full items-center justify-between rounded-lg border p-3 text-left',
                                                    activeSubmission?.id === s.id
                                                        ? 'border-[var(--accent)] bg-[var(--accent-soft)]/50'
                                                        : 'border-[var(--border)] bg-[var(--bg)]',
                                                )}
                                            >
                                                <div>
                                                    <div className="text-xs font-semibold text-[var(--text)]">
                                                        {s.student.name}{' '}
                                                        <span className="font-mono text-[11px] font-normal text-[var(--text-3)]">
                                                            ({s.student.identifier})
                                                        </span>
                                                    </div>
                                                    <div className="mt-0.5 font-mono text-[11px] text-[var(--text-3)]">
                                                        {s.file_name} · Unggahan ke-{s.attempt_count} · {formatDateTimeId(s.submitted_at)}
                                                    </div>
                                                </div>
                                                <div className="flex items-center gap-2">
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
                            </SectionCard>
                        )}
                    </div>

                    {/* Right: Rubric Breakdown or SpeedGrader Panel */}
                    <div className={cn('min-w-0 lg:sticky lg:top-20 lg:col-span-5 lg:self-start', canGrade && 'order-1 lg:order-2')}>
                        {canGrade && activeSubmission ? (
                            <SectionCard
                                title={`SpeedGrader — ${activeSubmission.student.name}`}
                                subtitle="Klik tier rubrik atau isi nilai manual; skor berbobot dihitung real-time."
                                action={
                                    <span className="inline-flex items-center gap-1 rounded-md border border-[color-mix(in_srgb,var(--accent)_35%,transparent)] bg-[var(--accent-soft)] px-2.5 py-1 font-mono text-xs font-bold text-[var(--accent)] tabular-nums">
                                        <Sparkles className="h-3 w-3" />
                                        {liveWeightedScore}/100
                                    </span>
                                }
                            >
                                <div className="mb-4 rounded-md border border-[var(--border)] bg-[var(--bg)] p-3 text-xs text-[var(--text-2)]">
                                    <div className="font-semibold text-[var(--text)]">Jawaban Mahasiswa:</div>
                                    <p className="mt-1 whitespace-pre-line">{activeSubmission.text_answer}</p>
                                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-[var(--accent)]">
                                        <span className="truncate">Berkas: {activeSubmission.file_name}</span>
                                        <div className="flex items-center gap-1.5">
                                            <button
                                                type="button"
                                                onClick={() => setShowPreview(!showPreview)}
                                                className="inline-flex items-center gap-1 rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-sans text-[11px] font-medium text-[var(--accent)] hover:border-[var(--accent)]"
                                            >
                                                <Eye className="h-3 w-3" />
                                                {showPreview ? 'Tutup Pratinjau' : 'Pratinjau Inline'}
                                            </button>
                                            <a
                                                href={`/submissions/${activeSubmission.id}/download`}
                                                className="inline-flex items-center gap-1 rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-sans text-[11px] font-medium text-[var(--text)] hover:border-[var(--accent)]"
                                            >
                                                <Download className="h-3 w-3" />
                                                Unduh
                                            </a>
                                        </div>
                                    </div>
                                    {showPreview && (
                                        <iframe
                                            title="Pratinjau Jawaban Mahasiswa"
                                            src={`/submissions/${activeSubmission.id}/preview`}
                                            className="mt-3 h-56 w-full rounded-md border border-[var(--border)] bg-white"
                                        />
                                    )}
                                </div>

                                <form onSubmit={handleSaveGrade} className="space-y-3">
                                    {(assignment.rubric ?? []).map((item: any, idx: number) => (
                                        <div key={idx} className="rounded-md border border-[var(--border)] bg-[var(--bg)] p-3">
                                            <div className="flex items-center justify-between text-xs">
                                                <span className="font-medium text-[var(--text)]">{item.criteria}</span>
                                                <span className="font-mono text-[11px] text-[var(--text-3)]">
                                                    Bobot {item.weight}%
                                                </span>
                                            </div>
                                            <div className="mt-2 flex flex-wrap gap-1.5">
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
                                                            'rounded px-2 py-1 text-[10px] font-medium transition-colors',
                                                            Number(rubricScores[idx]) === tier.score
                                                                ? 'bg-[var(--accent)] text-white'
                                                                : 'border border-[var(--border)] bg-[var(--surface)] text-[var(--text-2)] hover:border-[var(--accent)]',
                                                        )}
                                                    >
                                                        {tier.label} ({tier.score})
                                                    </button>
                                                ))}
                                            </div>
                                            <input
                                                type="number"
                                                min={0}
                                                max={100}
                                                value={rubricScores[idx] ?? 0}
                                                onChange={(e) => {
                                                    const next = [...rubricScores];
                                                    next[idx] = Number(e.target.value);
                                                    setRubricScores(next);
                                                }}
                                                className="mt-2 h-9 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 font-mono text-sm font-semibold tabular-nums"
                                            />
                                        </div>
                                    ))}

                                    <div>
                                        <label className="block text-xs font-medium text-[var(--text)]">
                                            Umpan Balik Dosen
                                        </label>
                                        <textarea
                                            rows={3}
                                            value={feedback}
                                            onChange={(e) => setFeedback(e.target.value)}
                                            placeholder="Berikan catatan perbaikan atau apresiasi..."
                                            className="mt-1.5 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] p-2.5 text-xs"
                                        />
                                    </div>

                                    <div className="grid gap-2 sm:grid-cols-2">
                                        <button
                                            type="submit"
                                            disabled={savingGrade}
                                            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)]"
                                        >
                                            <CheckCircle2 className="h-4 w-4 text-[var(--accent)]" />
                                            Simpan Nilai ({liveWeightedScore})
                                        </button>
                                        <button
                                            type="button"
                                            disabled={savingGrade}
                                            onClick={() => saveGrade(true)}
                                            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-md bg-[var(--accent)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                                        >
                                            Simpan &amp; Lanjut
                                            <ArrowRight className="h-3.5 w-3.5" />
                                        </button>
                                    </div>
                                </form>
                            </SectionCard>
                        ) : (
                            <SectionCard title="Rubrik Penilaian Tugas">
                                <div className="space-y-2.5">
                                    {(assignment.rubric ?? []).map((item: any, idx: number) => (
                                        <div
                                            key={idx}
                                            className="flex items-center justify-between rounded-md border border-[var(--border)] bg-[var(--bg)] p-3 text-xs"
                                        >
                                            <div>
                                                <div className="font-medium text-[var(--text)]">{item.criteria}</div>
                                                {mySubmission?.rubric_scores?.[idx] !== undefined && (
                                                    <div className="mt-0.5 font-mono text-[11px] text-[var(--success)]">
                                                        Skor diperoleh: {mySubmission.rubric_scores[idx]}/100
                                                    </div>
                                                )}
                                            </div>
                                            <span className="rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--accent)]">
                                                {item.weight}%
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            </SectionCard>
                        )}
                    </div>
                </div>
            </div>
        </AppShell>
    );
}
