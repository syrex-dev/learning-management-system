import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Head, router, usePage } from '@inertiajs/react';
import { Award, BookOpen, CheckCircle2, Download, FileSpreadsheet, Lock, Printer, RotateCcw, Save, Search, SlidersHorizontal, Unlock, Upload } from 'lucide-react';
import AppShell from '@/layouts/AppShell';
import { ConfirmDialog, PageHeader, Pagination, SectionCard, Select, StatCard, StatusBadge, cn, useClientPagination } from '@/components/ui';
import type { SharedProps } from '@/types/lms';

interface PeriodTranscriptRow {
    period_code: string;
    period_name: string;
    is_active: boolean;
    total_sks: number;
    published_sks: number;
    ips: number;
    courses: Array<{
        id: number;
        course_code: string;
        course_name: string;
        sks: number;
        final_score: number | null;
        letter_grade: string;
        grade_point: number | null;
        is_published: boolean;
    }>;
}

interface Props {
    role: string;
    studentGrades: any[];
    ipsSummary: {
        ips: number;
        total_sks: number;
        published_count: number;
        total_courses: number;
    } | null;
    cumulativeSummary?: {
        ipk: number;
        total_sks: number;
        published_sks: number;
        passed_sks: number;
        total_courses: number;
    } | null;
    periodTranscripts?: PeriodTranscriptRow[];
    obeSummary?: {
        avg_presensi: number;
        avg_tugas: number;
        avg_kuis: number;
        avg_uts: number;
        avg_uas: number;
    } | null;
    cplAttainment?: Array<{
        code: string;
        description: string;
        program_code: string;
        avg_score: number;
        courses_count: number;
        courses: string[];
        status: string;
    }>;
    documentChecksum?: string | null;
    classStats?: {
        avg_score: number;
        max_score: number;
        min_score: number;
        passing_count: number;
        published_count: number;
        total_students: number;
    } | null;
    classes: any[];
    selectedClass: any;
    classGrades: any[];
    scales: any[];
    canUpdateGrades: boolean;
    canExportGrades: boolean;
}

