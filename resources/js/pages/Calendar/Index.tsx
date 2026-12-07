import React, { useMemo, useState } from 'react';
import { Head, Link, router, usePage } from '@inertiajs/react';
import {
    BookOpen,
    Calendar,
    Check,
    ChevronLeft,
    ChevronRight,
    Clock,
    Copy,
    Download,
    Link2,
    MapPin,
    RefreshCw,
    Settings2,
} from 'lucide-react';
import AppShell from '@/layouts/AppShell';
import {
    ConfirmDialog,
    PageHeader,
    Pagination,
    SectionCard,
    Select,
    StatusBadge,
    cn,
    formatDateId,
    formatDateTimeId,
    useClientPagination,
} from '@/components/ui';
import type { SharedProps } from '@/types/lms';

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
        section_name?: string;
        schedule_day: string;
        schedule_time: string;
        room: string;
        period?: { id: number; code: string; name: string; is_active: boolean } | null;
        cohorts?: string[];
        course: {
            name: string;
            sks: number;
            semester?: number;
            program?: { id: number; code: string; name: string } | null;
        };
        dosen: { name: string };
    }>;
    periods?: Array<{ id: number; code: string; name: string; is_active: boolean }>;
    events: CalendarEventItem[];
    canManageCalendar?: boolean;
    calendarFeedUrl?: string;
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
const JS_DAY_NAMES = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

