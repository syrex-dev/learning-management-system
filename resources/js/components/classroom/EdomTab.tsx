import React, { useDeferredValue, useMemo, useState } from 'react';
import { Link, useForm } from '@inertiajs/react';
import {
    ArrowUpRight,
    CheckCircle2,
    Lock,
    Pencil,
    Search,
    Star,
} from 'lucide-react';
import { Pagination, StatusBadge, cn, formatDateTimeId, useClientPagination } from '@/components/ui';

export interface EdomData {
    can_submit: boolean;
    can_view_summary: boolean;
    my_evaluation: {
        clarity_score: number;
        discipline_score: number;
        interaction_score: number;
        fairness_score: number;
        average_score: number;
        comment: string | null;
        updated_at?: string | null;
    } | null;
    summary: {
        count: number;
        enrolled_count?: number;
        response_rate?: number;
        overall_avg: number;
        clarity_avg: number;
        discipline_avg: number;
        interaction_avg: number;
        fairness_avg: number;
        distribution?: Record<number, number>;
        comments: Array<{
            id: number;
            average_score: number;
            comment: string;
            created_at: string;
        }>;
    } | null;
}

export type EdomAspectKey = 'clarity_score' | 'discipline_score' | 'interaction_score' | 'fairness_score';

export const EDOM_ASPECTS: Array<{
    key: EdomAspectKey;
    num: string;
    label: string;
    shortLabel: string;
    hint: string;
}> = [
    {
        key: 'clarity_score',
        num: '01',
        label: 'Kejelasan Penyampaian Materi',
        shortLabel: 'Materi',
        hint: 'Keterstrukturan penjelasan, relevansi dengan RPS, dan studi kasus.',
    },
    {
        key: 'discipline_score',
        num: '02',
        label: 'Ketepatan Waktu & Kesiapan Kelas',
        shortLabel: 'Disiplin',
        hint: 'Kedisiplinan jadwal pertemuan dan kesiapan perangkat ajar.',
    },
    {
        key: 'interaction_score',
        num: '03',
        label: 'Interaktivitas & Umpan Balik',
        shortLabel: 'Interaksi',
        hint: 'Respons atas pertanyaan diskusi serta ketepatan umpan balik tugas.',
    },
    {
        key: 'fairness_score',
        num: '04',
        label: 'Objektivitas & Keadilan Penilaian',
        shortLabel: 'Penilaian',
        hint: 'Transparansi rubrik penilaian dan kesesuaian bobot dengan RPS.',
    },
];

export const LIKERT_LABELS: Record<number, { label: string; toneClass: string }> = {
    1: { label: 'Sangat Kurang', toneClass: 'text-[var(--danger)]' },
    2: { label: 'Kurang', toneClass: 'text-[var(--warning)]' },
    3: { label: 'Cukup', toneClass: 'text-[var(--text-2)]' },
    4: { label: 'Baik', toneClass: 'text-[var(--accent-fg)]' },
    5: { label: 'Sangat Baik', toneClass: 'text-[var(--success)]' },
};

const QUICK_NOTES = [
    'Materi terstruktur dan mudah diikuti',
    'Contoh kasus membantu pemahaman konsep',
    'Umpan balik tugas responsif dan jelas',
    'Mohon perbanyak latihan praktik di kelas',
];

export function resolveScorePredicate(avg: number): { label: string; status: string } {
    if (avg >= 4.25) return { label: 'Sangat Baik', status: 'disetujui' };
    if (avg >= 3.5) return { label: 'Baik', status: 'aktif' };
    if (avg >= 2.5) return { label: 'Cukup', status: 'pantau' };
    return { label: 'Perlu Pembinaan', status: 'ditolak' };
}

/**
 * Shared Likert 1-5 questionnaire instrument.
 * Keeps student evaluation UI clean without nested card-inside-card clutter.
 */
