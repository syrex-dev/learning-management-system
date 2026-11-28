import React, { useMemo, useState } from 'react';
import { Head, Link, router, useForm } from '@inertiajs/react';
import { Calendar, CheckCircle2, KeyRound, Lock, MapPin, Pencil, Plus, Power, Save, Search, Sparkles, Trash2, XCircle } from 'lucide-react';
import AppShell from '@/layouts/AppShell';
import { ConfirmDialog, PageHeader, SectionCard, Select, StatusBadge, cn, formatDateId, formatDateTimeId } from '@/components/ui';

interface PasswordRequestRow {
    id: number;
    user_id: number;
    requested_by_email: string;
    channel: string;
    reason: string | null;
    status: 'pending' | 'approved' | 'rejected';
    admin_note: string | null;
    handled_at: string | null;
    created_at: string;
    user: {
        id: number;
        name: string;
        identifier: string;
        email: string;
        role: string;
        prodi: string | null;
    };
    handler?: { id: number; name: string } | null;
}

interface StudentRow {
    id: number;
    name: string;
    identifier: string;
    email: string;
    prodi: string | null;
    advisor_id?: number | null;
    advisor?: { id: number; name: string; identifier: string } | null;
}

interface AdvisorRow {
    id: number;
    name: string;
    identifier: string;
    role: string;
}

interface AcademicEventRow {
    id: number;
    academic_period_id: number | null;
    period: { id: number; code: string; name: string } | null;
    creator_name: string | null;
    title: string;
    category: 'perkuliahan' | 'ujian' | 'krs' | 'libur' | 'wisuda' | 'administrasi';
    category_label: string;
    start_date: string;
    end_date: string | null;
    location: string | null;
    description: string | null;
    is_holiday: boolean;
    is_published: boolean;
}

interface Props {
    periods: any[];
    programs: any[];
    courses: any[];
    classes: any[];
    lecturers: any[];
    gradeScales: Array<{
        id: number;
        letter: string;
        min_score: number;
        max_score: number;
        grade_point: number;
        predicate: string;
    }>;
    passwordRequests: PasswordRequestRow[];
    studentsList: StudentRow[];
    advisorsList?: AdvisorRow[];
    academicEvents?: AcademicEventRow[];
}

const EVENT_CATEGORIES: Array<{ value: AcademicEventRow['category']; label: string }> = [
    { value: 'perkuliahan', label: 'Perkuliahan' },
    { value: 'ujian', label: 'Pekan Ujian (UTS / UAS)' },
    { value: 'krs', label: 'KRS & Perwalian' },
    { value: 'libur', label: 'Libur Kampus / Nasional' },
    { value: 'wisuda', label: 'Yudisium & Wisuda' },
    { value: 'administrasi', label: 'Administrasi Akademik' },
];