function toLocalYmd(date: Date): string {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function formatCountdownLabel(dateAt: string, todayYmd: string): { label: string; urgent: boolean } {
    const targetKey = dateAt.slice(0, 10);
    const tMs = new Date(`${targetKey}T00:00:00Z`).getTime();
    const nMs = new Date(`${todayYmd}T00:00:00Z`).getTime();
    if (Number.isNaN(tMs) || Number.isNaN(nMs)) {
        return { label: targetKey, urgent: false };
    }
    const diffDays = Math.round((tMs - nMs) / 86_400_000);
    if (diffDays <= 0) return { label: 'Hari Ini', urgent: true };
    if (diffDays === 1) return { label: 'Besok', urgent: true };
    if (diffDays <= 7) return { label: `H-${diffDays}`, urgent: diffDays <= 3 };
    return { label: `${diffDays} hari`, urgent: false };
}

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

export default function CalendarIndex({
    classes,
    periods = [],
    events,
    canManageCalendar = false,
    calendarFeedUrl,
}: Props) {
    const [copiedFeed, setCopiedFeed] = useState(false);
    const [showFeedPanel, setShowFeedPanel] = useState(false);
    const [confirmRotateToken, setConfirmRotateToken] = useState(false);
    const user = usePage<SharedProps>().props.auth.user;
    const role = user?.role ?? '';
    const isStudent = role === 'mahasiswa';
    const isLecturer = role === 'dosen';
    const isPersonalView = isStudent || isLecturer;

    const [kindFilter, setKindFilter] = useState<'semua' | 'akademik' | 'tugas' | 'kuis' | 'kuliah'>(
        canManageCalendar ? 'akademik' : 'semua',
    );
    const [dayFilter, setDayFilter] = useState<string>('all');
    const [prodiFilter, setProdiFilter] = useState<string>('all');
    const [periodFilter, setPeriodFilter] = useState<string>('all');
    const [angkatanFilter, setAngkatanFilter] = useState<string>('all');
    const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);

    const initialAnchor = useMemo(() => {
        const preferred = canManageCalendar
            ? events.find((e) => e.kind === 'akademik')?.date_at ?? events.find((e) => e.date_at)?.date_at
            : events.find((e) => e.date_at)?.date_at;
        const parsed = preferred ? new Date(preferred) : new Date();
        return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
    }, [events, canManageCalendar]);

    const [monthCursor, setMonthCursor] = useState<Date>(
        () => new Date(initialAnchor.getFullYear(), initialAnchor.getMonth(), 1),
    );

    const todayMeta = useMemo(() => {
        const now = new Date();
        return {
            year: now.getFullYear(),
            month: now.getMonth(),
            ymd: toLocalYmd(now),
            dayName: JS_DAY_NAMES[now.getDay()] ?? 'Senin',
            dayRank: DAY_ORDER[JS_DAY_NAMES[now.getDay()] ?? ''] ?? 7,
        };
    }, []);

    const isViewingCurrentMonth =
        monthCursor.getFullYear() === todayMeta.year && monthCursor.getMonth() === todayMeta.month;

    const sortedClasses = useMemo(
        () => [...classes].sort((a, b) => (DAY_ORDER[a.schedule_day] ?? 9) - (DAY_ORDER[b.schedule_day] ?? 9)),
        [classes],
    );

    const programOptions = useMemo(() => {
        const seen = new Map<string, string>();
        sortedClasses.forEach((cls) => {
            const code = cls.course.program?.code;
            const name = cls.course.program?.name;
            if (code && name && !seen.has(code)) {
                seen.set(code, name);
            }
        });
        return Array.from(seen.entries()).map(([code, name]) => ({ code, name }));
    }, [sortedClasses]);

    const availableDays = useMemo(() => {
        const days = Array.from(new Set(sortedClasses.map((c) => c.schedule_day)));
        return days.sort((a, b) => (DAY_ORDER[a] ?? 9) - (DAY_ORDER[b] ?? 9));
    }, [sortedClasses]);

    const availableCohorts = useMemo(() => {
        const set = new Set<string>();
        sortedClasses.forEach((c) => {
            (c.cohorts ?? []).forEach((yr) => set.add(yr));
        });
        return Array.from(set).sort();
    }, [sortedClasses]);

    const scheduleSubtitle = isStudent
        ? 'Jadwal kuliah kelas yang Anda ikuti'
        : isLecturer
          ? 'Jadwal kelas yang Anda ampu'
          : role === 'kaprodi'
            ? 'Jadwal kelas program studi Anda'
            : 'Saring jadwal kelas berdasarkan periode, angkatan mahasiswa, program studi, atau hari kuliah';

    const showPeriodFilter = periods.length > 1;
    const showCohortFilter = !isPersonalView && availableCohorts.length > 0;
    const showProdiFilter = !isStudent && programOptions.length > 1;
    const showDayFilter = availableDays.length > 1;

    const filteredClasses = useMemo(
        () =>
            sortedClasses.filter((cls) => {
                if (dayFilter !== 'all' && cls.schedule_day !== dayFilter) return false;
                if (prodiFilter !== 'all' && cls.course.program?.code !== prodiFilter) return false;
                if (periodFilter !== 'all' && cls.period?.code !== periodFilter) return false;
                if (angkatanFilter !== 'all' && !(cls.cohorts ?? []).includes(angkatanFilter)) return false;
                return true;
            }),
        [sortedClasses, dayFilter, prodiFilter, periodFilter, angkatanFilter],
    );

    const hasActiveClassFilter =
        dayFilter !== 'all' || prodiFilter !== 'all' || periodFilter !== 'all' || angkatanFilter !== 'all';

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

    const filteredEvents = useMemo(() => {
        const priority: Record<string, number> = canManageCalendar
            ? { akademik: 1, tugas: 2, kuis: 3, kuliah: 4 }
            : { tugas: 1, kuis: 2, akademik: 3, kuliah: 4 };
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
    }, [events, kindFilter, selectedDateKey, canManageCalendar]);

    const {
        page: eventPage,
        setPage: setEventPage,
        pageSize: eventPageSize,
        setPageSize: setEventPageSize,
        totalItems: eventTotalItems,
        totalPages: eventTotalPages,
        pagedItems: pagedEvents,
    } = useClientPagination(filteredEvents, 8);

    const calendarCells = useMemo(() => {
        const year = monthCursor.getFullYear();
        const month = monthCursor.getMonth();
        const firstDay = new Date(year, month, 1);
        const daysInMonth = new Date(year, month + 1, 0).getDate();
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
    const monthPrefix = `${monthCursor.getFullYear()}-${String(monthCursor.getMonth() + 1).padStart(2, '0')}`;
    const monthSummary = useMemo(() => {
        const summary = { akademik: 0, tugas: 0, kuis: 0, kuliah: 0 };
        events.forEach((ev) => {
            const start = toDateKey(ev.date_at);
            const end = ev.end_date ? toDateKey(ev.end_date) : start;
            if (start.startsWith(monthPrefix) || end.startsWith(monthPrefix)) {
                summary[ev.kind]++;
            }
        });
        return summary;
    }, [events, monthPrefix]);

    const scheduleSpotlights = useMemo(() => {
        const todayClasses = sortedClasses.filter((c) => c.schedule_day === todayMeta.dayName);
        let focusDayLabel = todayMeta.dayName;
        let isToday = true;
        let focusClasses = todayClasses;

        if (focusClasses.length === 0 && sortedClasses.length > 0) {
            isToday = false;
            const afterToday = sortedClasses.find((c) => (DAY_ORDER[c.schedule_day] ?? 9) > todayMeta.dayRank);
            const fallbackDay = afterToday?.schedule_day ?? sortedClasses[0].schedule_day;
            focusDayLabel = fallbackDay;
            focusClasses = sortedClasses.filter((c) => c.schedule_day === fallbackDay);
        }

        focusClasses = [...focusClasses].sort((a, b) => a.schedule_time.localeCompare(b.schedule_time));
        const totalSks = sortedClasses.reduce((sum, cls) => sum + Number(cls.course?.sks ?? 0), 0);

        const urgentDeadlines = events
            .filter((ev) => (ev.kind === 'tugas' || ev.kind === 'kuis') && toDateKey(ev.date_at) >= todayMeta.ymd)
            .sort((a, b) => a.date_at.localeCompare(b.date_at))
            .slice(0, 3);

        const nextAcademic = events
            .filter((ev) => ev.kind === 'akademik' && (ev.end_date ? toDateKey(ev.end_date) : toDateKey(ev.date_at)) >= todayMeta.ymd)
            .sort((a, b) => a.date_at.localeCompare(b.date_at))[0] ?? null;

        return {
            focusDayLabel,
            isToday,
            focusClasses: focusClasses.slice(0, 3),
            totalFocusCount: focusClasses.length,
            totalClassesCount: sortedClasses.length,
            totalSks,
            urgentDeadlines,
            nextAcademic,
        };
    }, [sortedClasses, events, todayMeta]);

    const counts = useMemo(
        () => ({
            akademik: events.filter((e) => e.kind === 'akademik').length,
            tugas: events.filter((e) => e.kind === 'tugas').length,
            kuis: events.filter((e) => e.kind === 'kuis').length,
            kuliah: events.filter((e) => e.kind === 'kuliah').length,
        }),
        [events],
    );

    const filterTabs = canManageCalendar
        ? ([
              ['akademik', `Agenda Kampus (${counts.akademik})`],
              ['semua', `Semua (${events.length})`],
              ['kuliah', `Sesi (${counts.kuliah})`],
              ['tugas', `Tugas (${counts.tugas})`],
              ['kuis', `Kuis (${counts.kuis})`],
          ] as const)
        : ([
              ['semua', `Semua (${events.length})`],
              ['akademik', `Akademik (${counts.akademik})`],
              ['tugas', `Tugas (${counts.tugas})`],
              ['kuis', `Kuis (${counts.kuis})`],
              ['kuliah', `Sesi (${counts.kuliah})`],
          ] as const);

    return (
        <AppShell>
            <Head title="Kalender & Jadwal Terpadu" />

            <div className="w-full min-w-0 space-y-4 py-1 sm:space-y-5 sm:py-2">
                <PageHeader
                    breadcrumbs={[
                        { label: 'Beranda', href: '/dashboard' },
                        { label: 'Kalender & Jadwal' },
                    ]}
                    title="Kalender, Jadwal & Tenggat"
                    description="Pantau agenda akademik kampus, jadwal kuliah mingguan, tenggat tugas & kuis, serta sinkronisasi feed .ics."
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
                                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                            >
                                <Download className="h-3.5 w-3.5 text-[var(--accent-fg)]" />
                                Unduh .ics
                            </a>
                            {calendarFeedUrl && (
                                <button
                                    type="button"
                                    onClick={() => setShowFeedPanel((v) => !v)}
                                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                >
                                    <Link2 className="h-3.5 w-3.5 text-[var(--accent-fg)]" />
                                    Langganan Feed
                                </button>
                            )}
                        </div>
                    }
                />

                {showFeedPanel && calendarFeedUrl && (
                    <SectionCard
                        title="Langganan Feed Kalender Privat (.ics)"
                        subtitle="Tempel URL ini ke Google Calendar (Add by URL) atau Apple Calendar agar jadwal & tenggat selalu sinkron otomatis"
                        action={
                            <button
                                type="button"
                                onClick={() => setConfirmRotateToken(true)}
                                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-[11px] font-medium text-[var(--text-2)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                            >
                                <RefreshCw className="h-3 w-3" />
                                Putar Token Baru
                            </button>
                        }
                    >
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                            <input
                                type="text"
                                readOnly
                                value={calendarFeedUrl}
                                className="h-9 flex-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-[11px] text-[var(--text-2)]"
                            />
                            <button
                                type="button"
                                onClick={async () => {
                                    await navigator.clipboard?.writeText(calendarFeedUrl);
                                    setCopiedFeed(true);
                                    window.setTimeout(() => setCopiedFeed(false), 2000);
                                }}
                                className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                            >
                                {copiedFeed ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                                {copiedFeed ? 'Tersalin!' : 'Salin URL Feed'}
                            </button>
                        </div>
                    </SectionCard>
                )}

                {/* Row 1: Mini Calendar & Agenda Timeline */}
                <div className="grid grid-cols-1 gap-5 lg:min-h-[540px] lg:grid-cols-12 lg:items-stretch [&>*]:min-w-0">
                    {/* Left (4): Self-sized Month Calendar + Stretched Urgent Deadlines */}
                    <div className="flex flex-col gap-4 lg:col-span-4">
                        <section className="card-surface shrink-0 overflow-hidden rounded-xl border">
                            <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] px-4 py-3.5">
                                <div>
                                    <h2 className="text-sm font-semibold capitalize text-[var(--text)]">{monthTitle}</h2>
                                    <p className="text-[11px] text-[var(--text-3)]">
                                        Klik tanggal bertanda titik untuk menyaring
                                    </p>
                                </div>
                                <div className="flex items-center gap-1">
                                    {!isViewingCurrentMonth && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setMonthCursor(new Date(todayMeta.year, todayMeta.month, 1));
                                                setSelectedDateKey(null);
                                                setEventPage(1);
                                            }}
                                            className="mr-0.5 rounded border border-[var(--border)] px-2 py-1 text-[10.5px] font-medium text-[var(--accent-fg)] hover:border-[var(--accent)]"
                                        >
                                            Bulan Ini
                                        </button>
                                    )}
                                    {selectedDateKey && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setSelectedDateKey(null);
                                                setEventPage(1);
                                            }}
                                            className="mr-0.5 rounded border border-[var(--border)] px-2 py-1 text-[10.5px] font-medium text-[var(--accent-fg)] hover:border-[var(--accent)]"
                                        >
                                            Semua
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
                            </div>

                            <div className="p-4">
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
                                                onClick={() => {
                                                    setSelectedDateKey(isSelected ? null : cell.key);
                                                    setEventPage(1);
                                                }}
                                                className={cn(
                                                    'flex h-9 flex-col items-center justify-center rounded-lg font-mono text-xs transition-colors',
                                                    isSelected
                                                        ? 'bg-[var(--accent)] font-bold text-white'
                                                        : cell.key === todayMeta.ymd
                                                          ? 'border border-[var(--accent)] bg-[var(--accent-soft)]/50 font-bold text-[var(--accent-fg)]'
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
                            </div>

                            <div className="grid grid-cols-2 divide-x divide-y divide-[var(--border)] border-t border-[var(--border)] bg-[var(--surface-2)]/50 text-center text-[10.5px] sm:grid-cols-4 sm:divide-y-0">
                                <div className="py-2">
                                    <span className="inline-flex items-center gap-1 text-[var(--text-3)]">
                                        <span className="h-1.5 w-1.5 rounded-full bg-[var(--danger)]" />
                                        Kampus
                                    </span>
                                    <div className="font-mono font-bold text-[var(--text)] tabular-nums">{monthSummary.akademik}</div>
                                </div>
                                <div className="py-2">
                                    <span className="inline-flex items-center gap-1 text-[var(--text-3)]">
                                        <span className="h-1.5 w-1.5 rounded-full bg-[var(--warning)]" />
                                        Tugas
                                    </span>
                                    <div className="font-mono font-bold text-[var(--text)] tabular-nums">{monthSummary.tugas}</div>
                                </div>
                                <div className="py-2">
                                    <span className="inline-flex items-center gap-1 text-[var(--text-3)]">
                                        <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
                                        Kuis
                                    </span>
                                    <div className="font-mono font-bold text-[var(--text)] tabular-nums">{monthSummary.kuis}</div>
                                </div>
                                <div className="py-2">
                                    <span className="inline-flex items-center gap-1 text-[var(--text-3)]">
                                        <span className="h-1.5 w-1.5 rounded-full bg-[var(--success)]" />
                                        Sesi
                                    </span>
                                    <div className="font-mono font-bold text-[var(--text)] tabular-nums">{monthSummary.kuliah}</div>
                                </div>
                            </div>
                        </section>

                        {/* Compact Deadlines & Daily Schedule Highlights */}
                        <section className="card-surface flex flex-1 flex-col overflow-hidden rounded-xl border">
                            <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] px-4 py-3">
                                <div>
                                    <h3 className="text-xs font-semibold text-[var(--text)]">
                                        Tenggat Terdekat
                                    </h3>
                                    <p className="text-[11px] text-[var(--text-3)]">
                                        Prioritas tugas dan kuis mendatang
                                    </p>
                                </div>
                                {scheduleSpotlights.urgentDeadlines.length > 0 && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setKindFilter('tugas');
                                            setSelectedDateKey(null);
                                            setEventPage(1);
                                        }}
                                        className="text-[11px] font-medium text-[var(--accent-fg)] hover:underline"
                                    >
                                        Lihat Semua
                                    </button>
                                )}
                            </div>

                            {scheduleSpotlights.urgentDeadlines.length === 0 ? (
                                <div className="px-4 py-3 text-xs text-[var(--text-3)]">
                                    Tidak ada tenggat tugas atau kuis mendesak saat ini.
                                </div>
                            ) : (
                                <div className="divide-y divide-[var(--border)]">
                                    {scheduleSpotlights.urgentDeadlines.map((ev, idx) => {
                                        const cd = formatCountdownLabel(ev.date_at, todayMeta.ymd);
                                        return (
                                            <Link
                                                key={`${ev.kind}-${ev.id ?? idx}`}
                                                href={ev.url}
                                                className="flex items-start justify-between gap-2.5 px-4 py-2.5 transition-colors hover:bg-[var(--surface-2)]/60"
                                            >
                                                <div className="min-w-0">
                                                    <div className="truncate text-[11px] font-mono text-[var(--text-3)]">
                                                        {ev.class_code} · {ev.kind === 'kuis' ? 'Kuis' : 'Tugas'}
                                                    </div>
                                                    <div className="truncate text-xs font-medium text-[var(--text)]">
                                                        {ev.title}
                                                    </div>
                                                </div>
                                                <span
                                                    className={cn(
                                                        'mt-0.5 shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums',
                                                        cd.urgent
                                                            ? 'bg-[var(--warning-soft)] text-[var(--warning)]'
                                                            : 'bg-[var(--surface-2)] text-[var(--text-2)]',
                                                    )}
                                                >
                                                    {cd.label}
                                                </span>
                                            </Link>
                                        );
                                    })}
                                </div>
                            )}

                            <div className="mt-auto border-t border-[var(--border)] px-4 py-3">
                                <div className="flex items-center justify-between gap-2">
                                    <h3 className="text-xs font-semibold text-[var(--text)]">
                                        {scheduleSpotlights.isToday
                                            ? `Kuliah Hari Ini (${scheduleSpotlights.focusDayLabel})`
                                            : `Kuliah Terdekat (${scheduleSpotlights.focusDayLabel})`}
                                    </h3>
                                    {scheduleSpotlights.totalClassesCount > 0 && (
                                        <span className="font-mono text-[10.5px] text-[var(--text-3)] tabular-nums">
                                            {scheduleSpotlights.totalClassesCount} kls · {scheduleSpotlights.totalSks} SKS
                                        </span>
                                    )}
                                </div>

                                {scheduleSpotlights.focusClasses.length === 0 ? (
                                    <p className="mt-1.5 text-[11px] text-[var(--text-3)]">
                                        Belum ada jadwal kelas aktif tercatat.
                                    </p>
                                ) : (
                                    <div className="mt-2 space-y-1.5">
                                        {scheduleSpotlights.focusClasses.map((cls) => (
                                            <Link
                                                key={cls.id}
                                                href={`/classes/${cls.id}`}
                                                className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-2 transition-colors hover:border-[var(--accent)]"
                                            >
                                                <div className="min-w-0">
                                                    <div className="truncate text-xs font-medium text-[var(--text)]">
                                                        {cls.course.name}
                                                    </div>
                                                    <div className="truncate font-mono text-[10.5px] text-[var(--text-3)]">
                                                        {cls.code} · {cls.room}
                                                    </div>
                                                </div>
                                                <span className="shrink-0 font-mono text-[11px] font-semibold text-[var(--accent-fg)] tabular-nums">
                                                    {cls.schedule_time}
                                                </span>
                                            </Link>
                                        ))}
                                    </div>
                                )}

                                {scheduleSpotlights.nextAcademic && (
                                    <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[var(--border)] pt-2.5 text-[11px]">
                                        <span className="truncate text-[var(--text-2)]">
                                            <strong className="font-semibold text-[var(--text)]">Agenda Kampus:</strong>{' '}
                                            {scheduleSpotlights.nextAcademic.title}
                                        </span>
                                        <span className="shrink-0 font-mono text-[10.5px] text-[var(--text-3)] tabular-nums">
                                            {formatDateId(scheduleSpotlights.nextAcademic.date_at)}
                                        </span>
                                    </div>
                                )}
                            </div>
                        </section>
                    </div>

                    {/* Right (8): Agenda & Deadlines */}
                    <div className="relative lg:col-span-8">
                        <section className="card-surface flex h-[480px] flex-col overflow-hidden rounded-xl border sm:h-[520px] lg:absolute lg:inset-0 lg:h-full">
                            <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-3.5">
                                <div>
                                    <h2 className="text-sm font-semibold text-[var(--text)]">
                                        {selectedDateKey
                                            ? `Agenda Tanggal ${formatDateId(selectedDateKey)} (${filteredEvents.length})`
                                            : canManageCalendar && kindFilter === 'akademik'
                                              ? `Agenda Kalender Akademik Kampus (${filteredEvents.length})`
                                              : `Linimasa Tenggat & Agenda (${filteredEvents.length})`}
                                    </h2>
                                    {!selectedDateKey && (
                                        <p className="text-[11px] text-[var(--text-3)]">
                                            {canManageCalendar && kindFilter === 'akademik'
                                                ? 'Jadwal resmi semester, UTS/UAS, libur kampus, dan publikasi nilai'
                                                : 'Diurutkan berdasarkan prioritas terdekat'}
                                        </p>
                                    )}
                                </div>

                                <div className="flex flex-wrap gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/70 p-0.5 text-[11px]">
                                    {filterTabs.map(([id, label]) => (
                                        <button
                                            key={id}
                                            type="button"
                                            onClick={() => {
                                                setKindFilter(id);
                                                setEventPage(1);
                                            }}
                                            className={cn(
                                                'rounded-md px-2.5 py-1 font-medium transition-colors',
                                                kindFilter === id
                                                    ? 'bg-[var(--surface-solid)] text-[var(--accent-fg)] shadow-2xs'
                                                    : 'text-[var(--text-2)] hover:text-[var(--text)]',
                                            )}
                                        >
                                            {label}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {pagedEvents.length === 0 ? (
                                <div className="flex flex-1 flex-col items-center justify-center px-5 py-10 text-center">
                                    <Calendar className="mb-2 h-6 w-6 text-[var(--text-3)]" />
                                    <p className="text-xs font-medium text-[var(--text-2)]">
                                        Tidak ada agenda untuk filter atau tanggal yang dipilih.
                                    </p>
                                </div>
                            ) : (
                                <>
                                    <div className="min-h-0 flex-1 divide-y divide-[var(--border)] overflow-y-auto overscroll-contain">
                                        {pagedEvents.map((ev, idx) => (
                                            <Link
                                                key={`${ev.kind}-${ev.date_at}-${idx}`}
                                                href={ev.url}
                                                className="group flex flex-col gap-2 px-5 py-3.5 transition-colors hover:bg-[var(--surface-2)]/40 sm:flex-row sm:items-center sm:justify-between"
                                            >
                                                <div className="min-w-0 flex-1">
                                                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                                                        <span className="font-mono font-semibold text-[var(--accent-fg)]">
                                                            {ev.class_code}
                                                        </span>
                                                        <span className="truncate text-[var(--text-3)]">{ev.course_name}</span>
                                                        <StatusBadge
                                                            status={
                                                                ev.kind === 'akademik'
                                                                    ? ev.is_holiday
                                                                        ? 'libur'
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
                                                    </div>
                                                    <div className="mt-1 text-xs font-semibold text-[var(--text)] transition-colors group-hover:text-[var(--accent-fg)] sm:text-[13px]">
                                                        {ev.title}
                                                    </div>
                                                </div>

                                                <div className="flex shrink-0 items-center justify-between gap-4 sm:justify-end">
                                                    <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[var(--text-3)]">
                                                        {ev.kind === 'kuliah' || ev.kind === 'akademik' ? (
                                                            <Calendar className="h-3.5 w-3.5 shrink-0" />
                                                        ) : (
                                                            <Clock className="h-3.5 w-3.5 shrink-0" />
                                                        )}
                                                        <span>
                                                            {ev.kind === 'akademik'
                                                                ? ev.end_date && ev.end_date !== ev.date_at
                                                                    ? `${formatDateId(ev.date_at)} - ${formatDateId(ev.end_date)}`
                                                                    : formatDateId(ev.date_at)
                                                                : ev.date_at.includes('T')
                                                                  ? formatDateTimeId(ev.date_at)
                                                                  : ev.date_at}
                                                        </span>
                                                    </span>
                                                    <span className="text-xs font-medium text-[var(--accent-fg)] transition-transform group-hover:translate-x-0.5">
                                                        Buka →
                                                    </span>
                                                </div>
                                            </Link>
                                        ))}
                                    </div>
                                    <div className="shrink-0 border-t border-[var(--border)] px-5 py-3">
                                        <Pagination
                                            page={eventPage}
                                            totalPages={eventTotalPages}
                                            totalItems={eventTotalItems}
                                            pageSize={eventPageSize}
                                            onPageChange={setEventPage}
                                            onPageSizeChange={setEventPageSize}
                                            pageSizeOptions={[8, 16, 32]}
                                            itemLabel="agenda"
                                            className="mt-0 border-t-0 pt-0"
                                        />
                                    </div>
                                </>
                            )}
                        </section>
                    </div>
                </div>

                {/* Row 2: Full-Width Weekly Class Schedule */}
                <SectionCard
                    title={`Jadwal Kuliah Mingguan (${filteredClasses.length}/${sortedClasses.length})`}
                    subtitle={scheduleSubtitle}
                    action={
                        hasActiveClassFilter ? (
                            <button
                                type="button"
                                onClick={() => {
                                    setDayFilter('all');
                                    setProdiFilter('all');
                                    setPeriodFilter('all');
                                    setAngkatanFilter('all');
                                }}
                                className="h-8 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs font-medium text-[var(--accent-fg)] hover:border-[var(--accent)]"
                            >
                                Reset Filter
                            </button>
                        ) : null
                    }
                >
                    {(showPeriodFilter || showCohortFilter || showProdiFilter || showDayFilter) && (
                        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-2.5">
                            {showPeriodFilter && (
                                <Select
                                    value={periodFilter}
                                    onChange={(e) => setPeriodFilter(e.target.value)}
                                    className="h-9 w-full sm:h-8 sm:w-auto sm:min-w-[175px]"
                                >
                                    <option value="all">Semua Periode</option>
                                    {periods.map((p) => (
                                        <option key={p.id} value={p.code}>
                                            {p.code} - {p.name}
                                            {p.is_active ? ' (Aktif)' : ''}
                                        </option>
                                    ))}
                                </Select>
                            )}

                            {showCohortFilter && (
                                <Select
                                    value={angkatanFilter}
                                    onChange={(e) => setAngkatanFilter(e.target.value)}
                                    className="h-9 w-full sm:h-8 sm:w-auto sm:min-w-[145px]"
                                >
                                    <option value="all">Semua Angkatan</option>
                                    {availableCohorts.map((yr) => (
                                        <option key={yr} value={yr}>
                                            Angkatan {yr}
                                        </option>
                                    ))}
                                </Select>
                            )}

                            {showProdiFilter && (
                                <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-0.5">
                                    <button
                                        type="button"
                                        onClick={() => setProdiFilter('all')}
                                        className={cn(
                                            'h-7 rounded-md px-2.5 text-[11px] font-medium transition-colors',
                                            prodiFilter === 'all'
                                                ? 'bg-[var(--accent)] text-white'
                                                : 'text-[var(--text-2)] hover:text-[var(--text)]',
                                        )}
                                    >
                                        Semua Prodi
                                    </button>
                                    {programOptions.map((pr) => (
                                        <button
                                            key={pr.code}
                                            type="button"
                                            onClick={() => setProdiFilter(pr.code)}
                                            className={cn(
                                                'h-7 rounded-md px-2.5 text-[11px] font-medium transition-colors',
                                                prodiFilter === pr.code
                                                    ? 'bg-[var(--accent)] text-white'
                                                    : 'text-[var(--text-2)] hover:text-[var(--text)]',
                                            )}
                                        >
                                            {pr.code}
                                        </button>
                                    ))}
                                </div>
                            )}

                            {showDayFilter && (
                                <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-0.5">
                                    <button
                                        type="button"
                                        onClick={() => setDayFilter('all')}
                                        className={cn(
                                            'h-7 rounded-md px-2.5 text-[11px] font-medium transition-colors',
                                            dayFilter === 'all'
                                                ? 'bg-[var(--surface-2)] font-semibold text-[var(--text)]'
                                                : 'text-[var(--text-2)] hover:text-[var(--text)]',
                                        )}
                                    >
                                        Semua Hari
                                    </button>
                                    {availableDays.map((day) => (
                                        <button
                                            key={day}
                                            type="button"
                                            onClick={() => setDayFilter(day)}
                                            className={cn(
                                                'h-7 rounded-md px-2.5 text-[11px] font-medium transition-colors',
                                                dayFilter === day
                                                    ? 'bg-[var(--accent)] text-white'
                                                    : 'text-[var(--text-2)] hover:text-[var(--text)]',
                                            )}
                                        >
                                            {day}
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}
                    {filteredClasses.length === 0 ? (
                        <p className="text-xs text-[var(--text-3)]">
                            Tidak ada jadwal kelas pada kombinasi filter yang dipilih.
                        </p>
                    ) : (
                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                            {filteredClasses.map((cls) => (
                                <Link
                                    key={cls.id}
                                    href={`/classes/${cls.id}`}
                                    className="interactive-card group flex min-w-0 flex-col justify-between rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5 hover:bg-[var(--surface)]"
                                >
                                    <div>
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <span className="text-xs font-semibold text-[var(--accent-fg)] tabular-nums">
                                                {cls.schedule_day} · {cls.schedule_time}
                                            </span>
                                            <span className="rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 font-mono text-[10.5px] text-[var(--text-3)]">
                                                {cls.code}
                                            </span>
                                        </div>
                                        <div className="mt-1.5 text-sm font-semibold leading-snug text-[var(--text)] transition-colors group-hover:text-[var(--accent-fg)]">
                                            {cls.course.name}
                                        </div>
                                        {(cls.section_name ||
                                            cls.course.semester ||
                                            ((periods.length > 1 || canManageCalendar) && cls.period?.code) ||
                                            (!isPersonalView && cls.cohorts && cls.cohorts.length > 0)) && (
                                            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-3)]">
                                                {cls.section_name && <span>{cls.section_name}</span>}
                                                {cls.course.semester && (
                                                    <span>
                                                        {cls.section_name ? '· ' : ''}Sem {cls.course.semester}
                                                    </span>
                                                )}
                                                {(periods.length > 1 || canManageCalendar) && cls.period?.code && (
                                                    <span>· {cls.period.code}</span>
                                                )}
                                                {!isPersonalView && cls.cohorts && cls.cohorts.length > 0 && (
                                                    <span>· Angk. {cls.cohorts.join(', ')}</span>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-[var(--text-2)]">
                                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                                            <span className="inline-flex items-center gap-1">
                                                <MapPin className="h-3 w-3 shrink-0" /> {cls.room}
                                            </span>
                                            <span className="inline-flex items-center gap-1">
                                                <BookOpen className="h-3 w-3 shrink-0" /> {cls.dosen.name}
                                            </span>
                                        </div>
                                        <span className="font-medium text-[var(--accent-fg)] opacity-80 transition-transform group-hover:translate-x-0.5 group-hover:opacity-100">
                                            Buka →
                                        </span>
                                    </div>
                                </Link>
                            ))}
                        </div>
                    )}
                </SectionCard>
            </div>

            <ConfirmDialog
                open={confirmRotateToken}
                danger
                title="Putar Token Feed Kalender?"
                description="Tautan langganan .ics yang lama akan langsung dinonaktifkan. Anda perlu mengganti URL langganan pada Google Calendar atau Apple Calendar dengan tautan yang baru."
                confirmLabel="Ya, Putar Token Baru"
                onCancel={() => setConfirmRotateToken(false)}
                onConfirm={() => {
                    setConfirmRotateToken(false);
                    router.post('/calendar/feed-token', {}, { preserveScroll: true });
                }}
            />
        </AppShell>
    );
}
