import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Head, Link, useForm } from '@inertiajs/react';
import {
    ArrowUpRight,
    CheckCircle2,
    Download,
    Lock,
    Pencil,
    Search,
    Star,
    X,
} from 'lucide-react';
import AppShell from '@/layouts/AppShell';
import {
    EDOM_ASPECTS,
    EdomQuestionnaireFields,
    resolveScorePredicate,
    type EdomAspectKey,
} from '@/components/classroom/EdomTab';
import {
    PageHeader,
    Pagination,
    Select,
    StatusBadge,
    cn,
    formatDateTimeId,
    useClientPagination,
} from '@/components/ui';

interface StudentEvaluationRow {
    class_id: number;
    class_code: string;
    section_name: string;
    course_code: string;
    course_name: string;
    sks: number;
    program_name: string;
    period_name: string;
    dosen_name: string;
    is_completed: boolean;
    my_evaluation: {
        clarity_score: number;
        discipline_score: number;
        interaction_score: number;
        fairness_score: number;
        average_score: number;
        comment: string | null;
        updated_at: string | null;
    } | null;
}

interface ClassRecapRow {
    class_id: number;
    class_code: string;
    course_code: string;
    course_name: string;
    program_id: number | null;
    program_code: string;
    program_name: string;
    period_name: string;
    dosen_name: string;
    enrolled_count: number;
    respondents_count: number;
    response_rate: number;
    overall_avg: number;
    clarity_avg: number;
    discipline_avg: number;
    interaction_avg: number;
    fairness_avg: number;
    comments_count: number;
    quality_band: 'sangat_baik' | 'baik' | 'perlu_perhatian' | 'belum_ada';
}

interface CommentRow {
    id: number;
    class_id: number;
    class_code: string;
    course_name: string;
    dosen_name: string;
    average_score: number;
    clarity_score: number;
    discipline_score: number;
    interaction_score: number;
    fairness_score: number;
    comment: string;
    created_at: string;
}

interface Props {
    isStudentView: boolean;
    canViewSummary: boolean;
    canExport: boolean;
    studentClasses: StudentEvaluationRow[];
    studentStats: {
        total_classes: number;
        completed_count: number;
        pending_count: number;
        completion_percent: number;
        avg_given_score: number;
    } | null;
    overviewStats: {
        total_classes: number;
        evaluated_classes: number;
        attention_classes_count: number;
        total_responses: number;
        total_enrolled: number;
        response_rate: number;
        overall_avg: number;
        clarity_avg: number;
        discipline_avg: number;
        interaction_avg: number;
        fairness_avg: number;
        distribution: Record<number, number>;
    } | null;
    classRecaps: ClassRecapRow[];
    comments: CommentRow[];
    programs: Array<{ id: number; code: string; name: string; degree: string }>;
}