export function EdomQuestionnaireFields({
    values,
    comment,
    onScoreChange,
    onCommentChange,
}: {
    values: Record<EdomAspectKey, number | null>;
    comment: string;
    onScoreChange: (key: EdomAspectKey, value: number) => void;
    onCommentChange: (value: string) => void;
}) {
    const toggleQuickNote = (note: string) => {
        const current = comment.trim();
        if (current.includes(note)) {
            onCommentChange(
                current
                    .split('\n')
                    .filter((line) => line.trim() !== note)
                    .join('\n')
                    .trim(),
            );
            return;
        }
        onCommentChange((current ? `${current}\n${note}` : note).slice(0, 1000));
    };

    return (
        <div className="space-y-5">
            <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
                <div className="hidden items-center justify-between border-b border-[var(--border)] bg-[var(--surface-2)]/60 px-4 py-2 text-[11px] font-medium text-[var(--text-3)] sm:flex">
                    <span>Aspek Penilaian Pembelajaran</span>
                    <span>Skala 1 (Sangat Kurang) - 5 (Sangat Baik)</span>
                </div>
                <div className="divide-y divide-[var(--border)]">
                    {EDOM_ASPECTS.map((aspect) => {
                        const val = values[aspect.key];
                        const levelMeta = val !== null ? LIKERT_LABELS[val] : null;
                        return (
                            <div
                                key={aspect.key}
                                className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                            >
                                <div className="min-w-0 sm:max-w-md">
                                    <div className="flex items-center gap-2">
                                        <span className="font-mono text-[11px] font-semibold text-[var(--text-3)]">
                                            {aspect.num}
                                        </span>
                                        <span className="text-xs font-semibold text-[var(--text)]">{aspect.label}</span>
                                    </div>
                                    <p className="mt-0.5 pl-5 text-[11px] leading-relaxed text-[var(--text-3)]">
                                        {aspect.hint}
                                    </p>
                                </div>

                                <div className="flex shrink-0 items-center justify-between gap-3 sm:justify-end">
                                    <span
                                        className={cn(
                                            'w-24 text-left font-mono text-[11px] font-medium sm:text-right',
                                            levelMeta ? levelMeta.toneClass : 'text-[var(--text-3)]',
                                        )}
                                    >
                                        {levelMeta ? levelMeta.label : 'Belum dipilih'}
                                    </span>
                                    <div
                                        role="radiogroup"
                                        aria-label={aspect.label}
                                        className="inline-flex rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] p-0.5"
                                    >
                                        {[1, 2, 3, 4, 5].map((num) => {
                                            const isSelected = val !== null && val === num;
                                            return (
                                                <button
                                                    key={num}
                                                    type="button"
                                                    role="radio"
                                                    aria-checked={isSelected}
                                                    onClick={() => onScoreChange(aspect.key, num)}
                                                    title={`${num} - ${LIKERT_LABELS[num].label}`}
                                                    className={cn(
                                                        'flex h-8 w-9 items-center justify-center rounded-md font-mono text-xs font-semibold transition-colors',
                                                        isSelected
                                                            ? 'bg-[var(--accent)] text-white shadow-2xs'
                                                            : 'text-[var(--text-2)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]',
                                                    )}
                                                >
                                                    {num}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>

            <div>
                <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-[var(--text)]">
                        Saran &amp; Masukan Konstruktif{' '}
                        <span className="font-normal text-[var(--text-3)]">(Opsional · Anonim)</span>
                    </label>
                    <span className="font-mono text-[10.5px] text-[var(--text-3)] tabular-nums">
                        {comment.length} / 1000
                    </span>
                </div>
                <textarea
                    rows={3}
                    maxLength={1000}
                    value={comment}
                    onChange={(e) => onCommentChange(e.target.value)}
                    placeholder="Tuliskan apresiasi atau catatan perbaikan metode pengajaran, materi, atau praktikum..."
                    className="mt-2 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-solid)] p-3 text-xs leading-relaxed text-[var(--text)] placeholder:text-[var(--text-3)] focus:border-[var(--accent)] focus:outline-none"
                />
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <span className="text-[10.5px] text-[var(--text-3)]">Catatan cepat:</span>
                    {QUICK_NOTES.map((note) => {
                        const selected = comment.includes(note);
                        return (
                            <button
                                key={note}
                                type="button"
                                onClick={() => toggleQuickNote(note)}
                                className={cn(
                                    'rounded-md border px-2 py-1 text-[11px] transition-colors',
                                    selected
                                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] font-medium text-[var(--accent-fg)]'
                                        : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text-2)] hover:border-[var(--border-strong)]',
                                )}
                            >
                                {selected ? `✓ ${note}` : `+ ${note}`}
                            </button>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}

export default function EdomTab({
    courseClassId,
    classCode,
    courseName,
    dosenName,
    edomData,
}: {
    courseClassId: number;
    classCode: string;
    courseName?: string;
    dosenName?: string;
    edomData: EdomData;
}) {
    const [isEditing, setIsEditing] = useState<boolean>(!edomData.my_evaluation);
    const [commentSearch, setCommentSearch] = useState('');
    const deferredCommentSearch = useDeferredValue(commentSearch);
    const [scoreFilter, setScoreFilter] = useState<'all' | 'high' | 'low'>('all');

    const form = useForm<{
        clarity_score: number | null;
        discipline_score: number | null;
        interaction_score: number | null;
        fairness_score: number | null;
        comment: string;
    }>({
        clarity_score: edomData.my_evaluation?.clarity_score ?? null,
        discipline_score: edomData.my_evaluation?.discipline_score ?? null,
        interaction_score: edomData.my_evaluation?.interaction_score ?? null,
        fairness_score: edomData.my_evaluation?.fairness_score ?? null,
        comment: edomData.my_evaluation?.comment ?? '',
    });

    const aspectValues = [
        form.data.clarity_score,
        form.data.discipline_score,
        form.data.interaction_score,
        form.data.fairness_score,
    ];
    const answeredCount = aspectValues.filter((v): v is number => v !== null).length;
    const allAnswered = answeredCount === EDOM_ASPECTS.length;
    const liveAvg = allAnswered
        ? Number((aspectValues.reduce<number>((sum, v) => sum + (v ?? 0), 0) / EDOM_ASPECTS.length).toFixed(2))
        : null;
    const livePredicate = liveAvg !== null ? resolveScorePredicate(liveAvg) : null;

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (!allAnswered) return;
        form.post(`/classes/${courseClassId}/evaluations`, {
            preserveScroll: true,
            onSuccess: () => setIsEditing(false),
        });
    };

    const summary = edomData.summary;

    const filteredComments = useMemo(() => {
        if (!summary) return [];
        const q = deferredCommentSearch.trim().toLowerCase();
        return summary.comments.filter((c) => {
            if (scoreFilter === 'high' && c.average_score < 4) return false;
            if (scoreFilter === 'low' && c.average_score >= 4) return false;
            if (!q) return true;
            return c.comment.toLowerCase().includes(q);
        });
    }, [summary, deferredCommentSearch, scoreFilter]);

    const {
        page: commentPage,
        setPage: setCommentPage,
        pageSize: commentPageSize,
        setPageSize: setCommentPageSize,
        totalItems: commentTotal,
        totalPages: commentTotalPages,
        pagedItems: pagedComments,
    } = useClientPagination(filteredComments, 6);

    return (
        <div className="space-y-5">
            {edomData.can_submit && (
                <section className="card-surface overflow-hidden rounded-xl border">
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border)] px-5 py-4">
                        <div>
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono text-xs font-semibold text-[var(--accent-fg)]">{classCode}</span>
                                <span className="inline-flex items-center gap-1 rounded bg-[var(--surface-2)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--text-2)]">
                                    <Lock className="h-3 w-3" />
                                    Respon Anonim
                                </span>
                            </div>
                            <h2 className="mt-1 text-sm font-semibold text-[var(--text)] sm:text-base">
                                Evaluasi Dosen oleh Mahasiswa (EDOM)
                            </h2>
                            <p className="mt-0.5 text-xs text-[var(--text-3)]">
                                {courseName ? `${courseName}${dosenName ? ` · Pengampu: ${dosenName}` : ''}` : 'Identitas pengisi disembunyikan dari dosen dan pengelola prodi.'}
                            </p>
                        </div>

                        <div className="flex items-center gap-3">
                            <div className="text-right">
                                <div className="text-[10.5px] text-[var(--text-3)]">
                                    {edomData.my_evaluation && !isEditing ? 'Skor Terkirim' : 'Indeks Sementara'}
                                </div>
                                <div className="flex items-baseline justify-end gap-1">
                                    <span className="font-mono text-lg font-bold text-[var(--text)] tabular-nums">
                                        {liveAvg !== null ? liveAvg.toFixed(2) : '-'}
                                    </span>
                                    <span className="font-mono text-xs text-[var(--text-3)]">/5.00</span>
                                </div>
                            </div>
                            <Link
                                href="/evaluations"
                                className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-[11px] font-medium text-[var(--text-2)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                            >
                                Pusat EDOM
                                <ArrowUpRight className="h-3.5 w-3.5" />
                            </Link>
                        </div>
                    </div>

                    <div className="p-5">
                        {edomData.my_evaluation && !isEditing ? (
                            <div className="space-y-4">
                                <div className="grid grid-cols-2 divide-y divide-[var(--border)] overflow-hidden rounded-xl border border-[var(--border)] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                                    {EDOM_ASPECTS.map((aspect) => {
                                        const score = edomData.my_evaluation?.[aspect.key] ?? 0;
                                        return (
                                            <div key={aspect.key} className="bg-[var(--bg)] px-4 py-3">
                                                <div className="text-[11px] text-[var(--text-3)]">
                                                    {aspect.num} · {aspect.shortLabel}
                                                </div>
                                                <div className="mt-1 flex items-baseline justify-between">
                                                    <span className="font-mono text-base font-bold text-[var(--text)] tabular-nums">
                                                        {score}/5
                                                    </span>
                                                    <span className={cn('text-[11px] font-medium', LIKERT_LABELS[score]?.toneClass)}>
                                                        {LIKERT_LABELS[score]?.label}
                                                    </span>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>

                                {edomData.my_evaluation.comment && (
                                    <blockquote className="border-l-2 border-[var(--accent)] pl-3.5 text-xs leading-relaxed text-[var(--text-2)]">
                                        <span className="mb-1 block text-[11px] font-semibold text-[var(--text)]">
                                            Masukan Anonim Anda
                                        </span>
                                        <span className="whitespace-pre-line">{edomData.my_evaluation.comment}</span>
                                    </blockquote>
                                )}

                                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3 text-[11px] text-[var(--text-3)]">
                                    <span>
                                        {edomData.my_evaluation.updated_at
                                            ? `Diperbarui ${formatDateTimeId(edomData.my_evaluation.updated_at)}`
                                            : 'Evaluasi tercatat pada sistem.'}
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => setIsEditing(true)}
                                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)]"
                                    >
                                        <Pencil className="h-3.5 w-3.5" />
                                        Perbarui Penilaian
                                    </button>
                                </div>
                            </div>
                        ) : (
                            <form onSubmit={handleSubmit} className="space-y-4">
                                <EdomQuestionnaireFields
                                    values={{
                                        clarity_score: form.data.clarity_score,
                                        discipline_score: form.data.discipline_score,
                                        interaction_score: form.data.interaction_score,
                                        fairness_score: form.data.fairness_score,
                                    }}
                                    comment={form.data.comment}
                                    onScoreChange={(key, value) => form.setData(key, value)}
                                    onCommentChange={(value) => form.setData('comment', value)}
                                />

                                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-4">
                                    <div className="flex items-center gap-2 text-xs text-[var(--text-3)]">
                                        {livePredicate ? (
                                            <StatusBadge status={livePredicate.status} labelOverride={livePredicate.label} />
                                        ) : (
                                            <span className="font-mono text-[11px] font-medium text-[var(--text-2)]">
                                                Terisi {answeredCount}/{EDOM_ASPECTS.length} aspek
                                            </span>
                                        )}
                                        <span>
                                            {allAnswered
                                                ? 'Nama & NIM Anda tidak pernah tercatat pada laporan pengajar.'
                                                : 'Pilih skor 1-5 pada seluruh 4 aspek sebelum mengirim.'}
                                        </span>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        {edomData.my_evaluation && (
                                            <button
                                                type="button"
                                                onClick={() => setIsEditing(false)}
                                                className="h-9 rounded-lg border border-[var(--border)] px-3.5 text-xs font-medium text-[var(--text-2)] hover:text-[var(--text)]"
                                            >
                                                Batal
                                            </button>
                                        )}
                                        <button
                                            type="submit"
                                            disabled={form.processing || !allAnswered}
                                            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-50"
                                        >
                                            <CheckCircle2 className="h-3.5 w-3.5" />
                                            {form.processing
                                                ? 'Menyimpan...'
                                                : edomData.my_evaluation
                                                  ? 'Simpan Perubahan'
                                                  : 'Kirim Evaluasi EDOM'}
                                        </button>
                                    </div>
                                </div>
                            </form>
                        )}
                    </div>
                </section>
            )}

            {edomData.can_view_summary && summary && (
                <>
                    {/* Cohesive Institutional Quality Summary Panel */}
                    <section className="card-surface overflow-hidden rounded-xl border">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-5 py-3.5">
                            <div>
                                <h2 className="text-sm font-semibold text-[var(--text)]">
                                    Ringkasan Evaluasi Mutu Pengajaran - {classCode}
                                </h2>
                                <p className="text-[11px] text-[var(--text-3)]">
                                    Rekapitulasi anonim responden mahasiswa kelas ini
                                </p>
                            </div>
                            <Link
                                href="/evaluations"
                                className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-[11px] font-medium text-[var(--text-2)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                            >
                                Pusat Analitik EDOM
                                <ArrowUpRight className="h-3.5 w-3.5" />
                            </Link>
                        </div>

                        <div className="grid divide-y divide-[var(--border)] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
                            {/* Overall Score Focal Column */}
                            <div className="flex flex-col justify-between p-5 lg:col-span-4">
                                <div>
                                    <div className="text-[11px] font-medium text-[var(--text-3)]">Indeks Mutu Kelas</div>
                                    <div className="mt-2 flex items-baseline gap-2">
                                        <span className="font-mono text-3xl font-bold tracking-tight text-[var(--text)] tabular-nums">
                                            {summary.count > 0 ? summary.overall_avg.toFixed(2) : '-'}
                                        </span>
                                        <span className="font-mono text-sm text-[var(--text-3)]">/ 5.00</span>
                                    </div>
                                    <div className="mt-2">
                                        {summary.count > 0 ? (
                                            <StatusBadge
                                                status={resolveScorePredicate(summary.overall_avg).status}
                                                labelOverride={resolveScorePredicate(summary.overall_avg).label}
                                            />
                                        ) : (
                                            <span className="text-xs text-[var(--text-3)]">Belum ada responden</span>
                                        )}
                                    </div>
                                </div>

                                <div className="mt-5 border-t border-[var(--border)] pt-3.5">
                                    <div className="flex items-center justify-between text-xs">
                                        <span className="text-[var(--text-2)]">Partisipasi Responden</span>
                                        <span className="font-mono font-semibold text-[var(--text)] tabular-nums">
                                            {summary.count}/{summary.enrolled_count ?? summary.count} ({summary.response_rate ?? 0}%)
                                        </span>
                                    </div>
                                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-3)]">
                                        <div
                                            className="h-full rounded-full bg-[var(--accent)]"
                                            style={{ width: `${summary.response_rate ?? 0}%` }}
                                        />
                                    </div>
                                </div>
                            </div>

                            {/* 4-Aspect Breakdown */}
                            <div className="space-y-3 p-5 lg:col-span-4">
                                <div className="text-[11px] font-medium text-[var(--text-3)]">Skor per Aspek</div>
                                {EDOM_ASPECTS.map((aspect) => {
                                    const avgKey = aspect.key.replace('_score', '_avg') as
                                        | 'clarity_avg'
                                        | 'discipline_avg'
                                        | 'interaction_avg'
                                        | 'fairness_avg';
                                    const score = summary[avgKey];
                                    const pct = Math.min(100, Math.round((score / 5) * 100));
                                    return (
                                        <div key={aspect.key} className="space-y-1">
                                            <div className="flex items-center justify-between text-xs">
                                                <span className="text-[var(--text-2)]">
                                                    {aspect.num}. {aspect.shortLabel}
                                                </span>
                                                <span className="font-mono font-semibold text-[var(--text)] tabular-nums">
                                                    {summary.count > 0 ? score.toFixed(2) : '-'}
                                                </span>
                                            </div>
                                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-3)]">
                                                <div
                                                    className={cn(
                                                        'h-full rounded-full',
                                                        score >= 4.25
                                                            ? 'bg-[var(--success)]'
                                                            : score >= 3.5
                                                              ? 'bg-[var(--accent)]'
                                                              : 'bg-[var(--warning)]',
                                                    )}
                                                    style={{ width: `${summary.count > 0 ? pct : 0}%` }}
                                                />
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>

                            {/* 5->1 Rating Distribution */}
                            <div className="space-y-2.5 p-5 lg:col-span-4">
                                <div className="text-[11px] font-medium text-[var(--text-3)]">Sebaran Peringkat (1-5)</div>
                                {[5, 4, 3, 2, 1].map((star) => {
                                    const cnt = summary.distribution?.[star] ?? 0;
                                    const pct = summary.count > 0 ? Math.round((cnt / summary.count) * 100) : 0;
                                    return (
                                        <div key={star} className="flex items-center gap-2.5 text-xs">
                                            <span className="inline-flex w-8 shrink-0 items-center gap-1 font-mono font-semibold text-[var(--text-2)]">
                                                <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
                                                {star}
                                            </span>
                                            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--surface-3)]">
                                                <div className="h-full rounded-full bg-amber-400" style={{ width: `${pct}%` }} />
                                            </div>
                                            <span className="w-16 shrink-0 text-right font-mono text-[11px] text-[var(--text-3)] tabular-nums">
                                                {cnt} ({pct}%)
                                            </span>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    </section>

                    {/* Feedback List */}
                    <section className="card-surface overflow-hidden rounded-xl border">
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-3.5">
                            <div>
                                <h3 className="text-sm font-semibold text-[var(--text)]">
                                    Masukan Tertulis Responden ({filteredComments.length}/{summary.comments.length})
                                </h3>
                                <p className="text-[11px] text-[var(--text-3)]">
                                    Disajikan tanpa identitas mahasiswa untuk menjaga objektivitas
                                </p>
                            </div>
                            {summary.comments.length > 0 && (
                                <div className="flex flex-wrap items-center gap-2">
                                    <div className="relative">
                                        <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-[var(--text-3)]" />
                                        <input
                                            type="search"
                                            value={commentSearch}
                                            onChange={(e) => {
                                                setCommentSearch(e.target.value);
                                                setCommentPage(1);
                                            }}
                                            onKeyDown={(e) => {
                                                if (e.key === 'Enter') e.preventDefault();
                                            }}
                                            placeholder="Cari masukan..."
                                            className="h-8 w-44 rounded-lg border border-[var(--border)] bg-[var(--bg)] pr-2.5 pl-8 text-xs"
                                        />
                                    </div>
                                    <div className="flex gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/70 p-0.5 text-[11px]">
                                        {(
                                            [
                                                ['all', 'Semua'],
                                                ['high', '≥ 4.0'],
                                                ['low', '< 4.0'],
                                            ] as const
                                        ).map(([id, label]) => (
                                            <button
                                                key={id}
                                                type="button"
                                                onClick={() => {
                                                    setScoreFilter(id);
                                                    setCommentPage(1);
                                                }}
                                                className={cn(
                                                    'rounded px-2 py-1 font-medium transition-colors',
                                                    scoreFilter === id
                                                        ? 'bg-[var(--surface-solid)] text-[var(--accent-fg)] shadow-2xs'
                                                        : 'text-[var(--text-2)]',
                                                )}
                                            >
                                                {label}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>

                        {pagedComments.length === 0 ? (
                            <p className="px-5 py-8 text-center text-xs text-[var(--text-3)]">
                                {summary.comments.length === 0
                                    ? 'Belum ada masukan tertulis untuk kelas ini.'
                                    : 'Tidak ada masukan yang cocok dengan filter pencarian.'}
                            </p>
                        ) : (
                            <>
                                <div className="divide-y divide-[var(--border)]">
                                    {pagedComments.map((c) => {
                                        const pred = resolveScorePredicate(c.average_score);
                                        return (
                                            <div key={c.id} className="px-5 py-3.5 text-xs">
                                                <div className="flex flex-wrap items-center justify-between gap-2">
                                                    <div className="flex items-center gap-2">
                                                        <span className="font-mono font-semibold text-[var(--text)] tabular-nums">
                                                            {c.average_score}/5
                                                        </span>
                                                        <StatusBadge status={pred.status} labelOverride={pred.label} />
                                                    </div>
                                                    <span className="font-mono text-[10.5px] text-[var(--text-3)]">
                                                        {formatDateTimeId(c.created_at)}
                                                    </span>
                                                </div>
                                                <p className="mt-1.5 whitespace-pre-line border-l-2 border-[var(--border-strong)] pl-3 leading-relaxed text-[var(--text-2)]">
                                                    {c.comment}
                                                </p>
                                            </div>
                                        );
                                    })}
                                </div>
                                <div className="border-t border-[var(--border)] px-5 py-3">
                                    <Pagination
                                        page={commentPage}
                                        totalPages={commentTotalPages}
                                        totalItems={commentTotal}
                                        pageSize={commentPageSize}
                                        onPageChange={setCommentPage}
                                        onPageSizeChange={setCommentPageSize}
                                        pageSizeOptions={[6, 12, 24]}
                                        itemLabel="masukan"
                                    />
                                </div>
                            </>
                        )}
                    </section>
                </>
            )}
        </div>
    );
}
