import React, { useMemo, useState } from 'react';
import { Head, Link } from '@inertiajs/react';
import { BookOpen, MapPin, Search, Users } from 'lucide-react';
import AppShell from '@/layouts/AppShell';
import { PageHeader, ProgressRing, StatusBadge, cn, getCourseTone } from '@/components/ui';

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
}

export default function ClassesIndex({ classes }: { classes: ClassItem[] }) {
    const [search, setSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState<'semua' | 'disetujui' | 'diajukan' | 'draf'>('semua');

    const filtered = useMemo(() => {
        const q = search.toLowerCase().trim();
        return classes.filter((c) => {
            const matchesSearch =
                !q ||
                c.course_name.toLowerCase().includes(q) ||
                c.code.toLowerCase().includes(q) ||
                c.dosen_name.toLowerCase().includes(q) ||
                c.prodi.toLowerCase().includes(q);
            const matchesStatus =
                statusFilter === 'semua'
                    ? true
                    : statusFilter === 'draf'
                      ? c.rps_status === 'draf' || c.rps_status === 'perlu_revisi'
                      : c.rps_status === statusFilter;
            return matchesSearch && matchesStatus;
        });
    }, [classes, search, statusFilter]);

    return (
        <AppShell>
            <Head title="Ruang Kuliah & RPS" />

            <div className="space-y-6 py-2">
                <PageHeader
                    breadcrumbs={[
                        { label: 'Beranda', href: '/dashboard' },
                        { label: 'Ruang Kuliah & RPS' },
                    ]}
                    eyebrow="Modul Kelas & Kurikulum OBE"
                    title="Ruang Kuliah Digital 16 Pertemuan"
                    description="Pilih kelas perkuliahan untuk mengakses silabus RPS tervalidasi, unduhan materi Signed URL, pengumpulan tugas rubrik, kuis, dan forum."
                    actions={
                        <div className="relative w-full sm:w-64">
                            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-[var(--text-3)]" />
                            <input
                                type="text"
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                placeholder="Cari kelas, prodi, atau dosen..."
                                className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] pr-3 pl-9 text-xs text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
                            />
                        </div>
                    }
                />

                {/* Filter Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                        {(
                            [
                                ['semua', `Semua Kelas (${classes.length})`],
                                ['disetujui', 'RPS Disetujui'],
                                ['diajukan', 'Menunggu Review'],
                                ['draf', 'Draf / Revisi'],
                            ] as const
                        ).map(([id, label]) => (
                            <button
                                key={id}
                                type="button"
                                onClick={() => setStatusFilter(id)}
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
                    <span className="font-mono text-[11px] text-[var(--text-3)] tabular-nums">
                        Menampilkan {filtered.length} dari {classes.length} kelas
                    </span>
                </div>

                {filtered.length === 0 ? (
                    <div className="card-surface rounded-xl p-10 text-center">
                        <p className="text-sm font-medium text-[var(--text)]">Tidak ada kelas yang cocok dengan filter pencarian.</p>
                        <button
                            type="button"
                            onClick={() => {
                                setSearch('');
                                setStatusFilter('semua');
                            }}
                            className="mt-3 rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-medium text-[var(--accent)] hover:border-[var(--accent)]"
                        >
                            Reset Filter
                        </button>
                    </div>
                ) : (
                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {filtered.map((cls) => {
                            const tone = getCourseTone(cls.code);
                            const pct = Math.round((cls.completed_sessions / Math.max(1, cls.total_sessions)) * 100);
                            return (
                                <Link
                                    key={cls.id}
                                    href={`/classes/${cls.id}`}
                                    className="card-surface interactive-card group relative flex flex-col justify-between overflow-hidden rounded-xl"
                                >
                                    <div className={cn('h-1.5 w-full', tone.bar)} />

                                    <div className="flex flex-1 flex-col justify-between p-5">
                                        <div>
                                            <div className="flex items-center justify-between gap-2">
                                                <span className={cn('rounded-md px-2 py-0.5 font-mono text-[11px] font-semibold', tone.soft)}>
                                                    {cls.code}
                                                </span>
                                                <StatusBadge status={cls.rps_status} />
                                            </div>
                                            <div className="mt-3 flex items-start justify-between gap-3">
                                                <div>
                                                    <h2 className="text-[15px] font-semibold leading-snug text-[var(--text)] group-hover:text-[var(--accent)]">
                                                        {cls.course_name}
                                                    </h2>
                                                    <p className="mt-1 text-xs text-[var(--text-2)]">{cls.dosen_name}</p>
                                                </div>
                                                {cls.completed_sessions > 0 && <ProgressRing percent={pct} color={tone.ring} />}
                                            </div>

                                            <div className="mt-4 space-y-1.5 text-[11px] text-[var(--text-3)]">
                                                <div className="flex items-center gap-1.5">
                                                    <BookOpen className="h-3.5 w-3.5 shrink-0" />
                                                    <span className="truncate">
                                                        {cls.prodi} · {cls.sks} SKS · {cls.section_name}
                                                    </span>
                                                </div>
                                                <div className="flex items-center gap-1.5">
                                                    <MapPin className="h-3.5 w-3.5 shrink-0" />
                                                    <span>
                                                        {cls.schedule} ({cls.room})
                                                    </span>
                                                </div>
                                                <div className="flex items-center gap-1.5">
                                                    <Users className="h-3.5 w-3.5 shrink-0" />
                                                    <span>{cls.students_count} Mahasiswa Terdaftar</span>
                                                </div>
                                            </div>

                                            {cls.completed_sessions > 0 && (
                                                <div className="mt-4">
                                                    <div className="flex items-center justify-between text-[10px] text-[var(--text-3)]">
                                                        <span>Progres Pembelajaran</span>
                                                        <span className="font-mono font-semibold text-[var(--text-2)] tabular-nums">
                                                            {cls.completed_sessions}/{cls.total_sessions} Sesi
                                                        </span>
                                                    </div>
                                                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-2)]">
                                                        <div
                                                            className={cn('h-full rounded-full transition-all', tone.bar)}
                                                            style={{ width: `${pct}%` }}
                                                        />
                                                    </div>
                                                </div>
                                            )}
                                        </div>

                                        <div className="mt-5 flex items-center justify-between border-t border-[var(--border)] pt-3 text-xs font-medium text-[var(--accent)]">
                                            <span>Buka Ruang Kuliah (16 Sesi)</span>
                                            <span className="transition-transform group-hover:translate-x-0.5">→</span>
                                        </div>
                                    </div>
                                </Link>
                            );
                        })}
                    </div>
                )}
            </div>
        </AppShell>
    );
}
