import React, { useEffect, useMemo, useState } from 'react';
import { Head, router, usePage } from '@inertiajs/react';
import { Award, BookOpen, CheckCircle2, FileSpreadsheet, Printer, RotateCcw, Save, Sparkles } from 'lucide-react';
import AppShell from '@/layouts/AppShell';
import { PageHeader, SectionCard, Select, StatCard, StatusBadge, cn } from '@/components/ui';
import type { SharedProps } from '@/types/lms';

interface Props {
    role: string;
    studentGrades: any[];
    ipsSummary: {
        ips: number;
        total_sks: number;
        published_count: number;
        total_courses: number;
    } | null;
    obeSummary?: {
        avg_presensi: number;
        avg_tugas: number;
        avg_kuis: number;
        avg_uts: number;
        avg_uas: number;
    } | null;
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
    obeSummary,
    classStats,
    classes,
    selectedClass,
    classGrades,
    scales,
    canUpdateGrades,
    canExportGrades,
}: Props) {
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

    const handleSave = (publish: boolean) => {
        if (!selectedClass) return;
        router.post(`/classes/${selectedClass.id}/grades`, {
            rows,
            publish,
        });
    };

    // Canvas-style "What-If" Score Simulation for Students
    const [simMode, setSimMode] = useState(false);
    const [simScores, setSimScores] = useState<
        Record<number, { tugas: number; kuis: number; uts: number; uas: number }>
    >({});

    const updateSim = (gradeId: number, field: 'tugas' | 'kuis' | 'uts' | 'uas', val: number, g: any) => {
        const clamped = Math.max(0, Math.min(100, Number.isNaN(val) ? 0 : val));
        const cur = simScores[gradeId] ?? {
            tugas: Number(g.tugas_score),
            kuis: Number(g.kuis_score),
            uts: Number(g.uts_score),
            uas: Number(g.uas_score),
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
        if (!simMode || role !== 'mahasiswa') return null;

        let totalSks = 0;
        let weightedGp = 0;

        const mapped = studentGrades.map((g) => {
            const ov = simScores[g.id] ?? {
                tugas: Number(g.tugas_score),
                kuis: Number(g.kuis_score),
                uts: Number(g.uts_score),
                uas: Number(g.uas_score),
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
    }, [simMode, role, studentGrades, simScores, sortedScales]);

    return (
        <AppShell>
            <Head title="Buku Nilai & IPS" />

            <div className="w-full min-w-0 space-y-4 py-1 sm:space-y-6 sm:py-2">
                {/* Print-only Institutional Header for Transkrip Sementara */}
                {role === 'mahasiswa' && user && (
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
                        </div>
                    </div>
                )}

                <PageHeader
                    breadcrumbs={[
                        { label: 'Beranda', href: '/dashboard' },
                        { label: 'Buku Nilai & IPS' },
                    ]}
                    eyebrow="Evaluasi & Nilai Akademik"
                    title="Buku Nilai Terintegrasi Bobot RPS"
                    description={
                        role === 'mahasiswa'
                            ? 'Rincian skor Presensi, Tugas, Kuis, UTS, UAS, huruf mutu, serta simulasi target IPS semester.'
                            : 'Hitung nilai akhir otomatis berbasis bobot RPS, publikasikan ke mahasiswa, atau ekspor workbook XLSX & CSV.'
                    }
                    actions={
                        role === 'mahasiswa' ? (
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
                                    <Sparkles className="h-3.5 w-3.5" />
                                    {simMode ? 'Tutup Simulasi What-If' : 'Simulasi Nilai (What-If)'}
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

                {role === 'mahasiswa' && ipsSummary && (
                    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
                        <StatCard
                            label={simMode ? 'Proyeksi IPS (Simulasi What-If)' : 'Indeks Prestasi Semester (IPS)'}
                            value={(simulatedData ? simulatedData.ips : ipsSummary.ips).toFixed(2)}
                            sub={simMode ? `Nilai asli saat ini: ${ipsSummary.ips.toFixed(2)}` : 'Skala 4.00 berbobot SKS'}
                            tone={simMode ? 'warning' : 'success'}
                            icon={Award}
                        />
                        <StatCard
                            label="Total SKS Semester Ini"
                            value={`${ipsSummary.total_sks} SKS`}
                            sub={`Dari ${ipsSummary.total_courses} mata kuliah terdaftar`}
                            tone="info"
                            icon={BookOpen}
                        />
                        <StatCard
                            label="Status Publikasi Nilai"
                            value={`${ipsSummary.published_count}/${ipsSummary.total_courses}`}
                            sub="Mata kuliah resmi terbit"
                            icon={CheckCircle2}
                        />
                    </div>
                )}

                {role === 'mahasiswa' && obeSummary && (
                    <SectionCard title="Profil Ketercapaian Komponen Belajar (OBE)" subtitle="Rata-rata capaian per komponen evaluasi di seluruh mata kuliah aktif">
                        <div className="grid gap-3 sm:grid-cols-5">
                            {[
                                { label: 'Kehadiran', val: obeSummary.avg_presensi },
                                { label: 'Tugas', val: obeSummary.avg_tugas },
                                { label: 'Kuis', val: obeSummary.avg_kuis },
                                { label: 'UTS', val: obeSummary.avg_uts },
                                { label: 'UAS', val: obeSummary.avg_uas },
                            ].map((item) => (
                                <div key={item.label} className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3">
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

                {role === 'mahasiswa' ? (
                    <SectionCard
                        title="Transkrip Komponen Mata Kuliah Aktif"
                        subtitle={
                            simMode
                                ? 'Mode Simulasi What-If aktif — ubah skor Tugas, Kuis, UTS, atau UAS untuk melihat proyeksi IPS tanpa mengubah database.'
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
                                    const dispFinal = simRow ? simRow.final_score : g.final_score;
                                    const dispLetter = simRow ? simRow.letter_grade : g.letter_grade;
                                    return (
                                        <div key={g.id} className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5">
                                            <div className="flex items-start justify-between gap-3">
                                                <div className="min-w-0">
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        <span className="font-mono text-[11px] font-semibold text-[var(--accent)]">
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
                                                    <div className="font-mono text-base font-bold text-[var(--accent)] tabular-nums">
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
                                                    const val = simRow ? simRow[field] : g[`${field}_score`];
                                                    return (
                                                        <div key={field} className="rounded bg-[var(--surface)] px-1 py-1">
                                                            <div className="text-[9.5px] uppercase text-[var(--text-3)]">{field}</div>
                                                            {simMode ? (
                                                                <input
                                                                    type="number"
                                                                    min={0}
                                                                    max={100}
                                                                    value={val}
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
                                        const dispFinal = simRow ? simRow.final_score : g.final_score;
                                        const dispLetter = simRow ? simRow.letter_grade : g.letter_grade;
                                        return (
                                            <tr key={g.id}>
                                                <td className="py-3 pr-3 font-sans">
                                                    <div className="font-semibold text-[var(--text)]">{g.course_class.course.name}</div>
                                                    <div className="font-mono text-[11px] text-[var(--text-3)]">
                                                        {g.course_class.code} · {g.course_class.dosen.name}
                                                    </div>
                                                </td>
                                                <td className="py-3 pr-3">{g.course_class.course.sks}</td>
                                                <td className="py-3 pr-3">{g.presensi_score}</td>
                                                {(['tugas', 'kuis', 'uts', 'uas'] as const).map((field) => {
                                                    const val = simRow ? simRow[field] : g[`${field}_score`];
                                                    return (
                                                        <td key={field} className="py-3 pr-3">
                                                            {simMode ? (
                                                                <input
                                                                    type="number"
                                                                    min={0}
                                                                    max={100}
                                                                    value={val}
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
                                                <td className="py-3 pr-3 font-bold text-[var(--accent)]">{dispLetter}</td>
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
                            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                                <StatCard
                                    label="Rata-rata Kelas"
                                    value={classStats.avg_score}
                                    sub={`Rentang ${classStats.min_score} – ${classStats.max_score}`}
                                    tone="info"
                                    icon={Award}
                                />
                                <StatCard
                                    label="Nilai Tertinggi"
                                    value={classStats.max_score}
                                    sub="Skor akhir kelas"
                                    tone="success"
                                />
                                <StatCard
                                    label="Mahasiswa Lulus (>= 55)"
                                    value={`${classStats.passing_count}/${classStats.total_students}`}
                                    sub="Memenuhi standar lulus"
                                />
                                <StatCard
                                    label="Status Terbit"
                                    value={`${classStats.published_count}/${classStats.total_students}`}
                                    sub="Mahasiswa sudah melihat nilai"
                                    icon={CheckCircle2}
                                />
                            </div>
                        )}

                        <SectionCard
                            title={selectedClass ? `Buku Nilai ${selectedClass.code} — ${selectedClass.course.name}` : 'Pilih Kelas'}
                            subtitle={
                                selectedClass?.rps?.weights
                                    ? `Bobot RPS: Presensi ${selectedClass.rps.weights.presensi}% · Tugas ${selectedClass.rps.weights.tugas}% · Kuis ${selectedClass.rps.weights.kuis}% · UTS ${selectedClass.rps.weights.uts}% · UAS ${selectedClass.rps.weights.uas}%`
                                    : undefined
                            }
                            action={
                                <Select
                                    value={selectedClass?.id ?? ''}
                                    onChange={(e) => router.get('/grades', { class_id: e.target.value })}
                                    className="h-9 max-w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs"
                                >
                                    {classes.map((c) => (
                                        <option key={c.id} value={c.id}>
                                            {c.code} — {c.course.name}
                                        </option>
                                    ))}
                                </Select>
                            }
                        >
                            {/* Mobile Grading Cards */}
                            <div className="space-y-3 md:hidden">
                                {classGrades.map((g, idx) => {
                                    const rowState = rows[idx] ?? { id: g.id, uts_score: g.uts_score, uas_score: g.uas_score };
                                    return (
                                        <div key={g.id} className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5">
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="min-w-0">
                                                    <div className="truncate text-sm font-semibold text-[var(--text)]">{g.student.name}</div>
                                                    <div className="font-mono text-[11px] text-[var(--text-3)]">{g.student.identifier}</div>
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    <span className="font-mono text-sm font-bold text-[var(--accent)] tabular-nums">
                                                        {g.final_score} ({g.letter_grade})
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
                                                    {canUpdateGrades ? (
                                                        <input
                                                            type="number"
                                                            min={0}
                                                            max={100}
                                                            value={rowState.uts_score}
                                                            onChange={(e) => {
                                                                const next = [...rows];
                                                                next[idx] = { ...rowState, uts_score: Number(e.target.value) };
                                                                setRows(next);
                                                            }}
                                                            className="mt-1 h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 font-mono text-sm tabular-nums"
                                                        />
                                                    ) : (
                                                        <div className="mt-1 font-mono text-sm font-semibold">{g.uts_score}</div>
                                                    )}
                                                </div>
                                                <div>
                                                    <label className="block text-[10.5px] font-medium text-[var(--text-2)]">Nilai UAS</label>
                                                    {canUpdateGrades ? (
                                                        <input
                                                            type="number"
                                                            min={0}
                                                            max={100}
                                                            value={rowState.uas_score}
                                                            onChange={(e) => {
                                                                const next = [...rows];
                                                                next[idx] = { ...rowState, uas_score: Number(e.target.value) };
                                                                setRows(next);
                                                            }}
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
                                        {classGrades.map((g, idx) => {
                                            const rowState = rows[idx] ?? { id: g.id, uts_score: g.uts_score, uas_score: g.uas_score };
                                            return (
                                                <tr key={g.id}>
                                                    <td className="py-3 pr-3 font-mono text-[11px]">{g.student.identifier}</td>
                                                    <td className="py-3 pr-3 font-medium text-[var(--text)]">{g.student.name}</td>
                                                    <td className="py-3 pr-3 font-mono tabular-nums">{g.presensi_score}</td>
                                                    <td className="py-3 pr-3 font-mono tabular-nums">{g.tugas_score}</td>
                                                    <td className="py-3 pr-3 font-mono tabular-nums">{g.kuis_score}</td>
                                                    <td className="py-3 pr-3">
                                                        {canUpdateGrades ? (
                                                            <input
                                                                type="number"
                                                                min={0}
                                                                max={100}
                                                                value={rowState.uts_score}
                                                                onChange={(e) => {
                                                                    const next = [...rows];
                                                                    next[idx] = { ...rowState, uts_score: Number(e.target.value) };
                                                                    setRows(next);
                                                                }}
                                                                className="h-8 w-16 rounded border border-[var(--border)] bg-[var(--bg)] px-2 font-mono text-xs tabular-nums"
                                                            />
                                                        ) : (
                                                            <span className="font-mono tabular-nums">{g.uts_score}</span>
                                                        )}
                                                    </td>
                                                    <td className="py-3 pr-3">
                                                        {canUpdateGrades ? (
                                                            <input
                                                                type="number"
                                                                min={0}
                                                                max={100}
                                                                value={rowState.uas_score}
                                                                onChange={(e) => {
                                                                    const next = [...rows];
                                                                    next[idx] = { ...rowState, uas_score: Number(e.target.value) };
                                                                    setRows(next);
                                                                }}
                                                                className="h-8 w-16 rounded border border-[var(--border)] bg-[var(--bg)] px-2 font-mono text-xs tabular-nums"
                                                            />
                                                        ) : (
                                                            <span className="font-mono tabular-nums">{g.uas_score}</span>
                                                        )}
                                                    </td>
                                                    <td className="py-3 pr-3 font-mono font-bold tabular-nums">{g.final_score}</td>
                                                    <td className="py-3 pr-3 font-mono font-bold text-[var(--accent)]">{g.letter_grade}</td>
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

                            {canUpdateGrades && (
                                <div className="mt-4 flex flex-col gap-2 border-t border-[var(--border)] pt-4 sm:flex-row sm:justify-end">
                                    <button
                                        type="button"
                                        onClick={() => handleSave(false)}
                                        className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 text-xs font-medium hover:border-[var(--accent)]"
                                    >
                                        <Save className="h-3.5 w-3.5" />
                                        Hitung &amp; Simpan Draf
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => handleSave(true)}
                                        className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                                    >
                                        <CheckCircle2 className="h-3.5 w-3.5" />
                                        Publikasikan Nilai ke Mahasiswa
                                    </button>
                                </div>
                            )}
                        </SectionCard>
                    </div>
                )}

                {/* Grade Scale Reference */}
                <SectionCard title="Skala Huruf Mutu Resmi Kampus">
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
                        {scales.map((sc) => (
                            <div key={sc.id} className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2.5 text-center">
                                <div className="font-mono text-base font-bold text-[var(--accent)]">{sc.letter}</div>
                                <div className="mt-0.5 font-mono text-[11px] tabular-nums text-[var(--text)]">
                                    {sc.min_score}–{sc.max_score}
                                </div>
                                <div className="text-[10px] text-[var(--text-3)]">
                                    Bobot {sc.grade_point} · {sc.predicate}
                                </div>
                            </div>
                        ))}
                    </div>
                </SectionCard>
            </div>
        </AppShell>
    );
}