export default function GradesIndex({
    role,
    studentGrades,
    ipsSummary,
    cumulativeSummary = null,
    periodTranscripts = [],
    obeSummary,
    cplAttainment = [],
    documentChecksum = null,
    classStats,
    classes,
    selectedClass,
    classGrades,
    scales,
    canUpdateGrades,
    canExportGrades,
}: Props) {
    const isStudentView = ipsSummary !== null;
    const [studentViewTab, setStudentViewTab] = useState<'semester' | 'ipk'>('semester');
    const { props: shared } = usePage<SharedProps>();
    const user = shared.auth.user;
    const activePeriod = shared.activePeriod;

    const [rows, setRows] = useState<Array<{ id: number; uts_score: number; uas_score: number }>>(() =>
        classGrades.map((g) => ({
            id: g.id,
            uts_score: Number(g.uts_score),
            uas_score: Number(g.uas_score),
        })),
    );

    useEffect(() => {
        setRows(
            classGrades.map((g) => ({
                id: g.id,
                uts_score: Number(g.uts_score),
                uas_score: Number(g.uas_score),
            })),
        );
    }, [classGrades]);

    const [gradeSearch, setGradeSearch] = useState('');
    const deferredGradeSearch = useDeferredValue(gradeSearch);

    const rowById = useMemo(() => new Map(rows.map((r) => [r.id, r])), [rows]);

    const updateRowScore = (gradeId: number, field: 'uts_score' | 'uas_score', value: number) => {
        setRows((prev) => prev.map((r) => (r.id === gradeId ? { ...r, [field]: value } : r)));
    };

    const filteredClassGrades = useMemo(() => {
        const q = deferredGradeSearch.trim().toLowerCase();
        if (!q) return classGrades;
        return classGrades.filter(
            (g) =>
                String(g.student?.name ?? '').toLowerCase().includes(q) ||
                String(g.student?.identifier ?? '').toLowerCase().includes(q),
        );
    }, [classGrades, deferredGradeSearch]);

    const {
        page: gradePage,
        setPage: setGradePage,
        pageSize: gradePageSize,
        setPageSize: setGradePageSize,
        totalItems: gradeTotalItems,
        totalPages: gradeTotalPages,
        pagedItems: pagedClassGrades,
    } = useClientPagination(filteredClassGrades, 15);

    const isClassLocked = classGrades.some((g) => Boolean(g.is_locked));
    const [savingGrades, setSavingGrades] = useState(false);
    const [csvImportOpen, setCsvImportOpen] = useState(false);
    const [csvFile, setCsvFile] = useState<File | null>(null);
    const [importingCsv, setImportingCsv] = useState(false);
    const [confirmLockOpen, setConfirmLockOpen] = useState(false);
    const [pendingClassId, setPendingClassId] = useState<string | null>(null);

    const hasUnsavedChanges = useMemo(
        () =>
            !isStudentView &&
            !isClassLocked &&
            classGrades.some((g) => {
                const r = rowById.get(g.id);
                if (!r) return false;
                return Number(r.uts_score) !== Number(g.uts_score) || Number(r.uas_score) !== Number(g.uas_score);
            }),
        [isStudentView, isClassLocked, classGrades, rowById],
    );

    const computeLivePreview = (g: any, rowState: { uts_score: number; uas_score: number }) => {
        const dirty =
            Number(rowState.uts_score) !== Number(g.uts_score) || Number(rowState.uas_score) !== Number(g.uas_score);
        if (!dirty) {
            return { finalScore: Number(g.final_score), letter: String(g.letter_grade), dirty: false };
        }
        const weights = selectedClass?.rps?.weights ?? { presensi: 10, tugas: 25, kuis: 15, uts: 25, uas: 25 };
        const uts = Math.max(0, Math.min(100, Number(rowState.uts_score) || 0));
        const uas = Math.max(0, Math.min(100, Number(rowState.uas_score) || 0));
        const finalScore =
            Math.round(
                ((Number(g.presensi_score ?? 0) * Number(weights.presensi ?? 10) +
                    Number(g.tugas_score ?? 0) * Number(weights.tugas ?? 25) +
                    Number(g.kuis_score ?? 0) * Number(weights.kuis ?? 15) +
                    uts * Number(weights.uts ?? 25) +
                    uas * Number(weights.uas ?? 25)) /
                    100) *
                    100,
            ) / 100;
        const scaleMatch =
            sortedScales.find((sc) => finalScore >= Number(sc.min_score)) ?? sortedScales[sortedScales.length - 1];
        return {
            finalScore,
            letter: String(scaleMatch?.letter ?? g.letter_grade),
            dirty: true,
        };
    };

    const handleSave = (publish: boolean) => {
        if (!selectedClass || savingGrades || isClassLocked) return;
        router.post(
            `/classes/${selectedClass.id}/grades`,
            { rows, publish },
            {
                onStart: () => setSavingGrades(true),
                onFinish: () => setSavingGrades(false),
            },
        );
    };

    const handleToggleLock = () => {
        if (!selectedClass) return;
        setConfirmLockOpen(true);
    };

    const confirmToggleLock = () => {
        if (!selectedClass) return;
        router.post(
            `/classes/${selectedClass.id}/grades/toggle-lock`,
            {},
            {
                preserveScroll: true,
                onFinish: () => setConfirmLockOpen(false),
            },
        );
    };

    // What-If Score Simulation for Students
    const [simMode, setSimMode] = useState(false);
    const [simScores, setSimScores] = useState<
        Record<number, { tugas: number; kuis: number; uts: number; uas: number }>
    >({});

    const updateSim = (gradeId: number, field: 'tugas' | 'kuis' | 'uts' | 'uas', val: number, g: any) => {
        const clamped = Math.max(0, Math.min(100, Number.isNaN(val) ? 0 : val));
        const cur = simScores[gradeId] ?? {
            tugas: Number(g.tugas_score ?? 0),
            kuis: Number(g.kuis_score ?? 0),
            uts: Number(g.uts_score ?? 0),
            uas: Number(g.uas_score ?? 0),
        };
        setSimScores((prev) => ({
            ...prev,
            [gradeId]: { ...cur, [field]: clamped },
        }));
    };

    const sortedScales = useMemo(
        () => [...scales].sort((a, b) => Number(b.min_score) - Number(a.min_score)),
        [scales],
    );

    const simulatedData = useMemo(() => {
        if (!simMode || !isStudentView) return null;

        let totalSks = 0;
        let weightedGp = 0;

        const mapped = studentGrades.map((g) => {
            const ov = simScores[g.id] ?? {
                tugas: Number(g.tugas_score ?? 0),
                kuis: Number(g.kuis_score ?? 0),
                uts: Number(g.uts_score ?? 0),
                uas: Number(g.uas_score ?? 0),
            };
            const weights = g.course_class?.rps?.weights ?? {
                presensi: 10,
                tugas: 25,
                kuis: 15,
                uts: 25,
                uas: 25,
            };
            const presensi = Number(g.presensi_score);
            const finalScore =
                Math.round(
                    ((presensi * Number(weights.presensi ?? 10) +
                        ov.tugas * Number(weights.tugas ?? 25) +
                        ov.kuis * Number(weights.kuis ?? 15) +
                        ov.uts * Number(weights.uts ?? 25) +
                        ov.uas * Number(weights.uas ?? 25)) /
                        100) *
                        100,
                ) / 100;

            const scaleMatch =
                sortedScales.find((sc) => finalScore >= Number(sc.min_score)) ??
                sortedScales[sortedScales.length - 1];
            const letter = scaleMatch?.letter ?? g.letter_grade;
            const gp = Number(scaleMatch?.grade_point ?? 0);
            const sks = Number(g.course_class?.course?.sks ?? 0);
            totalSks += sks;
            weightedGp += gp * sks;

            return {
                id: g.id,
                ...ov,
                final_score: finalScore,
                letter_grade: letter,
            };
        });

        const byId = Object.fromEntries(mapped.map((m) => [m.id, m]));
        const ips = totalSks > 0 ? Math.round((weightedGp / totalSks) * 100) / 100 : 0;

        return { byId, ips };
    }, [simMode, isStudentView, studentGrades, simScores, sortedScales]);

    return (
        <AppShell>
            <Head title="Buku Nilai & IPS" />

            <div className="w-full min-w-0 space-y-4 py-1 sm:space-y-6 sm:py-2">
                {/* Print-only Institutional Header for Transkrip Sementara */}
                {isStudentView && user && (
                    <div className="hidden border-b-2 border-slate-900 pb-4 print:block">
                        <div className="text-xs font-semibold tracking-wider text-slate-600 uppercase">
                            Politeknik Mardira Indonesia · Transkrip Nilai Sementara
                        </div>
                        <h2 className="mt-1 text-lg font-bold text-slate-900">{user.name}</h2>
                        <div className="mt-1 flex flex-wrap gap-x-6 gap-y-1 text-xs text-slate-700">
                            <span>NIM: {user.identifier}</span>
                            {user.prodi && <span>Program Studi: {user.prodi}</span>}
                            {activePeriod && <span>Semester: {activePeriod.name}</span>}
                            {ipsSummary && <span>IPS Estimasi: {ipsSummary.ips.toFixed(2)} ({ipsSummary.total_sks} SKS)</span>}
                            {documentChecksum && (
                                <a
                                    href={`/grades/transcript/verify/${user.id}/${documentChecksum}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="font-mono font-semibold text-slate-900 underline"
                                >
                                    Kode Verifikasi: PMD-{documentChecksum}
                                </a>
                            )}
                        </div>
                    </div>
                )}

                <PageHeader
                    breadcrumbs={[
                        { label: 'Beranda', href: '/dashboard' },
                        { label: 'Buku Nilai & IPS' },
                    ]}
                    title="Buku Nilai Terintegrasi Bobot RPS"
                    description={
                        isStudentView
                            ? 'Pantau komponen nilai tiap mata kuliah, simulasi What-If IPS, capaian CPL, serta cetak transkrip sementara.'
                            : 'Kelola nilai UTS/UAS dengan kalkulasi otomatis bobot RPS, publikasikan ke mahasiswa, atau kunci nilai final.'
                    }
                    actions={
                        isStudentView ? (
                            <div className="no-print flex flex-wrap items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => setSimMode(!simMode)}
                                    className={cn(
                                        'inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-medium transition-colors',
                                        simMode
                                            ? 'bg-[var(--accent)] text-white'
                                            : 'border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[var(--accent)]',
                                    )}
                                >
                                    <SlidersHorizontal className="h-3.5 w-3.5" />
                                    {simMode ? 'Tutup Simulasi Nilai' : 'Simulasi Nilai'}
                                </button>
                                {simMode && (
                                    <button
                                        type="button"
                                        onClick={() => setSimScores({})}
                                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text-2)] hover:border-[var(--accent)]"
                                    >
                                        <RotateCcw className="h-3.5 w-3.5" />
                                        Reset
                                    </button>
                                )}
                                {documentChecksum && user && (
                                    <a
                                        href={`/grades/transcript/verify/${user.id}/${documentChecksum}`}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 font-mono text-xs font-medium text-[var(--accent-fg)] hover:border-[var(--accent)]"
                                    >
                                        PMD-{documentChecksum}
                                    </a>
                                )}
                                <button
                                    type="button"
                                    onClick={() => window.print()}
                                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)]"
                                >
                                    <Printer className="h-3.5 w-3.5" />
                                    Cetak Transkrip
                                </button>
                            </div>
                        ) : canExportGrades && selectedClass ? (
                            <div className="no-print flex flex-wrap items-center gap-2">
                                <a
                                    href={`/classes/${selectedClass.id}/grades/export?format=xlsx`}
                                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)]"
                                >
                                    <FileSpreadsheet className="h-4 w-4 text-[var(--success)]" />
                                    Unduh XLSX
                                </a>
                                <a
                                    href={`/classes/${selectedClass.id}/grades/export?format=csv`}
                                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)]"
                                >
                                    <FileSpreadsheet className="h-4 w-4 text-[var(--info)]" />
                                    Unduh CSV
                                </a>
                            </div>
                        ) : null
                    }
                />

                {isStudentView && ipsSummary && (
                    <div className="space-y-3">
                        <div className="no-print flex flex-wrap gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)]/70 p-1 sm:inline-flex">
                            <button
                                type="button"
                                onClick={() => setStudentViewTab('semester')}
                                className={cn(
                                    'rounded-lg px-3 py-1.5 text-xs font-medium transition-colors',
                                    studentViewTab === 'semester'
                                        ? 'bg-[var(--surface)] text-[var(--accent-fg)] shadow-2xs'
                                        : 'text-[var(--text-2)] hover:text-[var(--text)]',
                                )}
                            >
                                Nilai Semester Aktif (IPS)
                            </button>
                            <button
                                type="button"
                                onClick={() => setStudentViewTab('ipk')}
                                className={cn(
                                    'rounded-lg px-3 py-1.5 text-xs font-medium transition-colors',
                                    studentViewTab === 'ipk'
                                        ? 'bg-[var(--surface)] text-[var(--accent-fg)] shadow-2xs'
                                        : 'text-[var(--text-2)] hover:text-[var(--text)]',
                                )}
                            >
                                Transkrip Kumulatif (IPK)
                            </button>
                        </div>

                        <section className="card-surface overflow-hidden rounded-xl border">
                            <div className="grid grid-cols-2 divide-x divide-y divide-[var(--border)] lg:grid-cols-4 lg:divide-y-0">
                                <div className="p-4 sm:px-5">
                                    <div className="text-[11px] font-medium text-[var(--text-3)]">
                                        {simMode ? 'Proyeksi IPS (Simulasi)' : 'Indeks Prestasi Semester (IPS)'}
                                    </div>
                                    <div
                                        className={cn(
                                            'mt-1 font-mono text-2xl font-bold tabular-nums',
                                            simMode ? 'text-[var(--warning)]' : 'text-[var(--success)]',
                                        )}
                                    >
                                        {(simulatedData ? simulatedData.ips : ipsSummary.ips).toFixed(2)}
                                    </div>
                                    <div className="mt-0.5 text-[11px] text-[var(--text-2)]">
                                        {simMode ? `Nilai asli: ${ipsSummary.ips.toFixed(2)}` : 'Skala 4.00 berbobot SKS'}
                                    </div>
                                </div>
                                <div className="p-4 sm:px-5">
                                    <div className="text-[11px] font-medium text-[var(--text-3)]">IPK Kumulatif</div>
                                    <div className="mt-1 font-mono text-2xl font-bold text-[var(--accent-fg)] tabular-nums">
                                        {(cumulativeSummary?.ipk ?? ipsSummary.ips).toFixed(2)}
                                    </div>
                                    <div className="mt-0.5 text-[11px] text-[var(--text-2)]">
                                        {cumulativeSummary?.passed_sks ?? 0}/{cumulativeSummary?.total_sks ?? ipsSummary.total_sks} SKS lulus
                                    </div>
                                </div>
                                <div className="p-4 sm:px-5">
                                    <div className="text-[11px] font-medium text-[var(--text-3)]">Total SKS Tempuh</div>
                                    <div className="mt-1 font-mono text-2xl font-bold text-[var(--text)] tabular-nums">
                                        {ipsSummary.total_sks} <span className="text-sm font-normal text-[var(--text-3)]">SKS</span>
                                    </div>
                                    <div className="mt-0.5 text-[11px] text-[var(--text-2)]">
                                        Dari {ipsSummary.total_courses} mata kuliah
                                    </div>
                                </div>
                                <div className="p-4 sm:px-5">
                                    <div className="text-[11px] font-medium text-[var(--text-3)]">Status Publikasi Nilai</div>
                                    <div className="mt-1 font-mono text-2xl font-bold text-[var(--text)] tabular-nums">
                                        {ipsSummary.published_count}/{ipsSummary.total_courses}
                                    </div>
                                    <div className="mt-0.5 text-[11px] text-[var(--text-2)]">Mata kuliah terbit</div>
                                </div>
                            </div>
                        </section>
                    </div>
                )}

                {isStudentView && studentViewTab === 'semester' && obeSummary && (
                    <SectionCard title="Profil Ketercapaian Komponen Belajar (OBE)" subtitle="Rata-rata capaian per komponen evaluasi di seluruh mata kuliah aktif">
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5 sm:gap-3">
                            {[
                                { label: 'Kehadiran', val: obeSummary.avg_presensi },
                                { label: 'Tugas', val: obeSummary.avg_tugas },
                                { label: 'Kuis', val: obeSummary.avg_kuis },
                                { label: 'UTS', val: obeSummary.avg_uts },
                                { label: 'UAS', val: obeSummary.avg_uas },
                            ].map((item) => (
                                <div key={item.label} className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 last:col-span-2 sm:last:col-span-1">
                                    <div className="flex items-center justify-between text-xs">
                                        <span className="text-[var(--text-2)]">{item.label}</span>
                                        <span className="font-mono font-bold text-[var(--text)] tabular-nums">{item.val}</span>
                                    </div>
                                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-3)]">
                                        <div
                                            className={cn(
                                                'h-full rounded-full transition-all',
                                                item.val >= 75 ? 'bg-[var(--success)]' : item.val >= 55 ? 'bg-[var(--accent)]' : 'bg-[var(--warning)]',
                                            )}
                                            style={{ width: `${Math.min(100, Math.max(0, item.val))}%` }}
                                        />
                                    </div>
                                </div>
                            ))}
                        </div>
                    </SectionCard>
                )}

                {isStudentView && cplAttainment.length > 0 && (
                    <SectionCard
                        title="Ketercapaian Capaian Pembelajaran Lulusan (CPL)"
                        subtitle="Agregasi nilai terbit terhadap butir CPL program studi pada RPS kelas terdaftar"
                    >
                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                            {cplAttainment.map((cpl) => (
                                <div key={cpl.code} className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 text-xs">
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="font-mono font-bold text-[var(--accent-fg)]">{cpl.code}</span>
                                        <StatusBadge
                                            status={cpl.avg_score >= 70 ? 'disetujui' : cpl.avg_score >= 55 ? 'pantau' : 'ditolak'}
                                            labelOverride={`Skor ${cpl.avg_score}`}
                                        />
                                    </div>
                                    <p className="mt-1 line-clamp-2 text-[11px] text-[var(--text-2)]">{cpl.description}</p>
                                    <div className="mt-2 font-mono text-[10.5px] text-[var(--text-3)]">
                                        {cpl.courses.join(', ')} ({cpl.courses_count} MK)
                                    </div>
                                </div>
                            ))}
                        </div>
                    </SectionCard>
                )}

                {isStudentView && studentViewTab === 'ipk' ? (
                    <div className="space-y-4">
                        {periodTranscripts.length === 0 ? (
                            <SectionCard title="Transkrip Kumulatif (IPK)">
                                <p className="text-xs text-[var(--text-3)]">Belum ada riwayat nilai lintas periode.</p>
                            </SectionCard>
                        ) : (
                            periodTranscripts.map((pt) => (
                                <SectionCard
                                    key={pt.period_code}
                                    title={`${pt.period_name} (${pt.period_code})`}
                                    subtitle={`${pt.total_sks} SKS tempuh · IPS: ${pt.ips.toFixed(2)}`}
                                    action={
                                        <StatusBadge
                                            status={pt.is_active ? 'aktif' : 'disetujui'}
                                            labelOverride={pt.is_active ? 'Periode Aktif' : 'Arsip Semester'}
                                        />
                                    }
                                >
                                    <div className="overflow-x-auto">
                                        <table className="w-full text-left text-xs">
                                            <thead>
                                                <tr className="border-b border-[var(--border)] text-[11px] text-[var(--text-3)]">
                                                    <th className="py-2 pr-3">Kode</th>
                                                    <th className="py-2 pr-3">Mata Kuliah</th>
                                                    <th className="py-2 pr-3">SKS</th>
                                                    <th className="py-2 pr-3">Skor</th>
                                                    <th className="py-2 pr-3">Huruf</th>
                                                    <th className="py-2 text-right">Bobot Mutu</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-[var(--border)] font-mono tabular-nums">
                                                {pt.courses.map((c) => (
                                                    <tr key={c.id}>
                                                        <td className="py-2.5 pr-3 text-[var(--accent-fg)]">{c.course_code}</td>
                                                        <td className="py-2.5 pr-3 font-sans font-medium text-[var(--text)]">{c.course_name}</td>
                                                        <td className="py-2.5 pr-3">{c.sks}</td>
                                                        <td className="py-2.5 pr-3">{c.final_score ?? '-'}</td>
                                                        <td className="py-2.5 pr-3 font-bold text-[var(--accent-fg)]">{c.letter_grade}</td>
                                                        <td className="py-2.5 text-right">{c.grade_point !== null ? c.grade_point.toFixed(2) : '-'}</td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </SectionCard>
                            ))
                        )}
                    </div>
                ) : isStudentView ? (
                    <SectionCard
                        title="Transkrip Komponen Mata Kuliah Aktif"
                        subtitle={
                            simMode
                                ? 'Mode Simulasi What-If aktif: ubah skor Tugas, Kuis, UTS, atau UAS untuk melihat proyeksi IPS tanpa mengubah database.'
                                : undefined
                        }
                    >
                        {/* Mobile Stacked Cards (No Horizontal Scroll Needed) */}
                        <div className="space-y-3 md:hidden print:hidden">
                            {studentGrades.length === 0 ? (
                                <p className="text-xs text-[var(--text-3)]">Belum ada data nilai untuk semester ini.</p>
                            ) : (
                                studentGrades.map((g) => {
                                    const simRow = simulatedData?.byId[g.id];
                                    const dispFinal = simRow ? simRow.final_score : (g.final_score ?? '-');
                                    const dispLetter = simRow ? simRow.letter_grade : (g.letter_grade ?? '-');
                                    return (
                                        <div key={g.id} className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5">
                                            <div className="flex items-start justify-between gap-3">
                                                <div className="min-w-0">
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        <span className="font-mono text-[11px] font-semibold text-[var(--accent-fg)]">
                                                            {g.course_class.code}
                                                        </span>
                                                        <span className="font-mono text-[11px] text-[var(--text-3)]">
                                                            · {g.course_class.course.sks} SKS
                                                        </span>
                                                        <StatusBadge
                                                            status={simMode ? 'diajukan' : g.is_published ? 'disetujui' : 'draf'}
                                                            labelOverride={simMode ? 'Simulasi' : g.is_published ? 'Terbit' : 'Sementara'}
                                                        />
                                                    </div>
                                                    <div className="mt-1 text-sm font-semibold text-[var(--text)]">
                                                        {g.course_class.course.name}
                                                    </div>
                                                    <div className="text-[11px] text-[var(--text-3)]">{g.course_class.dosen.name}</div>
                                                </div>
                                                <div className="shrink-0 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-center">
                                                    <div className="font-mono text-base font-bold text-[var(--accent-fg)] tabular-nums">
                                                        {dispLetter}
                                                    </div>
                                                    <div className="font-mono text-[11px] font-semibold text-[var(--text)] tabular-nums">
                                                        {dispFinal}
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="mt-3 grid grid-cols-5 gap-1.5 border-t border-[var(--border)] pt-2.5 text-center font-mono text-[11px] tabular-nums">
                                                <div className="rounded bg-[var(--surface)] px-1 py-1">
                                                    <div className="text-[9.5px] text-[var(--text-3)]">Hadir</div>
                                                    <div className="font-semibold text-[var(--text)]">{g.presensi_score}</div>
                                                </div>
                                                {(['tugas', 'kuis', 'uts', 'uas'] as const).map((field) => {
                                                    const rawVal = g[`${field}_score`];
                                                    const val = simRow ? simRow[field] : (rawVal ?? '-');
                                                    return (
                                                        <div key={field} className="rounded bg-[var(--surface)] px-1 py-1">
                                                            <div className="text-[9.5px] uppercase text-[var(--text-3)]">{field}</div>
                                                            {simMode ? (
                                                                <input
                                                                    type="number"
                                                                    min={0}
                                                                    max={100}
                                                                    value={simRow ? simRow[field] : Number(rawVal ?? 0)}
                                                                    onChange={(e) => updateSim(g.id, field, Number(e.target.value), g)}
                                                                    className="mt-0.5 h-6 w-full rounded border border-[var(--accent)]/40 bg-[var(--bg)] text-center font-mono text-[11px] font-semibold"
                                                                />
                                                            ) : (
                                                                <div className="font-semibold text-[var(--text)]">{val}</div>
                                                            )}
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    );
                                })
                            )}
                        </div>

                        {/* Desktop & Print Table */}
                        <div className="hidden overflow-x-auto md:block print:block">
                            <table className="w-full text-left text-xs">
                                <thead>
                                    <tr className="border-b border-[var(--border)] text-[11px] text-[var(--text-3)]">
                                        <th className="py-2.5 pr-3">Mata Kuliah</th>
                                        <th className="py-2.5 pr-3">SKS</th>
                                        <th className="py-2.5 pr-3">Presensi</th>
                                        <th className="py-2.5 pr-3">Tugas</th>
                                        <th className="py-2.5 pr-3">Kuis</th>
                                        <th className="py-2.5 pr-3">UTS</th>
                                        <th className="py-2.5 pr-3">UAS</th>
                                        <th className="py-2.5 pr-3">Akhir</th>
                                        <th className="py-2.5 pr-3">Huruf</th>
                                        <th className="py-2.5 text-right">Status</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-[var(--border)] font-mono tabular-nums">
                                    {studentGrades.map((g) => {
                                        const simRow = simulatedData?.byId[g.id];
                                        const dispFinal = simRow ? simRow.final_score : (g.final_score ?? '-');
                                        const dispLetter = simRow ? simRow.letter_grade : (g.letter_grade ?? '-');
                                        return (
                                            <tr key={g.id}>
                                                <td className="py-3 pr-3 font-sans">
                                                    <div className="font-semibold text-[var(--text)]">{g.course_class.course.name}</div>
                                                    <div className="font-mono text-[11px] text-[var(--text-3)]">
                                                        {g.course_class.code} · {g.course_class.dosen.name}
                                                    </div>
                                                </td>
                                                <td className="py-3 pr-3">{g.course_class.course.sks}</td>
                                                <td className="py-3 pr-3">
                                                    <span>{g.presensi_score}%</span>
                                                    {g.eligible_uas === false && (
                                                        <span className="ml-1.5 rounded bg-[var(--warning-soft)] px-1.5 py-0.5 font-sans text-[10px] font-semibold text-[var(--warning)]">
                                                            &lt;{g.min_attendance_percent ?? 75}% UAS
                                                        </span>
                                                    )}
                                                </td>
                                                {(['tugas', 'kuis', 'uts', 'uas'] as const).map((field) => {
                                                    const rawVal = g[`${field}_score`];
                                                    const val = simRow ? simRow[field] : (rawVal ?? '-');
                                                    return (
                                                        <td key={field} className="py-3 pr-3">
                                                            {simMode ? (
                                                                <input
                                                                    type="number"
                                                                    min={0}
                                                                    max={100}
                                                                    value={simRow ? simRow[field] : Number(rawVal ?? 0)}
                                                                    onChange={(e) => updateSim(g.id, field, Number(e.target.value), g)}
                                                                    className="h-7 w-14 rounded border border-[var(--accent)]/50 bg-[var(--bg)] px-1.5 font-mono text-xs font-semibold tabular-nums"
                                                                />
                                                            ) : (
                                                                val
                                                            )}
                                                        </td>
                                                    );
                                                })}
                                                <td className="py-3 pr-3 font-bold text-[var(--text)]">{dispFinal}</td>
                                                <td className="py-3 pr-3 font-bold text-[var(--accent-fg)]">{dispLetter}</td>
                                                <td className="py-3 text-right font-sans">
                                                    <StatusBadge
                                                        status={simMode ? 'diajukan' : g.is_published ? 'disetujui' : 'draf'}
                                                        labelOverride={simMode ? 'Simulasi' : g.is_published ? 'Terbit' : 'Sementara'}
                                                    />
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </SectionCard>
                ) : (
                    <div className="space-y-6">
                        {classStats && (
                            <section className="card-surface overflow-hidden rounded-xl border">
                                <div className="grid grid-cols-2 divide-x divide-y divide-[var(--border)] lg:grid-cols-4 lg:divide-y-0">
                                    <div className="p-4 sm:px-5">
                                        <div className="text-[11px] font-medium text-[var(--text-3)]">Rata-rata Kelas</div>
                                        <div className="mt-1 font-mono text-2xl font-bold text-[var(--text)] tabular-nums">
                                            {classStats.avg_score}
                                        </div>
                                        <div className="mt-0.5 text-[11px] text-[var(--text-2)]">
                                            Rentang {classStats.min_score} - {classStats.max_score}
                                        </div>
                                    </div>
                                    <div className="p-4 sm:px-5">
                                        <div className="text-[11px] font-medium text-[var(--text-3)]">Nilai Tertinggi</div>
                                        <div className="mt-1 font-mono text-2xl font-bold text-[var(--success)] tabular-nums">
                                            {classStats.max_score}
                                        </div>
                                        <div className="mt-0.5 text-[11px] text-[var(--text-2)]">Skor akhir kelas</div>
                                    </div>
                                    <div className="p-4 sm:px-5">
                                        <div className="text-[11px] font-medium text-[var(--text-3)]">Mahasiswa Lulus (&gt;= 55)</div>
                                        <div className="mt-1 font-mono text-2xl font-bold text-[var(--text)] tabular-nums">
                                            {classStats.passing_count}/{classStats.total_students}
                                        </div>
                                        <div className="mt-0.5 text-[11px] text-[var(--text-2)]">Memenuhi standar lulus</div>
                                    </div>
                                    <div className="p-4 sm:px-5">
                                        <div className="text-[11px] font-medium text-[var(--text-3)]">Status Terbit</div>
                                        <div className="mt-1 font-mono text-2xl font-bold text-[var(--accent-fg)] tabular-nums">
                                            {classStats.published_count}/{classStats.total_students}
                                        </div>
                                        <div className="mt-0.5 text-[11px] text-[var(--text-2)]">Mahasiswa sudah melihat nilai</div>
                                    </div>
                                </div>
                            </section>
                        )}

                        <SectionCard
                            title={selectedClass ? `Buku Nilai ${selectedClass.code} - ${selectedClass.course.name}` : 'Pilih Kelas'}
                            subtitle={
                                selectedClass?.rps?.weights
                                    ? `Bobot RPS: Presensi ${selectedClass.rps.weights.presensi}% · Tugas ${selectedClass.rps.weights.tugas}% · Kuis ${selectedClass.rps.weights.kuis}% · UTS ${selectedClass.rps.weights.uts}% · UAS ${selectedClass.rps.weights.uas}%`
                                    : undefined
                            }
                            action={
                                <div className="flex flex-wrap items-center gap-2">
                                    <div className="relative w-full sm:w-52">
                                        <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-[var(--text-3)]" />
                                        <input
                                            type="search"
                                            value={gradeSearch}
                                            onChange={(e) => {
                                                setGradeSearch(e.target.value);
                                                setGradePage(1);
                                            }}
                                            onKeyDown={(e) => {
                                                if (e.key === 'Enter') e.preventDefault();
                                            }}
                                            placeholder="Cari NIM atau nama..."
                                            className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] pr-2.5 pl-8 text-xs"
                                        />
                                    </div>
                                    <Select
                                        value={selectedClass?.id ?? ''}
                                        onChange={(e) => {
                                            const nextId = e.target.value;
                                            if (hasUnsavedChanges) {
                                                setPendingClassId(nextId);
                                                return;
                                            }
                                            setGradePage(1);
                                            router.get('/grades', { class_id: nextId });
                                        }}
                                        className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs sm:w-auto sm:max-w-xs"
                                    >
                                        {classes.map((c) => (
                                            <option key={c.id} value={c.id}>
                                                {c.code} - {c.course.name}
                                            </option>
                                        ))}
                                    </Select>
                                </div>
                            }
                        >
                            {isClassLocked && (
                                <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--warning)]/40 bg-[var(--warning-soft)]/50 px-3.5 py-2.5 text-xs text-[var(--warning)]">
                                    <span className="inline-flex items-center gap-2 font-medium">
                                        <Lock className="h-4 w-4 shrink-0" />
                                        Nilai final kelas ini sedang dikunci. Buka kunci terlebih dahulu jika ingin memperbarui skor UTS/UAS.
                                    </span>
                                </div>
                            )}

                            {hasUnsavedChanges && (
                                <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--accent)]/40 bg-[var(--accent-soft)]/45 px-3.5 py-2.5 text-xs text-[var(--accent-fg)]">
                                    <span className="font-medium">
                                        Ada perubahan nilai UTS/UAS yang belum disimpan. Skor akhir dan huruf mutu di bawah sudah dihitung otomatis (pratinjau).
                                    </span>
                                </div>
                            )}

                            {/* Mobile Grading Cards */}
                            <div className="space-y-3 md:hidden">
                                {pagedClassGrades.map((g) => {
                                    const rowState = rowById.get(g.id) ?? { id: g.id, uts_score: g.uts_score, uas_score: g.uas_score };
                                    const live = computeLivePreview(g, rowState);
                                    return (
                                        <div key={g.id} className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5">
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="min-w-0">
                                                    <div className="truncate text-sm font-semibold text-[var(--text)]">{g.student.name}</div>
                                                    <div className="font-mono text-[11px] text-[var(--text-3)]">{g.student.identifier}</div>
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    <span className="font-mono text-sm font-bold text-[var(--accent-fg)] tabular-nums">
                                                        {live.finalScore} ({live.letter}){live.dirty ? '*' : ''}
                                                    </span>
                                                    <StatusBadge
                                                        status={g.is_published ? 'disetujui' : 'draf'}
                                                        labelOverride={g.is_published ? 'Terbit' : 'Draf'}
                                                    />
                                                </div>
                                            </div>

                                            <div className="mt-2.5 grid grid-cols-3 gap-1.5 text-center font-mono text-[11px] tabular-nums">
                                                <div className="rounded bg-[var(--surface)] py-1">
                                                    <span className="text-[10px] text-[var(--text-3)]">Presensi </span>
                                                    <strong>{g.presensi_score}</strong>
                                                </div>
                                                <div className="rounded bg-[var(--surface)] py-1">
                                                    <span className="text-[10px] text-[var(--text-3)]">Tugas </span>
                                                    <strong>{g.tugas_score}</strong>
                                                </div>
                                                <div className="rounded bg-[var(--surface)] py-1">
                                                    <span className="text-[10px] text-[var(--text-3)]">Kuis </span>
                                                    <strong>{g.kuis_score}</strong>
                                                </div>
                                            </div>

                                            <div className="mt-2.5 grid grid-cols-2 gap-2.5">
                                                <div>
                                                    <label className="block text-[10.5px] font-medium text-[var(--text-2)]">Nilai UTS</label>
                                                    {canUpdateGrades && !isClassLocked ? (
                                                        <input
                                                            type="number"
                                                            min={0}
                                                            max={100}
                                                            value={rowState.uts_score}
                                                            onChange={(e) => updateRowScore(g.id, 'uts_score', Number(e.target.value))}
                                                            className="mt-1 h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 font-mono text-sm tabular-nums"
                                                        />
                                                    ) : (
                                                        <div className="mt-1 font-mono text-sm font-semibold">{g.uts_score}</div>
                                                    )}
                                                </div>
                                                <div>
                                                    <label className="block text-[10.5px] font-medium text-[var(--text-2)]">Nilai UAS</label>
                                                    {canUpdateGrades && !isClassLocked ? (
                                                        <input
                                                            type="number"
                                                            min={0}
                                                            max={100}
                                                            value={rowState.uas_score}
                                                            onChange={(e) => updateRowScore(g.id, 'uas_score', Number(e.target.value))}
                                                            className="mt-1 h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 font-mono text-sm tabular-nums"
                                                        />
                                                    ) : (
                                                        <div className="mt-1 font-mono text-sm font-semibold">{g.uas_score}</div>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>

                            {/* Desktop Grading Table */}
                            <div className="hidden overflow-x-auto md:block">
                                <table className="w-full text-left text-xs">
                                    <thead>
                                        <tr className="border-b border-[var(--border)] text-[11px] text-[var(--text-3)]">
                                            <th className="py-2.5 pr-3">NIM</th>
                                            <th className="py-2.5 pr-3">Nama Mahasiswa</th>
                                            <th className="py-2.5 pr-3">Presensi</th>
                                            <th className="py-2.5 pr-3">Tugas</th>
                                            <th className="py-2.5 pr-3">Kuis</th>
                                            <th className="py-2.5 pr-3">UTS</th>
                                            <th className="py-2.5 pr-3">UAS</th>
                                            <th className="py-2.5 pr-3">Nilai Akhir</th>
                                            <th className="py-2.5 pr-3">Huruf</th>
                                            <th className="py-2.5 text-right">Publikasi</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-[var(--border)]">
                                        {pagedClassGrades.map((g) => {
                                            const rowState = rowById.get(g.id) ?? { id: g.id, uts_score: g.uts_score, uas_score: g.uas_score };
                                            const live = computeLivePreview(g, rowState);
                                            return (
                                                <tr key={g.id} className={live.dirty ? 'bg-[var(--accent-soft)]/25' : undefined}>
                                                    <td className="py-3 pr-3 font-mono text-[11px]">{g.student.identifier}</td>
                                                    <td className="py-3 pr-3 font-medium text-[var(--text)]">{g.student.name}</td>
                                                    <td className="py-3 pr-3 font-mono tabular-nums">
                                                        <span>{g.presensi_score}%</span>
                                                        {g.eligible_uas === false && (
                                                            <span className="ml-1.5 rounded bg-[var(--warning-soft)] px-1.5 py-0.5 font-sans text-[10px] font-semibold text-[var(--warning)]">
                                                                &lt;{g.min_attendance_percent ?? 75}%
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td className="py-3 pr-3 font-mono tabular-nums">{g.tugas_score}</td>
                                                    <td className="py-3 pr-3 font-mono tabular-nums">{g.kuis_score}</td>
                                                    <td className="py-3 pr-3">
                                                        {canUpdateGrades && !isClassLocked ? (
                                                            <input
                                                                type="number"
                                                                min={0}
                                                                max={100}
                                                                value={rowState.uts_score}
                                                                onChange={(e) => updateRowScore(g.id, 'uts_score', Number(e.target.value))}
                                                                className="h-8 w-16 rounded border border-[var(--border)] bg-[var(--bg)] px-2 font-mono text-xs tabular-nums"
                                                            />
                                                        ) : (
                                                            <span className="font-mono tabular-nums">{g.uts_score}</span>
                                                        )}
                                                    </td>
                                                    <td className="py-3 pr-3">
                                                        {canUpdateGrades && !isClassLocked ? (
                                                            <input
                                                                type="number"
                                                                min={0}
                                                                max={100}
                                                                value={rowState.uas_score}
                                                                onChange={(e) => updateRowScore(g.id, 'uas_score', Number(e.target.value))}
                                                                className="h-8 w-16 rounded border border-[var(--border)] bg-[var(--bg)] px-2 font-mono text-xs tabular-nums"
                                                            />
                                                        ) : (
                                                            <span className="font-mono tabular-nums">{g.uas_score}</span>
                                                        )}
                                                    </td>
                                                    <td className="py-3 pr-3 font-mono font-bold tabular-nums">
                                                        {live.finalScore}
                                                        {live.dirty && (
                                                            <span className="ml-1 text-[10px] font-medium text-[var(--accent-fg)]">*</span>
                                                        )}
                                                    </td>
                                                    <td className="py-3 pr-3 font-mono font-bold text-[var(--accent-fg)]">{live.letter}</td>
                                                    <td className="py-3 text-right">
                                                        <StatusBadge
                                                            status={g.is_published ? 'disetujui' : 'draf'}
                                                            labelOverride={g.is_published ? 'Terbit' : 'Draf'}
                                                        />
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>

                            <Pagination
                                page={gradePage}
                                totalPages={gradeTotalPages}
                                totalItems={gradeTotalItems}
                                pageSize={gradePageSize}
                                onPageChange={setGradePage}
                                onPageSizeChange={setGradePageSize}
                                pageSizeOptions={[15, 25, 50]}
                                itemLabel="mahasiswa"
                            />

                            {canUpdateGrades && selectedClass && (
                                <div className="mt-4 space-y-3 border-t border-[var(--border)] pt-4">
                                    {csvImportOpen && !isClassLocked && (
                                        <form
                                            onSubmit={(e) => {
                                                e.preventDefault();
                                                if (!csvFile || importingCsv) return;
                                                setImportingCsv(true);
                                                router.post(
                                                    `/classes/${selectedClass.id}/grades/import`,
                                                    { csv_file: csvFile },
                                                    {
                                                        forceFormData: true,
                                                        preserveScroll: true,
                                                        onSuccess: () => {
                                                            setCsvFile(null);
                                                            setCsvImportOpen(false);
                                                        },
                                                        onFinish: () => setImportingCsv(false),
                                                    },
                                                );
                                            }}
                                            className="flex flex-col gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5 text-xs sm:flex-row sm:items-center sm:justify-between"
                                        >
                                            <div className="min-w-0 flex-1 space-y-1">
                                                <div className="font-semibold text-[var(--text)]">
                                                    Impor Nilai UTS &amp; UAS dari CSV
                                                </div>
                                                <div className="text-[11px] text-[var(--text-3)]">
                                                    Gunakan kolom <code className="font-mono">nim,nama,uts,uas</code>. Nilai akhir dan huruf mutu dihitung ulang otomatis.
                                                </div>
                                            </div>
                                            <div className="flex flex-wrap items-center gap-2">
                                                <a
                                                    href={`/classes/${selectedClass.id}/grades/template`}
                                                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11px] font-medium text-[var(--text)] hover:border-[var(--accent)]"
                                                >
                                                    <Download className="h-3.5 w-3.5" />
                                                    Template CSV
                                                </a>
                                                <input
                                                    type="file"
                                                    accept=".csv,text/csv"
                                                    required
                                                    onChange={(e) => setCsvFile(e.target.files?.[0] ?? null)}
                                                    className="h-8 max-w-[200px] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[11px]"
                                                />
                                                <button
                                                    type="submit"
                                                    disabled={!csvFile || importingCsv}
                                                    className="inline-flex h-8 items-center gap-1 rounded-lg bg-[var(--accent)] px-3 text-[11px] font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
                                                >
                                                    <Upload className="h-3.5 w-3.5" />
                                                    {importingCsv ? 'Mengimpor...' : 'Unggah CSV'}
                                                </button>
                                            </div>
                                        </form>
                                    )}
                                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <button
                                                type="button"
                                                onClick={handleToggleLock}
                                                className={cn(
                                                    'inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border px-4 text-xs font-medium',
                                                    isClassLocked
                                                        ? 'border-[var(--warning)] bg-[var(--warning-soft)] text-[var(--warning)]'
                                                        : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-2)] hover:border-[var(--accent)]',
                                                )}
                                            >
                                                {isClassLocked ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                                                {isClassLocked ? 'Buka Kunci Nilai Final' : 'Kunci Nilai Final'}
                                            </button>
                                            <button
                                                type="button"
                                                disabled={isClassLocked}
                                                onClick={() => setCsvImportOpen((v) => !v)}
                                                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)] disabled:opacity-50"
                                            >
                                                <Upload className="h-3.5 w-3.5" />
                                                {csvImportOpen ? 'Tutup Impor CSV' : 'Impor CSV UTS/UAS'}
                                            </button>
                                        </div>
                                        <div className="flex flex-col gap-2 sm:flex-row">
                                            <button
                                                type="button"
                                                disabled={isClassLocked || savingGrades}
                                                onClick={() => handleSave(false)}
                                                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 text-xs font-medium hover:border-[var(--accent)] disabled:opacity-50"
                                            >
                                                <Save className="h-3.5 w-3.5" />
                                                {savingGrades ? 'Menyimpan...' : 'Hitung & Simpan Draf'}
                                            </button>
                                            <button
                                                type="button"
                                                disabled={isClassLocked || savingGrades}
                                                onClick={() => handleSave(true)}
                                                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
                                            >
                                                <CheckCircle2 className="h-3.5 w-3.5" />
                                                {savingGrades ? 'Memproses...' : 'Publikasikan Nilai ke Mahasiswa'}
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            )}
                        </SectionCard>
                    </div>
                )}

                {/* Compact Grade Scale Reference Strip */}
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-xs">
                    <span className="mr-1 font-semibold text-[var(--text-2)]">Skala Huruf Mutu:</span>
                    {scales.map((sc) => (
                        <span
                            key={sc.id}
                            title={`Bobot ${sc.grade_point} · ${sc.predicate}`}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1 font-mono text-[11px]"
                        >
                            <strong className="text-[var(--accent-fg)]">{sc.letter}</strong>
                            <span className="text-[var(--text-2)] tabular-nums">
                                {sc.min_score}-{sc.max_score}
                            </span>
                        </span>
                    ))}
                </div>
                <ConfirmDialog
                    open={confirmLockOpen}
                    danger={!isClassLocked}
                    title={isClassLocked ? 'Buka Kunci Nilai Final?' : 'Kunci Nilai Final Kelas?'}
                    description={
                        isClassLocked
                            ? 'Pembukaan kunci finalisasi nilai akan dicatat di catatan aktivitas sistem agar nilai dapat disesuaikan kembali.'
                            : 'Setelah dikunci final, nilai seluruh mahasiswa di kelas ini tidak dapat diubah atau dihitung ulang otomatis sampai kunci dibuka kembali.'
                    }
                    confirmLabel={isClassLocked ? 'Ya, Buka Kunci' : 'Ya, Kunci Final'}
                    onCancel={() => setConfirmLockOpen(false)}
                    onConfirm={confirmToggleLock}
                />
                <ConfirmDialog
                    open={pendingClassId !== null}
                    danger
                    title="Pindah Kelas Tanpa Menyimpan Nilai?"
                    description="Perubahan skor UTS/UAS yang belum disimpan pada kelas ini akan hilang jika Anda berpindah ke kelas lain."
                    confirmLabel="Ya, Buang & Pindah Kelas"
                    onCancel={() => setPendingClassId(null)}
                    onConfirm={() => {
                        if (!pendingClassId) return;
                        const nextId = pendingClassId;
                        setPendingClassId(null);
                        setGradePage(1);
                        router.get('/grades', { class_id: nextId });
                    }}
                />
            </div>
        </AppShell>
    );
}
