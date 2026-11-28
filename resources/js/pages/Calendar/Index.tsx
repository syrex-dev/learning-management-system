import React, { useMemo, useState } from 'react';
import { Head, Link } from '@inertiajs/react';
import { BookOpen, Calendar, ChevronLeft, ChevronRight, Clock, Download, MapPin, Settings2 } from 'lucide-react';
import AppShell from '@/layouts/AppShell';
import { PageHeader, SectionCard, StatusBadge, cn, formatDateId, formatDateTimeId } from '@/components/ui';

interface CalendarEventItem {
    id?: number;
    kind: 'akademik' | 'tugas' | 'kuis' | 'kuliah';
    category?: string;
    category_label?: string;
    title: string;
    class_code: string;
    course_name: string;
    date_at: string;
    end_date?: string;
    is_holiday?: boolean;
    url: string;
}

interface Props {
    classes: Array<{
        id: number;
        code: string;
        schedule_day: string;
        schedule_time: string;
        room: string;
        course: { name: string; sks: number };
        dosen: { name: string };
    }>;
    events: CalendarEventItem[];
    canManageCalendar?: boolean;
}

const DAY_ORDER: Record<string, number> = {
    Senin: 1,
    Selasa: 2,
    Rabu: 3,
    Kamis: 4,
    Jumat: 5,
    Sabtu: 6,
};

const WEEK_LABELS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

function toDateKey(dateAt: string): string {
    return dateAt.slice(0, 10);
}

function expandDateRange(startYmd: string, endYmd?: string): string[] {
    const start = toDateKey(startYmd);
    const end = endYmd ? toDateKey(endYmd) : start;
    if (!end || end <= start) return [start];

    const out: string[] = [];
    const cursor = new Date(`${start}T00:00:00Z`);
    const last = new Date(`${end}T00:00:00Z`);
    let guard = 0;
    while (cursor <= last && guard < 90) {
        out.push(cursor.toISOString().slice(0, 10));
        cursor.setUTCDate(cursor.getUTCDate() + 1);
        guard++;
    }
    return out;
}

