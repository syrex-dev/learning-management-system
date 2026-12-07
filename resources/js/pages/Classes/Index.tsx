import React, { useDeferredValue, useMemo, useState } from 'react';
import { Head, Link, usePage } from '@inertiajs/react';
import { BookOpen, ClipboardCheck, LayoutGrid, List, MapPin, Radio, Search, Users } from 'lucide-react';
import AppShell from '@/layouts/AppShell';
import { CourseCodeBadge, PageHeader, Pagination, ProgressRing, Select, StatusBadge, cn, useClientPagination } from '@/components/ui';
import type { SharedProps } from '@/types/lms';

interface ClassItem {
    id: number;
    code: string;
    section_name: string;
    course_code: string;
    course_name: string;
    sks: number;
    prodi: string;
    dosen_name: string;
    schedule: string;
    room: string;
    students_count: number;
    rps_status: string;
    completed_sessions: number;
    total_sessions: number;
    assignments_count?: number;
    quizzes_count?: number;
    materials_count?: number;
    ungraded_submissions_count?: number;
    pending_essays_count?: number;
    open_attendance_count?: number;
}

export default function ClassesIndex({ classes }: { classes: ClassItem[] }) {
    const { props } = usePage<SharedProps>();
    const role = props.auth.user?.role ?? 'mahasiswa';
    const isMahasiswa = role === 'mahasiswa';
    const isKaprodi = role === 'kaprodi';
    const [search, setSearch] = useState('');
    const deferredSearch = useDeferredValue(search);
    const [statusFilter, setStatusFilter] = useState<'semua' | 'disetujui' | 'diajukan' | 'draf'>('semua');
    const [prodiFilter, setProdiFilter] = useState<string>('semua');
    const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');

    const prodiOptions = useMemo(
        () => Array.from(new Set(classes.map((c) => c.prodi).filter(Boolean))).sort(),
        [classes],
    );

    const staffSummary = useMemo(() => {
        if (isMahasiswa) return null;
        let approved = 0;
        let pendingReview = 0;
        let pendingGrading = 0;
        let openAtt = 0;
        let totalStudents = 0;
        classes.forEach((c) => {
            if (c.rps_status === 'disetujui') approved += 1;
            if (c.rps_status === 'diajukan') pendingReview += 1;
            pendingGrading += (c.ungraded_submissions_count ?? 0) + (c.pending_essays_count ?? 0);
            openAtt += c.open_attendance_count ?? 0;
            totalStudents += c.students_count ?? 0;
        });
        return { approved, pendingReview, pendingGrading, openAtt, totalStudents };
    }, [classes, isMahasiswa]);

    const filtered = useMemo(() => {
        const q = deferredSearch.toLowerCase().trim();
        const urgencyRank = (status: string) => {
            if (status === 'diajukan') return 0;
            if (status === 'perlu_revisi') return 1;
            if (status === 'draf') return 2;
            return 3;
        };
        const rows = classes.filter((c) => {
            const matchesSearch =
                !q ||
                c.course_name.toLowerCase().includes(q) ||
                c.code.toLowerCase().includes(q) ||
                c.dosen_name.toLowerCase().includes(q) ||
                c.prodi.toLowerCase().includes(q);
            const matchesStatus =
                isMahasiswa || statusFilter === 'semua'
                    ? true
                    : statusFilter === 'draf'
                      ? c.rps_status === 'draf' || c.rps_status === 'perlu_revisi'
                      : c.rps_status === statusFilter;
            const matchesProdi = isMahasiswa || prodiFilter === 'semua' ? true : c.prodi === prodiFilter;
            return matchesSearch && matchesStatus && matchesProdi;
        });
        if (!isKaprodi) return rows;
        return [...rows].sort((a, b) => urgencyRank(a.rps_status) - urgencyRank(b.rps_status));
    }, [classes, deferredSearch, statusFilter, prodiFilter, isMahasiswa, isKaprodi]);

    const pendingRpsClasses = useMemo(
        () => (isKaprodi ? classes.filter((c) => c.rps_status === 'diajukan') : []),
        [classes, isKaprodi],
    );

    const {
        page,
        setPage,
        pageSize,
        setPageSize,
        totalItems,
        totalPages,
        pagedItems: pagedClasses,
    } = useClientPagination(filtered, 12);

    return (
        <AppShell>
            <Head title={isMahasiswa ? 'Mata Kuliah Saya' : isKaprodi ? 'Monitoring Kelas & Validasi RPS' : 'Ruang Kuliah & RPS'} />

            <div className="space-y-4 py-1">
                <PageHeader
                    breadcrumbs={[
                        { label: 'Beranda', href: '/dashboard' },
                        { label: isMahasiswa ? 'Mata Kuliah Saya' : 'Ruang Kuliah & RPS' },
                    ]}
                    title={
                        isMahasiswa
                            ? 'Mata Kuliah & Ruang Belajar'
                            : isKaprodi
                              ? 'Monitoring Kelas & Validasi RPS'
                              : 'Ruang Kuliah 16 Pertemuan'
                    }
                    description={
                        isKaprodi
                            ? 'Pantau kesiapan RPS, validasi bobot penilaian, serta progres pengajaran lintas kelas.'
                            : !isMahasiswa
                              ? 'Kelola pertemuan, materi ajar, rubrik tugas, kuis daring, dan presensi kelas.'
                              : undefined
                    }
                    showDescription={!isMahasiswa}
                    actions={
                        <div className="relative w-full sm:w-64">
                            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-[var(--text-3)]" />
                            <input
                                type="search"
                                value={search}
                                onChange={(e) => {
                                    setSearch(e.target.value);
                                    setPage(1);
                                }}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') e.preventDefault();
                                }}
                                placeholder="Cari kelas, prodi, atau dosen..."
                                className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] pr-3 pl-9 text-xs text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
                            />
                        </div>
                    }
                />

                {!isMahasiswa && staffSummary && (
                    <div className="grid grid-cols-2 divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--surface)] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                        <div className="px-4 py-3">
                            <div className="text-[11px] font-medium text-[var(--text-3)]">
                                {isKaprodi ? 'Total Kelas Prodi' : 'Kelas Diampu'}
                            </div>
                            <div className="mt-0.5 flex items-baseline gap-2">
                                <span className="font-mono text-lg font-semibold text-[var(--text)] tabular-nums">{classes.length}</span>
                                <span className="text-[11px] text-[var(--text-3)] tabular-nums">{staffSummary.totalStudents} mhs</span>
                            </div>
                        </div>
                        <div className="px-4 py-3">
                            <div className="text-[11px] font-medium text-[var(--text-3)]">Status Validasi RPS</div>
                            <div className="mt-0.5 flex items-baseline gap-2">
                                <span className="font-mono text-lg font-semibold text-[var(--success)] tabular-nums">
                                    {staffSummary.approved}/{classes.length}
                                </span>
                                {staffSummary.pendingReview > 0 && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setStatusFilter('diajukan');
                                            setPage(1);
                                        }}
                                        className="rounded bg-[var(--warning-soft)] px-1.5 py-0.5 text-[10.5px] font-semibold text-[var(--warning)] hover:underline"
                                    >
                                        {staffSummary.pendingReview} tunggu review
                                    </button>
                                )}
                            </div>
                        </div>
                        <div className="px-4 py-3">
                            <div className="text-[11px] font-medium text-[var(--text-3)]">Antrean Penilaian</div>
                            <div className="mt-0.5 flex items-baseline gap-2">
                                <span
                                    className={cn(
                                        'font-mono text-lg font-semibold tabular-nums',
                                        staffSummary.pendingGrading > 0 ? 'text-[var(--warning)]' : 'text-[var(--text)]',
                                    )}
                                >
                                    {staffSummary.pendingGrading}
                                </span>
                                <span className="text-[11px] text-[var(--text-3)]">tugas &amp; esai</span>
                            </div>
                        </div>
                        <div className="px-4 py-3">
                            <div className="text-[11px] font-medium text-[var(--text-3)]">Presensi Terbuka</div>
                            <div className="mt-0.5 flex items-baseline gap-2">
                                <span
                                    className={cn(
                                        'font-mono text-lg font-semibold tabular-nums',
                                        staffSummary.openAtt > 0 ? 'text-[var(--accent-fg)]' : 'text-[var(--text)]',
                                    )}
                                >
                                    {staffSummary.openAtt}
                                </span>
                                <span className="text-[11px] text-[var(--text-3)]">sesi aktif</span>
                            </div>
                        </div>
                    </div>
                )}

                {isKaprodi && pendingRpsClasses.length > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[color-mix(in_srgb,var(--warning)_45%,var(--border))] bg-[var(--warning-soft)]/45 px-4 py-3 text-xs">
                        <div className="min-w-0">
                            <span className="font-semibold text-[var(--warning)]">
                                {pendingRpsClasses.length} RPS Menunggu Validasi Anda:
                            </span>{' '}
                            <span className="text-[var(--text)]">
                                {pendingRpsClasses.map((c) => `${c.code} (${c.course_name})`).join(', ')}
                            </span>
                        </div>
                        <Link
                            href={`/classes/${pendingRpsClasses[0].id}?tab=rps`}
                            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-[var(--accent)] px-3 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
                        >
                            Validasi {pendingRpsClasses[0].code} Sekarang →
                        </Link>
                    </div>
                )}

                {/* Filter Bar (RPS + Prodi + View Toggle for Dosen/Kaprodi/Admin) */}
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                    {isMahasiswa ? (
                        <div className="text-xs font-semibold text-[var(--text-2)]">
                            Daftar Mata Kuliah Terdaftar ({classes.length})
                        </div>
                    ) : (
                        <div className="flex flex-wrap items-center gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                                {(
                                    [
                                        ['semua', `Semua (${classes.length})`],
                                        ['disetujui', 'RPS Disetujui'],
                                        ['diajukan', 'Menunggu Review'],
                                        ['draf', 'Draf / Revisi'],
                                    ] as const
                                ).map(([id, label]) => (
                                    <button
                                        key={id}
                                        type="button"
                                        onClick={() => {
                                            setStatusFilter(id);
                                            setPage(1);
                                        }}
                                        className={cn(
                                            'h-8 rounded-lg px-3 text-xs font-medium transition-colors',
                                            statusFilter === id
                                                ? 'bg-[var(--accent)] text-white'
                                                : 'border border-[var(--border)] bg-[var(--surface)] text-[var(--text-2)] hover:text-[var(--text)]',
                                        )}
                                    >
                                        {label}
                                    </button>
                                ))}
                            </div>
                            {prodiOptions.length > 1 && (
                                <Select
                                    value={prodiFilter}
                                    onChange={(e) => {
                                        setProdiFilter(e.target.value);
                                        setPage(1);
                                    }}
                                    aria-label="Filter Program Studi"
                                    className="h-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs"
                                >
                                    <option value="semua">Semua Program Studi</option>
                                    {prodiOptions.map((p) => (
                                        <option key={p} value={p}>
                                            {p}
                                        </option>
                                    ))}
                                </Select>
                            )}
                        </div>
                    )}
                    <div className="flex items-center gap-2.5">
                        <span className="font-mono text-[11px] text-[var(--text-3)] tabular-nums">
                            {filtered.length} dari {classes.length} kelas
                        </span>
                        {!isMahasiswa && (
                            <div className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--surface)] p-0.5">
                                <button
                                    type="button"
                                    onClick={() => setViewMode('grid')}
                                    aria-label="Tampilan Kartu"
                                    className={cn(
                                        'inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-medium transition-colors',
                                        viewMode === 'grid'
                                            ? 'bg-[var(--accent-soft)] text-[var(--accent-fg)]'
                                            : 'text-[var(--text-3)] hover:text-[var(--text)]',
                                    )}
                                >
                                    <LayoutGrid className="h-3.5 w-3.5" />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setViewMode('table')}
                                    aria-label="Tampilan Tabel"
                                    className={cn(
                                        'inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-medium transition-colors',
                                        viewMode === 'table'
                                            ? 'bg-[var(--accent-soft)] text-[var(--accent-fg)]'
                                            : 'text-[var(--text-3)] hover:text-[var(--text)]',
                                    )}
                                >
                                    <List className="h-3.5 w-3.5" />
                                </button>
                            </div>
                        )}
                    </div>
                </div>

                {filtered.length === 0 ? (
                    <div className="card-surface flex flex-col items-center justify-center rounded-xl p-10 text-center">
                        <BookOpen className="mb-2.5 h-7 w-7 text-[var(--text-3)]" />
                        <p className="text-sm font-medium text-[var(--text)]">Tidak ada kelas yang cocok dengan filter pencarian.</p>
                        <button
                            type="button"
                            onClick={() => {
                                setSearch('');
                                setStatusFilter('semua');
                                setProdiFilter('semua');
                            }}
                            className="mt-3 rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-medium text-[var(--accent-fg)] hover:border-[var(--accent)]"
                        >
                            Reset Filter
                        </button>
                    </div>
                ) : (
                    <>
                    {!isMahasiswa && viewMode === 'table' ? (
                        <div className="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)]">
                            <table className="w-full text-left text-xs">
                                <thead>
                                    <tr className="border-b border-[var(--border)] bg-[var(--surface-2)]/40 text-[11px] text-[var(--text-3)]">
                                        <th className="px-4 py-2.5 font-medium">Kelas</th>
                                        <th className="px-4 py-2.5 font-medium">Mata Kuliah &amp; Pengampu</th>
                                        <th className="px-4 py-2.5 font-medium">Jadwal &amp; Ruang</th>
                                        <th className="px-4 py-2.5 text-center font-medium">Mhs</th>
                                        <th className="px-4 py-2.5 text-center font-medium">Konten</th>
                                        <th className="px-4 py-2.5 text-center font-medium">Antrean Nilai</th>
                                        <th className="px-4 py-2.5 font-medium">RPS</th>
                                        <th className="px-4 py-2.5 text-right font-medium">Aksi</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-[var(--border)]">
                                    {pagedClasses.map((cls) => {
                                        const pendingCount = (cls.ungraded_submissions_count ?? 0) + (cls.pending_essays_count ?? 0);
                                        return (
                                            <tr key={`tbl-${cls.id}`} className="transition-colors hover:bg-[var(--bg)]/60">
                                                <td className="px-4 py-3 whitespace-nowrap">
                                                    <CourseCodeBadge code={cls.code} />
                                                </td>
                                                <td className="px-4 py-3">
                                                    <div className="font-semibold text-[var(--text)]">{cls.course_name}</div>
                                                    <div className="mt-0.5 text-[11px] text-[var(--text-3)]">
                                                        {cls.dosen_name} · {cls.prodi} ({cls.sks} SKS)
                                                    </div>
                                                </td>
                                                <td className="px-4 py-3 text-[11px] text-[var(--text-2)] whitespace-nowrap">
                                                    <div>{cls.schedule}</div>
                                                    <div className="text-[var(--text-3)]">{cls.room}</div>
                                                </td>
                                                <td className="px-4 py-3 text-center font-mono font-semibold tabular-nums">
                                                    {cls.students_count}
                                                </td>
                                                <td className="px-4 py-3 text-center font-mono text-[11px] text-[var(--text-2)] whitespace-nowrap tabular-nums">
                                                    {cls.materials_count ?? 0}M · {cls.assignments_count ?? 0}T · {cls.quizzes_count ?? 0}K
                                                </td>
                                                <td className="px-4 py-3 text-center whitespace-nowrap">
                                                    {pendingCount > 0 ? (
                                                        <span className="inline-flex rounded bg-[var(--warning-soft)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--warning)] tabular-nums">
                                                            {pendingCount} perlu dinilai
                                                        </span>
                                                    ) : (
                                                        <span className="font-mono text-[11px] text-[var(--text-3)]">Tuntas</span>
                                                    )}
                                                </td>
                                                <td className="px-4 py-3 whitespace-nowrap">
                                                    <StatusBadge status={cls.rps_status} />
                                                </td>
                                                <td className="px-4 py-3 text-right whitespace-nowrap">
                                                    <Link
                                                        href={
                                                            isKaprodi && cls.rps_status === 'diajukan'
                                                                ? `/classes/${cls.id}?tab=rps`
                                                                : `/classes/${cls.id}`
                                                        }
                                                        className="inline-flex items-center rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-fg)] hover:border-[var(--accent)]"
                                                    >
                                                        {isKaprodi && cls.rps_status === 'diajukan' ? 'Validasi RPS →' : 'Kelola →'}
                                                    </Link>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    ) : (
                    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                        {pagedClasses.map((cls) => {
                            const pct = Math.round((cls.completed_sessions / Math.max(1, cls.total_sessions)) * 100);
                            const pendingGrading = (cls.ungraded_submissions_count ?? 0) + (cls.pending_essays_count ?? 0);
                            const needsRpsAction = isKaprodi && (cls.rps_status === 'diajukan' || cls.rps_status === 'perlu_revisi');
                            return (
                                <Link
                                    key={cls.id}
                                    href={needsRpsAction ? `/classes/${cls.id}?tab=rps` : `/classes/${cls.id}`}
                                    className="card-surface interactive-card course-card group relative flex h-full flex-col rounded-xl"
                                >
                                    <div className="relative z-[1] flex flex-1 flex-col justify-between p-4">
                                        <div>
                                            <div className="flex items-center justify-between gap-2">
                                                <CourseCodeBadge code={cls.code} />
                                                {isMahasiswa ? (
                                                    <span className="rounded-md border border-[var(--border)] bg-[var(--surface-2)]/70 px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--text-2)]">
                                                        {cls.sks} SKS
                                                    </span>
                                                ) : (
                                                    <StatusBadge status={cls.rps_status} />
                                                )}
                                            </div>
                                            <div className="mt-2.5 flex items-start justify-between gap-2.5">
                                                <div className="min-w-0">
                                                    <h2 className="line-clamp-2 min-h-[2.5rem] text-[14px] font-semibold leading-snug text-[var(--text)] group-hover:text-[var(--accent-fg)]">
                                                        {cls.course_name}
                                                    </h2>
                                                    <p className="mt-0.5 text-xs text-[var(--text-2)]">
                                                        {cls.dosen_name}
                                                        {!isMahasiswa && <span className="text-[var(--text-3)]"> · {cls.sks} SKS</span>}
                                                    </p>
                                                </div>
                                                {isMahasiswa && <ProgressRing percent={pct} color="var(--accent)" />}
                                            </div>

                                            <div className="mt-3 space-y-1 text-[11px] text-[var(--text-3)]">
                                                <div className="flex items-start gap-1.5">
                                                    <BookOpen className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                                    <span className="leading-snug">
                                                        {isMahasiswa ? cls.section_name : `${cls.prodi} · ${cls.section_name}`}
                                                    </span>
                                                </div>
                                                <div className="flex items-start gap-1.5">
                                                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                                    <span className="leading-snug">
                                                        {cls.schedule} ({cls.room})
                                                    </span>
                                                </div>
                                                <div className="flex items-center gap-1.5">
                                                    <Users className="h-3.5 w-3.5 shrink-0" />
                                                    <span>{cls.students_count} Mahasiswa Terdaftar</span>
                                                </div>
                                            </div>

                                            {!isMahasiswa && (
                                                <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[10.5px]">
                                                    <span className="rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-0.5 font-mono text-[var(--text-2)] tabular-nums">
                                                        {cls.materials_count ?? 0} materi · {cls.assignments_count ?? 0} tugas · {cls.quizzes_count ?? 0} kuis
                                                    </span>
                                                    {pendingGrading > 0 && (
                                                        <span className="inline-flex items-center gap-1 rounded bg-[var(--warning-soft)] px-2 py-0.5 font-medium text-[var(--warning)] tabular-nums">
                                                            <ClipboardCheck className="h-3 w-3" />
                                                            {pendingGrading} perlu dinilai
                                                        </span>
                                                    )}
                                                    {(cls.open_attendance_count ?? 0) > 0 && (
                                                        <span className="inline-flex items-center gap-1 rounded bg-[var(--success-soft)] px-2 py-0.5 font-medium text-[var(--success)]">
                                                            <Radio className="h-3 w-3" />
                                                            Presensi Aktif
                                                        </span>
                                                    )}
                                                </div>
                                            )}

                                            {isMahasiswa && (
                                                <div className="mt-3">
                                                    <div className="flex items-center justify-between text-[10px] text-[var(--text-3)]">
                                                        <span>Progres Pembelajaran</span>
                                                        <span className="font-mono font-semibold text-[var(--text-2)] tabular-nums">
                                                            {cls.completed_sessions}/{cls.total_sessions} Sesi
                                                        </span>
                                                    </div>
                                                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-2)]">
                                                        <div
                                                            className="h-full rounded-full bg-[var(--accent)] transition-all"
                                                            style={{ width: `${pct}%` }}
                                                        />
                                                    </div>
                                                </div>
                                            )}
                                        </div>

                                        <div className="mt-3.5 flex items-center justify-between border-t border-[var(--border)] pt-2.5 text-xs font-medium text-[var(--accent-fg)]">
                                            <span>
                                                {isMahasiswa
                                                    ? 'Buka Ruang Kuliah (16 Sesi)'
                                                    : isKaprodi
                                                      ? cls.rps_status === 'diajukan'
                                                          ? 'Validasi RPS Sekarang'
                                                          : cls.rps_status === 'perlu_revisi'
                                                            ? 'Tinjau Revisi RPS'
                                                            : 'Pantau Kelas & Audit'
                                                      : 'Kelola Ruang Kuliah & RPS'}
                                            </span>
                                            <span className="transition-transform group-hover:translate-x-0.5">→</span>
                                        </div>
                                    </div>
                                </Link>
                            );
                        })}
                    </div>
                    )}
                    {totalPages > 1 && (
                        <Pagination
                            page={page}
                            totalPages={totalPages}
                            totalItems={totalItems}
                            pageSize={pageSize}
                            onPageChange={setPage}
                            onPageSizeChange={setPageSize}
                            pageSizeOptions={[9, 12, 24]}
                            itemLabel="kelas"
                        />
                    )}
                    </>
                )}
            </div>
        </AppShell>
    );
}