function generateTempPassword(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
    let suffix = '';
    for (let i = 0; i < 4; i++) {
        suffix += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return `Poltekmi@${suffix}`;
}

export default function AdminAcademic({
    periods,
    programs,
    courses,
    classes,
    lecturers,
    gradeScales,
    passwordRequests = [],
    studentsList = [],
    advisorsList = [],
    academicEvents = [],
}: Props) {
    const activePeriod = periods.find((p) => p.is_active) ?? periods[0];
    const initialTab = (() => {
        if (typeof window !== 'undefined') {
            const p = new URLSearchParams(window.location.search).get('tab');
            if (p === 'kalender' || p === 'prodi' || p === 'matkul' || p === 'skala' || p === 'sandi') return p;
        }
        return 'kelas';
    })();
    const [tab, setTab] = useState<'kelas' | 'kalender' | 'prodi' | 'matkul' | 'skala' | 'sandi'>(initialTab);
    const [classSearch, setClassSearch] = useState('');
    const [classPage, setClassPage] = useState(1);
    const [courseSearch, setCourseSearch] = useState('');
    const [courseProdiFilter, setCourseProdiFilter] = useState('all');
    const [coursePage, setCoursePage] = useState(1);
    const [paStudentSearch, setPaStudentSearch] = useState('');
    const PAGE_SIZE = 8;

    const programForm = useForm({
        code: '',
        name: '',
        degree: 'D4',
        kaprodi_id: String(lecturers[0]?.id ?? ''),
    });

    const filteredClasses = useMemo(() => {
        const q = classSearch.trim().toLowerCase();
        if (!q) return classes;
        return classes.filter(
            (c) =>
                c.code.toLowerCase().includes(q) ||
                (c.course?.name ?? '').toLowerCase().includes(q) ||
                (c.dosen?.name ?? '').toLowerCase().includes(q),
        );
    }, [classes, classSearch]);

    const classTotalPages = Math.max(1, Math.ceil(filteredClasses.length / PAGE_SIZE));
    const pagedClasses = filteredClasses.slice((classPage - 1) * PAGE_SIZE, classPage * PAGE_SIZE);

    const filteredCourses = useMemo(() => {
        const q = courseSearch.trim().toLowerCase();
        return courses.filter((c) => {
            if (courseProdiFilter !== 'all' && String(c.program_id) !== courseProdiFilter) return false;
            if (!q) return true;
            return c.code.toLowerCase().includes(q) || c.name.toLowerCase().includes(q);
        });
    }, [courses, courseSearch, courseProdiFilter]);

    const courseTotalPages = Math.max(1, Math.ceil(filteredCourses.length / PAGE_SIZE));
    const pagedCourses = filteredCourses.slice((coursePage - 1) * PAGE_SIZE, coursePage * PAGE_SIZE);

    const filteredPaStudents = useMemo(() => {
        const q = paStudentSearch.trim().toLowerCase();
        if (!q) return studentsList;
        return studentsList.filter(
            (st) =>
                st.identifier.toLowerCase().includes(q) ||
                st.name.toLowerCase().includes(q) ||
                (st.prodi ?? '').toLowerCase().includes(q),
        );
    }, [studentsList, paStudentSearch]);
    const [editingPeriodId, setEditingPeriodId] = useState<number | null>(null);
    const [periodEdit, setPeriodEdit] = useState({ name: '', start_date: '', end_date: '' });
    const [editingEventId, setEditingEventId] = useState<number | null>(null);
    const [eventCategoryFilter, setEventCategoryFilter] = useState<string>('all');
    const [deleteEventTarget, setDeleteEventTarget] = useState<AcademicEventRow | null>(null);
    const [requestPasswords, setRequestPasswords] = useState<Record<number, string>>({});
    const [requestNotes, setRequestNotes] = useState<Record<number, string>>({});
    const [directStudentId, setDirectStudentId] = useState<number>(studentsList[0]?.id ?? 0);
    const [directPassword, setDirectPassword] = useState('');
    const [directNote, setDirectNote] = useState('');

    const eventForm = useForm({
        academic_period_id: String(activePeriod?.id ?? ''),
        title: '',
        category: 'perkuliahan' as AcademicEventRow['category'],
        start_date: '',
        end_date: '',
        location: '',
        description: '',
        is_holiday: false,
        is_published: true,
    });

    const resetEventEditor = () => {
        setEditingEventId(null);
        eventForm.setData({
            academic_period_id: String(activePeriod?.id ?? ''),
            title: '',
            category: 'perkuliahan',
            start_date: '',
            end_date: '',
            location: '',
            description: '',
            is_holiday: false,
            is_published: true,
        });
        eventForm.clearErrors();
    };

    const startEditEvent = (ev: AcademicEventRow) => {
        setEditingEventId(ev.id);
        eventForm.setData({
            academic_period_id: ev.academic_period_id ? String(ev.academic_period_id) : '',
            title: ev.title,
            category: ev.category,
            start_date: ev.start_date,
            end_date: ev.end_date ?? ev.start_date,
            location: ev.location ?? '',
            description: ev.description ?? '',
            is_holiday: ev.is_holiday,
            is_published: ev.is_published,
        });
        eventForm.clearErrors();
    };

    const handleSaveEvent = (e: React.FormEvent) => {
        e.preventDefault();
        if (editingEventId) {
            eventForm.post(`/admin/academic-events/${editingEventId}`, {
                preserveScroll: true,
                onSuccess: () => resetEventEditor(),
            });
            return;
        }
        eventForm.post('/admin/academic-events', {
            preserveScroll: true,
            onSuccess: () => resetEventEditor(),
        });
    };

    const filteredAcademicEvents = academicEvents.filter((ev) =>
        eventCategoryFilter === 'all' ? true : ev.category === eventCategoryFilter,
    );

    const [scalesDraft, setScalesDraft] = useState(() =>
        (gradeScales ?? []).map((s) => ({
            id: s.id,
            letter: s.letter,
            min_score: Number(s.min_score),
            max_score: Number(s.max_score),
            predicate: s.predicate,
        })),
    );

    const courseForm = useForm({
        program_id: programs?.[0]?.id ?? '',
        code: '',
        name: '',
        sks: 3,
        semester: 4,
    });

    const classForm = useForm({
        academic_period_id: activePeriod?.id ?? '',
        course_id: courses[0]?.id ?? '',
        dosen_id: lecturers[0]?.id ?? '',
        code: '',
        section_name: 'Kelas TRPL 4B',
        schedule_day: 'Selasa',
        schedule_time: '10:00 - 12:30',
        room: 'Lab Komputer 2',
    });

    const handleCreateClass = (e: React.FormEvent) => {
        e.preventDefault();
        classForm.post('/admin/classes', {
            preserveScroll: true,
            onSuccess: () => classForm.setData('code', ''),
        });
    };

    const pendingRequestsCount = passwordRequests.filter((r) => r.status === 'pending').length;

    const tabs = [
        { id: 'kelas' as const, label: `Periode & Kelas (${classes.length})` },
        { id: 'kalender' as const, label: `Kalender Akademik (${academicEvents.length})` },
        { id: 'prodi' as const, label: `Prodi & Dosen PA (${programs.length})` },
        { id: 'matkul' as const, label: `Mata Kuliah (${courses.length})` },
        { id: 'skala' as const, label: 'Skala Huruf Mutu' },
        { id: 'sandi' as const, label: `Permintaan Sandi (${pendingRequestsCount})` },
    ];

    return (
        <AppShell>
            <Head title="Pengaturan Akademik" />

            <div className="space-y-5 py-2">
                <PageHeader
                    breadcrumbs={[
                        { label: 'Beranda', href: '/dashboard' },
                        { label: 'Periode & Kelas Kuliah' },
                    ]}
                    eyebrow="Administrasi Akademik"
                    title="Periode Aktif, Kalender Akademik & Pembukaan Kelas"
                    description="Atur semester aktif, susun agenda kalender akademik kampus, buka kelas kuliah 16 pertemuan, kelola katalog mata kuliah, serta skala huruf mutu."
                    actions={
                        <Link
                            href="/calendar"
                            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                        >
                            <Calendar className="h-3.5 w-3.5 text-[var(--accent)]" />
                            Lihat Kalender Terpadu
                        </Link>
                    }
                />

                {/* Clean Tab Bar */}
                <div className="flex gap-1 overflow-x-auto border-b border-[var(--border)] pb-px">
                    {tabs.map((t) => (
                        <button
                            key={t.id}
                            type="button"
                            onClick={() => setTab(t.id)}
                            className={cn(
                                'shrink-0 border-b-2 px-3.5 py-2.5 text-xs font-medium transition-colors',
                                tab === t.id
                                    ? 'border-[var(--accent)] text-[var(--accent)]'
                                    : 'border-transparent text-[var(--text-2)] hover:text-[var(--text)]',
                            )}
                        >
                            {t.label}
                        </button>
                    ))}
                </div>

                {/* TAB 1: PERIODS & CLASSES */}
                {tab === 'kelas' && (
                    <div className="space-y-5">
                        <SectionCard title="Periode Semester (1 Periode Aktif)">
                            <div className="grid gap-3 sm:grid-cols-2">
                                {periods.map((p) => {
                                    const isEditingPeriod = editingPeriodId === p.id;
                                    return (
                                        <div
                                            key={p.id}
                                            className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3.5"
                                        >
                                            {!isEditingPeriod ? (
                                                <div className="flex flex-wrap items-center justify-between gap-2">
                                                    <div>
                                                        <div className="font-mono text-xs font-semibold text-[var(--accent)]">{p.code}</div>
                                                        <div className="text-sm font-semibold text-[var(--text)]">{p.name}</div>
                                                        <div className="text-[11px] text-[var(--text-3)]">
                                                            {formatDateId(p.start_date)} s.d. {formatDateId(p.end_date)}
                                                        </div>
                                                    </div>
                                                    <div className="flex items-center gap-1.5">
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                setEditingPeriodId(p.id);
                                                                setPeriodEdit({
                                                                    name: p.name,
                                                                    start_date: String(p.start_date).slice(0, 10),
                                                                    end_date: String(p.end_date).slice(0, 10),
                                                                });
                                                            }}
                                                            className="inline-flex h-8 items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--text-2)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                                                        >
                                                            <Pencil className="h-3 w-3" />
                                                            Ubah Tanggal
                                                        </button>
                                                        {p.is_active ? (
                                                            <span className="inline-flex h-8 items-center gap-1 rounded-md bg-[var(--success-soft)] px-2.5 text-xs font-medium text-[var(--success)]">
                                                                <CheckCircle2 className="h-3.5 w-3.5" /> Aktif
                                                            </span>
                                                        ) : (
                                                            <button
                                                                type="button"
                                                                onClick={() => router.post(`/admin/periods/${p.id}/activate`)}
                                                                className="h-8 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium hover:border-[var(--accent)]"
                                                            >
                                                                Aktifkan
                                                            </button>
                                                        )}
                                                    </div>
                                                </div>
                                            ) : (
                                                <form
                                                    onSubmit={(e) => {
                                                        e.preventDefault();
                                                        router.post(`/admin/periods/${p.id}/update`, periodEdit, {
                                                            preserveScroll: true,
                                                            onSuccess: () => setEditingPeriodId(null),
                                                        });
                                                    }}
                                                    className="space-y-2.5"
                                                >
                                                    <div className="flex items-center justify-between gap-2">
                                                        <span className="font-mono text-xs font-semibold text-[var(--accent)]">
                                                            Sunting Periode {p.code}
                                                        </span>
                                                        <button
                                                            type="button"
                                                            onClick={() => setEditingPeriodId(null)}
                                                            className="text-xs text-[var(--text-3)] hover:text-[var(--text)]"
                                                        >
                                                            Batal
                                                        </button>
                                                    </div>
                                                    <input
                                                        type="text"
                                                        required
                                                        value={periodEdit.name}
                                                        onChange={(e) => setPeriodEdit((prev) => ({ ...prev, name: e.target.value }))}
                                                        className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs"
                                                    />
                                                    <div className="grid grid-cols-2 gap-2">
                                                        <div>
                                                            <label className="block text-[11px] text-[var(--text-3)]">Tanggal Mulai</label>
                                                            <input
                                                                type="date"
                                                                required
                                                                value={periodEdit.start_date}
                                                                onChange={(e) => setPeriodEdit((prev) => ({ ...prev, start_date: e.target.value }))}
                                                                className="mt-1 h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs"
                                                            />
                                                        </div>
                                                        <div>
                                                            <label className="block text-[11px] text-[var(--text-3)]">Tanggal Selesai</label>
                                                            <input
                                                                type="date"
                                                                required
                                                                value={periodEdit.end_date}
                                                                onChange={(e) => setPeriodEdit((prev) => ({ ...prev, end_date: e.target.value }))}
                                                                className="mt-1 h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs"
                                                            />
                                                        </div>
                                                    </div>
                                                    <div className="flex justify-end">
                                                        <button
                                                            type="submit"
                                                            className="inline-flex h-8 items-center gap-1 rounded-md bg-[var(--accent)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                                                        >
                                                            <Save className="h-3 w-3" /> Simpan Periode
                                                        </button>
                                                    </div>
                                                </form>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </SectionCard>

                        <SectionCard
                            title="Buka Kelas Perkuliahan Baru"
                            subtitle="Otomatis membuat draf RPS beserta kerangka 16 pertemuan"
                        >
                            <form onSubmit={handleCreateClass} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                                <Select
                                    value={classForm.data.course_id}
                                    onChange={(e) => classForm.setData('course_id', e.target.value)}
                                    className="h-10 w-full"
                                >
                                    {courses.map((c) => (
                                        <option key={c.id} value={c.id}>
                                            {c.code} — {c.name}
                                        </option>
                                    ))}
                                </Select>

                                <Select
                                    value={classForm.data.dosen_id}
                                    onChange={(e) => classForm.setData('dosen_id', e.target.value)}
                                    className="h-10 w-full"
                                >
                                    {lecturers.map((l) => (
                                        <option key={l.id} value={l.id}>
                                            {l.name}
                                        </option>
                                    ))}
                                </Select>

                                <input
                                    type="text"
                                    required
                                    placeholder="Kode Kelas (mis: TRPL402-B)"
                                    value={classForm.data.code}
                                    onChange={(e) => classForm.setData('code', e.target.value.toUpperCase())}
                                    className="h-10 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs"
                                />

                                <button
                                    type="submit"
                                    disabled={classForm.processing}
                                    className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                                >
                                    <Plus className="h-3.5 w-3.5" />
                                    Buka Kelas
                                </button>
                            </form>
                            {classForm.errors.code && <p className="mt-2 text-xs text-[var(--danger)]">{classForm.errors.code}</p>}
                        </SectionCard>

                        <SectionCard
                            title={`Daftar Kelas Aktif (${filteredClasses.length}/${classes.length})`}
                            action={
                                <div className="relative">
                                    <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-[var(--text-3)]" />
                                    <input
                                        type="search"
                                        value={classSearch}
                                        onChange={(e) => {
                                            setClassSearch(e.target.value);
                                            setClassPage(1);
                                        }}
                                        placeholder="Cari kode kelas, MK, dosen..."
                                        className="h-8 w-52 rounded-lg border border-[var(--border)] bg-[var(--bg)] pr-2.5 pl-8 text-xs"
                                    />
                                </div>
                            }
                        >
                            {/* Mobile Cards */}
                            <div className="space-y-2.5 md:hidden">
                                {pagedClasses.map((cls) => (
                                    <div key={cls.id} className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3">
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="font-mono text-xs font-semibold text-[var(--accent)]">{cls.code}</span>
                                            <span className="font-mono text-[11px] text-[var(--text-2)]">{cls.enrollments_count} Mhs</span>
                                        </div>
                                        <div className="mt-1 text-sm font-semibold text-[var(--text)]">{cls.course?.name}</div>
                                        <div className="mt-0.5 text-[11px] text-[var(--text-2)]">
                                            {cls.dosen?.name} · {cls.schedule_day}, {cls.schedule_time} ({cls.room})
                                        </div>
                                    </div>
                                ))}
                            </div>

                            {/* Desktop Table */}
                            <div className="hidden overflow-x-auto md:block">
                                <table className="w-full text-left text-xs">
                                    <thead>
                                        <tr className="border-b border-[var(--border)] text-[11px] text-[var(--text-3)]">
                                            <th className="py-2 pr-3">Kode</th>
                                            <th className="py-2 pr-3">Mata Kuliah</th>
                                            <th className="py-2 pr-3">Dosen</th>
                                            <th className="py-2 pr-3">Jadwal & Ruang</th>
                                            <th className="py-2 text-right">Peserta</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-[var(--border)]">
                                        {pagedClasses.map((cls) => (
                                            <tr key={cls.id}>
                                                <td className="py-2.5 pr-3 font-mono font-semibold text-[var(--accent)]">{cls.code}</td>
                                                <td className="py-2.5 pr-3 font-medium text-[var(--text)]">{cls.course?.name}</td>
                                                <td className="py-2.5 pr-3 text-[var(--text-2)]">{cls.dosen?.name}</td>
                                                <td className="py-2.5 pr-3 text-[var(--text-2)]">
                                                    {cls.schedule_day}, {cls.schedule_time} · {cls.room}
                                                </td>
                                                <td className="py-2.5 text-right font-mono">{cls.enrollments_count}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                            {classTotalPages > 1 && (
                                <div className="mt-3 flex items-center justify-between border-t border-[var(--border)] pt-3 text-xs text-[var(--text-3)]">
                                    <span>Halaman {classPage} / {classTotalPages}</span>
                                    <div className="flex gap-1.5">
                                        <button
                                            type="button"
                                            disabled={classPage <= 1}
                                            onClick={() => setClassPage((p) => p - 1)}
                                            className="h-7 rounded border border-[var(--border)] px-2.5 disabled:opacity-40"
                                        >
                                            Sebelumnya
                                        </button>
                                        <button
                                            type="button"
                                            disabled={classPage >= classTotalPages}
                                            onClick={() => setClassPage((p) => p + 1)}
                                            className="h-7 rounded border border-[var(--border)] px-2.5 disabled:opacity-40"
                                        >
                                            Berikutnya
                                        </button>
                                    </div>
                                </div>
                            )}
                        </SectionCard>
                    </div>
                )}

                {/* TAB 2: ACADEMIC CALENDAR MANAGEMENT */}
                {tab === 'kalender' && (
                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
                        <div className="lg:col-span-5">
                            <SectionCard
                                title={editingEventId ? 'Sunting Agenda Kalender Akademik' : 'Tambah Agenda Kalender Akademik'}
                                subtitle="Agenda yang diterbitkan otomatis tampil pada Kalender & Jadwal seluruh civitas serta berkas .ics."
                                action={
                                    editingEventId ? (
                                        <button
                                            type="button"
                                            onClick={resetEventEditor}
                                            className="h-8 rounded-lg border border-[var(--border)] px-3 text-xs font-medium text-[var(--text-2)] hover:text-[var(--text)]"
                                        >
                                            Batal Edit
                                        </button>
                                    ) : null
                                }
                            >
                                <form onSubmit={handleSaveEvent} className="space-y-3">
                                    <div>
                                        <label className="block text-xs font-medium text-[var(--text)]">Judul Agenda</label>
                                        <input
                                            type="text"
                                            required
                                            placeholder="Mis: Pekan Ujian Akhir Semester (UAS)"
                                            value={eventForm.data.title}
                                            onChange={(e) => eventForm.setData('title', e.target.value)}
                                            className="mt-1 h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs"
                                        />
                                        {eventForm.errors.title && (
                                            <p className="mt-1 text-xs text-[var(--danger)]">{eventForm.errors.title}</p>
                                        )}
                                    </div>

                                    <div className="grid gap-3 sm:grid-cols-2">
                                        <div>
                                            <label className="block text-xs font-medium text-[var(--text)]">Periode Akademik</label>
                                            <Select
                                                value={eventForm.data.academic_period_id}
                                                onChange={(e) => eventForm.setData('academic_period_id', e.target.value)}
                                                className="mt-1 h-9 w-full"
                                            >
                                                <option value="">Lintas Periode / Umum</option>
                                                {periods.map((p) => (
                                                    <option key={p.id} value={p.id}>
                                                        {p.code} — {p.name}
                                                    </option>
                                                ))}
                                            </Select>
                                        </div>

                                        <div>
                                            <label className="block text-xs font-medium text-[var(--text)]">Kategori Agenda</label>
                                            <Select
                                                value={eventForm.data.category}
                                                onChange={(e) => {
                                                    const nextCat = e.target.value as AcademicEventRow['category'];
                                                    eventForm.setData({
                                                        ...eventForm.data,
                                                        category: nextCat,
                                                        is_holiday: nextCat === 'libur' ? true : eventForm.data.is_holiday,
                                                    });
                                                }}
                                                className="mt-1 h-9 w-full"
                                            >
                                                {EVENT_CATEGORIES.map((c) => (
                                                    <option key={c.value} value={c.value}>
                                                        {c.label}
                                                    </option>
                                                ))}
                                            </Select>
                                        </div>
                                    </div>

                                    <div className="grid gap-3 sm:grid-cols-2">
                                        <div>
                                            <label className="block text-xs font-medium text-[var(--text)]">Tanggal Mulai</label>
                                            <input
                                                type="date"
                                                required
                                                value={eventForm.data.start_date}
                                                onChange={(e) => {
                                                    const val = e.target.value;
                                                    eventForm.setData({
                                                        ...eventForm.data,
                                                        start_date: val,
                                                        end_date: eventForm.data.end_date && eventForm.data.end_date >= val ? eventForm.data.end_date : val,
                                                    });
                                                }}
                                                className="mt-1 h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs"
                                            />
                                            {eventForm.errors.start_date && (
                                                <p className="mt-1 text-xs text-[var(--danger)]">{eventForm.errors.start_date}</p>
                                            )}
                                        </div>

                                        <div>
                                            <label className="block text-xs font-medium text-[var(--text)]">Tanggal Selesai (Opsional)</label>
                                            <input
                                                type="date"
                                                min={eventForm.data.start_date || undefined}
                                                value={eventForm.data.end_date}
                                                onChange={(e) => eventForm.setData('end_date', e.target.value)}
                                                className="mt-1 h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs"
                                            />
                                            {eventForm.errors.end_date && (
                                                <p className="mt-1 text-xs text-[var(--danger)]">{eventForm.errors.end_date}</p>
                                            )}
                                        </div>
                                    </div>

                                    <div>
                                        <label className="block text-xs font-medium text-[var(--text)]">Lokasi / Kanal</label>
                                        <input
                                            type="text"
                                            placeholder="Mis: Lab Terpadu, Aula Kampus, atau Portal LMS"
                                            value={eventForm.data.location}
                                            onChange={(e) => eventForm.setData('location', e.target.value)}
                                            className="mt-1 h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs"
                                        />
                                    </div>

                                    <div>
                                        <label className="block text-xs font-medium text-[var(--text)]">Keterangan Agenda</label>
                                        <textarea
                                            rows={3}
                                            placeholder="Catatan pelaksanaan, aturan presensi, atau tindak lanjut akademik..."
                                            value={eventForm.data.description}
                                            onChange={(e) => eventForm.setData('description', e.target.value)}
                                            className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2.5 text-xs"
                                        />
                                    </div>

                                    <div className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 text-xs">
                                        <label className="flex cursor-pointer items-center gap-2 text-[var(--text)]">
                                            <input
                                                type="checkbox"
                                                checked={eventForm.data.is_holiday}
                                                onChange={(e) => eventForm.setData('is_holiday', e.target.checked)}
                                                className="h-4 w-4 rounded accent-[var(--accent)]"
                                            />
                                            <span>Tandai sebagai Hari Libur Perkuliahan</span>
                                        </label>
                                        <label className="flex cursor-pointer items-center gap-2 text-[var(--text)]">
                                            <input
                                                type="checkbox"
                                                checked={eventForm.data.is_published}
                                                onChange={(e) => eventForm.setData('is_published', e.target.checked)}
                                                className="h-4 w-4 rounded accent-[var(--accent)]"
                                            />
                                            <span>Terbitkan langsung di Kalender &amp; Jadwal seluruh civitas</span>
                                        </label>
                                    </div>

                                    <button
                                        type="submit"
                                        disabled={eventForm.processing}
                                        className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
                                    >
                                        {editingEventId ? <Save className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                                        {editingEventId ? 'Simpan Perubahan Agenda' : 'Tambahkan ke Kalender Akademik'}
                                    </button>
                                </form>
                            </SectionCard>
                        </div>

                        <div className="lg:col-span-7">
                            <SectionCard
                                title={`Daftar Agenda Kalender Akademik (${filteredAcademicEvents.length})`}
                                subtitle="Klik Sunting untuk memodifikasi jadwal, kategori, atau status publikasi"
                                action={
                                    <Select
                                        value={eventCategoryFilter}
                                        onChange={(e) => setEventCategoryFilter(e.target.value)}
                                        className="h-8 min-w-[180px]"
                                    >
                                        <option value="all">Semua Kategori ({academicEvents.length})</option>
                                        {EVENT_CATEGORIES.map((c) => (
                                            <option key={c.value} value={c.value}>
                                                {c.label}
                                            </option>
                                        ))}
                                    </Select>
                                }
                            >
                                {filteredAcademicEvents.length === 0 ? (
                                    <div className="rounded-lg border border-dashed border-[var(--border)] p-8 text-center text-xs text-[var(--text-3)]">
                                        Belum ada agenda kalender akademik pada kategori ini.
                                    </div>
                                ) : (
                                    <div className="space-y-2.5">
                                        {filteredAcademicEvents.map((ev) => {
                                            const isMultiDay = ev.end_date && ev.end_date !== ev.start_date;
                                            return (
                                                <div
                                                    key={ev.id}
                                                    className={cn(
                                                        'rounded-xl border p-3.5 transition-colors',
                                                        editingEventId === ev.id
                                                            ? 'border-[var(--accent)] bg-[var(--accent-soft)]/30'
                                                            : 'border-[var(--border)] bg-[var(--bg)]',
                                                    )}
                                                >
                                                    <div className="flex flex-wrap items-start justify-between gap-2">
                                                        <div className="min-w-0 flex-1">
                                                            <div className="flex flex-wrap items-center gap-1.5">
                                                                <StatusBadge
                                                                    status={ev.is_holiday ? 'terlambat' : 'info'}
                                                                    labelOverride={ev.category_label}
                                                                />
                                                                {ev.is_holiday && (
                                                                    <StatusBadge status="terlambat" labelOverride="Libur" />
                                                                )}
                                                                <StatusBadge
                                                                    status={ev.is_published ? 'disetujui' : 'draf'}
                                                                    labelOverride={ev.is_published ? 'Terpublikasi' : 'Draf'}
                                                                />
                                                                {ev.period && (
                                                                    <span className="rounded bg-[var(--surface)] px-1.5 py-0.5 font-mono text-[10.5px] text-[var(--text-2)]">
                                                                        {ev.period.code}
                                                                    </span>
                                                                )}
                                                            </div>
                                                            <div className="mt-1.5 text-sm font-semibold text-[var(--text)]">{ev.title}</div>
                                                            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--text-2)]">
                                                                <span className="inline-flex items-center gap-1 font-mono font-medium text-[var(--accent)]">
                                                                    <Calendar className="h-3 w-3" />
                                                                    {formatDateId(ev.start_date)}
                                                                    {isMultiDay && ev.end_date ? ` s.d. ${formatDateId(ev.end_date)}` : ''}
                                                                </span>
                                                                {ev.location && (
                                                                    <span className="inline-flex items-center gap-1">
                                                                        <MapPin className="h-3 w-3" />
                                                                        {ev.location}
                                                                    </span>
                                                                )}
                                                            </div>
                                                            {ev.description && (
                                                                <p className="mt-1.5 text-[11.5px] leading-relaxed text-[var(--text-2)]">
                                                                    {ev.description}
                                                                </p>
                                                            )}
                                                        </div>

                                                        <div className="flex shrink-0 items-center gap-1.5">
                                                            <button
                                                                type="button"
                                                                onClick={() => startEditEvent(ev)}
                                                                className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11px] font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                                                            >
                                                                <Pencil className="h-3 w-3" />
                                                                Sunting
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => setDeleteEventTarget(ev)}
                                                                className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--danger)] bg-[var(--danger-soft)] px-2.5 text-[11px] font-medium text-[var(--danger)]"
                                                            >
                                                                <Trash2 className="h-3 w-3" />
                                                                Hapus
                                                            </button>
                                                        </div>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </SectionCard>
                        </div>
                    </div>
                )}

                {/* TAB 3: PROGRAMS & STUDENT-ADVISOR PA */}
                {tab === 'prodi' && (
                    <div className="space-y-5">
                        <SectionCard
                            title="Kelola Jurusan & Program Studi (FR-AKD-02)"
                            subtitle="Tambahkan program studi baru beserta Kaprodi penanggung jawab validasi RPS"
                        >
                            <form
                                onSubmit={(e) => {
                                    e.preventDefault();
                                    programForm.post('/admin/programs', {
                                        preserveScroll: true,
                                        onSuccess: () => programForm.setData({ ...programForm.data, code: '', name: '' }),
                                    });
                                }}
                                className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5"
                            >
                                <input
                                    type="text"
                                    required
                                    placeholder="Kode Prodi (TRPL)"
                                    value={programForm.data.code}
                                    onChange={(e) => programForm.setData('code', e.target.value.toUpperCase())}
                                    className="h-9 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs"
                                />
                                <Select
                                    value={programForm.data.degree}
                                    onChange={(e) => programForm.setData('degree', e.target.value)}
                                    className="h-9 w-full"
                                >
                                    <option value="D3">Jenjang D3</option>
                                    <option value="D4">Jenjang D4</option>
                                    <option value="S1">Jenjang S1</option>
                                    <option value="S2">Jenjang S2</option>
                                </Select>
                                <input
                                    type="text"
                                    required
                                    placeholder="Nama Program Studi"
                                    value={programForm.data.name}
                                    onChange={(e) => programForm.setData('name', e.target.value)}
                                    className="h-9 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs lg:col-span-2"
                                />
                                <button
                                    type="submit"
                                    disabled={programForm.processing}
                                    className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white"
                                >
                                    <Plus className="h-3.5 w-3.5" /> Tambah Prodi
                                </button>
                            </form>

                            <div className="mt-4 grid gap-3 sm:grid-cols-2">
                                {programs.map((pr) => (
                                    <div key={pr.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 text-xs">
                                        <div>
                                            <span className="font-mono font-semibold text-[var(--accent)]">{pr.code}</span>{' '}
                                            <span className="font-semibold text-[var(--text)]">· {pr.degree} {pr.name}</span>
                                            <div className="mt-0.5 text-[11px] text-[var(--text-3)]">
                                                Kaprodi: {pr.kaprodi?.name ?? 'Belum ditugaskan'}
                                            </div>
                                        </div>
                                        <StatusBadge status={pr.is_active ? 'aktif' : 'nonaktif'} />
                                    </div>
                                ))}
                            </div>
                        </SectionCard>

                        <SectionCard
                            title={`Penautan Mahasiswa ↔ Dosen Pembimbing Akademik (${filteredPaStudents.length}/${studentsList.length})`}
                            subtitle="Tautkan setiap mahasiswa aktif dengan Dosen PA (FR-AKD-07)"
                            action={
                                <div className="relative">
                                    <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-[var(--text-3)]" />
                                    <input
                                        type="search"
                                        value={paStudentSearch}
                                        onChange={(e) => setPaStudentSearch(e.target.value)}
                                        placeholder="Cari NIM atau nama mahasiswa..."
                                        className="h-8 w-52 rounded-lg border border-[var(--border)] bg-[var(--bg)] pr-2.5 pl-8 text-xs"
                                    />
                                </div>
                            }
                        >
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-xs">
                                    <thead>
                                        <tr className="border-b border-[var(--border)] text-[11px] text-[var(--text-3)]">
                                            <th className="py-2 pr-3">NIM</th>
                                            <th className="py-2 pr-3">Mahasiswa</th>
                                            <th className="py-2 pr-3">Dosen PA Saat Ini</th>
                                            <th className="py-2 text-right">Ubah Tautan Dosen PA</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-[var(--border)]">
                                        {filteredPaStudents.map((st) => (
                                            <tr key={st.id}>
                                                <td className="py-2.5 pr-3 font-mono font-semibold text-[var(--accent)]">{st.identifier}</td>
                                                <td className="py-2.5 pr-3">
                                                    <div className="font-medium text-[var(--text)]">{st.name}</div>
                                                    <div className="text-[11px] text-[var(--text-3)]">{st.prodi}</div>
                                                </td>
                                                <td className="py-2.5 pr-3 text-[var(--text-2)]">
                                                    {st.advisor?.name ?? <span className="text-[var(--warning)]">Belum ditautkan</span>}
                                                </td>
                                                <td className="py-2.5 text-right">
                                                    <Select
                                                        value={st.advisor_id ?? ''}
                                                        onChange={(e) =>
                                                            router.post(
                                                                '/admin/advisors/assign',
                                                                {
                                                                    student_id: st.id,
                                                                    advisor_id: e.target.value ? Number(e.target.value) : null,
                                                                },
                                                                { preserveScroll: true },
                                                            )
                                                        }
                                                        className="h-8 min-w-[200px]"
                                                    >
                                                        <option value="">-- Belum Ada PA --</option>
                                                        {advisorsList.map((adv) => (
                                                            <option key={adv.id} value={adv.id}>
                                                                {adv.name}
                                                            </option>
                                                        ))}
                                                    </Select>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </SectionCard>
                    </div>
                )}

                {/* TAB 4: COURSES */}
                {tab === 'matkul' && (
                    <div className="space-y-5">
                        <SectionCard title="Tambah Mata Kuliah Baru" subtitle="Tambahkan mata kuliah baru ke kurikulum program studi">
                            <form
                                onSubmit={(e) => {
                                    e.preventDefault();
                                    courseForm.post('/admin/courses', {
                                        preserveScroll: true,
                                        onSuccess: () => courseForm.setData({ ...courseForm.data, code: '', name: '' }),
                                    });
                                }}
                                className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6"
                            >
                                <Select
                                    value={courseForm.data.program_id}
                                    onChange={(e) => courseForm.setData('program_id', e.target.value)}
                                    className="h-10 w-full lg:col-span-2"
                                >
                                    {programs.map((pr) => (
                                        <option key={pr.id} value={pr.id}>
                                            {pr.degree} {pr.name}
                                        </option>
                                    ))}
                                </Select>
                                <input
                                    type="text"
                                    required
                                    placeholder="Kode MK (TRPL405)"
                                    value={courseForm.data.code}
                                    onChange={(e) => courseForm.setData('code', e.target.value.toUpperCase())}
                                    className="h-10 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs"
                                />
                                <input
                                    type="text"
                                    required
                                    placeholder="Nama Mata Kuliah"
                                    value={courseForm.data.name}
                                    onChange={(e) => courseForm.setData('name', e.target.value)}
                                    className="h-10 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs lg:col-span-2"
                                />
                                <div className="flex gap-2">
                                    <input
                                        type="number"
                                        min={1}
                                        max={6}
                                        title="Jumlah SKS"
                                        value={courseForm.data.sks}
                                        onChange={(e) => courseForm.setData('sks', Number(e.target.value))}
                                        className="h-10 w-16 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 font-mono text-xs"
                                    />
                                    <button
                                        type="submit"
                                        disabled={courseForm.processing}
                                        className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white"
                                    >
                                        <Plus className="h-3.5 w-3.5" />
                                        Tambah
                                    </button>
                                </div>
                            </form>
                            {(courseForm.errors.code || courseForm.errors.name) && (
                                <p className="mt-2 text-xs text-[var(--danger)]">
                                    {courseForm.errors.code || courseForm.errors.name}
                                </p>
                            )}
                        </SectionCard>

                        <SectionCard
                            title={`Katalog Mata Kuliah (${filteredCourses.length}/${courses.length})`}
                            subtitle="Penonaktifan menjaga keutuhan riwayat nilai & log tanpa penghapusan permanen"
                            action={
                                <div className="flex flex-wrap items-center gap-2">
                                    <div className="relative">
                                        <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-[var(--text-3)]" />
                                        <input
                                            type="search"
                                            value={courseSearch}
                                            onChange={(e) => {
                                                setCourseSearch(e.target.value);
                                                setCoursePage(1);
                                            }}
                                            placeholder="Cari kode / nama MK..."
                                            className="h-8 w-44 rounded-lg border border-[var(--border)] bg-[var(--bg)] pr-2.5 pl-8 text-xs"
                                        />
                                    </div>
                                    <Select
                                        value={courseProdiFilter}
                                        onChange={(e) => {
                                            setCourseProdiFilter(e.target.value);
                                            setCoursePage(1);
                                        }}
                                        className="h-8 min-w-[150px]"
                                    >
                                        <option value="all">Semua Prodi</option>
                                        {programs.map((pr) => (
                                            <option key={pr.id} value={String(pr.id)}>
                                                {pr.code}
                                            </option>
                                        ))}
                                    </Select>
                                </div>
                            }
                        >
                            {/* Mobile Cards */}
                            <div className="space-y-2.5 md:hidden">
                                {pagedCourses.map((c) => (
                                    <div key={c.id} className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3">
                                        <div className="min-w-0">
                                            <div className="flex items-center gap-2">
                                                <span className="font-mono text-xs font-semibold text-[var(--accent)]">{c.code}</span>
                                                <StatusBadge status={c.is_active ? 'aktif' : 'nonaktif'} />
                                            </div>
                                            <div className="mt-1 truncate text-sm font-semibold text-[var(--text)]">{c.name}</div>
                                            <div className="text-[11px] text-[var(--text-3)]">
                                                {c.program?.code} · {c.sks} SKS
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => router.post(`/admin/courses/${c.id}/toggle-active`)}
                                            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11px]"
                                        >
                                            <Power className="h-3 w-3" />
                                            {c.is_active ? 'Nonaktif' : 'Aktifkan'}
                                        </button>
                                    </div>
                                ))}
                            </div>

                            {/* Desktop Table */}
                            <div className="hidden overflow-x-auto md:block">
                                <table className="w-full text-left text-xs">
                                    <thead>
                                        <tr className="border-b border-[var(--border)] text-[11px] text-[var(--text-3)]">
                                            <th className="py-2 pr-3">Kode MK</th>
                                            <th className="py-2 pr-3">Nama Mata Kuliah</th>
                                            <th className="py-2 pr-3">Prodi</th>
                                            <th className="py-2 pr-3">SKS</th>
                                            <th className="py-2 pr-3">Status</th>
                                            <th className="py-2 text-right">Aksi</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-[var(--border)]">
                                        {pagedCourses.map((c) => (
                                            <tr key={c.id}>
                                                <td className="py-2.5 pr-3 font-mono font-semibold text-[var(--accent)]">{c.code}</td>
                                                <td className="py-2.5 pr-3 font-medium text-[var(--text)]">{c.name}</td>
                                                <td className="py-2.5 pr-3 text-[var(--text-2)]">{c.program?.code}</td>
                                                <td className="py-2.5 pr-3 font-mono">{c.sks}</td>
                                                <td className="py-2.5 pr-3">
                                                    <StatusBadge status={c.is_active ? 'aktif' : 'nonaktif'} />
                                                </td>
                                                <td className="py-2.5 text-right">
                                                    <button
                                                        type="button"
                                                        onClick={() => router.post(`/admin/courses/${c.id}/toggle-active`)}
                                                        className="inline-flex h-7 items-center gap-1 rounded border border-[var(--border)] px-2.5 text-[11px] hover:border-[var(--accent)]"
                                                    >
                                                        <Power className="h-3 w-3" />
                                                        {c.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                                                    </button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                            {courseTotalPages > 1 && (
                                <div className="mt-3 flex items-center justify-between border-t border-[var(--border)] pt-3 text-xs text-[var(--text-3)]">
                                    <span>Halaman {coursePage} / {courseTotalPages}</span>
                                    <div className="flex gap-1.5">
                                        <button
                                            type="button"
                                            disabled={coursePage <= 1}
                                            onClick={() => setCoursePage((p) => p - 1)}
                                            className="h-7 rounded border border-[var(--border)] px-2.5 disabled:opacity-40"
                                        >
                                            Sebelumnya
                                        </button>
                                        <button
                                            type="button"
                                            disabled={coursePage >= courseTotalPages}
                                            onClick={() => setCoursePage((p) => p + 1)}
                                            className="h-7 rounded border border-[var(--border)] px-2.5 disabled:opacity-40"
                                        >
                                            Berikutnya
                                        </button>
                                    </div>
                                </div>
                            )}
                        </SectionCard>
                    </div>
                )}

                {/* TAB 3: GRADE SCALES */}
                {tab === 'skala' && (
                    <SectionCard
                        title="Konfigurasi Skala Huruf Mutu (A–E)"
                        subtitle="Perubahan ambang batas otomatis menghitung ulang huruf mutu kelas aktif"
                        action={
                            <button
                                type="button"
                                onClick={() => router.post('/admin/grade-scales', { scales: scalesDraft }, { preserveScroll: true })}
                                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                            >
                                <Save className="h-3.5 w-3.5" />
                                Simpan Skala Nilai
                            </button>
                        }
                    >
                        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
                            {scalesDraft.map((sc, idx) => (
                                <div key={sc.id} className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3">
                                    <div className="flex items-center justify-between">
                                        <span className="font-mono text-sm font-bold text-[var(--accent)]">{sc.letter}</span>
                                        <span className="text-[10px] text-[var(--text-3)]">{sc.predicate}</span>
                                    </div>
                                    <div className="mt-2 grid grid-cols-2 gap-1.5">
                                        <div>
                                            <label className="block text-[10px] text-[var(--text-3)]">Min</label>
                                            <input
                                                type="number"
                                                step="0.01"
                                                value={sc.min_score}
                                                onChange={(e) => {
                                                    const next = [...scalesDraft];
                                                    next[idx] = { ...sc, min_score: Number(e.target.value) };
                                                    setScalesDraft(next);
                                                }}
                                                className="mt-0.5 h-8 w-full rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 font-mono text-xs tabular-nums"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-[10px] text-[var(--text-3)]">Maks</label>
                                            <input
                                                type="number"
                                                step="0.01"
                                                value={sc.max_score}
                                                onChange={(e) => {
                                                    const next = [...scalesDraft];
                                                    next[idx] = { ...sc, max_score: Number(e.target.value) };
                                                    setScalesDraft(next);
                                                }}
                                                className="mt-0.5 h-8 w-full rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 font-mono text-xs tabular-nums"
                                            />
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </SectionCard>
                )}

                {/* TAB 4: PASSWORD REQUESTS & DIRECT STUDENT PASSWORD RESET */}
                {tab === 'sandi' && (
                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start [&>*]:min-w-0">
                        <div className="space-y-5 lg:col-span-7">
                            <SectionCard
                                title={`Antrean Pengajuan Pembaruan Sandi (${passwordRequests.length})`}
                                subtitle="Mahasiswa yang mengajukan reset sandi dapat langsung diperbarui kata sandinya di sini"
                            >
                                {passwordRequests.length === 0 ? (
                                    <p className="text-xs text-[var(--text-3)]">
                                        Belum ada pengajuan pembaruan kata sandi mahasiswa yang masuk.
                                    </p>
                                ) : (
                                    <div className="space-y-3">
                                        {passwordRequests.map((req) => (
                                            <div
                                                key={req.id}
                                                className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5"
                                            >
                                                <div className="flex flex-wrap items-start justify-between gap-2">
                                                    <div className="min-w-0">
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            <span className="font-mono text-xs font-bold text-[var(--accent)]">
                                                                {req.user?.identifier}
                                                            </span>
                                                            <span className="text-sm font-semibold text-[var(--text)]">
                                                                {req.user?.name}
                                                            </span>
                                                            <StatusBadge
                                                                status={
                                                                    req.status === 'approved'
                                                                        ? 'disetujui'
                                                                        : req.status === 'rejected'
                                                                          ? 'ditolak'
                                                                          : 'menunggu'
                                                                }
                                                            />
                                                        </div>
                                                        <div className="mt-0.5 text-[11px] text-[var(--text-3)]">
                                                            {req.requested_by_email} · Jalur:{' '}
                                                            {req.channel === 'profile_change' ? 'Profil Akun' : 'Lupa Sandi Login'} ·{' '}
                                                            {formatDateTimeId(req.created_at)}
                                                        </div>
                                                    </div>
                                                </div>

                                                {req.reason && (
                                                    <p className="mt-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--text-2)]">
                                                        {req.reason}
                                                    </p>
                                                )}

                                                {req.status === 'pending' ? (
                                                    <form
                                                        onSubmit={(e) => {
                                                            e.preventDefault();
                                                            router.post(
                                                                `/admin/password-requests/${req.id}/approve`,
                                                                {
                                                                    new_password: requestPasswords[req.id] ?? '',
                                                                    admin_note: requestNotes[req.id] ?? '',
                                                                },
                                                                { preserveScroll: true },
                                                            );
                                                        }}
                                                        className="mt-3 space-y-2.5 border-t border-[var(--border)] pt-3"
                                                    >
                                                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                                            <div>
                                                                <label className="block text-[11px] font-medium text-[var(--text)]">
                                                                    Kata Sandi Baru (Min. 8 Karakter)
                                                                </label>
                                                                <div className="mt-1 flex gap-1.5">
                                                                    <input
                                                                        type="text"
                                                                        required
                                                                        minLength={8}
                                                                        placeholder="Masukkan sandi baru"
                                                                        value={requestPasswords[req.id] ?? ''}
                                                                        onChange={(e) =>
                                                                            setRequestPasswords((prev) => ({
                                                                                ...prev,
                                                                                [req.id]: e.target.value,
                                                                            }))
                                                                        }
                                                                        className="h-8.5 min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 font-mono text-xs"
                                                                    />
                                                                    <button
                                                                        type="button"
                                                                        onClick={() =>
                                                                            setRequestPasswords((prev) => ({
                                                                                ...prev,
                                                                                [req.id]: generateTempPassword(),
                                                                            }))
                                                                        }
                                                                        className="inline-flex h-8.5 shrink-0 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11px] font-medium hover:border-[var(--accent)]"
                                                                        title="Isi sandi acak sementara"
                                                                    >
                                                                        <Sparkles className="h-3 w-3 text-[var(--accent)]" />
                                                                        Acak
                                                                    </button>
                                                                </div>
                                                            </div>
                                                            <div>
                                                                <label className="block text-[11px] font-medium text-[var(--text)]">
                                                                    Catatan Admin (Opsional)
                                                                </label>
                                                                <input
                                                                    type="text"
                                                                    placeholder="Contoh: Sandi direset Admin Akademik"
                                                                    value={requestNotes[req.id] ?? ''}
                                                                    onChange={(e) =>
                                                                        setRequestNotes((prev) => ({
                                                                            ...prev,
                                                                            [req.id]: e.target.value,
                                                                        }))
                                                                    }
                                                                    className="mt-1 h-8.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs"
                                                                />
                                                            </div>
                                                        </div>
                                                        <div className="flex flex-wrap gap-2">
                                                            <button
                                                                type="submit"
                                                                className="inline-flex h-8.5 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                                                            >
                                                                <KeyRound className="h-3.5 w-3.5" />
                                                                Perbarui Sandi &amp; Setujui
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    router.post(
                                                                        `/admin/password-requests/${req.id}/reject`,
                                                                        { admin_note: requestNotes[req.id] ?? '' },
                                                                        { preserveScroll: true },
                                                                    )
                                                                }
                                                                className="inline-flex h-8.5 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text-2)] hover:border-[var(--danger)] hover:text-[var(--danger)]"
                                                            >
                                                                <XCircle className="h-3.5 w-3.5" />
                                                                Tolak
                                                            </button>
                                                        </div>
                                                    </form>
                                                ) : (
                                                    req.admin_note && (
                                                        <div className="mt-2 text-[11px] text-[var(--text-3)]">
                                                            Diproses oleh <strong>{req.handler?.name ?? 'Admin'}</strong> · {req.admin_note}
                                                        </div>
                                                    )
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </SectionCard>
                        </div>

                        <div className="lg:sticky lg:top-20 lg:col-span-5 lg:self-start">
                            <SectionCard
                                title="Perbarui Sandi Mahasiswa Langsung"
                                subtitle="Ubah kata sandi mahasiswa secara langsung oleh Admin Akademik tanpa menunggu pengajuan"
                            >
                                <form
                                    onSubmit={(e) => {
                                        e.preventDefault();
                                        if (!directStudentId) return;
                                        router.post(
                                            `/admin/students/${directStudentId}/reset-password`,
                                            {
                                                new_password: directPassword,
                                                admin_note: directNote,
                                            },
                                            {
                                                preserveScroll: true,
                                                onSuccess: () => {
                                                    setDirectPassword('');
                                                    setDirectNote('');
                                                },
                                            },
                                        );
                                    }}
                                    className="space-y-3"
                                >
                                    <div>
                                        <label className="block text-xs font-medium text-[var(--text)]">Pilih Mahasiswa</label>
                                        <Select
                                            value={directStudentId}
                                            onChange={(e) => setDirectStudentId(Number(e.target.value))}
                                            className="mt-1 h-9 w-full"
                                        >
                                            {studentsList.map((st) => (
                                                <option key={st.id} value={st.id}>
                                                    {st.identifier} — {st.name} ({st.email})
                                                </option>
                                            ))}
                                        </Select>
                                    </div>

                                    <div>
                                        <label className="block text-xs font-medium text-[var(--text)]">
                                            Kata Sandi Baru (Min. 8 Karakter)
                                        </label>
                                        <div className="mt-1 flex gap-1.5">
                                            <input
                                                type="text"
                                                required
                                                minLength={8}
                                                value={directPassword}
                                                onChange={(e) => setDirectPassword(e.target.value)}
                                                placeholder="Minimal 8 karakter"
                                                className="h-9 min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs"
                                            />
                                            <button
                                                type="button"
                                                onClick={() => setDirectPassword(generateTempPassword())}
                                                className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium hover:border-[var(--accent)]"
                                            >
                                                <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" />
                                                Acak
                                            </button>
                                        </div>
                                    </div>

                                    <div>
                                        <label className="block text-xs font-medium text-[var(--text)]">
                                            Catatan Pembaruan (Opsional)
                                        </label>
                                        <input
                                            type="text"
                                            value={directNote}
                                            onChange={(e) => setDirectNote(e.target.value)}
                                            placeholder="Contoh: Pembaruan kata sandi tatap muka di loket akademik"
                                            className="mt-1 h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs"
                                        />
                                    </div>

                                    <button
                                        type="submit"
                                        disabled={!directStudentId || directPassword.length < 8}
                                        className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
                                    >
                                        <Lock className="h-3.5 w-3.5" />
                                        Simpan &amp; Perbarui Kata Sandi
                                    </button>
                                </form>
                            </SectionCard>
                        </div>
                    </div>
                )}
            </div>

            <ConfirmDialog
                open={Boolean(deleteEventTarget)}
                danger
                title="Hapus Agenda Kalender Akademik?"
                description={`Agenda "${deleteEventTarget?.title ?? ''}" akan dihapus dari kalender terpadu seluruh civitas dan tercatat di audit log.`}
                confirmLabel="Hapus Agenda"
                onCancel={() => setDeleteEventTarget(null)}
                onConfirm={() => {
                    if (!deleteEventTarget) return;
                    const id = deleteEventTarget.id;
                    setDeleteEventTarget(null);
                    router.delete(`/admin/academic-events/${id}`, {
                        preserveScroll: true,
                        onSuccess: () => {
                            if (editingEventId === id) resetEventEditor();
                        },
                    });
                }}
            />
        </AppShell>
    );
}