export default function CalendarIndex({ classes, events, canManageCalendar = false }: Props) {
    const [kindFilter, setKindFilter] = useState<'semua' | 'akademik' | 'tugas' | 'kuis' | 'kuliah'>('semua');
    const [mobileSection, setMobileSection] = useState<'timeline' | 'schedule'>('timeline');
    const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);
    const [showAllEvents, setShowAllEvents] = useState(false);

    // Anchor initial month to the earliest upcoming event (or today)
    const initialAnchor = useMemo(() => {
        const firstDate = events.find((e) => e.date_at)?.date_at;
        const parsed = firstDate ? new Date(firstDate) : new Date();
        return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
    }, [events]);

    const [monthCursor, setMonthCursor] = useState<Date>(
        () => new Date(initialAnchor.getFullYear(), initialAnchor.getMonth(), 1),
    );

    const sortedClasses = [...classes].sort(
        (a, b) => (DAY_ORDER[a.schedule_day] ?? 9) - (DAY_ORDER[b.schedule_day] ?? 9),
    );

    const eventsByDate = useMemo(() => {
        const map: Record<string, { akademik: number; tugas: number; kuis: number; kuliah: number }> = {};
        events.forEach((ev) => {
            const keys = ev.kind === 'akademik' ? expandDateRange(ev.date_at, ev.end_date) : [toDateKey(ev.date_at)];
            keys.forEach((key) => {
                if (!map[key]) map[key] = { akademik: 0, tugas: 0, kuis: 0, kuliah: 0 };
                map[key][ev.kind]++;
            });
        });
        return map;
    }, [events]);

    // Prioritize urgent Tugas & Kuis first when showing "Semua", then Akademik & Kuliah chronologically
    const filteredEvents = useMemo(() => {
        const priority: Record<string, number> = { tugas: 1, kuis: 2, akademik: 3, kuliah: 4 };
        return events
            .filter((ev) => {
                const matchKind = kindFilter === 'semua' ? true : ev.kind === kindFilter;
                if (!selectedDateKey) return matchKind;
                const start = toDateKey(ev.date_at);
                const end = ev.end_date ? toDateKey(ev.end_date) : start;
                const matchDate = selectedDateKey >= start && selectedDateKey <= end;
                return matchKind && matchDate;
            })
            .sort((a, b) => {
                if (kindFilter === 'semua' && !selectedDateKey && priority[a.kind] !== priority[b.kind]) {
                    return priority[a.kind] - priority[b.kind];
                }
                return a.date_at.localeCompare(b.date_at);
            });
    }, [events, kindFilter, selectedDateKey]);

    const visibleEvents =
        showAllEvents || selectedDateKey || kindFilter !== 'semua'
            ? filteredEvents
            : filteredEvents.slice(0, 10);

    const calendarCells = useMemo(() => {
        const year = monthCursor.getFullYear();
        const month = monthCursor.getMonth();
        const firstDay = new Date(year, month, 1);
        const daysInMonth = new Date(year, month + 1, 0).getDate();
        // Convert JS Sun=0..Sat=6 -> Mon=0..Sun=6
        const leadingBlanks = (firstDay.getDay() + 6) % 7;

        const cells: Array<{ key: string; day: number } | null> = [];
        for (let i = 0; i < leadingBlanks; i++) cells.push(null);
        for (let d = 1; d <= daysInMonth; d++) {
            const mStr = String(month + 1).padStart(2, '0');
            const dStr = String(d).padStart(2, '0');
            cells.push({ key: `${year}-${mStr}-${dStr}`, day: d });
        }
        return cells;
    }, [monthCursor]);

    const monthTitle = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(monthCursor);
    const counts = useMemo(
        () => ({
            akademik: events.filter((e) => e.kind === 'akademik').length,
            tugas: events.filter((e) => e.kind === 'tugas').length,
            kuis: events.filter((e) => e.kind === 'kuis').length,
            kuliah: events.filter((e) => e.kind === 'kuliah').length,
        }),
        [events],
    );

    return (
        <AppShell>
            <Head title="Kalender & Jadwal Terpadu" />

            <div className="w-full min-w-0 space-y-4 py-1 sm:space-y-6 sm:py-2">
                <PageHeader
                    breadcrumbs={[
                        { label: 'Beranda', href: '/dashboard' },
                        { label: 'Kalender & Jadwal' },
                    ]}
                    eyebrow="Agenda Perkuliahan & Kalender Kampus"
                    title="Kalender, Jadwal & Tenggat"
                    description="Kalender akademik kampus, jadwal kuliah mingguan, tenggat tugas, dan jadwal kuis dalam satu tampilan."
                    actions={
                        <div className="flex flex-wrap items-center gap-2">
                            {canManageCalendar && (
                                <Link
                                    href="/admin/academic?tab=kalender"
                                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                                >
                                    <Settings2 className="h-3.5 w-3.5" />
                                    Kelola Kalender Akademik
                                </Link>
                            )}
                            <a
                                href="/calendar/export.ics"
                                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                            >
                                <Download className="h-3.5 w-3.5 text-[var(--accent)]" />
                                Sinkronkan Kalender (.ics)
                            </a>
                        </div>
                    }
                />

                {/* Mobile View Switcher */}
                <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1 lg:hidden">
                    <button
                        type="button"
                        onClick={() => setMobileSection('timeline')}
                        className={cn(
                            'h-9 rounded-lg px-2 text-xs font-medium transition-colors',
                            mobileSection === 'timeline' ? 'bg-[var(--accent)] text-white' : 'text-[var(--text-2)]',
                        )}
                    >
                        Tenggat &amp; Agenda ({events.length})
                    </button>
                    <button
                        type="button"
                        onClick={() => setMobileSection('schedule')}
                        className={cn(
                            'h-9 rounded-lg px-2 text-xs font-medium transition-colors',
                            mobileSection === 'schedule' ? 'bg-[var(--accent)] text-white' : 'text-[var(--text-2)]',
                        )}
                    >
                        Jadwal Kuliah ({sortedClasses.length})
                    </button>
                </div>

                <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
                    {/* Left Column: Mini Month Calendar + Weekly Class Schedule (Balanced & Sticky on Desktop) */}
                    <div
                        className={cn(
                            'min-w-0 space-y-5 lg:sticky lg:top-20 lg:col-span-5 lg:block',
                            mobileSection === 'schedule' ? 'block' : 'hidden',
                        )}
                    >
                        <SectionCard
                            title={monthTitle}
                            subtitle="Pilih tanggal bertanda titik untuk menyaring agenda"
                            action={
                                <div className="flex items-center gap-1">
                                    {selectedDateKey && (
                                        <button
                                            type="button"
                                            onClick={() => setSelectedDateKey(null)}
                                            className="mr-1 rounded border border-[var(--border)] px-2 py-1 text-[10.5px] font-medium text-[var(--accent)] hover:border-[var(--accent)]"
                                        >
                                            Semua Tgl
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        aria-label="Bulan sebelumnya"
                                        onClick={() =>
                                            setMonthCursor(
                                                (prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1),
                                            )
                                        }
                                        className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--bg)] text-[var(--text-2)] hover:border-[var(--accent)]"
                                    >
                                        <ChevronLeft className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                        type="button"
                                        aria-label="Bulan berikutnya"
                                        onClick={() =>
                                            setMonthCursor(
                                                (prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1),
                                            )
                                        }
                                        className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--bg)] text-[var(--text-2)] hover:border-[var(--accent)]"
                                    >
                                        <ChevronRight className="h-3.5 w-3.5" />
                                    </button>
                                </div>
                            }
                        >
                            <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold text-[var(--text-3)]">
                                {WEEK_LABELS.map((w) => (
                                    <div key={w} className="py-1">
                                        {w}
                                    </div>
                                ))}
                            </div>
                            <div className="mt-1 grid grid-cols-7 gap-1">
                                {calendarCells.map((cell, idx) => {
                                    if (!cell) return <div key={`empty-${idx}`} className="h-9" />;
                                    const meta = eventsByDate[cell.key];
                                    const isSelected = selectedDateKey === cell.key;
                                    return (
                                        <button
                                            key={cell.key}
                                            type="button"
                                            onClick={() =>
                                                setSelectedDateKey(isSelected ? null : cell.key)
                                            }
                                            className={cn(
                                                'flex h-9 flex-col items-center justify-center rounded-lg font-mono text-xs transition-colors',
                                                isSelected
                                                    ? 'bg-[var(--accent)] font-bold text-white'
                                                    : meta
                                                      ? 'border border-[var(--border)] bg-[var(--bg)] font-semibold text-[var(--text)] hover:border-[var(--accent)]'
                                                      : 'text-[var(--text-2)] hover:bg-[var(--surface-2)]',
                                            )}
                                        >
                                            <span>{cell.day}</span>
                                            {meta && (
                                                <span className="mt-0.5 flex items-center gap-0.5">
                                                    {meta.akademik > 0 && (
                                                        <span
                                                            className={cn(
                                                                'h-1 w-1 rounded-full',
                                                                isSelected ? 'bg-white' : 'bg-[var(--danger)]',
                                                            )}
                                                        />
                                                    )}
                                                    {meta.tugas > 0 && (
                                                        <span
                                                            className={cn(
                                                                'h-1 w-1 rounded-full',
                                                                isSelected ? 'bg-white' : 'bg-[var(--warning)]',
                                                            )}
                                                        />
                                                    )}
                                                    {meta.kuis > 0 && (
                                                        <span
                                                            className={cn(
                                                                'h-1 w-1 rounded-full',
                                                                isSelected ? 'bg-white' : 'bg-[var(--accent)]',
                                                            )}
                                                        />
                                                    )}
                                                    {meta.kuliah > 0 && (
                                                        <span
                                                            className={cn(
                                                                'h-1 w-1 rounded-full',
                                                                isSelected ? 'bg-white' : 'bg-[var(--success)]',
                                                            )}
                                                        />
                                                    )}
                                                </span>
                                            )}
                                        </button>
                                    );
                                })}
                            </div>
                            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-2.5 text-[10.5px] text-[var(--text-3)]">
                                <span className="inline-flex items-center gap-1">
                                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--danger)]" /> {counts.akademik} Akademik
                                </span>
                                <span className="inline-flex items-center gap-1">
                                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--warning)]" /> {counts.tugas} Tugas
                                </span>
                                <span className="inline-flex items-center gap-1">
                                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" /> {counts.kuis} Kuis
                                </span>
                                <span className="inline-flex items-center gap-1">
                                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--success)]" /> {counts.kuliah} Sesi
                                </span>
                            </div>
                        </SectionCard>

                        <SectionCard title="Jadwal Kuliah Mingguan">
                            {sortedClasses.length === 0 ? (
                                <p className="text-xs text-[var(--text-3)]">Belum ada jadwal kuliah aktif.</p>
                            ) : (
                                <div className="space-y-2.5">
                                    {sortedClasses.map((cls) => (
                                        <Link
                                            key={cls.id}
                                            href={`/classes/${cls.id}`}
                                            className="interactive-card group block min-w-0 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 sm:p-3.5"
                                        >
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <span className="font-mono text-xs font-semibold text-[var(--accent)]">
                                                    {cls.schedule_day} · {cls.schedule_time}
                                                </span>
                                                <span className="rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 font-mono text-[10.5px] text-[var(--text-3)]">
                                                    {cls.code}
                                                </span>
                                            </div>
                                            <div className="mt-1.5 text-sm font-semibold leading-snug text-[var(--text)] transition-colors group-hover:text-[var(--accent)]">
                                                {cls.course.name}
                                            </div>
                                            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-[var(--text-2)]">
                                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                                                    <span className="inline-flex items-center gap-1">
                                                        <MapPin className="h-3 w-3 shrink-0" /> {cls.room}
                                                    </span>
                                                    <span className="inline-flex items-center gap-1">
                                                        <BookOpen className="h-3 w-3 shrink-0" /> {cls.dosen.name}
                                                    </span>
                                                </div>
                                                <span className="font-medium text-[var(--accent)] opacity-80 transition-transform group-hover:translate-x-0.5 group-hover:opacity-100">
                                                    Buka →
                                                </span>
                                            </div>
                                        </Link>
                                    ))}
                                </div>
                            )}
                        </SectionCard>
                    </div>

                    {/* Right Column: Prioritized Timeline with Balanced Height */}
                    <div className={cn('min-w-0 lg:col-span-7 lg:block', mobileSection === 'timeline' ? 'block' : 'hidden')}>
                        <SectionCard
                            title={
                                selectedDateKey
                                    ? `Agenda Tanggal ${selectedDateKey}`
                                    : 'Linimasa Tenggat & Agenda'
                            }
                            subtitle={
                                !selectedDateKey && kindFilter === 'semua'
                                    ? 'Menampilkan tugas & kuis prioritas di bagian atas'
                                    : undefined
                            }
                            action={
                                <div className="flex flex-wrap gap-1">
                                    {(
                                        [
                                            ['semua', `Semua (${events.length})`],
                                            ['akademik', `Akademik (${counts.akademik})`],
                                            ['tugas', `Tugas (${counts.tugas})`],
                                            ['kuis', `Kuis (${counts.kuis})`],
                                            ['kuliah', `Sesi (${counts.kuliah})`],
                                        ] as const
                                    ).map(([id, label]) => (
                                        <button
                                            key={id}
                                            type="button"
                                            onClick={() => setKindFilter(id)}
                                            className={cn(
                                                'h-7 rounded-md px-2.5 text-[11px] font-medium transition-colors',
                                                kindFilter === id
                                                    ? 'bg-[var(--accent)] text-white'
                                                    : 'border border-[var(--border)] bg-[var(--bg)] text-[var(--text-2)] hover:text-[var(--text)]',
                                            )}
                                        >
                                            {label}
                                        </button>
                                    ))}
                                </div>
                            }
                        >
                            {visibleEvents.length === 0 ? (
                                <p className="text-xs text-[var(--text-3)]">Tidak ada agenda untuk filter yang dipilih.</p>
                            ) : (
                                <>
                                    <div className="divide-y divide-[var(--border)]">
                                        {visibleEvents.map((ev, idx) => (
                                            <Link
                                                key={idx}
                                                href={ev.url}
                                                className="interactive-row group flex min-w-0 flex-col gap-1.5 rounded-lg border border-transparent px-2.5 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-3"
                                            >
                                                <div className="min-w-0 flex-1">
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <StatusBadge
                                                            status={
                                                                ev.kind === 'akademik'
                                                                    ? ev.is_holiday
                                                                        ? 'terlambat'
                                                                        : 'info'
                                                                    : ev.kind === 'tugas'
                                                                      ? 'terlambat'
                                                                      : ev.kind === 'kuis'
                                                                        ? 'siap_dikerjakan'
                                                                        : 'tepat_waktu'
                                                            }
                                                            labelOverride={
                                                                ev.kind === 'akademik'
                                                                    ? ev.is_holiday
                                                                        ? `Libur · ${ev.category_label ?? 'Akademik'}`
                                                                        : (ev.category_label ?? 'Agenda Akademik')
                                                                    : ev.kind === 'tugas'
                                                                      ? 'Tenggat Tugas'
                                                                      : ev.kind === 'kuis'
                                                                        ? 'Batas Kuis'
                                                                        : 'Jadwal Sesi'
                                                            }
                                                        />
                                                        <span className="font-mono text-[11px] font-semibold text-[var(--text-2)]">
                                                            {ev.class_code}
                                                        </span>
                                                    </div>
                                                    <div className="mt-1 truncate text-xs font-semibold text-[var(--text)] transition-colors group-hover:text-[var(--accent)]">
                                                        {ev.title}
                                                    </div>
                                                    <div className="truncate text-[11px] text-[var(--text-3)]">{ev.course_name}</div>
                                                </div>
                                                <div className="inline-flex shrink-0 items-center gap-1.5 font-mono text-[11px] text-[var(--text-2)] group-hover:text-[var(--accent)]">
                                                    {ev.kind === 'kuliah' || ev.kind === 'akademik' ? (
                                                        <Calendar className="h-3.5 w-3.5 shrink-0" />
                                                    ) : (
                                                        <Clock className="h-3.5 w-3.5 shrink-0" />
                                                    )}
                                                    <span>
                                                        {ev.kind === 'akademik'
                                                            ? ev.end_date && ev.end_date !== ev.date_at
                                                                ? `${formatDateId(ev.date_at)} – ${formatDateId(ev.end_date)}`
                                                                : formatDateId(ev.date_at)
                                                            : ev.date_at.includes('T')
                                                              ? formatDateTimeId(ev.date_at)
                                                              : ev.date_at}
                                                    </span>
                                                    <span className="hidden transition-transform group-hover:translate-x-0.5 sm:inline">→</span>
                                                </div>
                                            </Link>
                                        ))}
                                    </div>

                                    {!selectedDateKey && kindFilter === 'semua' && filteredEvents.length > 10 && (
                                        <div className="mt-4 flex justify-center border-t border-[var(--border)] pt-3">
                                            <button
                                                type="button"
                                                onClick={() => setShowAllEvents(!showAllEvents)}
                                                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-4 text-xs font-medium text-[var(--accent)] hover:border-[var(--accent)]"
                                            >
                                                {showAllEvents
                                                    ? 'Ringkas ke 10 Agenda Teratas'
                                                    : `Lihat Seluruh ${filteredEvents.length} Agenda`}
                                            </button>
                                        </div>
                                    )}
                                </>
                            )}
                        </SectionCard>
                    </div>
                </div>
            </div>
        </AppShell>
    );
}
