import React, { useDeferredValue, useMemo, useState } from 'react';
import { Head, Link, router } from '@inertiajs/react';
import {
    AlertTriangle,
    ArrowUpRight,
    BookOpen,
    CheckCircle2,
    Download,
    Mail,
    MessageSquarePlus,
    Plus,
    Printer,
    RotateCcw,
    Search,
    Trash2,
    Users,
    X,
} from 'lucide-react';
import AppShell from '@/layouts/AppShell';
import {
    ConfirmDialog,
    PageHeader,
    SectionCard,
    Select,
    StatusBadge,
    UserAvatar,
    cn,
    formatDateTimeId,
} from '@/components/ui';

interface CourseGradeItem {
    id: number;
    class_id: number;
    class_code: string;
    course_name: string;
    dosen_name?: string;
    sks: number;
    presensi_score: number;
    tugas_score?: number;
    kuis_score?: number;
    uts_score?: number;
    uas_score?: number;
    final_score: number;
    letter_grade: string;
    is_published: boolean;
}

interface AdvisingNoteItem {
    id: number;
    advisor_id?: number;
    topic: string;
    note: string;
    risk_level: string;
    created_at: string;
    advisor?: { name: string };
}

interface AdviseeItem {
    id: number;
    identifier: string;
    name: string;
    email?: string | null;
    avatar_url?: string | null;
    prodi: string;
    semester: number;
    cohort_year?: number | null;
    advisor_name?: string | null;
    total_sks?: number;
    estimated_ips?: number;
    avg_score: number;
    avg_attendance: number;
    low_attendance_courses?: number;
    low_score_courses?: number;
    missing_assignments_count?: number;
    material_views_count?: number;
    total_published_materials?: number;
    engagement_percent?: number;
    attendance_breakdown?: {
        hadir: number;
        izin: number;
        sakit: number;
        alpha: number;
    };
    risk_status?: 'normal' | 'pantau' | 'prioritas';
    course_grades?: CourseGradeItem[];
    notes: AdvisingNoteItem[];
}

interface Props {
    advisees: AdviseeItem[];
    documentChecksum?: string | null;
    canManageAdvising?: boolean;
    currentUserId?: number;
    isAcademicLeader?: boolean;
}

type RiskLevel = 'normal' | 'pantau' | 'prioritas';
type RiskFilter = 'all' | RiskLevel;
type SortMode = 'risk' | 'attendance' | 'score' | 'name';

const RISK_WEIGHT: Record<RiskLevel, number> = {
    prioritas: 3,
    pantau: 2,
    normal: 1,
};

const QUICK_TOPICS: Array<{ label: string; topic: string; risk: RiskLevel }> = [
    { label: 'Kehadiran < 75%', topic: 'Evaluasi Kehadiran Perkuliahan (< 75%)', risk: 'pantau' },
    { label: 'Tunggakan Tugas', topic: 'Tindak Lanjut Tugas Melewati Tenggat', risk: 'pantau' },
    { label: 'Progres UTS/UAS', topic: 'Konsultasi Persiapan & Evaluasi UTS/UAS', risk: 'normal' },
    { label: 'Bimbingan Rutin', topic: 'Bimbingan Akademik & Rencana Studi Semester', risk: 'normal' },
    { label: 'Intervensi Prioritas', topic: 'Pemanggilan Khusus & Pembinaan Akademik', risk: 'prioritas' },
];

function resolveRisk(m: AdviseeItem): RiskLevel {
    const raw = m.risk_status ?? m.notes[0]?.risk_level ?? (m.avg_attendance < 75 ? 'pantau' : 'normal');
    if (raw === 'prioritas' || raw === 'pantau') return raw;
    return 'normal';
}

function resolveCohortYear(m: AdviseeItem): number | null {
    if (m.cohort_year && Number(m.cohort_year) >= 2000) {
        return Number(m.cohort_year);
    }
    const match = String(m.identifier ?? '').match(/^(2[0-9])/);
    if (match) {
        return 2000 + Number(match[1]);
    }
    return null;
}

function getLetterBadgeClass(letter: string): string {
    const clean = letter.trim().toUpperCase();
    if (clean === 'A' || clean === 'AB' || clean === 'A-') {
        return 'border-[color-mix(in_srgb,var(--success)_28%,transparent)] bg-[var(--success-soft)] text-[var(--success)]';
    }
    if (clean === 'B' || clean === 'B+' || clean === 'BC' || clean === 'B-') {
        return 'border-[color-mix(in_srgb,var(--accent)_28%,transparent)] bg-[var(--accent-soft)] text-[var(--accent-fg)]';
    }
    if (clean === 'C' || clean === 'C+' || clean === 'CD') {
        return 'border-[color-mix(in_srgb,var(--warning)_28%,transparent)] bg-[var(--warning-soft)] text-[var(--warning)]';
    }
    if (clean === 'D' || clean === 'E') {
        return 'border-[color-mix(in_srgb,var(--danger)_28%,transparent)] bg-[var(--danger-soft)] text-[var(--danger)]';
    }
    return 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-2)]';
}