export default function EvaluationsIndex({
    isStudentView,
    canViewSummary,
    canExport,
    studentClasses = [],
    studentStats,
    overviewStats,
    classRecaps = [],
    comments = [],
    programs = [],
}: Props) {
    // Student view state
    const [studentSearch, setStudentSearch] = useState('');
    const deferredStudentSearch = useDeferredValue(studentSearch);
    const [studentStatusFilter, setStudentStatusFilter] = useState<'all' | 'pending' | 'completed'>('all');
    const [modalTarget, setModalTarget] = useState<StudentEvaluationRow | null>(null);

    const evalForm = useForm<{
        clarity_score: number | null;
        discipline_score: number | null;
        interaction_score: number | null;
        fairness_score: number | null;
        comment: string;
    }>({
        clarity_score: null,
        discipline_score: null,
        interaction_score: null,
        fairness_score: null,
        comment: '',
    });

    const openEvaluationModal = (row: StudentEvaluationRow) => {
        setModalTarget(row);
        evalForm.setData({
            clarity_score: row.my_evaluation?.clarity_score ?? null,
            discipline_score: row.my_evaluation?.discipline_score ?? null,
            interaction_score: row.my_evaluation?.interaction_score ?? null,
            fairness_score: row.my_evaluation?.fairness_score ?? null,
            comment: row.my_evaluation?.comment ?? '',
        });
        evalForm.clearErrors();
    };

    useEffect(() => {
        if (!modalTarget) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                setModalTarget(null);
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [modalTarget]);

    const modalScores = [
        evalForm.data.clarity_score,
        evalForm.data.discipline_score,
        evalForm.data.interaction_score,
        evalForm.data.fairness_score,
    ];
    const modalAnsweredCount = modalScores.filter((v): v is number => v !== null).length;
    const modalAllAnswered = modalAnsweredCount === EDOM_ASPECTS.length;
    const modalLiveAvg = modalAllAnswered
        ? Number((modalScores.reduce<number>((sum, v) => sum + (v ?? 0), 0) / EDOM_ASPECTS.length).toFixed(2))
        : null;

    const filteredStudentClasses = useMemo(() => {
        const q = deferredStudentSearch.trim().toLowerCase();
        return studentClasses.filter((row) => {
            if (studentStatusFilter === 'pending' && row.is_completed) return false;
            if (studentStatusFilter === 'completed' && !row.is_completed) return false;
            if (!q) return true;
            return (
                row.class_code.toLowerCase().includes(q) ||
                row.course_name.toLowerCase().includes(q) ||
                row.dosen_name.toLowerCase().includes(q) ||
                row.program_name.toLowerCase().includes(q)
            );
        });
    }, [studentClasses, deferredStudentSearch, studentStatusFilter]);

    // Management view state
    const [recapSearch, setRecapSearch] = useState('');
    const deferredRecapSearch = useDeferredValue(recapSearch);
    const [programFilter, setProgramFilter] = useState<string>('all');
    const [bandFilter, setBandFilter] = useState<'all' | 'sangat_baik' | 'baik' | 'perlu_perhatian' | 'belum_ada'>('all');
    const [commentSearch, setCommentSearch] = useState('');
    const deferredCommentSearch = useDeferredValue(commentSearch);
    const [commentScoreFilter, setCommentScoreFilter] = useState<'all' | 'high' | 'low'>('all');

    const filteredRecaps = useMemo(() => {
        const q = deferredRecapSearch.trim().toLowerCase();
        return classRecaps.filter((row) => {
            if (programFilter !== 'all' && String(row.program_id ?? '') !== programFilter) return false;
            if (bandFilter !== 'all' && row.quality_band !== bandFilter) return false;
            if (!q) return true;
            return (
                row.class_code.toLowerCase().includes(q) ||
                row.course_name.toLowerCase().includes(q) ||
                row.dosen_name.toLowerCase().includes(q) ||
                row.program_name.toLowerCase().includes(q)
            );
        });
    }, [classRecaps, deferredRecapSearch, programFilter, bandFilter]);

    const {
        page: recapPage,
        setPage: setRecapPage,
        pageSize: recapPageSize,
        setPageSize: setRecapPageSize,
        totalItems: recapTotalItems,
        totalPages: recapTotalPages,
        pagedItems: pagedRecaps,
    } = useClientPagination(filteredRecaps, 10);

    const filteredComments = useMemo(() => {
        const q = deferredCommentSearch.trim().toLowerCase();
        return comments.filter((c) => {
            if (commentScoreFilter === 'high' && c.average_score < 4) return false;
            if (commentScoreFilter === 'low' && c.average_score >= 4) return false;
            if (!q) return true;
            return (
                c.comment.toLowerCase().includes(q) ||
                c.class_code.toLowerCase().includes(q) ||
                c.course_name.toLowerCase().includes(q) ||
                c.dosen_name.toLowerCase().includes(q)
            );
        });
    }, [comments, deferredCommentSearch, commentScoreFilter]);

    const {
        page: commentPage,
        setPage: setCommentPage,
        pageSize: commentPageSize,
        setPageSize: setCommentPageSize,
        totalItems: commentTotalItems,
        totalPages: commentTotalPages,
        pagedItems: pagedComments,
    } = useClientPagination(filteredComments, 6);

    return (
        <AppShell>
            <Head title="Evaluasi Dosen (EDOM)" />

            <div className="w-full min-w-0 space-y-5 py-1 sm:py-2">
                <PageHeader
                    breadcrumbs={[
                        { label: 'Beranda', href: '/dashboard' },
                        { label: 'Evaluasi EDOM' },
                    ]}
                    title={isStudentView ? 'Evaluasi Dosen oleh Mahasiswa (EDOM)' : 'Rekapitulasi Mutu Pengajaran (EDOM)'}
                    description={
                        isStudentView
                            ? 'Berikan penilaian objektif dan anonim pada setiap mata kuliah untuk meningkatkan kualitas pembelajaran.'
                            : 'Pantau indeks kepuasan pengajaran lintas kelas, masukan anonim mahasiswa, serta unduh borang akreditasi.'
                    }
                    actions={
                        canExport ? (
                            <div className="flex flex-wrap items-center gap-2">
                                <a
                                    href="/evaluations/export?format=csv"
                                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                >
                                    <Download className="h-3.5 w-3.5" />
                                    CSV
                                </a>
                                <a
                                    href="/evaluations/export?format=xlsx"
                                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                                >
                                    <Download className="h-3.5 w-3.5" />
                                    Ekspor XLSX
                                </a>
                                {canViewSummary && (
                                    <a
                                        href="/evaluations/accreditation-export"
                                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                    >
                                        <Download className="h-3.5 w-3.5" />
                                        Borang Akreditasi
                                    </a>
                                )}
                            </div>
                        ) : null
                    }
                />

                {isStudentView && studentStats ? (
                    <>
                        {/* Unified Student Completion Ledger */}
                        <section className="card-surface overflow-hidden rounded-xl border">
                            <div className="grid divide-y divide-[var(--border)] sm:grid-cols-12 sm:divide-x sm:divide-y-0">
                                <div className="p-4 sm:col-span-7 sm:px-5">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <span className="text-xs font-semibold text-[var(--text)]">
                                            Kelengkapan Evaluasi Semester Aktif
                                        </span>
                                        <span className="font-mono text-xs font-bold text-[var(--accent-fg)] tabular-nums">
                                            {studentStats.completed_count} / {studentStats.total_classes} mata kuliah ({studentStats.completion_percent}%)
                                        </span>
                                    </div>
                                    <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[var(--surface-3)]">
                                        <div
                                            className={cn(
                                                'h-full rounded-full transition-all',
                                                studentStats.pending_count === 0 ? 'bg-[var(--success)]' : 'bg-[var(--accent)]',
                                            )}
                                            style={{ width: `${studentStats.completion_percent}%` }}
                                        />
                                    </div>
                                    <p className="mt-2 flex items-center gap-1.5 text-[11px] text-[var(--text-3)]">
                                        <Lock className="h-3 w-3 shrink-0" />
                                        Identitas NIM &amp; nama pengisi dihilangkan permanen dari rekap pengajar.
                                    </p>
                                </div>

                                <div className="grid grid-cols-2 divide-x divide-[var(--border)] sm:col-span-5">
                                    <div className="flex flex-col justify-center p-4">
                                        <span className="text-[11px] text-[var(--text-3)]">Menunggu Diisi</span>
                                        <span className="mt-1 font-mono text-xl font-bold text-[var(--text)] tabular-nums">
                                            {studentStats.pending_count}
                                        </span>
                                        <span className="text-[11px] text-[var(--text-2)]">
                                            {studentStats.pending_count === 0 ? 'Semua kelas selesai' : 'Kelas perlu dinilai'}
                                        </span>
                                    </div>
                                    <div className="flex flex-col justify-center p-4">
                                        <span className="text-[11px] text-[var(--text-3)]">Rata-rata Skor Anda</span>
                                        <span className="mt-1 font-mono text-xl font-bold text-[var(--text)] tabular-nums">
                                            {studentStats.avg_given_score > 0 ? `${studentStats.avg_given_score}/5` : '-'}
                                        </span>
                                        <span className="text-[11px] text-[var(--text-2)]">Skala 1.00-5.00</span>
                                    </div>
                                </div>
                            </div>
                        </section>

                        {/* Course Evaluation Checklist */}
                        <section className="card-surface overflow-hidden rounded-xl border">
                            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-3.5">
                                <div>
                                    <h2 className="text-sm font-semibold text-[var(--text)]">
                                        Daftar Mata Kuliah ({filteredStudentClasses.length}/{studentClasses.length})
                                    </h2>
                                    <p className="text-[11px] text-[var(--text-3)]">
                                        Pilih mata kuliah untuk mengisi atau memperbarui penilaian EDOM
                                    </p>
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                    <div className="relative">
                                        <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-[var(--text-3)]" />
                                        <input
                                            type="search"
                                            value={studentSearch}
                                            onChange={(e) => setStudentSearch(e.target.value)}
                                            onKeyDown={(e) => {
                                                if (e.key === 'Enter') e.preventDefault();
                                            }}
                                            placeholder="Cari kelas, MK, atau dosen..."
                                            className="h-8 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] pr-2.5 pl-8 text-xs sm:w-52"
                                        />
                                    </div>
                                    <div className="flex gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/70 p-0.5 text-[11px]">
                                        {(
                                            [
                                                ['all', 'Semua'],
                                                ['pending', 'Belum Diisi'],
                                                ['completed', 'Sudah Diisi'],
                                            ] as const
                                        ).map(([id, label]) => (
                                            <button
                                                key={id}
                                                type="button"
                                                onClick={() => setStudentStatusFilter(id)}
                                                className={cn(
                                                    'rounded px-2.5 py-1 font-medium transition-colors',
                                                    studentStatusFilter === id
                                                        ? 'bg-[var(--surface-solid)] text-[var(--accent-fg)] shadow-2xs'
                                                        : 'text-[var(--text-2)]',
                                                )}
                                            >
                                                {label}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            </div>

                            {filteredStudentClasses.length === 0 ? (
                                <div className="px-5 py-10 text-center text-xs text-[var(--text-3)]">
                                    Tidak ada mata kuliah yang sesuai dengan pencarian atau filter.
                                </div>
                            ) : (
                                <div className="divide-y divide-[var(--border)]">
                                    {filteredStudentClasses.map((cls) => (
                                        <div
                                            key={cls.class_id}
                                            className="flex flex-col gap-3 px-5 py-4 transition-colors hover:bg-[var(--surface-2)]/40 lg:flex-row lg:items-center lg:justify-between"
                                        >
                                            <div className="min-w-0 flex-1">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <span className="font-mono text-xs font-semibold text-[var(--accent-fg)]">
                                                        {cls.class_code}
                                                    </span>
                                                    <span className="font-mono text-[11px] text-[var(--text-3)]">
                                                        {cls.sks} SKS · {cls.program_name}
                                                    </span>
                                                    <StatusBadge
                                                        status={cls.is_completed ? 'disetujui' : 'pantau'}
                                                        labelOverride={
                                                            cls.is_completed
                                                                ? `Terisi ${cls.my_evaluation?.average_score}/5`
                                                                : 'Belum Diisi'
                                                        }
                                                    />
                                                </div>
                                                <div className="mt-1 text-sm font-semibold text-[var(--text)]">{cls.course_name}</div>
                                                <div className="mt-0.5 text-xs text-[var(--text-2)]">
                                                    Pengampu: {cls.dosen_name}
                                                </div>
                                                {cls.my_evaluation && (
                                                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px] text-[var(--text-3)]">
                                                        {EDOM_ASPECTS.map((asp) => (
                                                            <span key={asp.key}>
                                                                {asp.shortLabel}:{' '}
                                                                <strong className="text-[var(--text)]">
                                                                    {cls.my_evaluation?.[asp.key]}/5
                                                                </strong>
                                                            </span>
                                                        ))}
                                                    </div>
                                                )}
                                            </div>

                                            <div className="flex shrink-0 flex-wrap items-center gap-2">
                                                <button
                                                    type="button"
                                                    onClick={() => openEvaluationModal(cls)}
                                                    className={cn(
                                                        'inline-flex h-8 items-center gap-1.5 rounded-lg px-3.5 text-xs font-medium transition-colors',
                                                        cls.is_completed
                                                            ? 'border border-[var(--border-strong)] bg-[var(--bg)] text-[var(--text)] hover:border-[var(--accent)]'
                                                            : 'bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)]',
                                                    )}
                                                >
                                                    {cls.is_completed ? <Pencil className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                                                    {cls.is_completed ? 'Perbarui Nilai' : 'Isi Kuesioner'}
                                                </button>
                                                <Link
                                                    href={`/classes/${cls.class_id}?tab=edom`}
                                                    className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs text-[var(--text-2)] hover:text-[var(--accent-fg)]"
                                                >
                                                    Halaman Kelas
                                                    <ArrowUpRight className="h-3.5 w-3.5" />
                                                </Link>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </section>
                    </>
                ) : overviewStats ? (
                    <>
                        {/* Quality Summary Panel */}
                        <section className="card-surface overflow-hidden rounded-xl border">
                            {/* Summary KPI Strip */}
                            <div className="grid grid-cols-2 divide-x divide-y divide-[var(--border)] border-b border-[var(--border)] lg:grid-cols-4 lg:divide-y-0">
                                <div className="p-4 sm:px-5">
                                    <div className="text-[11px] font-medium text-[var(--text-3)]">Indeks EDOM Keseluruhan</div>
                                    <div className="mt-1 flex items-baseline gap-1.5">
                                        <span className="font-mono text-2xl font-bold text-[var(--text)] tabular-nums">
                                            {overviewStats.total_responses > 0 ? overviewStats.overall_avg.toFixed(2) : '-'}
                                        </span>
                                        <span className="font-mono text-xs text-[var(--text-3)]">/5.00</span>
                                    </div>
                                    <div className="mt-1 text-[11px] text-[var(--text-2)]">
                                        {overviewStats.total_responses > 0
                                            ? resolveScorePredicate(overviewStats.overall_avg).label
                                            : 'Belum ada responden'}
                                    </div>
                                </div>

                                <div className="p-4 sm:px-5">
                                    <div className="text-[11px] font-medium text-[var(--text-3)]">Tingkat Partisipasi</div>
                                    <div className="mt-1 font-mono text-2xl font-bold text-[var(--text)] tabular-nums">
                                        {overviewStats.response_rate}%
                                    </div>
                                    <div className="mt-1 font-mono text-[11px] text-[var(--text-2)] tabular-nums">
                                        {overviewStats.total_responses} dari {overviewStats.total_enrolled} entri
                                    </div>
                                </div>

                                <div className="p-4 sm:px-5">
                                    <div className="text-[11px] font-medium text-[var(--text-3)]">Kelas Terevaluasi</div>
                                    <div className="mt-1 font-mono text-2xl font-bold text-[var(--text)] tabular-nums">
                                        {overviewStats.evaluated_classes}/{overviewStats.total_classes}
                                    </div>
                                    <div className="mt-1 text-[11px] text-[var(--text-2)]">Kelas aktif periode ini</div>
                                </div>

                                <div className="p-4 sm:px-5">
                                    <div className="text-[11px] font-medium text-[var(--text-3)]">Perlu Pembinaan (&lt; 3.50)</div>
                                    <div
                                        className={cn(
                                            'mt-1 font-mono text-2xl font-bold tabular-nums',
                                            overviewStats.attention_classes_count > 0
                                                ? 'text-[var(--warning)]'
                                                : 'text-[var(--success)]',
                                        )}
                                    >
                                        {overviewStats.attention_classes_count}
                                    </div>
                                    <div className="mt-1 text-[11px] text-[var(--text-2)]">
                                        {overviewStats.attention_classes_count > 0 ? 'Tindak lanjut diperlukan' : 'Seluruh kelas memenuhi baku mutu'}
                                    </div>
                                </div>
                            </div>

                            {/* Integrated Breakdown: 4-Aspect & 1-5 Star Distribution */}
                            <div className="grid divide-y divide-[var(--border)] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
                                <div className="space-y-3 p-5 lg:col-span-7">
                                    <div className="flex items-center justify-between">
                                        <h2 className="text-xs font-semibold text-[var(--text)]">Profil 4 Aspek Pengajaran</h2>
                                        <span className="text-[11px] text-[var(--text-3)]">Rata-rata tertimbang</span>
                                    </div>
                                    <div className="grid gap-3 sm:grid-cols-2">
                                        {EDOM_ASPECTS.map((aspect) => {
                                            const avgKey = aspect.key.replace('_score', '_avg') as
                                                | 'clarity_avg'
                                                | 'discipline_avg'
                                                | 'interaction_avg'
                                                | 'fairness_avg';
                                            const val = overviewStats[avgKey];
                                            const pct = Math.min(100, Math.round((val / 5) * 100));
                                            return (
                                                <div key={aspect.key} className="space-y-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3">
                                                    <div className="flex items-center justify-between text-xs">
                                                        <span className="font-medium text-[var(--text)]">
                                                            {aspect.num}. {aspect.shortLabel}
                                                        </span>
                                                        <span className="font-mono font-bold text-[var(--text)] tabular-nums">
                                                            {overviewStats.total_responses > 0 ? val.toFixed(2) : '-'}
                                                        </span>
                                                    </div>
                                                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-3)]">
                                                        <div
                                                            className={cn(
                                                                'h-full rounded-full',
                                                                val >= 4.25
                                                                    ? 'bg-[var(--success)]'
                                                                    : val >= 3.5
                                                                      ? 'bg-[var(--accent)]'
                                                                      : 'bg-[var(--warning)]',
                                                            )}
                                                            style={{ width: `${overviewStats.total_responses > 0 ? pct : 0}%` }}
                                                        />
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>

                                <div className="space-y-2.5 p-5 lg:col-span-5">
                                    <div className="flex items-center justify-between">
                                        <h2 className="text-xs font-semibold text-[var(--text)]">Distribusi Penilaian</h2>
                                        <span className="text-[11px] text-[var(--text-3)]">Skor 5 hingga 1</span>
                                    </div>
                                    <div className="space-y-2 pt-0.5">
                                        {[5, 4, 3, 2, 1].map((star) => {
                                            const cnt = overviewStats.distribution?.[star] ?? 0;
                                            const pct =
                                                overviewStats.total_responses > 0
                                                    ? Math.round((cnt / overviewStats.total_responses) * 100)
                                                    : 0;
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
                            </div>
                        </section>

                        {/* Per-Class Summary Table */}
                        <section className="card-surface overflow-hidden rounded-xl border">
                            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-3.5">
                                <div>
                                    <h2 className="text-sm font-semibold text-[var(--text)]">
                                        Rekapitulasi Per Kelas ({filteredRecaps.length}/{classRecaps.length})
                                    </h2>
                                    <p className="text-[11px] text-[var(--text-3)]">
                                        Pemfilteran berjalan otomatis saat Anda mengetik
                                    </p>
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                    <div className="relative">
                                        <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-[var(--text-3)]" />
                                        <input
                                            type="search"
                                            value={recapSearch}
                                            onChange={(e) => {
                                                setRecapSearch(e.target.value);
                                                setRecapPage(1);
                                            }}
                                            onKeyDown={(e) => {
                                                if (e.key === 'Enter') e.preventDefault();
                                            }}
                                            placeholder="Cari kelas, MK, atau dosen..."
                                            className="h-8 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] pr-2.5 pl-8 text-xs sm:w-48"
                                        />
                                    </div>
                                    {programs.length > 1 && (
                                        <Select
                                            value={programFilter}
                                            onChange={(e) => {
                                                setProgramFilter(e.target.value);
                                                setRecapPage(1);
                                            }}
                                            className="h-8 min-w-[165px]"
                                        >
                                            <option value="all">Semua Program Studi</option>
                                            {programs.map((p) => (
                                                <option key={p.id} value={String(p.id)}>
                                                    {p.degree} {p.name}
                                                </option>
                                            ))}
                                        </Select>
                                    )}
                                    <Select
                                        value={bandFilter}
                                        onChange={(e) => {
                                            setBandFilter(e.target.value as any);
                                            setRecapPage(1);
                                        }}
                                        className="h-8 min-w-[155px]"
                                    >
                                        <option value="all">Semua Kategori Mutu</option>
                                        <option value="sangat_baik">Sangat Baik (≥ 4.25)</option>
                                        <option value="baik">Baik (3.50 - 4.24)</option>
                                        <option value="perlu_perhatian">Perlu Pembinaan (&lt; 3.50)</option>
                                        <option value="belum_ada">Belum Ada Responden</option>
                                    </Select>
                                </div>
                            </div>

                            {pagedRecaps.length === 0 ? (
                                <div className="px-5 py-10 text-center text-xs text-[var(--text-3)]">
                                    Tidak ada kelas yang cocok dengan filter atau pencarian.
                                </div>
                            ) : (
                                <>
                                    <div className="divide-y divide-[var(--border)] md:hidden">
                                        {pagedRecaps.map((row) => (
                                            <div key={row.class_id} className="px-5 py-3.5 text-xs">
                                                <div className="flex items-start justify-between gap-2">
                                                    <div>
                                                        <span className="font-mono font-semibold text-[var(--accent-fg)]">{row.class_code}</span>
                                                        <div className="mt-0.5 font-semibold text-[var(--text)]">{row.course_name}</div>
                                                        <div className="text-[11px] text-[var(--text-3)]">{row.dosen_name}</div>
                                                    </div>
                                                    <span className="font-mono text-sm font-bold text-[var(--text)] tabular-nums">
                                                        {row.respondents_count > 0 ? `${row.overall_avg}/5` : '-'}
                                                    </span>
                                                </div>
                                                <div className="mt-2 flex items-center justify-between text-[11px] text-[var(--text-2)]">
                                                    <span className="font-mono">
                                                        {row.respondents_count}/{row.enrolled_count} ({row.response_rate}%)
                                                    </span>
                                                    <Link href={`/classes/${row.class_id}?tab=edom`} className="font-medium text-[var(--accent-fg)]">
                                                        Detail →
                                                    </Link>
                                                </div>
                                            </div>
                                        ))}
                                    </div>

                                    <div className="hidden overflow-x-auto md:block">
                                        <table className="w-full text-left text-xs">
                                            <thead>
                                                <tr className="border-b border-[var(--border)] bg-[var(--surface-2)]/50 text-[11px] font-medium text-[var(--text-3)]">
                                                    <th className="py-2.5 pr-3 pl-5">Kelas &amp; Mata Kuliah</th>
                                                    <th className="py-2.5 pr-3">Pengampu</th>
                                                    <th className="py-2.5 pr-3 text-right">Partisipasi</th>
                                                    <th className="py-2.5 pr-3 text-right">Materi</th>
                                                    <th className="py-2.5 pr-3 text-right">Disiplin</th>
                                                    <th className="py-2.5 pr-3 text-right">Interaksi</th>
                                                    <th className="py-2.5 pr-3 text-right">Nilai</th>
                                                    <th className="py-2.5 pr-3 text-right">Indeks</th>
                                                    <th className="py-2.5 pr-5 text-right">Aksi</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-[var(--border)] font-mono tabular-nums">
                                                {pagedRecaps.map((row) => (
                                                    <tr key={row.class_id} className="transition-colors hover:bg-[var(--surface-2)]/40">
                                                        <td className="py-3 pr-3 pl-5 font-sans">
                                                            <div className="font-semibold text-[var(--text)]">{row.course_name}</div>
                                                            <div className="font-mono text-[11px] text-[var(--text-3)]">
                                                                {row.class_code} · {row.program_code}
                                                            </div>
                                                        </td>
                                                        <td className="py-3 pr-3 font-sans text-[var(--text-2)]">{row.dosen_name}</td>
                                                        <td className="py-3 pr-3 text-right text-[11px] text-[var(--text-2)]">
                                                            {row.respondents_count}/{row.enrolled_count} ({row.response_rate}%)
                                                        </td>
                                                        <td className="py-3 pr-3 text-right">{row.respondents_count > 0 ? row.clarity_avg : '-'}</td>
                                                        <td className="py-3 pr-3 text-right">{row.respondents_count > 0 ? row.discipline_avg : '-'}</td>
                                                        <td className="py-3 pr-3 text-right">{row.respondents_count > 0 ? row.interaction_avg : '-'}</td>
                                                        <td className="py-3 pr-3 text-right">{row.respondents_count > 0 ? row.fairness_avg : '-'}</td>
                                                        <td className="py-3 pr-3 text-right font-bold text-[var(--accent-fg)]">
                                                            {row.respondents_count > 0 ? row.overall_avg : '-'}
                                                        </td>
                                                        <td className="py-3 pr-5 text-right font-sans">
                                                            <Link
                                                                href={`/classes/${row.class_id}?tab=edom`}
                                                                className="inline-flex h-7 items-center gap-1 rounded border border-[var(--border)] px-2.5 text-[11px] font-medium text-[var(--text-2)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                                            >
                                                                Detail →
                                                            </Link>
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>

                                    <div className="border-t border-[var(--border)] px-5 py-3">
                                        <Pagination
                                            page={recapPage}
                                            totalPages={recapTotalPages}
                                            totalItems={recapTotalItems}
                                            pageSize={recapPageSize}
                                            onPageChange={setRecapPage}
                                            onPageSizeChange={setRecapPageSize}
                                            pageSizeOptions={[10, 20, 40]}
                                            itemLabel="kelas"
                                        />
                                    </div>
                                </>
                            )}
                        </section>

                        {canViewSummary && (
                            <section className="card-surface overflow-hidden rounded-xl border">
                                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-3.5">
                                    <div>
                                        <h2 className="text-sm font-semibold text-[var(--text)]">
                                            Masukan &amp; Saran Anonim ({filteredComments.length}/{comments.length})
                                        </h2>
                                        <p className="text-[11px] text-[var(--text-3)]">
                                            Seluruh identitas mahasiswa pengisi disamarkan secara sistem
                                        </p>
                                    </div>
                                    {comments.length > 0 && (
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
                                                    placeholder="Cari masukan, kelas, atau dosen..."
                                                    className="h-8 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] pr-2.5 pl-8 text-xs sm:w-52"
                                                />
                                            </div>
                                            <Select
                                                value={commentScoreFilter}
                                                onChange={(e) => {
                                                    setCommentScoreFilter(e.target.value as any);
                                                    setCommentPage(1);
                                                }}
                                                className="h-8"
                                            >
                                                <option value="all">Semua Skor</option>
                                                <option value="high">Skor ≥ 4.0</option>
                                                <option value="low">Skor &lt; 4.0</option>
                                            </Select>
                                        </div>
                                    )}
                                </div>

                                {pagedComments.length === 0 ? (
                                    <div className="px-5 py-8 text-center text-xs text-[var(--text-3)]">
                                        {comments.length === 0
                                            ? 'Belum ada komentar tertulis dari responden EDOM.'
                                            : 'Tidak ada masukan yang sesuai dengan pencarian.'}
                                    </div>
                                ) : (
                                    <>
                                        <div className="divide-y divide-[var(--border)]">
                                            {pagedComments.map((c) => {
                                                const pred = resolveScorePredicate(c.average_score);
                                                return (
                                                    <div key={c.id} className="px-5 py-4 text-xs">
                                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                                            <div className="flex flex-wrap items-center gap-2">
                                                                <span className="font-mono font-semibold text-[var(--accent-fg)]">
                                                                    {c.class_code}
                                                                </span>
                                                                <span className="font-medium text-[var(--text)]">{c.course_name}</span>
                                                                <span className="text-[var(--text-3)]">· {c.dosen_name}</span>
                                                            </div>
                                                            <div className="flex items-center gap-2">
                                                                <span className="font-mono font-semibold text-[var(--text)] tabular-nums">
                                                                    {c.average_score}/5
                                                                </span>
                                                                <StatusBadge status={pred.status} labelOverride={pred.label} />
                                                            </div>
                                                        </div>
                                                        <p className="mt-2 whitespace-pre-line border-l-2 border-[var(--border-strong)] pl-3 leading-relaxed text-[var(--text-2)]">
                                                            {c.comment}
                                                        </p>
                                                        <div className="mt-2 font-mono text-[10.5px] text-[var(--text-3)]">
                                                            {formatDateTimeId(c.created_at)}
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                        <div className="border-t border-[var(--border)] px-5 py-3">
                                            <Pagination
                                                page={commentPage}
                                                totalPages={commentTotalPages}
                                                totalItems={commentTotalItems}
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
                        )}
                    </>
                ) : null}
            </div>

            {/* Clean Solid Sheet Modal for Quick Student EDOM Entry */}
            {modalTarget && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-[2px] dark:bg-black/70">
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-label={`Kuesioner EDOM ${modalTarget.class_code}`}
                        className="popover-surface max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border p-5 sm:p-6"
                    >
                        <div className="flex items-start justify-between gap-3 border-b border-[var(--border)] pb-3.5">
                            <div>
                                <div className="flex items-center gap-2">
                                    <span className="font-mono text-xs font-semibold text-[var(--accent-fg)]">
                                        {modalTarget.class_code}
                                    </span>
                                    <span className="inline-flex items-center gap-1 rounded bg-[var(--surface-2)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-2)]">
                                        <Lock className="h-2.5 w-2.5" />
                                        Anonim
                                    </span>
                                </div>
                                <h3 className="mt-1 text-base font-bold text-[var(--text)]">{modalTarget.course_name}</h3>
                                <p className="text-xs text-[var(--text-3)]">Pengampu: {modalTarget.dosen_name}</p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setModalTarget(null)}
                                aria-label="Tutup kuesioner"
                                className="rounded-lg p-1.5 text-[var(--text-3)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
                            >
                                <X className="h-4 w-4" />
                            </button>
                        </div>

                        <form
                            onSubmit={(e) => {
                                e.preventDefault();
                                if (!modalAllAnswered) return;
                                evalForm.post(`/classes/${modalTarget.class_id}/evaluations`, {
                                    preserveScroll: true,
                                    onSuccess: () => setModalTarget(null),
                                });
                            }}
                            className="mt-4 space-y-4"
                        >
                            <EdomQuestionnaireFields
                                values={{
                                    clarity_score: evalForm.data.clarity_score,
                                    discipline_score: evalForm.data.discipline_score,
                                    interaction_score: evalForm.data.interaction_score,
                                    fairness_score: evalForm.data.fairness_score,
                                }}
                                comment={evalForm.data.comment}
                                onScoreChange={(key: EdomAspectKey, value: number) => evalForm.setData(key, value)}
                                onCommentChange={(value: string) => evalForm.setData('comment', value)}
                            />

                            {Object.values(evalForm.errors).length > 0 && (
                                <p className="rounded-lg border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]">
                                    {Object.values(evalForm.errors)[0]}
                                </p>
                            )}

                            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-3.5">
                                <div className="text-xs text-[var(--text-2)]">
                                    {modalLiveAvg !== null ? (
                                        <>
                                            Indeks Sementara:{' '}
                                            <span className="font-mono font-bold text-[var(--text)] tabular-nums">
                                                {modalLiveAvg.toFixed(2)} / 5.00
                                            </span>
                                        </>
                                    ) : (
                                        <span className="text-[var(--text-3)]">
                                            Pilih nilai pada seluruh aspek ({modalAnsweredCount}/{EDOM_ASPECTS.length})
                                        </span>
                                    )}
                                </div>
                                <div className="flex items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setModalTarget(null)}
                                        className="h-9 rounded-lg border border-[var(--border)] px-3.5 text-xs font-medium text-[var(--text-2)] hover:text-[var(--text)]"
                                    >
                                        Batal
                                    </button>
                                    <button
                                        type="submit"
                                        disabled={evalForm.processing || !modalAllAnswered}
                                        className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-50"
                                    >
                                        <CheckCircle2 className="h-3.5 w-3.5" />
                                        {evalForm.processing ? 'Menyimpan...' : 'Simpan Evaluasi EDOM'}
                                    </button>
                                </div>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </AppShell>
    );
}