export default function AdvisingIndex({
    advisees,
    documentChecksum = null,
    canManageAdvising = false,
    currentUserId = 0,
    isAcademicLeader = false,
}: Props) {
    const [selectedId, setSelectedId] = useState<number>(advisees[0]?.id ?? 0);
    const [searchQuery, setSearchQuery] = useState('');
    const deferredSearchQuery = useDeferredValue(searchQuery);
    const [cohortFilter, setCohortFilter] = useState<string>('all');
    const [semesterFilter, setSemesterFilter] = useState<string>('all');
    const [prodiFilter, setProdiFilter] = useState<string>('all');
    const [riskFilter, setRiskFilter] = useState<RiskFilter>('all');
    const [sortBy, setSortBy] = useState<SortMode>('risk');
    const [courseFilter, setCourseFilter] = useState<'all' | 'attention'>('all');

    const [composerOpen, setComposerOpen] = useState(false);
    const [topic, setTopic] = useState('');
    const [note, setNote] = useState('');
    const [risk, setRisk] = useState<RiskLevel>('normal');
    const [submitting, setSubmitting] = useState(false);
    const [noteToDelete, setNoteToDelete] = useState<AdvisingNoteItem | null>(null);

    const prodiOptions = useMemo(
        () => Array.from(new Set(advisees.map((m) => m.prodi).filter(Boolean))).sort(),
        [advisees],
    );

    const cohortOptions = useMemo(() => {
        const counts = new Map<number, number>();
        advisees.forEach((m) => {
            const yr = resolveCohortYear(m);
            if (yr) {
                counts.set(yr, (counts.get(yr) ?? 0) + 1);
            }
        });
        return Array.from(counts.entries())
            .sort((a, b) => b[0] - a[0])
            .map(([year, count]) => ({ year, count }));
    }, [advisees]);

    const semesterOptions = useMemo(() => {
        const counts = new Map<number, number>();
        advisees.forEach((m) => {
            if (cohortFilter !== 'all' && String(resolveCohortYear(m) ?? '') !== cohortFilter) {
                return;
            }
            const sem = Number(m.semester || 0);
            if (sem > 0) {
                counts.set(sem, (counts.get(sem) ?? 0) + 1);
            }
        });
        return Array.from(counts.entries())
            .sort((a, b) => a[0] - b[0])
            .map(([semester, count]) => ({ semester, count }));
    }, [advisees, cohortFilter]);

    // Base scope filtered by Angkatan, Semester, and Prodi (drives summary metrics & risk pill counts)
    const scopedAdvisees = useMemo(() => {
        return advisees.filter((m) => {
            if (cohortFilter !== 'all' && String(resolveCohortYear(m) ?? '') !== cohortFilter) return false;
            if (semesterFilter !== 'all' && String(m.semester ?? '') !== semesterFilter) return false;
            if (prodiFilter !== 'all' && m.prodi !== prodiFilter) return false;
            return true;
        });
    }, [advisees, cohortFilter, semesterFilter, prodiFilter]);

    const summaryStats = useMemo(() => {
        const total = scopedAdvisees.length;
        const prioritas = scopedAdvisees.filter((m) => resolveRisk(m) === 'prioritas').length;
        const pantau = scopedAdvisees.filter((m) => resolveRisk(m) === 'pantau').length;
        const normal = total - prioritas - pantau;
        const avgAtt =
            total > 0 ? Math.round(scopedAdvisees.reduce((acc, m) => acc + m.avg_attendance, 0) / total) : 100;
        const avgScore =
            total > 0
                ? Number((scopedAdvisees.reduce((acc, m) => acc + m.avg_score, 0) / total).toFixed(1))
                : 0;
        const totalNotes = scopedAdvisees.reduce((acc, m) => acc + m.notes.length, 0);
        const advisedCount = scopedAdvisees.filter((m) => m.notes.length > 0).length;

        return {
            total,
            prioritas,
            pantau,
            normal,
            watch: prioritas + pantau,
            avgAtt,
            avgScore,
            totalNotes,
            advisedCount,
        };
    }, [scopedAdvisees]);

    const filteredAdvisees = useMemo(() => {
        const q = deferredSearchQuery.trim().toLowerCase();
        return scopedAdvisees
            .filter((m) => {
                const status = resolveRisk(m);
                if (riskFilter !== 'all' && status !== riskFilter) return false;
                if (!q) return true;
                return (
                    m.name.toLowerCase().includes(q) ||
                    m.identifier.toLowerCase().includes(q) ||
                    m.prodi.toLowerCase().includes(q) ||
                    (m.advisor_name ?? '').toLowerCase().includes(q)
                );
            })
            .sort((a, b) => {
                if (sortBy === 'risk') {
                    const diff = RISK_WEIGHT[resolveRisk(b)] - RISK_WEIGHT[resolveRisk(a)];
                    if (diff !== 0) return diff;
                    return a.avg_attendance - b.avg_attendance;
                }
                if (sortBy === 'attendance') {
                    return a.avg_attendance - b.avg_attendance;
                }
                if (sortBy === 'score') {
                    return a.avg_score - b.avg_score;
                }
                return a.name.localeCompare(b.name, 'id');
            });
    }, [scopedAdvisees, deferredSearchQuery, riskFilter, sortBy]);

    // Group students by Angkatan & Semester so cohorts never visually blend together
    const groupedAdvisees = useMemo(() => {
        const groups = new Map<
            string,
            { key: string; cohort: number | null; semester: number; label: string; items: AdviseeItem[] }
        >();
        filteredAdvisees.forEach((m) => {
            const yr = resolveCohortYear(m);
            const sem = Number(m.semester || 0);
            const key = `${yr ?? 0}-${sem}`;
            if (!groups.has(key)) {
                const label = yr
                    ? `Angkatan ${yr}${sem > 0 ? ` · Semester ${sem}` : ''}`
                    : sem > 0
                      ? `Semester ${sem}`
                      : 'Lainnya';
                groups.set(key, { key, cohort: yr, semester: sem, label, items: [] });
            }
            groups.get(key)!.items.push(m);
        });
        return Array.from(groups.values()).sort((a, b) => {
            const cohortDiff = (b.cohort ?? 0) - (a.cohort ?? 0);
            if (cohortDiff !== 0) return cohortDiff;
            return a.semester - b.semester;
        });
    }, [filteredAdvisees]);

    const active = filteredAdvisees.find((a) => a.id === selectedId) ?? filteredAdvisees[0] ?? null;

    const activeWarnings = useMemo(() => {
        if (!active) return [];
        const items: string[] = [];
        if (active.avg_attendance < 75) {
            items.push(`Rata-rata presensi ${active.avg_attendance}% (< 75%)`);
        }
        if ((active.low_attendance_courses ?? 0) > 0) {
            items.push(`${active.low_attendance_courses} MK presensi < 75%`);
        }
        if ((active.low_score_courses ?? 0) > 0) {
            items.push(`${active.low_score_courses} MK skor akhir < 60`);
        }
        if ((active.missing_assignments_count ?? 0) > 0) {
            items.push(`${active.missing_assignments_count} tugas melewati tenggat`);
        }
        return items;
    }, [active]);

    const visibleCourses = useMemo(() => {
        const list = active?.course_grades ?? [];
        if (courseFilter === 'attention') {
            return list.filter((cg) => cg.presensi_score < 75 || (cg.final_score > 0 && cg.final_score < 60));
        }
        return list;
    }, [active, courseFilter]);

    const hasActiveScopeFilter =
        cohortFilter !== 'all' || semesterFilter !== 'all' || prodiFilter !== 'all' || riskFilter !== 'all' || searchQuery.trim() !== '';

    const resetAllFilters = () => {
        setCohortFilter('all');
        setSemesterFilter('all');
        setProdiFilter('all');
        setRiskFilter('all');
        setSearchQuery('');
    };

    const buildExportUrl = (format: 'csv' | 'xlsx') => {
        const params = new URLSearchParams({ format });
        if (cohortFilter !== 'all') params.set('cohort_year', cohortFilter);
        if (semesterFilter !== 'all') params.set('semester', semesterFilter);
        if (prodiFilter !== 'all') params.set('prodi', prodiFilter);
        return `/advising/export?${params.toString()}`;
    };

    const handleSaveNote = (e: React.FormEvent) => {
        e.preventDefault();
        if (!active || submitting) return;
        setSubmitting(true);
        router.post(
            `/advising/${active.id}/notes`,
            { topic, note, risk_level: risk },
            {
                preserveScroll: true,
                onSuccess: () => {
                    setTopic('');
                    setNote('');
                    setComposerOpen(false);
                },
                onFinish: () => setSubmitting(false),
            },
        );
    };

    const handleConfirmDeleteNote = () => {
        if (!noteToDelete) return;
        const targetId = noteToDelete.id;
        setNoteToDelete(null);
        router.delete(`/advising/notes/${targetId}`, {
            preserveScroll: true,
        });
    };

    const activeRisk = active ? resolveRisk(active) : 'normal';
    const activeCohort = active ? resolveCohortYear(active) : null;
    const attBreakdown = active?.attendance_breakdown;
    const hasAttBreakdown =
        attBreakdown && attBreakdown.hadir + attBreakdown.izin + attBreakdown.sakit + attBreakdown.alpha > 0;

    const activeScopeLabel = useMemo(() => {
        const parts: string[] = [];
        if (cohortFilter !== 'all') parts.push(`Angkatan ${cohortFilter}`);
        if (semesterFilter !== 'all') parts.push(`Semester ${semesterFilter}`);
        if (prodiFilter !== 'all') parts.push(prodiFilter);
        return parts.length > 0 ? parts.join(' · ') : `${cohortOptions.length || 1} angkatan · ${prodiOptions.length || 1} prodi`;
    }, [cohortFilter, semesterFilter, prodiFilter, cohortOptions.length, prodiOptions.length]);

    return (
        <AppShell>
            <Head title="Perwalian Dosen PA" />

            <div className="w-full min-w-0 space-y-4 py-1 sm:space-y-5 sm:py-2">
                <PageHeader
                    breadcrumbs={[
                        { label: 'Beranda', href: '/dashboard' },
                        { label: 'Bimbingan PA' },
                    ]}
                    title="Pemantauan Mahasiswa Bimbingan"
                    description="Pantau capaian akademik, presensi, tunggakan tugas, dan catatan pembimbingan secara terpisah per angkatan dan semester."
                    actions={
                        advisees.length > 0 ? (
                            <div className="no-print flex flex-wrap items-center gap-2">
                                <a
                                    href={buildExportUrl('csv')}
                                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                >
                                    <Download className="h-3.5 w-3.5" />
                                    Ekspor CSV
                                </a>
                                <a
                                    href={buildExportUrl('xlsx')}
                                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                >
                                    <Download className="h-3.5 w-3.5" />
                                    Ekspor XLSX
                                </a>
                                {active && (
                                    <button
                                        type="button"
                                        onClick={() => window.print()}
                                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                    >
                                        <Printer className="h-3.5 w-3.5" />
                                        Cetak Lembar
                                    </button>
                                )}
                            </div>
                        ) : null
                    }
                />

                {/* Print-only Header */}
                {active && (
                    <div className="hidden border-b-2 border-slate-900 pb-3 print:block">
                        <div className="text-[11px] font-semibold tracking-wider text-slate-600 uppercase">
                            Politeknik Mardira Indonesia · Lembar Kendali Perwalian Akademik
                        </div>
                        <h2 className="mt-1 text-base font-bold text-slate-900">
                            {active.name} ({active.identifier})
                        </h2>
                        <div className="mt-0.5 text-xs text-slate-700">
                            {active.prodi} · Semester {active.semester}
                            {activeCohort ? ` · Angkatan ${activeCohort}` : ''}
                            {active.advisor_name ? ` · Dosen PA: ${active.advisor_name}` : ''}
                        </div>
                        <div className="mt-1 text-xs font-medium text-slate-800">
                            Estimasi IPS: {(active.estimated_ips ?? 0).toFixed(2)} ({active.total_sks ?? 0} SKS) · Rata-rata Skor:{' '}
                            {active.avg_score} · Kehadiran: {active.avg_attendance}% · Status: {activeRisk.toUpperCase()}
                            {documentChecksum ? ` · Verifikasi: PMD-${documentChecksum}` : ''}
                        </div>
                    </div>
                )}

                {advisees.length === 0 ? (
                    <SectionCard title="Daftar Mahasiswa Bimbingan">
                        <div className="flex items-center gap-2 text-xs text-[var(--text-3)]">
                            <Users className="h-4 w-4" />
                            Belum ada mahasiswa bimbingan yang ditugaskan.
                        </div>
                    </SectionCard>
                ) : (
                    <>
                        {/* Cohort & Semester Segregation Bar + Summary Strip */}
                        <section className="no-print overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
                            {/* Top Bar: Angkatan Tabs + Semester / Prodi Controls */}
                            <div className="flex flex-col gap-3 border-b border-[var(--border)] px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
                                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 lg:pb-0">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setCohortFilter('all');
                                            setSemesterFilter('all');
                                        }}
                                        className={cn(
                                            'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors',
                                            cohortFilter === 'all'
                                                ? 'bg-[var(--accent)] text-white'
                                                : 'border border-[var(--border)] bg-[var(--bg)] text-[var(--text-2)] hover:text-[var(--text)]',
                                        )}
                                    >
                                        <span>Semua Angkatan</span>
                                        <span
                                            className={cn(
                                                'font-mono text-[10.5px] tabular-nums',
                                                cohortFilter === 'all' ? 'text-white/80' : 'text-[var(--text-3)]',
                                            )}
                                        >
                                            {advisees.length}
                                        </span>
                                    </button>
                                    {cohortOptions.map((opt) => {
                                        const isActive = cohortFilter === String(opt.year);
                                        return (
                                            <button
                                                key={opt.year}
                                                type="button"
                                                onClick={() => {
                                                    setCohortFilter(String(opt.year));
                                                    setSemesterFilter('all');
                                                }}
                                                className={cn(
                                                    'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors',
                                                    isActive
                                                        ? 'bg-[var(--accent)] text-white'
                                                        : 'border border-[var(--border)] bg-[var(--bg)] text-[var(--text-2)] hover:text-[var(--text)]',
                                                )}
                                            >
                                                <span>Angkatan {opt.year}</span>
                                                <span
                                                    className={cn(
                                                        'font-mono text-[10.5px] tabular-nums',
                                                        isActive ? 'text-white/80' : 'text-[var(--text-3)]',
                                                    )}
                                                >
                                                    {opt.count}
                                                </span>
                                            </button>
                                        );
                                    })}
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                    <Select
                                        value={semesterFilter}
                                        onChange={(e) => setSemesterFilter(e.target.value)}
                                        aria-label="Filter semester mahasiswa"
                                        className="h-8 w-auto min-w-[148px] rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs"
                                    >
                                        <option value="all">Semua Semester</option>
                                        {semesterOptions.map((opt) => (
                                            <option key={opt.semester} value={String(opt.semester)}>
                                                Semester {opt.semester} ({opt.count})
                                            </option>
                                        ))}
                                    </Select>

                                    {prodiOptions.length > 1 && (
                                        <Select
                                            value={prodiFilter}
                                            onChange={(e) => setProdiFilter(e.target.value)}
                                            aria-label="Filter program studi"
                                            className="h-8 w-auto min-w-[170px] rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs"
                                        >
                                            <option value="all">Semua Prodi ({prodiOptions.length})</option>
                                            {prodiOptions.map((p) => (
                                                <option key={p} value={p}>
                                                    {p}
                                                </option>
                                            ))}
                                        </Select>
                                    )}

                                    {hasActiveScopeFilter && (
                                        <button
                                            type="button"
                                            onClick={resetAllFilters}
                                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs font-medium text-[var(--text-2)] hover:text-[var(--text)]"
                                        >
                                            <RotateCcw className="h-3 w-3" />
                                            Reset
                                        </button>
                                    )}
                                </div>
                            </div>

                            {/* Bottom Row: Restrained 4-Column Hairline Metrics */}
                            <div className="grid grid-cols-2 divide-x divide-y divide-[var(--border)] lg:grid-cols-4 lg:divide-y-0">
                                <div className="px-4 py-3.5 sm:px-5">
                                    <div className="text-[11px] font-medium text-[var(--text-3)]">Mahasiswa Terpantau</div>
                                    <div className="mt-1 flex items-baseline gap-2">
                                        <span className="font-mono text-xl font-semibold text-[var(--text)] tabular-nums">
                                            {summaryStats.total}
                                        </span>
                                        <span className="truncate text-[11px] text-[var(--text-3)]">{activeScopeLabel}</span>
                                    </div>
                                </div>

                                <div className="px-4 py-3.5 sm:px-5">
                                    <div className="text-[11px] font-medium text-[var(--text-3)]">Perlu Pantauan</div>
                                    <div className="mt-1 flex items-baseline gap-2">
                                        <span className="inline-flex items-center gap-1.5 font-mono text-xl font-semibold text-[var(--text)] tabular-nums">
                                            <span
                                                className={cn(
                                                    'h-2 w-2 rounded-full',
                                                    summaryStats.watch > 0 ? 'bg-[var(--warning)]' : 'bg-[var(--success)]',
                                                )}
                                            />
                                            {summaryStats.watch}
                                        </span>
                                        <span className="truncate text-[11px] text-[var(--text-3)]">
                                            {summaryStats.prioritas} prioritas · {summaryStats.pantau} pantau
                                        </span>
                                    </div>
                                </div>

                                <div className="px-4 py-3.5 sm:px-5">
                                    <div className="text-[11px] font-medium text-[var(--text-3)]">Rata-rata Kehadiran</div>
                                    <div className="mt-1 flex items-baseline gap-2">
                                        <span
                                            className={cn(
                                                'font-mono text-xl font-semibold tabular-nums',
                                                summaryStats.avgAtt < 75 ? 'text-[var(--warning)]' : 'text-[var(--text)]',
                                            )}
                                        >
                                            {summaryStats.avgAtt}%
                                        </span>
                                        <span className="truncate text-[11px] text-[var(--text-3)]">
                                            Skor rata-rata {summaryStats.avgScore}
                                        </span>
                                    </div>
                                </div>

                                <div className="px-4 py-3.5 sm:px-5">
                                    <div className="text-[11px] font-medium text-[var(--text-3)]">Cakupan Bimbingan</div>
                                    <div className="mt-1 flex items-baseline gap-2">
                                        <span className="font-mono text-xl font-semibold text-[var(--text)] tabular-nums">
                                            {summaryStats.advisedCount}/{summaryStats.total}
                                        </span>
                                        <span className="truncate text-[11px] text-[var(--text-3)]">
                                            {summaryStats.totalNotes} catatan PA
                                        </span>
                                    </div>
                                </div>
                            </div>
                        </section>

                        {/* Mobile Quick Student Selector (Grouped by Angkatan & Semester) */}
                        <div className="no-print rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5 lg:hidden">
                            <div className="space-y-2.5">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-xs font-semibold text-[var(--text)]">
                                        Pilih Mahasiswa ({filteredAdvisees.length})
                                    </span>
                                    <div className="flex gap-1">
                                        {(['all', 'normal', 'pantau', 'prioritas'] as RiskFilter[]).map((rf) => (
                                            <button
                                                key={rf}
                                                type="button"
                                                onClick={() => setRiskFilter(rf)}
                                                className={cn(
                                                    'rounded-md px-2 py-1 text-[10.5px] font-medium capitalize transition-colors',
                                                    riskFilter === rf
                                                        ? 'bg-[var(--accent)] text-white'
                                                        : 'border border-[var(--border)] bg-[var(--bg)] text-[var(--text-2)]',
                                                )}
                                            >
                                                {rf === 'all' ? 'Semua' : rf}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                    <div className="relative">
                                        <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-[var(--text-3)]" />
                                        <input
                                            type="search"
                                            value={searchQuery}
                                            onChange={(e) => setSearchQuery(e.target.value)}
                                            placeholder="Cari NIM atau nama..."
                                            className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] pr-3 pl-8.5 text-xs text-[var(--text)]"
                                        />
                                    </div>
                                    <Select
                                        value={sortBy}
                                        onChange={(e) => setSortBy(e.target.value as SortMode)}
                                        className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs"
                                    >
                                        <option value="risk">Urut: Risiko Tertinggi</option>
                                        <option value="attendance">Urut: Kehadiran Terendah</option>
                                        <option value="score">Urut: Skor Terendah</option>
                                        <option value="name">Urut: Nama A-Z</option>
                                    </Select>
                                </div>
                                <Select
                                    value={active?.id ?? ''}
                                    onChange={(e) => setSelectedId(Number(e.target.value))}
                                    className="h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs font-medium text-[var(--text)]"
                                >
                                    {filteredAdvisees.length === 0 ? (
                                        <option value="">Tidak ada mahasiswa yang cocok</option>
                                    ) : (
                                        groupedAdvisees.map((group) => (
                                            <optgroup key={group.key} label={`${group.label} (${group.items.length})`}>
                                                {group.items.map((m) => (
                                                    <option key={m.id} value={m.id}>
                                                        {m.name} ({m.identifier}) · IPS {(m.estimated_ips ?? 0).toFixed(2)} · Hadir{' '}
                                                        {m.avg_attendance}%
                                                    </option>
                                                ))}
                                            </optgroup>
                                        ))
                                    )}
                                </Select>
                            </div>
                        </div>

                        {/* Unified Master-Detail Workspace (Balanced 4 / 8 Split) */}
                        <section className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] lg:grid lg:grid-cols-12 print:border-0 print:bg-transparent">
                            {/* Left Pane: Flush Grouped Student Roster (Desktop) */}
                            <aside className="no-print hidden min-w-0 flex-col border-[var(--border)] lg:col-span-4 lg:flex lg:border-r">
                                {/* Roster Controls */}
                                <div className="space-y-2.5 border-b border-[var(--border)] p-4">
                                    <div className="flex items-center justify-between gap-2">
                                        <h2 className="text-xs font-semibold text-[var(--text)]">
                                            Daftar Mahasiswa
                                            <span className="ml-1.5 font-mono font-normal text-[var(--text-3)]">
                                                ({filteredAdvisees.length}/{scopedAdvisees.length})
                                            </span>
                                        </h2>
                                        <Select
                                            value={sortBy}
                                            onChange={(e) => setSortBy(e.target.value as SortMode)}
                                            aria-label="Urutkan daftar mahasiswa"
                                            className="h-7.5 min-w-[110px] rounded-md border-[var(--border)] bg-[var(--bg)] px-2 text-[11px] font-medium text-[var(--text-2)]"
                                        >
                                            <option value="risk">Urut: Risiko</option>
                                            <option value="attendance">Urut: Presensi</option>
                                            <option value="score">Urut: Skor</option>
                                            <option value="name">Urut: Nama A-Z</option>
                                        </Select>
                                    </div>

                                    <div className="relative">
                                        <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-[var(--text-3)]" />
                                        <input
                                            type="search"
                                            value={searchQuery}
                                            onChange={(e) => setSearchQuery(e.target.value)}
                                            onKeyDown={(e) => {
                                                if (e.key === 'Enter') e.preventDefault();
                                            }}
                                            placeholder="Cari NIM, nama, atau dosen PA..."
                                            className="h-8.5 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] pr-3 pl-8.5 text-xs text-[var(--text)] placeholder:text-[var(--text-3)] focus:border-[var(--accent)] focus:outline-none"
                                        />
                                    </div>

                                    {/* Compact Risk Filter Tabs */}
                                    <div className="grid grid-cols-4 gap-1 rounded-lg bg-[var(--bg)] p-0.5">
                                        {(
                                            [
                                                { key: 'all', label: `Semua`, count: summaryStats.total },
                                                { key: 'normal', label: `Normal`, count: summaryStats.normal },
                                                { key: 'pantau', label: `Pantau`, count: summaryStats.pantau },
                                                { key: 'prioritas', label: `Prioritas`, count: summaryStats.prioritas },
                                            ] as const
                                        ).map((tab) => (
                                            <button
                                                key={tab.key}
                                                type="button"
                                                onClick={() => setRiskFilter(tab.key)}
                                                className={cn(
                                                    'flex h-7 items-center justify-center gap-1 rounded-md px-1 text-[10.5px] font-medium transition-colors',
                                                    riskFilter === tab.key
                                                        ? 'bg-[var(--surface)] text-[var(--text)] shadow-2xs ring-1 ring-[var(--border)]'
                                                        : 'text-[var(--text-3)] hover:text-[var(--text)]',
                                                )}
                                            >
                                                <span>{tab.label}</span>
                                                <span className="font-mono text-[10px] opacity-70">{tab.count}</span>
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                {/* Scrollable Grouped Flush List */}
                                <div className="max-h-[700px] flex-1 overflow-y-auto">
                                    {filteredAdvisees.length === 0 ? (
                                        <div className="px-4 py-12 text-center text-xs text-[var(--text-3)]">
                                            Tidak ada mahasiswa pada angkatan/filter ini.
                                        </div>
                                    ) : (
                                        groupedAdvisees.map((group) => (
                                            <div key={group.key}>
                                                <div className="sticky top-0 z-10 flex items-center justify-between border-y border-[var(--border)] bg-[var(--surface-2)]/90 px-4 py-1.5 text-[10.5px] font-semibold text-[var(--text-2)] backdrop-blur-xs first:border-t-0">
                                                    <span>{group.label}</span>
                                                    <span className="font-mono font-normal text-[var(--text-3)]">
                                                        {group.items.length} mhs
                                                    </span>
                                                </div>
                                                <div className="divide-y divide-[var(--border)]">
                                                    {group.items.map((m) => {
                                                        const mRisk = resolveRisk(m);
                                                        const isSelected = active?.id === m.id;
                                                        const riskDot =
                                                            mRisk === 'prioritas'
                                                                ? 'bg-[var(--danger)]'
                                                                : mRisk === 'pantau'
                                                                  ? 'bg-[var(--warning)]'
                                                                  : 'bg-[var(--success)]';

                                                        return (
                                                            <button
                                                                key={m.id}
                                                                type="button"
                                                                onClick={() => setSelectedId(m.id)}
                                                                className={cn(
                                                                    'flex w-full items-center justify-between gap-3 border-l-2 px-4 py-3 text-left transition-colors',
                                                                    isSelected
                                                                        ? 'border-l-[var(--accent)] bg-[var(--accent-soft)]/30'
                                                                        : 'border-l-transparent hover:bg-[var(--bg)]/70',
                                                                )}
                                                            >
                                                                <div className="flex min-w-0 items-center gap-2.5">
                                                                    <UserAvatar name={m.name} avatarUrl={m.avatar_url} size="sm" />
                                                                    <div className="min-w-0">
                                                                        <div className="flex items-center gap-1.5">
                                                                            <span className="truncate text-xs font-semibold text-[var(--text)]">
                                                                                {m.name}
                                                                            </span>
                                                                            <span
                                                                                className={cn('h-1.5 w-1.5 shrink-0 rounded-full', riskDot)}
                                                                                title={`Status: ${mRisk}`}
                                                                            />
                                                                        </div>
                                                                        <div className="mt-0.5 truncate font-mono text-[10.5px] text-[var(--text-3)]">
                                                                            {m.identifier}
                                                                            {prodiOptions.length > 1 ? ` · ${m.prodi}` : ''}
                                                                        </div>
                                                                    </div>
                                                                </div>

                                                                <div className="shrink-0 text-right font-mono tabular-nums">
                                                                    <div className="text-[11px] font-semibold text-[var(--text)]">
                                                                        {(m.estimated_ips ?? 0).toFixed(2)}
                                                                    </div>
                                                                    <div
                                                                        className={cn(
                                                                            'mt-0.5 text-[10.5px]',
                                                                            m.avg_attendance < 75
                                                                                ? 'font-semibold text-[var(--warning)]'
                                                                                : 'text-[var(--text-3)]',
                                                                        )}
                                                                    >
                                                                        {m.avg_attendance}%
                                                                    </div>
                                                                </div>
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            </div>
                                        ))
                                    )}
                                </div>
                            </aside>

                            {/* Right Pane: Balanced Student Dossier */}
                            <div className="flex min-w-0 flex-col lg:col-span-8">
                                {!active ? (
                                    <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
                                        <Users className="h-7 w-7 text-[var(--text-3)]" />
                                        <p className="mt-2 text-sm font-medium text-[var(--text)]">
                                            Tidak ada mahasiswa yang ditampilkan
                                        </p>
                                        <p className="mt-1 text-xs text-[var(--text-3)]">
                                            Ubah pilihan angkatan, semester, atau kata kunci pencarian untuk melihat dossier.
                                        </p>
                                    </div>
                                ) : (
                                    <>
                                        {/* Dossier Identity Header */}
                                        <div className="border-b border-[var(--border)] px-5 py-4 sm:px-6 sm:py-5">
                                            <div className="flex flex-wrap items-start justify-between gap-3">
                                                <div className="flex min-w-0 items-center gap-3.5">
                                                    <UserAvatar name={active.name} avatarUrl={active.avatar_url} size="lg" />
                                                    <div className="min-w-0">
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            <h2 className="text-base font-semibold tracking-tight text-[var(--text)]">
                                                                {active.name}
                                                            </h2>
                                                            <StatusBadge status={activeRisk} />
                                                        </div>
                                                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--text-2)]">
                                                            <span className="font-mono">{active.identifier}</span>
                                                            <span className="text-[var(--text-3)]">·</span>
                                                            <span>{active.prodi}</span>
                                                            <span className="text-[var(--text-3)]">·</span>
                                                            <span>Semester {active.semester}</span>
                                                            {activeCohort ? (
                                                                <>
                                                                    <span className="text-[var(--text-3)]">·</span>
                                                                    <span>Angkatan {activeCohort}</span>
                                                                </>
                                                            ) : null}
                                                        </div>
                                                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--text-3)]">
                                                            {active.advisor_name && (
                                                                <span>
                                                                    Dosen PA:{' '}
                                                                    <strong className="font-medium text-[var(--text-2)]">
                                                                        {active.advisor_name}
                                                                    </strong>
                                                                </span>
                                                            )}
                                                            {active.email && (
                                                                <a
                                                                    href={`mailto:${active.email}`}
                                                                    className="no-print inline-flex items-center gap-1 text-[var(--accent-fg)] hover:underline"
                                                                >
                                                                    <Mail className="h-3 w-3" />
                                                                    {active.email}
                                                                </a>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>

                                            {/* Subtle Early Warning Callout (Left Accent Bar Only) */}
                                            {activeWarnings.length > 0 && (
                                                <div className="mt-3.5 flex items-start gap-2.5 rounded-r-lg border-l-2 border-l-[var(--warning)] bg-[var(--warning-soft)]/55 px-3.5 py-2 text-xs">
                                                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--warning)]" />
                                                    <p className="leading-relaxed text-[var(--text-2)]">
                                                        <span className="font-semibold text-[var(--text)]">Perhatian Akademik:</span>{' '}
                                                        {activeWarnings.join(' · ')}
                                                    </p>
                                                </div>
                                            )}
                                        </div>

                                        {/* Flat 5-Column Hairline KPI Strip */}
                                        <div className="grid grid-cols-2 divide-x divide-y divide-[var(--border)] border-b border-[var(--border)] bg-[var(--bg)]/35 sm:grid-cols-5 sm:divide-y-0">
                                            <div className="px-4 py-3">
                                                <div className="text-[10.5px] font-medium text-[var(--text-3)]">Estimasi IPS</div>
                                                <div className="mt-0.5 font-mono text-base font-semibold text-[var(--text)] tabular-nums">
                                                    {(active.estimated_ips ?? 0).toFixed(2)}
                                                </div>
                                                <div className="font-mono text-[10px] text-[var(--text-3)]">
                                                    {active.total_sks ?? 0} SKS
                                                </div>
                                            </div>
                                            <div className="px-4 py-3">
                                                <div className="text-[10.5px] font-medium text-[var(--text-3)]">Rata-rata Skor</div>
                                                <div className="mt-0.5 font-mono text-base font-semibold text-[var(--text)] tabular-nums">
                                                    {active.avg_score}
                                                </div>
                                                <div className="font-mono text-[10px] text-[var(--text-3)]">
                                                    {(active.course_grades ?? []).length} mata kuliah
                                                </div>
                                            </div>
                                            <div className="px-4 py-3">
                                                <div className="text-[10.5px] font-medium text-[var(--text-3)]">Kehadiran</div>
                                                <div
                                                    className={cn(
                                                        'mt-0.5 font-mono text-base font-semibold tabular-nums',
                                                        active.avg_attendance < 75 ? 'text-[var(--warning)]' : 'text-[var(--text)]',
                                                    )}
                                                >
                                                    {active.avg_attendance}%
                                                </div>
                                                <div className="truncate font-mono text-[10px] text-[var(--text-3)]">
                                                    {hasAttBreakdown
                                                        ? `H:${attBreakdown.hadir} I:${attBreakdown.izin} S:${attBreakdown.sakit} A:${attBreakdown.alpha}`
                                                        : 'Rata-rata kelas'}
                                                </div>
                                            </div>
                                            <div className="px-4 py-3">
                                                <div className="text-[10.5px] font-medium text-[var(--text-3)]">Akses Materi</div>
                                                <div className="mt-0.5 font-mono text-base font-semibold text-[var(--text)] tabular-nums">
                                                    {active.engagement_percent ?? 100}%
                                                </div>
                                                <div className="font-mono text-[10px] text-[var(--text-3)]">
                                                    {active.material_views_count ?? 0}/{active.total_published_materials ?? 0} materi
                                                </div>
                                            </div>
                                            <div className="col-span-2 px-4 py-3 sm:col-span-1">
                                                <div className="text-[10.5px] font-medium text-[var(--text-3)]">Tunggakan</div>
                                                <div
                                                    className={cn(
                                                        'mt-0.5 font-mono text-base font-semibold tabular-nums',
                                                        (active.missing_assignments_count ?? 0) > 0
                                                            ? 'text-[var(--danger)]'
                                                            : 'text-[var(--text)]',
                                                    )}
                                                >
                                                    {active.missing_assignments_count ?? 0}
                                                </div>
                                                <div className="font-mono text-[10px] text-[var(--text-3)]">
                                                    {(active.missing_assignments_count ?? 0) > 0 ? 'Lewat tenggat' : 'Tepat waktu'}
                                                </div>
                                            </div>
                                        </div>

                                        {/* Section 1: Academic Table for Course Grades & Attendance */}
                                        {(active.course_grades ?? []).length > 0 && (
                                            <div className="border-b border-[var(--border)] px-5 py-4 sm:px-6">
                                                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                                                    <div>
                                                        <h3 className="text-xs font-semibold text-[var(--text)]">
                                                            Nilai &amp; Kehadiran Mata Kuliah
                                                        </h3>
                                                        <p className="text-[11px] text-[var(--text-3)]">
                                                            {(active.course_grades ?? []).length} mata kuliah · {active.total_sks ?? 0} SKS aktif
                                                        </p>
                                                    </div>
                                                    <div className="no-print inline-flex rounded-lg bg-[var(--bg)] p-0.5">
                                                        <button
                                                            type="button"
                                                            onClick={() => setCourseFilter('all')}
                                                            className={cn(
                                                                'rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors',
                                                                courseFilter === 'all'
                                                                    ? 'bg-[var(--surface)] text-[var(--text)] shadow-2xs ring-1 ring-[var(--border)]'
                                                                    : 'text-[var(--text-3)] hover:text-[var(--text)]',
                                                            )}
                                                        >
                                                            Semua MK
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => setCourseFilter('attention')}
                                                            className={cn(
                                                                'rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors',
                                                                courseFilter === 'attention'
                                                                    ? 'bg-[var(--surface)] text-[var(--warning)] shadow-2xs ring-1 ring-[var(--border)]'
                                                                    : 'text-[var(--text-3)] hover:text-[var(--text)]',
                                                            )}
                                                        >
                                                            Perlu Perhatian
                                                        </button>
                                                    </div>
                                                </div>

                                                {visibleCourses.length === 0 ? (
                                                    <div className="flex items-center gap-2 rounded-lg border border-dashed border-[var(--border)] px-4 py-5 text-xs text-[var(--text-3)]">
                                                        <CheckCircle2 className="h-4 w-4 text-[var(--success)]" />
                                                        Seluruh mata kuliah memenuhi standar kehadiran (&ge; 75%) dan skor (&ge; 60).
                                                    </div>
                                                ) : (
                                                    <>
                                                        {/* Desktop Academic Table */}
                                                        <div className="hidden overflow-x-auto sm:block">
                                                            <table className="w-full text-left text-xs">
                                                                <thead>
                                                                    <tr className="border-b border-[var(--border)] text-[10.5px] font-medium text-[var(--text-3)]">
                                                                        <th className="py-2 pr-3">Mata Kuliah</th>
                                                                        <th className="w-10 py-2 px-1.5 text-center">SKS</th>
                                                                        <th className="w-16 py-2 px-1.5 text-right">Presensi</th>
                                                                        <th className="w-12 py-2 px-1.5 text-right">Tugas</th>
                                                                        <th className="w-12 py-2 px-1.5 text-right">Kuis</th>
                                                                        <th className="w-12 py-2 px-1.5 text-right">UTS</th>
                                                                        <th className="w-12 py-2 px-1.5 text-right">UAS</th>
                                                                        <th className="w-14 py-2 px-1.5 text-right">Akhir</th>
                                                                        <th className="w-20 py-2 pl-2 text-right">Mutu</th>
                                                                    </tr>
                                                                </thead>
                                                                <tbody className="divide-y divide-[var(--border)]">
                                                                    {visibleCourses.map((cg) => {
                                                                        const lowAtt = cg.presensi_score < 75;
                                                                        const lowScore = cg.final_score > 0 && cg.final_score < 60;
                                                                        const tgs = Math.round(cg.tugas_score ?? 0);
                                                                        const kuis = Math.round(cg.kuis_score ?? 0);
                                                                        const uts = Math.round(cg.uts_score ?? 0);
                                                                        const uas = Math.round(cg.uas_score ?? 0);
                                                                        return (
                                                                            <tr key={cg.id} className="group hover:bg-[var(--bg)]/55">
                                                                                <td className="py-2.5 pr-3">
                                                                                    <div className="flex items-center gap-1.5">
                                                                                        <span className="font-mono text-[10.5px] font-semibold text-[var(--text-2)]">
                                                                                            {cg.class_code}
                                                                                        </span>
                                                                                        <Link
                                                                                            href={`/classes/${cg.class_id}`}
                                                                                            className="font-medium text-[var(--text)] hover:text-[var(--accent-fg)] hover:underline"
                                                                                        >
                                                                                            {cg.course_name}
                                                                                        </Link>
                                                                                        <Link
                                                                                            href={`/classes/${cg.class_id}`}
                                                                                            className="no-print opacity-0 transition-opacity group-hover:opacity-100"
                                                                                            title="Buka kelas"
                                                                                        >
                                                                                            <ArrowUpRight className="h-3 w-3 text-[var(--text-3)]" />
                                                                                        </Link>
                                                                                    </div>
                                                                                    {cg.dosen_name && (
                                                                                        <div className="mt-0.5 text-[10.5px] text-[var(--text-3)]">
                                                                                            {cg.dosen_name}
                                                                                        </div>
                                                                                    )}
                                                                                </td>
                                                                                <td className="py-2.5 px-1.5 text-center font-mono text-[11px] text-[var(--text-2)] tabular-nums">
                                                                                    {cg.sks}
                                                                                </td>
                                                                                <td className="py-2.5 px-1.5 text-right font-mono text-[11px] tabular-nums">
                                                                                    <span
                                                                                        className={cn(
                                                                                            lowAtt
                                                                                                ? 'font-semibold text-[var(--warning)]'
                                                                                                : 'text-[var(--text-2)]',
                                                                                        )}
                                                                                    >
                                                                                        {Math.round(cg.presensi_score)}%
                                                                                    </span>
                                                                                </td>
                                                                                {[tgs, kuis, uts, uas].map((val, idx) => (
                                                                                    <td
                                                                                        key={idx}
                                                                                        className={cn(
                                                                                            'py-2.5 px-1.5 text-right font-mono text-[11px] tabular-nums',
                                                                                            val > 0 ? 'text-[var(--text-2)]' : 'text-[var(--text-3)]/55',
                                                                                        )}
                                                                                    >
                                                                                        {val}
                                                                                    </td>
                                                                                ))}
                                                                                <td className="py-2.5 px-1.5 text-right font-mono text-xs font-semibold tabular-nums">
                                                                                    <span className={lowScore ? 'text-[var(--danger)]' : 'text-[var(--text)]'}>
                                                                                        {cg.final_score.toFixed(1)}
                                                                                    </span>
                                                                                </td>
                                                                                <td className="py-2.5 pl-2 text-right">
                                                                                    <div className="inline-flex items-center justify-end gap-1.5">
                                                                                        <span
                                                                                            className={cn(
                                                                                                'inline-flex min-w-[1.6rem] items-center justify-center rounded border px-1.5 py-0.5 font-mono text-[10.5px] font-bold',
                                                                                                getLetterBadgeClass(cg.letter_grade),
                                                                                            )}
                                                                                        >
                                                                                            {cg.letter_grade}
                                                                                        </span>
                                                                                        <span className="w-9 text-left text-[10px] text-[var(--text-3)]">
                                                                                            {cg.is_published ? 'Terbit' : 'Draf'}
                                                                                        </span>
                                                                                    </div>
                                                                                </td>
                                                                            </tr>
                                                                        );
                                                                    })}
                                                                </tbody>
                                                            </table>
                                                        </div>

                                                        {/* Mobile Flush List */}
                                                        <div className="divide-y divide-[var(--border)] sm:hidden">
                                                            {visibleCourses.map((cg) => {
                                                                const lowAtt = cg.presensi_score < 75;
                                                                return (
                                                                    <div key={cg.id} className="space-y-2 py-2.5 text-xs">
                                                                        <div className="flex items-start justify-between gap-2">
                                                                            <div className="min-w-0">
                                                                                <div className="font-medium text-[var(--text)]">
                                                                                    {cg.course_name}
                                                                                </div>
                                                                                <div className="mt-0.5 font-mono text-[10.5px] text-[var(--text-3)]">
                                                                                    {cg.class_code} · {cg.sks} SKS · Presensi{' '}
                                                                                    <span className={lowAtt ? 'font-semibold text-[var(--warning)]' : ''}>
                                                                                        {Math.round(cg.presensi_score)}%
                                                                                    </span>
                                                                                </div>
                                                                            </div>
                                                                            <div className="flex shrink-0 items-center gap-1.5">
                                                                                <span className="font-mono font-semibold text-[var(--text)] tabular-nums">
                                                                                    {cg.final_score.toFixed(1)}
                                                                                </span>
                                                                                <span
                                                                                    className={cn(
                                                                                        'inline-flex min-w-[1.5rem] items-center justify-center rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold',
                                                                                        getLetterBadgeClass(cg.letter_grade),
                                                                                    )}
                                                                                >
                                                                                    {cg.letter_grade}
                                                                                </span>
                                                                            </div>
                                                                        </div>
                                                                        <div className="grid grid-cols-4 divide-x divide-[var(--border)] rounded-md border border-[var(--border)] bg-[var(--bg)]/50 text-center font-mono text-[10.5px] tabular-nums">
                                                                            <div className="py-1">
                                                                                <div className="text-[9.5px] text-[var(--text-3)]">Tugas</div>
                                                                                <div className="text-[var(--text-2)]">{Math.round(cg.tugas_score ?? 0)}</div>
                                                                            </div>
                                                                            <div className="py-1">
                                                                                <div className="text-[9.5px] text-[var(--text-3)]">Kuis</div>
                                                                                <div className="text-[var(--text-2)]">{Math.round(cg.kuis_score ?? 0)}</div>
                                                                            </div>
                                                                            <div className="py-1">
                                                                                <div className="text-[9.5px] text-[var(--text-3)]">UTS</div>
                                                                                <div className="text-[var(--text-2)]">{Math.round(cg.uts_score ?? 0)}</div>
                                                                            </div>
                                                                            <div className="py-1">
                                                                                <div className="text-[9.5px] text-[var(--text-3)]">UAS</div>
                                                                                <div className="text-[var(--text-2)]">{Math.round(cg.uas_score ?? 0)}</div>
                                                                            </div>
                                                                        </div>
                                                                    </div>
                                                                );
                                                            })}
                                                        </div>
                                                    </>
                                                )}
                                            </div>
                                        )}

                                        {/* Section 2: Advising Notes & Collapsible Composer */}
                                        <div className="flex-1 px-5 py-4 sm:px-6">
                                            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                                                <div>
                                                    <h3 className="text-xs font-semibold text-[var(--text)]">
                                                        Riwayat Catatan Perwalian ({active.notes.length})
                                                    </h3>
                                                    <p className="text-[11px] text-[var(--text-3)]">
                                                        Dokumentasi sesi konsultasi dan tindak lanjut akademik
                                                    </p>
                                                </div>
                                                {canManageAdvising && (
                                                    <button
                                                        type="button"
                                                        onClick={() => setComposerOpen((v) => !v)}
                                                        className={cn(
                                                            'no-print inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors',
                                                            composerOpen
                                                                ? 'border border-[var(--border)] bg-[var(--bg)] text-[var(--text-2)]'
                                                                : 'bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)]',
                                                        )}
                                                    >
                                                        {composerOpen ? (
                                                            <>
                                                                <X className="h-3.5 w-3.5" />
                                                                Tutup Form
                                                            </>
                                                        ) : (
                                                            <>
                                                                <MessageSquarePlus className="h-3.5 w-3.5" />
                                                                Catat Bimbingan
                                                            </>
                                                        )}
                                                    </button>
                                                )}
                                            </div>

                                            {canManageAdvising && composerOpen && (
                                                <form
                                                    onSubmit={handleSaveNote}
                                                    className="no-print mb-4 space-y-3 rounded-lg border border-[var(--border)] bg-[var(--bg)]/60 p-3.5"
                                                >
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        <span className="text-[10.5px] text-[var(--text-3)]">Topik cepat:</span>
                                                        {QUICK_TOPICS.map((preset) => (
                                                            <button
                                                                key={preset.label}
                                                                type="button"
                                                                onClick={() => {
                                                                    setTopic(preset.topic);
                                                                    setRisk(preset.risk);
                                                                }}
                                                                className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--text-2)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                                            >
                                                                {preset.label}
                                                            </button>
                                                        ))}
                                                    </div>

                                                    <div className="grid gap-2.5 sm:grid-cols-12">
                                                        <input
                                                            type="text"
                                                            required
                                                            placeholder="Topik perwalian (mis. Evaluasi Presensi & Progres Studi)..."
                                                            value={topic}
                                                            onChange={(e) => setTopic(e.target.value)}
                                                            className="h-9 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs sm:col-span-7"
                                                        />

                                                        <div className="grid grid-cols-3 gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/70 p-0.5 sm:col-span-5">
                                                            {(
                                                                [
                                                                    { value: 'normal', label: 'Normal', cls: 'text-[var(--success)]' },
                                                                    { value: 'pantau', label: 'Pantau', cls: 'text-[var(--warning)]' },
                                                                    { value: 'prioritas', label: 'Prioritas', cls: 'text-[var(--danger)]' },
                                                                ] as const
                                                            ).map((opt) => (
                                                                <button
                                                                    key={opt.value}
                                                                    type="button"
                                                                    onClick={() => setRisk(opt.value)}
                                                                    className={cn(
                                                                        'rounded-md text-[11px] font-medium transition-colors',
                                                                        risk === opt.value
                                                                            ? `bg-[var(--surface)] shadow-2xs ${opt.cls}`
                                                                            : 'text-[var(--text-2)]',
                                                                    )}
                                                                >
                                                                    {opt.label}
                                                                </button>
                                                            ))}
                                                        </div>
                                                    </div>

                                                    <textarea
                                                        required
                                                        rows={3}
                                                        placeholder="Tuliskan hasil diskusi, kendala akademik mahasiswa, serta target tindak lanjut..."
                                                        value={note}
                                                        onChange={(e) => setNote(e.target.value)}
                                                        className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2.5 text-xs leading-relaxed"
                                                    />

                                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                                        <span className="text-[11px] text-[var(--text-3)]">
                                                            Mahasiswa akan menerima notifikasi ringkas dari catatan PA ini.
                                                        </span>
                                                        <div className="flex items-center gap-2">
                                                            <button
                                                                type="button"
                                                                onClick={() => setComposerOpen(false)}
                                                                className="h-8 rounded-lg border border-[var(--border)] px-3 text-xs text-[var(--text-2)]"
                                                            >
                                                                Batal
                                                            </button>
                                                            <button
                                                                type="submit"
                                                                disabled={submitting}
                                                                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
                                                            >
                                                                <Plus className="h-3.5 w-3.5" />
                                                                {submitting ? 'Menyimpan...' : 'Simpan Catatan PA'}
                                                            </button>
                                                        </div>
                                                    </div>
                                                </form>
                                            )}

                                            {active.notes.length === 0 ? (
                                                <div className="flex items-center justify-between gap-2 rounded-lg border border-dashed border-[var(--border)] px-4 py-5 text-xs text-[var(--text-3)]">
                                                    <span className="inline-flex items-center gap-2">
                                                        <BookOpen className="h-4 w-4 shrink-0" />
                                                        Belum ada riwayat catatan perwalian untuk mahasiswa ini.
                                                    </span>
                                                    {canManageAdvising && !composerOpen && (
                                                        <button
                                                            type="button"
                                                            onClick={() => setComposerOpen(true)}
                                                            className="no-print shrink-0 font-medium text-[var(--accent-fg)] hover:underline"
                                                        >
                                                            + Tulis catatan pertama
                                                        </button>
                                                    )}
                                                </div>
                                            ) : (
                                                <div className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)]">
                                                    {active.notes.map((n) => {
                                                        const canDeleteNote =
                                                            canManageAdvising &&
                                                            (isAcademicLeader || Number(n.advisor_id ?? 0) === currentUserId);
                                                        return (
                                                            <div key={n.id} className="p-3.5">
                                                                <div className="flex items-start justify-between gap-2">
                                                                    <div className="min-w-0">
                                                                        <div className="text-xs font-semibold text-[var(--text)]">
                                                                            {n.topic}
                                                                        </div>
                                                                        <div className="mt-0.5 text-[10.5px] text-[var(--text-3)]">
                                                                            {n.advisor?.name ?? 'Dosen PA'} · {formatDateTimeId(n.created_at)}
                                                                        </div>
                                                                    </div>
                                                                    <div className="flex shrink-0 items-center gap-1.5">
                                                                        <StatusBadge status={n.risk_level} />
                                                                        {canDeleteNote && (
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => setNoteToDelete(n)}
                                                                                className="no-print inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--text-3)] transition-colors hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                                                                                title="Hapus catatan"
                                                                                aria-label={`Hapus catatan ${n.topic}`}
                                                                            >
                                                                                <Trash2 className="h-3.5 w-3.5" />
                                                                            </button>
                                                                        )}
                                                                    </div>
                                                                </div>
                                                                <p className="mt-2 whitespace-pre-line text-xs leading-relaxed text-[var(--text-2)]">
                                                                    {n.note}
                                                                </p>
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            )}
                                        </div>

                                        {/* Print-only Signature Footer */}
                                        <div className="hidden grid-cols-2 gap-8 px-6 pt-6 text-xs text-slate-800 print:grid">
                                            <div>
                                                <div>Mahasiswa Bimbingan,</div>
                                                <div className="mt-14 font-semibold underline">{active.name}</div>
                                                <div className="font-mono text-[11px]">NIM. {active.identifier}</div>
                                            </div>
                                            <div>
                                                <div>Dosen Pembimbing Akademik,</div>
                                                <div className="mt-14 font-semibold underline">
                                                    {active.advisor_name ?? active.notes[0]?.advisor?.name ?? '______________________'}
                                                </div>
                                                <div className="text-[11px]">Politeknik Mardira Indonesia</div>
                                            </div>
                                        </div>
                                    </>
                                )}
                            </div>
                        </section>
                    </>
                )}
            </div>

            <ConfirmDialog
                open={Boolean(noteToDelete)}
                title="Hapus Catatan Perwalian?"
                description={
                    noteToDelete
                        ? `Catatan "${noteToDelete.topic}" akan dihapus permanen dari riwayat bimbingan.`
                        : ''
                }
                confirmLabel="Hapus Catatan"
                danger
                onConfirm={handleConfirmDeleteNote}
                onCancel={() => setNoteToDelete(null)}
            />
        </AppShell>
    );
}
