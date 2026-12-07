import React, { useDeferredValue, useMemo, useState } from 'react';
import { Head, Link, router, useForm } from '@inertiajs/react';
import { Calendar, CheckCircle2, KeyRound, Lock, MapPin, Pencil, Plus, Power, RefreshCw, Save, Search, Trash2, UserPlus, XCircle } from 'lucide-react';
import AppShell from '@/layouts/AppShell';
import { CplMatrixCard, type CplMatrixProgram } from '@/components/admin/CplMatrixCard';
import { ConfirmDialog, PageHeader, Pagination, SectionCard, Select, StatusBadge, cn, formatDateId, formatDateTimeId, useClientPagination } from '@/components/ui';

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

interface EventCategoryRow {
    id: number;
    slug: string;
    name: string;
    is_holiday_default: boolean;
    events_count: number;
}

interface AcademicEventRow {
    id: number;
    academic_period_id: number | null;
    period: { id: number; code: string; name: string } | null;
    creator_name: string | null;
    title: string;
    category: string;
    category_label: string;
    start_date: string;
    end_date: string | null;
    location: string | null;
    description: string | null;
    is_holiday: boolean;
    is_published: boolean;
}

interface LecturerRow {
    id: number;
    identifier: string;
    name: string;
    email: string;
    role: 'dosen' | 'dosen_pa' | 'kaprodi';
    role_label: string;
    prodi: string | null;
    is_active: boolean;
    must_change_password: boolean;
    taught_classes_count: number;
    advisees_count: number;
    led_programs_count: number;
}

interface Props {
    periods: any[];
    programs: any[];
    courses: any[];
    classes: any[];
    lecturers: any[];
    lecturersList?: LecturerRow[];
    canManageAcademic?: boolean;
    canManageLecturers?: boolean;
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
    eventCategories?: EventCategoryRow[];
    academicEvents?: AcademicEventRow[];
    cohortStats?: Array<{ year: string; count: number }>;
    cplMatrix?: CplMatrixProgram[];
}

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
    lecturersList = [],
    canManageAcademic = false,
    canManageLecturers = false,
    gradeScales,
    passwordRequests = [],
    studentsList = [],
    advisorsList = [],
    eventCategories = [],
    academicEvents = [],
    cohortStats = [],
    cplMatrix = [],
}: Props) {
    const activePeriodsCount = periods.filter((p) => p.is_active).length;
    const activePeriod = periods.find((p) => p.is_active) ?? periods[0];
    const initialTab = (() => {
        if (typeof window !== 'undefined') {
            const p = new URLSearchParams(window.location.search).get('tab');
            if (p === 'kalender' || p === 'prodi' || p === 'matkul' || p === 'dosen' || p === 'skala' || p === 'sandi') return p;
        }
        return 'kelas';
    })();
    const [tab, setTab] = useState<'kelas' | 'kalender' | 'prodi' | 'matkul' | 'dosen' | 'skala' | 'sandi'>(initialTab);
    const [classSearch, setClassSearch] = useState('');
    const deferredClassSearch = useDeferredValue(classSearch);
    const [courseSearch, setCourseSearch] = useState('');
    const deferredCourseSearch = useDeferredValue(courseSearch);
    const [courseProdiFilter, setCourseProdiFilter] = useState('all');
    const [paStudentSearch, setPaStudentSearch] = useState('');
    const deferredPaStudentSearch = useDeferredValue(paStudentSearch);
    const [lecturerSearch, setLecturerSearch] = useState('');
    const deferredLecturerSearch = useDeferredValue(lecturerSearch);
    const [lecturerRoleFilter, setLecturerRoleFilter] = useState<string>('all');
    const [editingProgramId, setEditingProgramId] = useState<number | null>(null);
    const [loProgramId, setLoProgramId] = useState<number | null>(null);
    const [deleteProgramTarget, setDeleteProgramTarget] = useState<any | null>(null);
    const loForm = useForm({
        code: '',
        description: '',
    });
    const [editingCourseId, setEditingCourseId] = useState<number | null>(null);
    const [deleteCourseTarget, setDeleteCourseTarget] = useState<any | null>(null);
    const [editingLecturerId, setEditingLecturerId] = useState<number | null>(null);
    const [deleteLecturerTarget, setDeleteLecturerTarget] = useState<LecturerRow | null>(null);
    const PAGE_SIZE = 8;

    const programForm = useForm({
        code: '',
        name: '',
        degree: 'D4',
        kaprodi_id: String(lecturers[0]?.id ?? ''),
    });

    const programEditForm = useForm({
        code: '',
        name: '',
        degree: 'D4',
        kaprodi_id: '',
        is_active: true,
    });

    const [cloneTarget, setCloneTarget] = useState<any | null>(null);
    const cloneForm = useForm({
        academic_period_id: '',
        code: '',
        section_name: 'A',
        include_materials: true,
    });

    const [editClassTarget, setEditClassTarget] = useState<any | null>(null);
    const editClassForm = useForm({
        dosen_id: '',
        section_name: '',
        schedule_day: '',
        schedule_time: '',
        room: '',
    });

    const openEditClass = (cls: any) => {
        setCloneTarget(null);
        setEditClassTarget(cls);
        editClassForm.setData({
            dosen_id: String(cls.dosen_id ?? cls.dosen?.id ?? ''),
            section_name: cls.section_name ?? 'A',
            schedule_day: cls.schedule_day ?? 'Senin',
            schedule_time: cls.schedule_time ?? '08:00 - 10:30',
            room: cls.room ?? '',
        });
    };

    const courseEditForm = useForm({
        program_id: '',
        code: '',
        name: '',
        sks: 3,
        semester: 4,
    });

    const defaultProdiLabel = programs[0] ? `${programs[0].degree} ${programs[0].name}` : 'D4 Teknologi Rekayasa Perangkat Lunak';
    const lecturerForm = useForm({
        identifier: '',
        name: '',
        email: '',
        role: 'dosen' as 'dosen' | 'dosen_pa' | 'kaprodi',
        prodi: defaultProdiLabel,
    });

    const lecturerEditForm = useForm({
        identifier: '',
        name: '',
        email: '',
        role: 'dosen' as 'dosen' | 'dosen_pa' | 'kaprodi',
        prodi: defaultProdiLabel,
    });

    const filteredLecturers = useMemo(() => {
        const q = deferredLecturerSearch.trim().toLowerCase();
        return lecturersList.filter((l) => {
            if (lecturerRoleFilter !== 'all' && l.role !== lecturerRoleFilter) return false;
            if (!q) return true;
            return (
                l.identifier.toLowerCase().includes(q) ||
                l.name.toLowerCase().includes(q) ||
                l.email.toLowerCase().includes(q) ||
                (l.prodi ?? '').toLowerCase().includes(q)
            );
        });
    }, [lecturersList, deferredLecturerSearch, lecturerRoleFilter]);

    const {
        page: lecturerPage,
        setPage: setLecturerPage,
        pageSize: lecturerPageSize,
        setPageSize: setLecturerPageSize,
        totalItems: lecturerTotalItems,
        totalPages: lecturerTotalPages,
        pagedItems: pagedLecturers,
    } = useClientPagination(filteredLecturers, PAGE_SIZE);

    const filteredClasses = useMemo(() => {
        const q = deferredClassSearch.trim().toLowerCase();
        if (!q) return classes;
        return classes.filter(
            (c) =>
                c.code.toLowerCase().includes(q) ||
                (c.course?.name ?? '').toLowerCase().includes(q) ||
                (c.dosen?.name ?? '').toLowerCase().includes(q),
        );
    }, [classes, deferredClassSearch]);

    const {
        page: classPage,
        setPage: setClassPage,
        pageSize: classPageSize,
        setPageSize: setClassPageSize,
        totalItems: classTotalItems,
        totalPages: classTotalPages,
        pagedItems: pagedClasses,
    } = useClientPagination(filteredClasses, PAGE_SIZE);

    const filteredCourses = useMemo(() => {
        const q = deferredCourseSearch.trim().toLowerCase();
        return courses.filter((c) => {
            if (courseProdiFilter !== 'all' && String(c.program_id) !== courseProdiFilter) return false;
            if (!q) return true;
            return c.code.toLowerCase().includes(q) || c.name.toLowerCase().includes(q);
        });
    }, [courses, deferredCourseSearch, courseProdiFilter]);

    const {
        page: coursePage,
        setPage: setCoursePage,
        pageSize: coursePageSize,
        setPageSize: setCoursePageSize,
        totalItems: courseTotalItems,
        totalPages: courseTotalPages,
        pagedItems: pagedCourses,
    } = useClientPagination(filteredCourses, PAGE_SIZE);

    const filteredPaStudents = useMemo(() => {
        const q = deferredPaStudentSearch.trim().toLowerCase();
        if (!q) return studentsList;
        return studentsList.filter(
            (st) =>
                st.identifier.toLowerCase().includes(q) ||
                st.name.toLowerCase().includes(q) ||
                (st.prodi ?? '').toLowerCase().includes(q),
        );
    }, [studentsList, deferredPaStudentSearch]);

    const {
        page: paPage,
        setPage: setPaPage,
        pageSize: paPageSize,
        setPageSize: setPaPageSize,
        totalItems: paTotalItems,
        totalPages: paTotalPages,
        pagedItems: pagedPaStudents,
    } = useClientPagination(filteredPaStudents, PAGE_SIZE);
    const [editingPeriodId, setEditingPeriodId] = useState<number | null>(null);
    const [showCreatePeriod, setShowCreatePeriod] = useState(false);
    const [showCreateClass, setShowCreateClass] = useState(false);
    const [showCreateEvent, setShowCreateEvent] = useState(false);
    const [showCreateProgram, setShowCreateProgram] = useState(false);
    const [showCreateCourse, setShowCreateCourse] = useState(false);
    const [showCreateLecturer, setShowCreateLecturer] = useState(false);
    const [deletePeriodTarget, setDeletePeriodTarget] = useState<any | null>(null);
    const [activatePeriodTarget, setActivatePeriodTarget] = useState<any | null>(null);
    const [deleteLoTarget, setDeleteLoTarget] = useState<any | null>(null);
    const periodEditForm = useForm({ code: '', name: '', start_date: '', end_date: '', min_attendance_percent: 75 });
    const periodForm = useForm({
        code: '',
        name: '',
        start_date: '',
        end_date: '',
        is_active: false,
        min_attendance_percent: 75,
    });

    const suggestPeriodFromCode = (rawCode: string) => {
        const clean = rawCode.trim();
        const m = clean.match(/^(20\d{2})([12])$/);
        if (!m) return;
        const startYear = Number(m[1]);
        const term = m[2];
        if (term === '1') {
            periodForm.setData((prev) => ({
                ...prev,
                code: clean,
                name: prev.name || `${startYear}/${startYear + 1} Ganjil`,
                start_date: prev.start_date || `${startYear}-09-01`,
                end_date: prev.end_date || `${startYear + 1}-01-24`,
            }));
        } else {
            periodForm.setData((prev) => ({
                ...prev,
                code: clean,
                name: prev.name || `${startYear}/${startYear + 1} Genap`,
                start_date: prev.start_date || `${startYear + 1}-02-16`,
                end_date: prev.end_date || `${startYear + 1}-07-10`,
            }));
        }
    };

    const getOverlappingPeriods = (start: string, end: string, ignoreId?: number) => {
        if (!start || !end || end < start) return [];
        return periods.filter((p) => {
            if (ignoreId && p.id === ignoreId) return false;
            const ps = String(p.start_date).slice(0, 10);
            const pe = String(p.end_date).slice(0, 10);
            return ps <= end && pe >= start;
        });
    };
    const [editingEventId, setEditingEventId] = useState<number | null>(null);
    const [eventCategoryFilter, setEventCategoryFilter] = useState<string>('all');
    const [deleteEventTarget, setDeleteEventTarget] = useState<AcademicEventRow | null>(null);
    const [showCategoryManager, setShowCategoryManager] = useState(false);
    const [editingCatId, setEditingCatId] = useState<number | null>(null);
    const [deleteCatTarget, setDeleteCatTarget] = useState<EventCategoryRow | null>(null);
    const categoryForm = useForm({ name: '', is_holiday_default: false });
    const categoryEditForm = useForm({ name: '', is_holiday_default: false });
    const defaultCategorySlug = eventCategories[0]?.slug ?? 'perkuliahan';
    const [requestPasswords, setRequestPasswords] = useState<Record<number, string>>({});
    const [requestNotes, setRequestNotes] = useState<Record<number, string>>({});
    const [directStudentId, setDirectStudentId] = useState<number>(studentsList[0]?.id ?? 0);
    const [directPassword, setDirectPassword] = useState('');
    const [directNote, setDirectNote] = useState('');

    const eventForm = useForm({
        academic_period_id: String(activePeriod?.id ?? ''),
        title: '',
        category: defaultCategorySlug,
        start_date: '',
        end_date: '',
        location: '',
        description: '',
        is_holiday: false,
        is_published: true,
    });

    const resetEventEditor = () => {
        setEditingEventId(null);
        setShowCreateEvent(false);
        const firstCat = eventCategories[0];
        eventForm.setData({
            academic_period_id: String(activePeriod?.id ?? ''),
            title: '',
            category: firstCat?.slug ?? 'perkuliahan',
            start_date: '',
            end_date: '',
            location: '',
            description: '',
            is_holiday: Boolean(firstCat?.is_holiday_default),
            is_published: true,
        });
        eventForm.clearErrors();
    };

    const startEditEvent = (ev: AcademicEventRow) => {
        setEditingEventId(ev.id);
        setShowCreateEvent(true);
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
        section_name: '',
        schedule_day: 'Senin',
        schedule_time: '',
        room: '',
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
        { id: 'dosen' as const, label: `Dosen & Pengampu (${lecturersList.length})` },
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
                        { label: 'Pengaturan Akademik' },
                    ]}
                    title="Pengaturan Akademik"
                    description="Kelola periode aktif, kelas perkuliahan, kalender akademik, prodi & CPL, mata kuliah, dosen, skala mutu, serta persetujuan reset sandi."
                    actions={
                        <Link
                            href="/calendar"
                            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                        >
                            <Calendar className="h-3.5 w-3.5 text-[var(--accent-fg)]" />
                            Lihat Kalender
                        </Link>
                    }
                />

                {/* Compact Academic Operations KPI Strip */}
                <section className="card-surface overflow-hidden rounded-xl border">
                    <div className="grid grid-cols-2 divide-x divide-y divide-[var(--border)] lg:grid-cols-4 lg:divide-y-0">
                        <button
                            type="button"
                            onClick={() => setTab('kelas')}
                            className="p-3.5 text-left transition-colors hover:bg-[var(--surface-2)]/50 sm:px-5"
                        >
                            <div className="text-[11px] font-medium text-[var(--text-3)]">Periode &amp; Kelas</div>
                            <div className="mt-1 flex items-baseline gap-2">
                                <span className="font-mono text-xl font-bold text-[var(--text)] tabular-nums">{classes.length}</span>
                                <span className="text-[11px] text-[var(--text-2)]">{activePeriodsCount} periode aktif</span>
                            </div>
                        </button>
                        <button
                            type="button"
                            onClick={() => setTab('prodi')}
                            className="p-3.5 text-left transition-colors hover:bg-[var(--surface-2)]/50 sm:px-5"
                        >
                            <div className="text-[11px] font-medium text-[var(--text-3)]">Prodi &amp; Mata Kuliah</div>
                            <div className="mt-1 flex items-baseline gap-2">
                                <span className="font-mono text-xl font-bold text-[var(--text)] tabular-nums">{programs.length}</span>
                                <span className="text-[11px] text-[var(--text-2)]">{courses.length} mata kuliah</span>
                            </div>
                        </button>
                        <button
                            type="button"
                            onClick={() => setTab('dosen')}
                            className="p-3.5 text-left transition-colors hover:bg-[var(--surface-2)]/50 sm:px-5"
                        >
                            <div className="text-[11px] font-medium text-[var(--text-3)]">Dosen &amp; Agenda</div>
                            <div className="mt-1 flex items-baseline gap-2">
                                <span className="font-mono text-xl font-bold text-[var(--text)] tabular-nums">{lecturersList.length}</span>
                                <span className="text-[11px] text-[var(--text-2)]">{academicEvents.length} agenda kalender</span>
                            </div>
                        </button>
                        <button
                            type="button"
                            onClick={() => setTab('sandi')}
                            className="p-3.5 text-left transition-colors hover:bg-[var(--surface-2)]/50 sm:px-5"
                        >
                            <div className="text-[11px] font-medium text-[var(--text-3)]">Antrean Reset Sandi</div>
                            <div className="mt-1 flex items-baseline gap-2">
                                <span
                                    className={cn(
                                        'font-mono text-xl font-bold tabular-nums',
                                        pendingRequestsCount > 0 ? 'text-[var(--warning)]' : 'text-[var(--success)]',
                                    )}
                                >
                                    {pendingRequestsCount}
                                </span>
                                <span className="text-[11px] text-[var(--text-2)]">
                                    {pendingRequestsCount > 0 ? 'menunggu persetujuan' : 'semua tuntas'}
                                </span>
                            </div>
                        </button>
                    </div>
                </section>

                {/* Clean Tab Bar */}
                <div className="flex gap-1 overflow-x-auto border-b border-[var(--border)] pb-px">
                    {tabs.map((t) => (
                        <button
                            key={t.id}
                            type="button"
                            onClick={() => setTab(t.id)}
                            className={cn(
                                'inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-xs whitespace-nowrap transition-colors',
                                tab === t.id
                                    ? 'border-[var(--accent)] font-semibold text-[var(--accent-fg)]'
                                    : 'border-transparent font-medium text-[var(--text-2)] hover:text-[var(--text)]',
                            )}
                        >
                            <span>{t.label}</span>
                            {t.id === 'sandi' && pendingRequestsCount > 0 && (
                                <span className="rounded-full bg-[var(--warning-soft)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--warning)]">
                                    {pendingRequestsCount}
                                </span>
                            )}
                        </button>
                    ))}
                </div>

                {/* TAB 1: PERIODS & CLASSES */}
                {tab === 'kelas' && (
                    <div className="space-y-5">
                        <SectionCard
                            title={`Periode Akademik (${activePeriodsCount} Aktif)`}
                            subtitle="Beberapa periode dapat aktif bersamaan sesuai jadwal angkatan."
                            action={
                                canManageAcademic ? (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setShowCreatePeriod((v) => !v);
                                            periodForm.clearErrors();
                                        }}
                                        className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                                    >
                                        <Plus className="h-3.5 w-3.5" />
                                        {showCreatePeriod ? 'Tutup Form' : 'Tambah Periode'}
                                    </button>
                                ) : null
                            }
                        >
                            {canManageAcademic && showCreatePeriod && (
                                <form
                                    onSubmit={(e) => {
                                        e.preventDefault();
                                        periodForm.post('/admin/periods', {
                                            preserveScroll: true,
                                            onSuccess: () => {
                                                periodForm.reset();
                                                setShowCreatePeriod(false);
                                            },
                                        });
                                    }}
                                    className="mb-4 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4"
                                >
                                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                                        <div>
                                            <span className="text-xs font-semibold text-[var(--text)]">
                                                Tambah Periode Akademik Baru
                                            </span>
                                            <p className="text-[11px] text-[var(--text-3)]">
                                                Ketik kode 5 digit (misal <span className="font-mono">20262</span>) untuk saran nama &amp; rentang tanggal otomatis.
                                            </p>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => setShowCreatePeriod(false)}
                                            className="text-[11px] text-[var(--text-3)] hover:text-[var(--text)]"
                                        >
                                            Batal
                                        </button>
                                    </div>
                                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                                        <div>
                                            <label className="block text-[11px] font-medium text-[var(--text-2)]">
                                                Kode Periode
                                            </label>
                                            <input
                                                type="text"
                                                required
                                                maxLength={20}
                                                placeholder="Contoh: 20262"
                                                value={periodForm.data.code}
                                                onChange={(e) => {
                                                    const val = e.target.value;
                                                    periodForm.setData('code', val);
                                                    suggestPeriodFromCode(val);
                                                }}
                                                className="mt-1 h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 font-mono text-xs"
                                            />
                                            {periodForm.errors.code && (
                                                <p className="mt-1 text-[11px] text-[var(--danger)]">{periodForm.errors.code}</p>
                                            )}
                                        </div>
                                        <div>
                                            <label className="block text-[11px] font-medium text-[var(--text-2)]">
                                                Nama Periode
                                            </label>
                                            <input
                                                type="text"
                                                required
                                                maxLength={120}
                                                placeholder="Contoh: 2026/2027 Genap"
                                                value={periodForm.data.name}
                                                onChange={(e) => periodForm.setData('name', e.target.value)}
                                                className="mt-1 h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs"
                                            />
                                            {periodForm.errors.name && (
                                                <p className="mt-1 text-[11px] text-[var(--danger)]">{periodForm.errors.name}</p>
                                            )}
                                        </div>
                                        <div>
                                            <label className="block text-[11px] font-medium text-[var(--text-2)]">
                                                Tanggal Mulai
                                            </label>
                                            <input
                                                type="date"
                                                required
                                                value={periodForm.data.start_date}
                                                onChange={(e) => periodForm.setData('start_date', e.target.value)}
                                                className="mt-1 h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs"
                                            />
                                            {periodForm.errors.start_date && (
                                                <p className="mt-1 text-[11px] text-[var(--danger)]">{periodForm.errors.start_date}</p>
                                            )}
                                        </div>
                                        <div>
                                            <label className="block text-[11px] font-medium text-[var(--text-2)]">
                                                Tanggal Selesai
                                            </label>
                                            <input
                                                type="date"
                                                required
                                                value={periodForm.data.end_date}
                                                onChange={(e) => periodForm.setData('end_date', e.target.value)}
                                                className="mt-1 h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs"
                                            />
                                            {periodForm.errors.end_date && (
                                                <p className="mt-1 text-[11px] text-[var(--danger)]">{periodForm.errors.end_date}</p>
                                            )}
                                        </div>
                                        <div>
                                            <label className="block text-[11px] font-medium text-[var(--text-2)]">
                                                Min. Hadir UAS (%)
                                            </label>
                                            <input
                                                type="number"
                                                min={50}
                                                max={100}
                                                value={periodForm.data.min_attendance_percent}
                                                onChange={(e) => periodForm.setData('min_attendance_percent', Number(e.target.value))}
                                                className="mt-1 h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 font-mono text-xs"
                                            />
                                        </div>
                                    </div>
                                    {(() => {
                                        const overlaps = getOverlappingPeriods(periodForm.data.start_date, periodForm.data.end_date);
                                        if (overlaps.length === 0) return null;
                                        return (
                                            <div className="mt-3 rounded-lg border border-[var(--warning)]/40 bg-[var(--warning-soft)] px-3 py-2 text-[11px] text-[var(--warning)]">
                                                Peringatan: Rentang tanggal ini bertumpuk dengan periode{' '}
                                                <strong>{overlaps.map((o) => `${o.code} (${o.name})`).join(', ')}</strong>. Pastikan jadwal memang sesuai sebelum menyimpan.
                                            </div>
                                        );
                                    })()}
                                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                                        <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[var(--text-2)]">
                                            <input
                                                type="checkbox"
                                                checked={periodForm.data.is_active}
                                                onChange={(e) => periodForm.setData('is_active', e.target.checked)}
                                                className="h-4 w-4 rounded border-[var(--border)] accent-[var(--accent)]"
                                            />
                                            Langsung aktifkan periode ini saat dibuat
                                        </label>
                                        <button
                                            type="submit"
                                            disabled={periodForm.processing}
                                            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
                                        >
                                            <Save className="h-3.5 w-3.5" />
                                            {periodForm.processing ? 'Menyimpan...' : 'Simpan Periode Baru'}
                                        </button>
                                    </div>
                                </form>
                            )}
                            <div className="grid gap-3 sm:grid-cols-2">
                                {periods.map((p) => {
                                    const isEditingPeriod = editingPeriodId === p.id;
                                    const classesCount = Number(p.classes_count ?? 0);
                                    const eventsCount = Number(p.events_count ?? 0);
                                    const canDelete = !p.is_active && classesCount === 0 && eventsCount === 0;
                                    const deleteBlockReason = p.is_active
                                        ? 'Periode aktif tidak dapat dihapus'
                                        : `Masih memiliki ${classesCount} kelas dan ${eventsCount} agenda kalender`;
                                    return (
                                        <div
                                            key={p.id}
                                            className={cn(
                                                'rounded-lg border bg-[var(--bg)] p-3.5',
                                                p.is_active ? 'border-[var(--success)]/45' : 'border-[var(--border)]',
                                            )}
                                        >
                                            {!canManageAcademic || !isEditingPeriod ? (
                                                <div className="flex flex-wrap items-start justify-between gap-2.5">
                                                    <div className="min-w-0">
                                                        <div className="flex flex-wrap items-center gap-1.5">
                                                            <span className="font-mono text-xs font-semibold text-[var(--accent-fg)]">{p.code}</span>
                                                            <span className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-2)]">
                                                                {classesCount} Kelas · {eventsCount} Agenda
                                                            </span>
                                                        </div>
                                                        <div className="mt-0.5 text-sm font-semibold text-[var(--text)]">{p.name}</div>
                                                        <div className="text-[11px] text-[var(--text-3)]">
                                                            {formatDateId(p.start_date)} s.d. {formatDateId(p.end_date)} · Ambang Hadir ≥{' '}
                                                            <strong className="font-mono text-[var(--text-2)]">
                                                                {p.min_attendance_percent ?? 75}%
                                                            </strong>
                                                        </div>
                                                    </div>
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        {canManageAcademic ? (
                                                            <>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => {
                                                                        setEditingPeriodId(p.id);
                                                                        periodEditForm.setData({
                                                                            code: p.code,
                                                                            name: p.name,
                                                                            start_date: String(p.start_date).slice(0, 10),
                                                                            end_date: String(p.end_date).slice(0, 10),
                                                                            min_attendance_percent: Number(p.min_attendance_percent ?? 75),
                                                                        });
                                                                        periodEditForm.clearErrors();
                                                                    }}
                                                                    className="inline-flex h-8 items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--text-2)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                                                >
                                                                    <Pencil className="h-3 w-3" />
                                                                    Ubah
                                                                </button>
                                                                {p.is_active ? (
                                                                    <>
                                                                        <span className="inline-flex h-8 items-center gap-1 rounded-md bg-[var(--success-soft)] px-2.5 text-xs font-medium text-[var(--success)]">
                                                                            <CheckCircle2 className="h-3.5 w-3.5" /> Aktif
                                                                        </span>
                                                                        <button
                                                                            type="button"
                                                                            disabled={activePeriodsCount <= 1}
                                                                            title={
                                                                                activePeriodsCount <= 1
                                                                                    ? 'Minimal 1 periode harus tetap aktif'
                                                                                    : 'Nonaktifkan periode ini'
                                                                            }
                                                                            onClick={() =>
                                                                                router.post(`/admin/periods/${p.id}/activate`, {}, { preserveScroll: true })
                                                                            }
                                                                            className={cn(
                                                                                'h-8 rounded-md border px-2.5 text-xs font-medium transition-colors',
                                                                                activePeriodsCount > 1
                                                                                    ? 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-2)] hover:border-[var(--warning)] hover:text-[var(--warning)]'
                                                                                    : 'cursor-not-allowed border-[var(--border)] bg-[var(--surface-2)]/60 text-[var(--text-3)] opacity-50',
                                                                            )}
                                                                        >
                                                                            Nonaktifkan
                                                                        </button>
                                                                    </>
                                                                ) : (
                                                                    <>
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => setActivatePeriodTarget(p)}
                                                                            className="h-8 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                                                        >
                                                                            Aktifkan
                                                                        </button>
                                                                        <button
                                                                            type="button"
                                                                            disabled={!canDelete}
                                                                            title={canDelete ? 'Hapus periode kosong ini' : deleteBlockReason}
                                                                            onClick={() => setDeletePeriodTarget(p)}
                                                                            className={cn(
                                                                                'inline-flex h-8 items-center gap-1 rounded-md border px-2 text-xs font-medium transition-colors',
                                                                                canDelete
                                                                                    ? 'border-[var(--danger)]/35 bg-[var(--surface)] text-[var(--danger)] hover:bg-[var(--danger-soft)]'
                                                                                    : 'cursor-not-allowed border-[var(--border)] bg-[var(--surface-2)]/60 text-[var(--text-3)] opacity-55',
                                                                            )}
                                                                        >
                                                                            <Trash2 className="h-3.5 w-3.5" />
                                                                        </button>
                                                                    </>
                                                                )}
                                                            </>
                                                        ) : (
                                                            p.is_active && (
                                                                <span className="inline-flex h-8 items-center gap-1 rounded-md bg-[var(--success-soft)] px-2.5 text-xs font-medium text-[var(--success)]">
                                                                    <CheckCircle2 className="h-3.5 w-3.5" /> Aktif
                                                                </span>
                                                            )
                                                        )}
                                                    </div>
                                                </div>
                                            ) : (
                                                <form
                                                    onSubmit={(e) => {
                                                        e.preventDefault();
                                                        periodEditForm.post(`/admin/periods/${p.id}/update`, {
                                                            preserveScroll: true,
                                                            onSuccess: () => setEditingPeriodId(null),
                                                        });
                                                    }}
                                                    className="space-y-2.5"
                                                >
                                                    <div className="flex items-center justify-between gap-2">
                                                        <span className="font-mono text-xs font-semibold text-[var(--accent-fg)]">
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
                                                    <div className="grid grid-cols-3 gap-2">
                                                        <div>
                                                            <label className="block text-[11px] text-[var(--text-3)]">Kode</label>
                                                            <input
                                                                type="text"
                                                                required
                                                                maxLength={20}
                                                                value={periodEditForm.data.code}
                                                                onChange={(e) => periodEditForm.setData('code', e.target.value)}
                                                                className="mt-1 h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 font-mono text-xs"
                                                            />
                                                        </div>
                                                        <div className="col-span-2">
                                                            <label className="block text-[11px] text-[var(--text-3)]">Nama Periode</label>
                                                            <input
                                                                type="text"
                                                                required
                                                                maxLength={120}
                                                                value={periodEditForm.data.name}
                                                                onChange={(e) => periodEditForm.setData('name', e.target.value)}
                                                                className="mt-1 h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs"
                                                            />
                                                        </div>
                                                    </div>
                                                    {(periodEditForm.errors.code || periodEditForm.errors.name) && (
                                                        <p className="text-[11px] text-[var(--danger)]">
                                                            {periodEditForm.errors.code || periodEditForm.errors.name}
                                                        </p>
                                                    )}
                                                    <div className="grid grid-cols-3 gap-2">
                                                        <div>
                                                            <label className="block text-[11px] text-[var(--text-3)]">Tanggal Mulai</label>
                                                            <input
                                                                type="date"
                                                                required
                                                                value={periodEditForm.data.start_date}
                                                                onChange={(e) => periodEditForm.setData('start_date', e.target.value)}
                                                                className="mt-1 h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs"
                                                            />
                                                        </div>
                                                        <div>
                                                            <label className="block text-[11px] text-[var(--text-3)]">Tanggal Selesai</label>
                                                            <input
                                                                type="date"
                                                                required
                                                                value={periodEditForm.data.end_date}
                                                                onChange={(e) => periodEditForm.setData('end_date', e.target.value)}
                                                                className="mt-1 h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs"
                                                            />
                                                        </div>
                                                        <div>
                                                            <label className="block text-[11px] text-[var(--text-3)]">Min. Hadir (%)</label>
                                                            <input
                                                                type="number"
                                                                min={50}
                                                                max={100}
                                                                value={periodEditForm.data.min_attendance_percent}
                                                                onChange={(e) => periodEditForm.setData('min_attendance_percent', Number(e.target.value))}
                                                                className="mt-1 h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 font-mono text-xs"
                                                            />
                                                        </div>
                                                    </div>
                                                    {periodEditForm.errors.end_date && (
                                                        <p className="text-[11px] text-[var(--danger)]">{periodEditForm.errors.end_date}</p>
                                                    )}
                                                    {(() => {
                                                        const overlaps = getOverlappingPeriods(periodEditForm.data.start_date, periodEditForm.data.end_date, p.id);
                                                        if (overlaps.length === 0) return null;
                                                        return (
                                                            <p className="text-[11px] text-[var(--warning)]">
                                                                Bertumpuk dengan: {overlaps.map((o) => o.code).join(', ')}
                                                            </p>
                                                        );
                                                    })()}
                                                    <div className="flex justify-end">
                                                        <button
                                                            type="submit"
                                                            disabled={periodEditForm.processing}
                                                            className="inline-flex h-8 items-center gap-1 rounded-md bg-[var(--accent)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
                                                        >
                                                            <Save className="h-3 w-3" /> Simpan Perubahan
                                                        </button>
                                                    </div>
                                                </form>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </SectionCard>

                        {canManageAcademic && (showCreateClass || Boolean(classForm.errors.code)) && (
                            <SectionCard
                                title="Buka Kelas Perkuliahan Baru"
                                subtitle="Otomatis membuat draf RPS beserta kerangka 16 pertemuan"
                            >
                            <form onSubmit={handleCreateClass} className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">
                                <div>
                                    <label className="mb-1 block text-[11px] font-medium text-[var(--text-2)]">Periode Akademik</label>
                                    <Select
                                        value={classForm.data.academic_period_id}
                                        onChange={(e) => classForm.setData('academic_period_id', e.target.value)}
                                        className="h-10 w-full"
                                    >
                                        {periods.map((p) => (
                                            <option key={p.id} value={p.id}>
                                                {p.code} - {p.name}{p.is_active ? ' (Aktif)' : ''}
                                            </option>
                                        ))}
                                    </Select>
                                </div>

                                <div>
                                    <label className="mb-1 block text-[11px] font-medium text-[var(--text-2)]">Mata Kuliah</label>
                                    <Select
                                        value={classForm.data.course_id}
                                        onChange={(e) => classForm.setData('course_id', e.target.value)}
                                        className="h-10 w-full"
                                    >
                                        {courses.map((c) => (
                                            <option key={c.id} value={c.id}>
                                                {c.code} - {c.name}
                                            </option>
                                        ))}
                                    </Select>
                                </div>

                                <div>
                                    <label className="mb-1 block text-[11px] font-medium text-[var(--text-2)]">Dosen Pengampu</label>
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
                                </div>

                                <div>
                                    <label className="mb-1 block text-[11px] font-medium text-[var(--text-2)]">Kode Kelas</label>
                                    <input
                                        type="text"
                                        required
                                        placeholder="Mis: TRPL402-B"
                                        value={classForm.data.code}
                                        onChange={(e) => classForm.setData('code', e.target.value.toUpperCase())}
                                        className="h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs"
                                    />
                                </div>

                                <div>
                                    <label className="mb-1 block text-[11px] font-medium text-[var(--text-2)]">Nama Rombel / Kelas</label>
                                    <input
                                        type="text"
                                        required
                                        placeholder="Mis: Kelas TRPL 4B"
                                        value={classForm.data.section_name}
                                        onChange={(e) => classForm.setData('section_name', e.target.value)}
                                        className="h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs"
                                    />
                                </div>

                                <div>
                                    <label className="mb-1 block text-[11px] font-medium text-[var(--text-2)]">Hari Kuliah</label>
                                    <Select
                                        value={classForm.data.schedule_day}
                                        onChange={(e) => classForm.setData('schedule_day', e.target.value)}
                                        className="h-10 w-full"
                                    >
                                        {['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'].map((d) => (
                                            <option key={d} value={d}>
                                                {d}
                                            </option>
                                        ))}
                                    </Select>
                                </div>

                                <div>
                                    <label className="mb-1 block text-[11px] font-medium text-[var(--text-2)]">Jam Kuliah</label>
                                    <input
                                        type="text"
                                        required
                                        placeholder="10:00 - 12:30"
                                        value={classForm.data.schedule_time}
                                        onChange={(e) => classForm.setData('schedule_time', e.target.value)}
                                        className="h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs"
                                    />
                                </div>

                                <div className="flex items-end gap-2">
                                    <div className="min-w-0 flex-1">
                                        <label className="mb-1 block text-[11px] font-medium text-[var(--text-2)]">Ruangan</label>
                                        <input
                                            type="text"
                                            required
                                            placeholder="Lab Komputer 2"
                                            value={classForm.data.room}
                                            onChange={(e) => classForm.setData('room', e.target.value)}
                                            className="h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs"
                                        />
                                    </div>
                                    <button
                                        type="submit"
                                        disabled={classForm.processing}
                                        className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                                    >
                                        <Plus className="h-3.5 w-3.5" />
                                        Buka Kelas
                                    </button>
                                </div>
                            </form>
                            {classForm.errors.code && <p className="mt-2 text-xs text-[var(--danger)]">{classForm.errors.code}</p>}
                            </SectionCard>
                        )}

                        <SectionCard
                            title={`Daftar Kelas Aktif (${filteredClasses.length}/${classes.length})`}
                            action={
                                <div className="flex flex-wrap items-center gap-2">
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
                                            className="h-8 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] pr-2.5 pl-8 text-xs sm:w-52"
                                        />
                                    </div>
                                    {canManageAcademic && (
                                        <button
                                            type="button"
                                            onClick={() => setShowCreateClass((v) => !v)}
                                            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                                        >
                                            <Plus className="h-3.5 w-3.5" />
                                            {showCreateClass ? 'Tutup Form' : 'Buka Kelas'}
                                        </button>
                                    )}
                                </div>
                            }
                        >
                            {/* Mobile Cards */}
                            <div className="space-y-2.5 md:hidden">
                                {pagedClasses.map((cls) => (
                                    <div key={cls.id} className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3">
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="font-mono text-xs font-semibold text-[var(--accent-fg)]">{cls.code}</span>
                                            <span className="font-mono text-[11px] text-[var(--text-2)]">{cls.enrollments_count} Mhs</span>
                                        </div>
                                        <div className="mt-1 text-sm font-semibold text-[var(--text)]">{cls.course?.name}</div>
                                        <div className="mt-0.5 text-[11px] text-[var(--text-2)]">
                                            {cls.dosen?.name} · {cls.schedule_day}, {cls.schedule_time} ({cls.room})
                                        </div>
                                        {canManageAcademic && (
                                            <div className="mt-2 flex flex-wrap gap-1.5 border-t border-[var(--border)] pt-2">
                                                <button
                                                    type="button"
                                                    onClick={() => openEditClass(cls)}
                                                    className="inline-flex h-7 items-center gap-1 rounded border border-[var(--border)] bg-[var(--surface)] px-2 text-[11px] font-medium text-[var(--text)] hover:border-[var(--accent)]"
                                                >
                                                    Edit Jadwal
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setEditClassTarget(null);
                                                        setCloneTarget(cls);
                                                        cloneForm.setData({
                                                            academic_period_id: String(periods[0]?.id ?? cls.academic_period_id ?? ''),
                                                            code: `${cls.code}-NEW`,
                                                            section_name: cls.section_name ?? 'A',
                                                            include_materials: true,
                                                        });
                                                    }}
                                                    className="inline-flex h-7 items-center gap-1 rounded border border-[var(--border)] bg-[var(--surface)] px-2 text-[11px] font-medium text-[var(--accent-fg)] hover:border-[var(--accent)]"
                                                >
                                                    Kloning Kelas &amp; RPS
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                ))}
                            </div>

                            {canManageAcademic && editClassTarget && (
                                <form
                                    onSubmit={(e) => {
                                        e.preventDefault();
                                        editClassForm.post(`/admin/classes/${editClassTarget.id}/update`, {
                                            preserveScroll: true,
                                            onSuccess: () => setEditClassTarget(null),
                                        });
                                    }}
                                    className="mb-3 grid gap-2.5 rounded-lg border border-[var(--accent)]/40 bg-[var(--accent-soft)]/25 p-3 text-xs sm:grid-cols-6"
                                >
                                    <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-6">
                                        <span className="font-semibold text-[var(--text)]">
                                            Edit Jadwal &amp; Pengampu Kelas {editClassTarget.code} ({editClassTarget.course?.name})
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() => setEditClassTarget(null)}
                                            className="text-[11px] text-[var(--text-3)] hover:text-[var(--text)]"
                                        >
                                            Tutup
                                        </button>
                                    </div>
                                    <Select
                                        value={editClassForm.data.dosen_id}
                                        onChange={(e) => editClassForm.setData('dosen_id', e.target.value)}
                                        className="h-8 sm:col-span-2"
                                    >
                                        {lecturers.map((d) => (
                                            <option key={d.id} value={d.id}>
                                                {d.name} ({d.identifier})
                                            </option>
                                        ))}
                                    </Select>
                                    <input
                                        type="text"
                                        required
                                        placeholder="Paralel (A/B)"
                                        value={editClassForm.data.section_name}
                                        onChange={(e) => editClassForm.setData('section_name', e.target.value)}
                                        className="h-8 rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs"
                                    />
                                    <input
                                        type="text"
                                        required
                                        placeholder="Hari (Senin)"
                                        value={editClassForm.data.schedule_day}
                                        onChange={(e) => editClassForm.setData('schedule_day', e.target.value)}
                                        className="h-8 rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs"
                                    />
                                    <input
                                        type="text"
                                        required
                                        placeholder="08:00 - 10:30"
                                        value={editClassForm.data.schedule_time}
                                        onChange={(e) => editClassForm.setData('schedule_time', e.target.value)}
                                        className="h-8 rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 font-mono text-xs"
                                    />
                                    <input
                                        type="text"
                                        required
                                        placeholder="Ruang / Lab"
                                        value={editClassForm.data.room}
                                        onChange={(e) => editClassForm.setData('room', e.target.value)}
                                        className="h-8 rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs"
                                    />
                                    <div className="flex justify-end gap-2 sm:col-span-6">
                                        <button
                                            type="button"
                                            onClick={() => setEditClassTarget(null)}
                                            className="h-8 rounded border border-[var(--border)] bg-[var(--surface)] px-3 text-xs text-[var(--text-2)]"
                                        >
                                            Batal
                                        </button>
                                        <button
                                            type="submit"
                                            disabled={editClassForm.processing}
                                            className="h-8 rounded bg-[var(--accent)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                                        >
                                            Simpan Perubahan Kelas
                                        </button>
                                    </div>
                                </form>
                            )}

                            {canManageAcademic && cloneTarget && (
                                <form
                                    onSubmit={(e) => {
                                        e.preventDefault();
                                        cloneForm.post(`/admin/classes/${cloneTarget.id}/clone`, {
                                            preserveScroll: true,
                                            onSuccess: () => setCloneTarget(null),
                                        });
                                    }}
                                    className="mb-3 grid gap-2.5 rounded-lg border border-[var(--accent)]/40 bg-[var(--accent-soft)]/25 p-3 text-xs sm:grid-cols-5"
                                >
                                    <div className="sm:col-span-5 flex flex-wrap items-center justify-between gap-2">
                                        <span className="font-semibold text-[var(--text)]">
                                            Kloning Kelas {cloneTarget.code} ({cloneTarget.course?.name}) beserta RPS &amp; 16 Pertemuan
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() => setCloneTarget(null)}
                                            className="text-[11px] text-[var(--text-3)] hover:text-[var(--text)]"
                                        >
                                            Tutup
                                        </button>
                                    </div>
                                    <Select
                                        value={cloneForm.data.academic_period_id}
                                        onChange={(e) => cloneForm.setData('academic_period_id', e.target.value)}
                                        className="h-8 sm:col-span-2"
                                    >
                                        {periods.map((per) => (
                                            <option key={per.id} value={per.id}>
                                                {per.code} - {per.name}
                                            </option>
                                        ))}
                                    </Select>
                                    <input
                                        type="text"
                                        required
                                        placeholder="Kode Kelas Baru"
                                        value={cloneForm.data.code}
                                        onChange={(e) => cloneForm.setData('code', e.target.value.toUpperCase())}
                                        className="h-8 rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 font-mono text-xs uppercase"
                                    />
                                    <input
                                        type="text"
                                        required
                                        placeholder="Kelas (A/B)"
                                        value={cloneForm.data.section_name}
                                        onChange={(e) => cloneForm.setData('section_name', e.target.value)}
                                        className="h-8 rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs"
                                    />
                                    <button
                                        type="submit"
                                        disabled={cloneForm.processing}
                                        className="h-8 rounded bg-[var(--accent)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                                    >
                                        Salin Kelas
                                    </button>
                                    <label className="sm:col-span-5 flex cursor-pointer items-center gap-2 text-[11px] text-[var(--text-2)]">
                                        <input
                                            type="checkbox"
                                            checked={cloneForm.data.include_materials}
                                            onChange={(e) => cloneForm.setData('include_materials', e.target.checked)}
                                            className="accent-[var(--accent)]"
                                        />
                                        Sertakan salinan materi pertemuan sebagai draf
                                    </label>
                                </form>
                            )}

                            {/* Desktop Table */}
                            <div className="hidden overflow-x-auto md:block">
                                <table className="w-full text-left text-xs">
                                    <thead>
                                        <tr className="border-b border-[var(--border)] text-[11px] text-[var(--text-3)]">
                                            <th className="py-2 pr-3">Kode</th>
                                            <th className="py-2 pr-3">Mata Kuliah</th>
                                            <th className="py-2 pr-3">Dosen</th>
                                            <th className="py-2 pr-3">Jadwal &amp; Ruang</th>
                                            <th className="py-2 text-right">Peserta</th>
                                            {canManageAcademic && <th className="py-2 pl-3 text-right">Aksi</th>}
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-[var(--border)]">
                                        {pagedClasses.map((cls) => (
                                            <tr key={cls.id}>
                                                <td className="py-2.5 pr-3 font-mono font-semibold text-[var(--accent-fg)]">{cls.code}</td>
                                                <td className="py-2.5 pr-3 font-medium text-[var(--text)]">{cls.course?.name}</td>
                                                <td className="py-2.5 pr-3 text-[var(--text-2)]">{cls.dosen?.name}</td>
                                                <td className="py-2.5 pr-3 text-[var(--text-2)]">
                                                    {cls.schedule_day}, {cls.schedule_time} · {cls.room}
                                                </td>
                                                <td className="py-2.5 text-right font-mono">{cls.enrollments_count}</td>
                                                {canManageAcademic && (
                                                    <td className="py-2.5 pl-3 text-right">
                                                        <div className="inline-flex items-center gap-1.5">
                                                            <button
                                                                type="button"
                                                                onClick={() => openEditClass(cls)}
                                                                className="rounded border border-[var(--border)] px-2 py-0.5 text-[11px] font-medium text-[var(--text)] hover:border-[var(--accent)]"
                                                            >
                                                                Edit
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    setEditClassTarget(null);
                                                                    setCloneTarget(cls);
                                                                    cloneForm.setData({
                                                                        academic_period_id: String(periods[0]?.id ?? cls.academic_period_id ?? ''),
                                                                        code: `${cls.code}-NEW`,
                                                                        section_name: cls.section_name ?? 'A',
                                                                        include_materials: true,
                                                                    });
                                                                }}
                                                                className="rounded border border-[var(--border)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-fg)] hover:border-[var(--accent)]"
                                                            >
                                                                Kloning
                                                            </button>
                                                        </div>
                                                    </td>
                                                )}
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                            {classTotalPages > 1 || classTotalItems > 8 ? (
                                <Pagination
                                    page={classPage}
                                    totalPages={classTotalPages}
                                    totalItems={classTotalItems}
                                    pageSize={classPageSize}
                                    onPageChange={setClassPage}
                                    onPageSizeChange={setClassPageSize}
                                    pageSizeOptions={[8, 15, 30]}
                                    itemLabel="kelas"
                                />
                            ) : null}
                        </SectionCard>
                    </div>
                )}

                {/* TAB 2: ACADEMIC CALENDAR MANAGEMENT */}
                {tab === 'kalender' && (() => {
                    const eventFormOpen =
                        canManageAcademic &&
                        (showCreateEvent ||
                            editingEventId !== null ||
                            Boolean(eventForm.errors.title || eventForm.errors.start_date || eventForm.errors.end_date));
                    return (
                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
                        {eventFormOpen && (
                        <div className="lg:col-span-5">
                            <SectionCard
                                title={editingEventId ? 'Sunting Agenda Kalender Akademik' : 'Tambah Agenda Kalender Akademik'}
                                subtitle="Agenda yang diterbitkan otomatis tampil pada Kalender & Jadwal seluruh civitas serta berkas .ics."
                                action={
                                    <button
                                        type="button"
                                        onClick={resetEventEditor}
                                        className="h-8 rounded-lg border border-[var(--border)] px-3 text-xs font-medium text-[var(--text-2)] hover:text-[var(--text)]"
                                    >
                                        {editingEventId ? 'Batal Edit' : 'Tutup Form'}
                                    </button>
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
                                                        {p.code} - {p.name}
                                                    </option>
                                                ))}
                                            </Select>
                                        </div>

                                        <div>
                                            <div className="flex items-center justify-between gap-2">
                                                <label className="block text-xs font-medium text-[var(--text)]">Kategori Agenda</label>
                                                <button
                                                    type="button"
                                                    onClick={() => setShowCategoryManager((v) => !v)}
                                                    className="text-[11px] font-medium text-[var(--accent-fg)] hover:underline"
                                                >
                                                    {showCategoryManager ? 'Tutup Kelola' : '+ Kelola Kategori'}
                                                </button>
                                            </div>
                                            <Select
                                                value={eventForm.data.category}
                                                onChange={(e) => {
                                                    const nextCat = e.target.value;
                                                    const matched = eventCategories.find((c) => c.slug === nextCat);
                                                    eventForm.setData({
                                                        ...eventForm.data,
                                                        category: nextCat,
                                                        is_holiday: matched ? matched.is_holiday_default : eventForm.data.is_holiday,
                                                    });
                                                }}
                                                className="mt-1 h-9 w-full"
                                            >
                                                {eventCategories.map((c) => (
                                                    <option key={c.slug} value={c.slug}>
                                                        {c.name}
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
                        )}

                        <div className={cn('space-y-5', eventFormOpen ? 'lg:col-span-7' : 'lg:col-span-12')}>
                            {canManageAcademic && showCategoryManager && (
                                <SectionCard
                                    title={`Kelola Kategori Agenda (${eventCategories.length})`}
                                    subtitle="Tambah, ubah, atau hapus kategori pada dropdown agenda dan filter kalender"
                                    action={
                                        <button
                                            type="button"
                                            onClick={() => setShowCategoryManager(false)}
                                            className="text-xs font-medium text-[var(--text-3)] hover:text-[var(--text)]"
                                        >
                                            Tutup
                                        </button>
                                    }
                                >
                                    <form
                                        onSubmit={(e) => {
                                            e.preventDefault();
                                            categoryForm.post('/admin/academic-event-categories', {
                                                preserveScroll: true,
                                                onSuccess: () => categoryForm.reset(),
                                            });
                                        }}
                                        className="mb-4 flex flex-wrap items-center gap-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3"
                                    >
                                        <input
                                            type="text"
                                            required
                                            maxLength={80}
                                            placeholder="Nama kategori baru (mis: Seminar & Kuliah Tamu)"
                                            value={categoryForm.data.name}
                                            onChange={(e) => categoryForm.setData('name', e.target.value)}
                                            className="h-9 min-w-[200px] flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs"
                                        />
                                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-[var(--text-2)]">
                                            <input
                                                type="checkbox"
                                                checked={categoryForm.data.is_holiday_default}
                                                onChange={(e) => categoryForm.setData('is_holiday_default', e.target.checked)}
                                                className="h-3.5 w-3.5 rounded accent-[var(--accent)]"
                                            />
                                            Default Libur
                                        </label>
                                        <button
                                            type="submit"
                                            disabled={categoryForm.processing}
                                            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
                                        >
                                            <Plus className="h-3.5 w-3.5" />
                                            Tambah Kategori
                                        </button>
                                    </form>
                                    {categoryForm.errors.name && (
                                        <p className="mb-2 text-xs text-[var(--danger)]">{categoryForm.errors.name}</p>
                                    )}

                                    <div className="space-y-2">
                                        {eventCategories.map((cat) => {
                                            const isEditingCat = editingCatId === cat.id;
                                            const canDeleteCat = cat.events_count === 0 && eventCategories.length > 1;
                                            return (
                                                <div
                                                    key={cat.id}
                                                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2"
                                                >
                                                    {!isEditingCat ? (
                                                        <>
                                                            <div className="min-w-0">
                                                                <div className="flex flex-wrap items-center gap-2">
                                                                    <span className="text-xs font-semibold text-[var(--text)]">{cat.name}</span>
                                                                    <span className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-3)]">
                                                                        {cat.events_count} agenda
                                                                    </span>
                                                                    {cat.is_holiday_default && (
                                                                        <StatusBadge status="libur" labelOverride="Default Libur" />
                                                                    )}
                                                                </div>
                                                            </div>
                                                            <div className="flex items-center gap-1.5">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => {
                                                                        setEditingCatId(cat.id);
                                                                        categoryEditForm.setData({
                                                                            name: cat.name,
                                                                            is_holiday_default: cat.is_holiday_default,
                                                                        });
                                                                    }}
                                                                    className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 text-[11px] font-medium text-[var(--text-2)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                                                >
                                                                    <Pencil className="h-3 w-3" />
                                                                    Ubah
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    disabled={!canDeleteCat}
                                                                    title={
                                                                        canDeleteCat
                                                                            ? 'Hapus kategori'
                                                                            : cat.events_count > 0
                                                                              ? `Masih dipakai oleh ${cat.events_count} agenda kalender`
                                                                              : 'Minimal tersisa 1 kategori'
                                                                    }
                                                                    onClick={() => setDeleteCatTarget(cat)}
                                                                    className={cn(
                                                                        'inline-flex h-7 items-center justify-center rounded-md border px-2 text-[11px]',
                                                                        canDeleteCat
                                                                            ? 'border-[var(--danger)]/35 bg-[var(--surface)] text-[var(--danger)] hover:bg-[var(--danger-soft)]'
                                                                            : 'cursor-not-allowed border-[var(--border)] bg-[var(--surface-2)]/60 text-[var(--text-3)] opacity-50',
                                                                    )}
                                                                >
                                                                    <Trash2 className="h-3 w-3" />
                                                                </button>
                                                            </div>
                                                        </>
                                                    ) : (
                                                        <form
                                                            onSubmit={(e) => {
                                                                e.preventDefault();
                                                                categoryEditForm.post(`/admin/academic-event-categories/${cat.id}`, {
                                                                    preserveScroll: true,
                                                                    onSuccess: () => setEditingCatId(null),
                                                                });
                                                            }}
                                                            className="flex w-full flex-wrap items-center gap-2"
                                                        >
                                                            <input
                                                                type="text"
                                                                required
                                                                maxLength={80}
                                                                value={categoryEditForm.data.name}
                                                                onChange={(e) => categoryEditForm.setData('name', e.target.value)}
                                                                className="h-8 min-w-[160px] flex-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs"
                                                            />
                                                            <label className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-[var(--text-2)]">
                                                                <input
                                                                    type="checkbox"
                                                                    checked={categoryEditForm.data.is_holiday_default}
                                                                    onChange={(e) =>
                                                                        categoryEditForm.setData('is_holiday_default', e.target.checked)
                                                                    }
                                                                    className="h-3.5 w-3.5 rounded accent-[var(--accent)]"
                                                                />
                                                                Libur
                                                            </label>
                                                            <button
                                                                type="submit"
                                                                disabled={categoryEditForm.processing}
                                                                className="h-8 rounded-md bg-[var(--accent)] px-2.5 text-[11px] font-medium text-white hover:bg-[var(--accent-hover)]"
                                                            >
                                                                Simpan
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => setEditingCatId(null)}
                                                                className="h-8 px-2 text-[11px] text-[var(--text-3)] hover:text-[var(--text)]"
                                                            >
                                                                Batal
                                                            </button>
                                                        </form>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                </SectionCard>
                            )}

                            <SectionCard
                                title={`Daftar Agenda Kalender Akademik (${filteredAcademicEvents.length})`}
                                subtitle="Atur jadwal, kategori, dan publikasi agenda kampus"
                                action={
                                    <div className="flex flex-wrap items-center gap-2">
                                        {canManageAcademic && (
                                            <button
                                                type="button"
                                                onClick={() => setShowCategoryManager((v) => !v)}
                                                className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11px] font-medium text-[var(--text-2)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                            >
                                                <Pencil className="h-3 w-3" />
                                                Kategori ({eventCategories.length})
                                            </button>
                                        )}
                                        <Select
                                            value={eventCategoryFilter}
                                            onChange={(e) => setEventCategoryFilter(e.target.value)}
                                            className="h-8 w-full sm:w-auto sm:min-w-[180px]"
                                        >
                                            <option value="all">Semua Kategori ({academicEvents.length})</option>
                                            {eventCategories.map((c) => (
                                                <option key={c.slug} value={c.slug}>
                                                    {c.name} ({c.events_count})
                                                </option>
                                            ))}
                                        </Select>
                                        {canManageAcademic && !eventFormOpen && (
                                            <button
                                                type="button"
                                                onClick={() => setShowCreateEvent(true)}
                                                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                                            >
                                                <Plus className="h-3.5 w-3.5" />
                                                Tambah Agenda
                                            </button>
                                        )}
                                    </div>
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
                                                            <div className="flex flex-wrap items-center gap-2">
                                                                <StatusBadge
                                                                    status={ev.is_published ? 'disetujui' : 'draf'}
                                                                    labelOverride={ev.is_published ? 'Terpublikasi' : 'Draf'}
                                                                />
                                                                <span className="text-[11px] font-medium text-[var(--text-2)]">
                                                                    {ev.category_label}
                                                                    {ev.is_holiday ? ' · Libur' : ''}
                                                                    {ev.period ? ` · ${ev.period.code}` : ''}
                                                                </span>
                                                            </div>
                                                            <div className="mt-1.5 text-sm font-semibold text-[var(--text)]">{ev.title}</div>
                                                            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--text-2)]">
                                                                <span className="inline-flex items-center gap-1 font-mono font-medium text-[var(--accent-fg)]">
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

                                                        {canManageAcademic && (
                                                            <div className="flex shrink-0 items-center gap-1.5">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => startEditEvent(ev)}
                                                                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11px] font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                                                >
                                                                    <Pencil className="h-3 w-3" />
                                                                    Sunting
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setDeleteEventTarget(ev)}
                                                                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--danger)]/35 bg-[var(--surface)] px-2.5 text-[11px] font-medium text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                                                                >
                                                                    <Trash2 className="h-3 w-3" />
                                                                    Hapus
                                                                </button>
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </SectionCard>
                        </div>
                    </div>
                    );
                })()}

                {/* TAB 3: PROGRAMS & STUDENT-ADVISOR PA */}
                {tab === 'prodi' && (
                    <div className="space-y-5">
                        <SectionCard
                            title="Kelola Jurusan & Program Studi"
                            subtitle="Daftar program studi beserta Kaprodi penanggung jawab validasi RPS"
                            action={
                                canManageAcademic ? (
                                    <button
                                        type="button"
                                        onClick={() => setShowCreateProgram((v) => !v)}
                                        className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                                    >
                                        <Plus className="h-3.5 w-3.5" />
                                        {showCreateProgram ? 'Tutup Form' : 'Tambah Prodi'}
                                    </button>
                                ) : null
                            }
                        >
                            {showCreateProgram && (
                            <form
                                onSubmit={(e) => {
                                    e.preventDefault();
                                    programForm.post('/admin/programs', {
                                        preserveScroll: true,
                                        onSuccess: () => {
                                            programForm.setData({ ...programForm.data, code: '', name: '' });
                                            setShowCreateProgram(false);
                                        },
                                    });
                                }}
                                className="mb-4 grid items-end gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4 sm:grid-cols-2 lg:grid-cols-6"
                            >
                                <div>
                                    <label className="mb-1 block text-[11px] font-medium text-[var(--text-2)]">Kode Prodi</label>
                                    <input
                                        type="text"
                                        required
                                        placeholder="Mis: TRPL"
                                        value={programForm.data.code}
                                        onChange={(e) => programForm.setData('code', e.target.value.toUpperCase())}
                                        className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs"
                                    />
                                </div>
                                <div>
                                    <label className="mb-1 block text-[11px] font-medium text-[var(--text-2)]">Jenjang</label>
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
                                </div>
                                <div className="lg:col-span-2">
                                    <label className="mb-1 block text-[11px] font-medium text-[var(--text-2)]">Nama Program Studi</label>
                                    <input
                                        type="text"
                                        required
                                        placeholder="Nama Program Studi"
                                        value={programForm.data.name}
                                        onChange={(e) => programForm.setData('name', e.target.value)}
                                        className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs"
                                    />
                                </div>
                                <div>
                                    <label className="mb-1 block text-[11px] font-medium text-[var(--text-2)]">Ketua Prodi (Kaprodi)</label>
                                    <Select
                                        value={programForm.data.kaprodi_id}
                                        onChange={(e) => programForm.setData('kaprodi_id', e.target.value)}
                                        className="h-9 w-full"
                                    >
                                        <option value="">-- Pilih Kaprodi --</option>
                                        {lecturers.map((l) => (
                                            <option key={l.id} value={l.id}>
                                                {l.name}
                                            </option>
                                        ))}
                                    </Select>
                                </div>
                                <button
                                    type="submit"
                                    disabled={programForm.processing || !canManageAcademic}
                                    className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white disabled:opacity-60"
                                >
                                    <Plus className="h-3.5 w-3.5" /> Tambah Prodi
                                </button>
                            </form>
                            )}

                            <div className="grid gap-3 sm:grid-cols-2">
                                {programs.map((pr) => {
                                    const isEditingPr = editingProgramId === pr.id;
                                    const coursesCount = Number(pr.courses_count ?? 0);
                                    const canDeletePr = coursesCount === 0;
                                    return (
                                        <div key={pr.id} className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 text-xs">
                                            {!isEditingPr ? (
                                                <div className="flex flex-wrap items-center justify-between gap-2">
                                                    <div className="min-w-0">
                                                        <div>
                                                            <span className="font-mono font-semibold text-[var(--accent-fg)]">{pr.code}</span>{' '}
                                                            <span className="font-semibold text-[var(--text)]">· {pr.degree} {pr.name}</span>
                                                        </div>
                                                        <div className="mt-0.5 text-[11px] text-[var(--text-3)]">
                                                            Kaprodi: {pr.kaprodi?.name ?? 'Belum ditugaskan'} · {coursesCount} MK
                                                        </div>
                                                    </div>
                                                    <div className="flex items-center gap-1.5">
                                                        <StatusBadge status={pr.is_active ? 'aktif' : 'nonaktif'} />
                                                        <button
                                                            type="button"
                                                            onClick={() => setLoProgramId(loProgramId === pr.id ? null : pr.id)}
                                                            className="inline-flex h-7 items-center gap-1 rounded border border-[var(--border)] bg-[var(--surface)] px-2 text-[11px] font-medium text-[var(--accent-fg)] hover:border-[var(--accent)]"
                                                        >
                                                            CPL ({(pr.los ?? []).length})
                                                        </button>
                                                        {canManageAcademic && (
                                                            <>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => {
                                                                        setEditingProgramId(pr.id);
                                                                        programEditForm.setData({
                                                                            code: pr.code,
                                                                            name: pr.name,
                                                                            degree: pr.degree,
                                                                            kaprodi_id: pr.kaprodi_id ? String(pr.kaprodi_id) : '',
                                                                            is_active: Boolean(pr.is_active),
                                                                        });
                                                                    }}
                                                                    className="inline-flex h-7 items-center gap-1 rounded border border-[var(--border)] bg-[var(--surface)] px-2 text-[11px] text-[var(--text-2)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                                                >
                                                                    <Pencil className="h-3 w-3" />
                                                                    Ubah
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    disabled={!canDeletePr}
                                                                    title={canDeletePr ? 'Hapus prodi kosong' : `Masih memiliki ${coursesCount} mata kuliah`}
                                                                    onClick={() => setDeleteProgramTarget(pr)}
                                                                    className={cn(
                                                                        'inline-flex h-7 items-center justify-center rounded border px-2 text-[11px]',
                                                                        canDeletePr
                                                                            ? 'border-[var(--danger)]/35 bg-[var(--surface)] text-[var(--danger)] hover:bg-[var(--danger-soft)]'
                                                                            : 'cursor-not-allowed border-[var(--border)] bg-[var(--surface-2)]/60 text-[var(--text-3)] opacity-50',
                                                                    )}
                                                                >
                                                                    <Trash2 className="h-3 w-3" />
                                                                </button>
                                                            </>
                                                        )}
                                                    </div>
                                                </div>
                                            ) : (
                                                <form
                                                    onSubmit={(e) => {
                                                        e.preventDefault();
                                                        programEditForm.post(`/admin/programs/${pr.id}/update`, {
                                                            preserveScroll: true,
                                                            onSuccess: () => setEditingProgramId(null),
                                                        });
                                                    }}
                                                    className="space-y-2"
                                                >
                                                    <div className="grid grid-cols-3 gap-2">
                                                        <input
                                                            type="text"
                                                            required
                                                            value={programEditForm.data.code}
                                                            onChange={(e) => programEditForm.setData('code', e.target.value.toUpperCase())}
                                                            className="h-8 rounded border border-[var(--border)] bg-[var(--surface)] px-2 font-mono text-xs"
                                                        />
                                                        <Select
                                                            value={programEditForm.data.degree}
                                                            onChange={(e) => programEditForm.setData('degree', e.target.value)}
                                                            className="h-8 w-full"
                                                        >
                                                            <option value="D3">D3</option>
                                                            <option value="D4">D4</option>
                                                            <option value="S1">S1</option>
                                                            <option value="S2">S2</option>
                                                        </Select>
                                                        <Select
                                                            value={programEditForm.data.kaprodi_id}
                                                            onChange={(e) => programEditForm.setData('kaprodi_id', e.target.value)}
                                                            className="h-8 w-full"
                                                        >
                                                            <option value="">-- Belum Ada Kaprodi --</option>
                                                            {lecturers.map((l) => (
                                                                <option key={l.id} value={l.id}>
                                                                    {l.name}
                                                                </option>
                                                            ))}
                                                        </Select>
                                                    </div>
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <input
                                                            type="text"
                                                            required
                                                            value={programEditForm.data.name}
                                                            onChange={(e) => programEditForm.setData('name', e.target.value)}
                                                            className="h-8 min-w-[160px] flex-1 rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs"
                                                        />
                                                        <button
                                                            type="submit"
                                                            disabled={programEditForm.processing}
                                                            className="h-8 rounded bg-[var(--accent)] px-3 text-[11px] font-medium text-white hover:bg-[var(--accent-hover)]"
                                                        >
                                                            Simpan
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => setEditingProgramId(null)}
                                                            className="h-8 px-2 text-[11px] text-[var(--text-3)]"
                                                        >
                                                            Batal
                                                        </button>
                                                    </div>
                                                </form>
                                            )}

                                            {loProgramId === pr.id && (
                                                <div className="mt-2.5 space-y-2 border-t border-[var(--border)] pt-2.5">
                                                    <div className="text-[11px] font-semibold text-[var(--text-2)]">
                                                        Daftar Capaian Pembelajaran Lulusan (CPL) - {pr.code}
                                                    </div>
                                                    {(pr.los ?? []).length === 0 ? (
                                                        <p className="text-[11px] text-[var(--text-3)]">Belum ada CPL terdaftar untuk prodi ini.</p>
                                                    ) : (
                                                        <div className="space-y-1">
                                                            {(pr.los ?? []).map((lo: any) => (
                                                                <div key={lo.id} className="flex items-start justify-between gap-2 rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5">
                                                                    <div className="min-w-0">
                                                                        <span className="font-mono font-semibold text-[var(--accent-fg)]">{lo.code}</span>{' '}
                                                                        <span className="text-[11px] text-[var(--text-2)]">{lo.description}</span>
                                                                    </div>
                                                                    {canManageAcademic && (
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => setDeleteLoTarget(lo)}
                                                                            className="shrink-0 text-[10px] text-[var(--danger)] hover:underline"
                                                                        >
                                                                            Hapus
                                                                        </button>
                                                                    )}
                                                                </div>
                                                            ))}
                                                        </div>
                                                    )}
                                                    {canManageAcademic && (
                                                        <form
                                                            onSubmit={(e) => {
                                                                e.preventDefault();
                                                                loForm.post(`/admin/programs/${pr.id}/los`, {
                                                                    preserveScroll: true,
                                                                    onSuccess: () => loForm.reset(),
                                                                });
                                                            }}
                                                            className="flex flex-wrap items-center gap-1.5 pt-1"
                                                        >
                                                            <input
                                                                type="text"
                                                                required
                                                                placeholder="CPL-01"
                                                                value={loForm.data.code}
                                                                onChange={(e) => loForm.setData('code', e.target.value.toUpperCase())}
                                                                className="h-7 w-24 rounded border border-[var(--border)] bg-[var(--surface)] px-2 font-mono text-[11px] uppercase"
                                                            />
                                                            <input
                                                                type="text"
                                                                required
                                                                placeholder="Rumusan CPL lulusan prodi..."
                                                                value={loForm.data.description}
                                                                onChange={(e) => loForm.setData('description', e.target.value)}
                                                                className="h-7 min-w-[160px] flex-1 rounded border border-[var(--border)] bg-[var(--surface)] px-2 text-[11px]"
                                                            />
                                                            <button
                                                                type="submit"
                                                                disabled={loForm.processing}
                                                                className="h-7 rounded bg-[var(--accent)] px-2.5 text-[11px] font-medium text-white hover:bg-[var(--accent-hover)]"
                                                            >
                                                                + CPL
                                                            </button>
                                                        </form>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </SectionCard>

                        <CplMatrixCard cplMatrix={cplMatrix} />

                        <SectionCard
                            title={`Penautan Mahasiswa dan Dosen PA (${filteredPaStudents.length}/${studentsList.length})`}
                            subtitle="Tautkan setiap mahasiswa aktif dengan Dosen Pembimbing Akademik"
                            action={
                                <div className="relative w-full sm:w-auto">
                                    <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-[var(--text-3)]" />
                                    <input
                                        type="search"
                                        value={paStudentSearch}
                                        onChange={(e) => {
                                            setPaStudentSearch(e.target.value);
                                            setPaPage(1);
                                        }}
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter') e.preventDefault();
                                        }}
                                        placeholder="Cari NIM atau nama mahasiswa..."
                                        className="h-8 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] pr-2.5 pl-8 text-xs sm:w-52"
                                    />
                                </div>
                            }
                        >
                            {/* Mobile PA Cards */}
                            <div className="space-y-2.5 md:hidden">
                                {pagedPaStudents.map((st) => (
                                    <div key={`m-pa-${st.id}`} className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 text-xs">
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="min-w-0">
                                                <div className="font-mono font-semibold text-[var(--accent-fg)]">{st.identifier}</div>
                                                <div className="font-medium text-[var(--text)]">{st.name}</div>
                                                <div className="text-[11px] text-[var(--text-3)]">{st.prodi}</div>
                                            </div>
                                        </div>
                                        <div className="mt-2.5">
                                            {canManageAcademic ? (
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
                                                    className="h-9 w-full"
                                                >
                                                    <option value="">-- Belum Ada PA --</option>
                                                    {advisorsList.map((adv) => (
                                                        <option key={adv.id} value={adv.id}>
                                                            {adv.name}
                                                        </option>
                                                    ))}
                                                </Select>
                                            ) : (
                                                <div className="text-[11px] text-[var(--text-2)]">
                                                    PA: {st.advisor?.name ?? 'Belum ditautkan'}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                ))}
                            </div>

                            {/* Desktop PA Table */}
                            <div className="hidden overflow-x-auto md:block">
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
                                        {pagedPaStudents.map((st) => (
                                            <tr key={st.id}>
                                                <td className="py-2.5 pr-3 font-mono font-semibold text-[var(--accent-fg)]">{st.identifier}</td>
                                                <td className="py-2.5 pr-3">
                                                    <div className="font-medium text-[var(--text)]">{st.name}</div>
                                                    <div className="text-[11px] text-[var(--text-3)]">{st.prodi}</div>
                                                </td>
                                                <td className="py-2.5 pr-3 text-[var(--text-2)]">
                                                    {st.advisor?.name ?? <span className="text-[var(--warning)]">Belum ditautkan</span>}
                                                </td>
                                                <td className="py-2.5 text-right">
                                                    {canManageAcademic ? (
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
                                                            className="h-8 w-full sm:w-auto sm:min-w-[200px]"
                                                        >
                                                            <option value="">-- Belum Ada PA --</option>
                                                            {advisorsList.map((adv) => (
                                                                <option key={adv.id} value={adv.id}>
                                                                    {adv.name}
                                                                </option>
                                                            ))}
                                                        </Select>
                                                    ) : (
                                                        <span className="text-[11px] text-[var(--text-3)]">Hanya Lihat</span>
                                                    )}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>

                            <Pagination
                                page={paPage}
                                totalPages={paTotalPages}
                                totalItems={paTotalItems}
                                pageSize={paPageSize}
                                onPageChange={setPaPage}
                                onPageSizeChange={setPaPageSize}
                                pageSizeOptions={[8, 15, 30]}
                                itemLabel="mahasiswa"
                            />
                        </SectionCard>
                    </div>
                )}

                {/* TAB 4: COURSES */}
                {tab === 'matkul' && (
                    <div className="space-y-5">
                        {canManageAcademic && (showCreateCourse || Boolean(courseForm.errors.code || courseForm.errors.name)) && (
                            <SectionCard title="Tambah Mata Kuliah Baru" subtitle="Tambahkan mata kuliah baru ke kurikulum program studi">
                            <form
                                onSubmit={(e) => {
                                    e.preventDefault();
                                    courseForm.post('/admin/courses', {
                                        preserveScroll: true,
                                        onSuccess: () => courseForm.setData({ ...courseForm.data, code: '', name: '' }),
                                    });
                                }}
                                className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-7"
                            >
                                <div className="lg:col-span-2">
                                    <label className="mb-1 block text-[11px] font-medium text-[var(--text-2)]">Program Studi</label>
                                    <Select
                                        value={courseForm.data.program_id}
                                        onChange={(e) => courseForm.setData('program_id', e.target.value)}
                                        className="h-10 w-full"
                                    >
                                        {programs.map((pr) => (
                                            <option key={pr.id} value={pr.id}>
                                                {pr.degree} {pr.name}
                                            </option>
                                        ))}
                                    </Select>
                                </div>
                                <div>
                                    <label className="mb-1 block text-[11px] font-medium text-[var(--text-2)]">Kode MK</label>
                                    <input
                                        type="text"
                                        required
                                        placeholder="Mis: TRPL405"
                                        value={courseForm.data.code}
                                        onChange={(e) => courseForm.setData('code', e.target.value.toUpperCase())}
                                        className="h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs"
                                    />
                                </div>
                                <div className="lg:col-span-2">
                                    <label className="mb-1 block text-[11px] font-medium text-[var(--text-2)]">Nama Mata Kuliah</label>
                                    <input
                                        type="text"
                                        required
                                        placeholder="Nama Mata Kuliah"
                                        value={courseForm.data.name}
                                        onChange={(e) => courseForm.setData('name', e.target.value)}
                                        className="h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs"
                                    />
                                </div>
                                <div className="grid grid-cols-2 gap-2">
                                    <div>
                                        <label className="mb-1 block text-[11px] font-medium text-[var(--text-2)]">SKS</label>
                                        <input
                                            type="number"
                                            min={1}
                                            max={6}
                                            value={courseForm.data.sks}
                                            onChange={(e) => courseForm.setData('sks', Number(e.target.value))}
                                            className="h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 font-mono text-xs"
                                        />
                                    </div>
                                    <div>
                                        <label className="mb-1 block text-[11px] font-medium text-[var(--text-2)]">Semester</label>
                                        <input
                                            type="number"
                                            min={1}
                                            max={8}
                                            value={courseForm.data.semester}
                                            onChange={(e) => courseForm.setData('semester', Number(e.target.value))}
                                            className="h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 font-mono text-xs"
                                        />
                                    </div>
                                </div>
                                <button
                                    type="submit"
                                    disabled={courseForm.processing || !canManageAcademic}
                                    className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white disabled:opacity-60"
                                >
                                    <Plus className="h-3.5 w-3.5" />
                                    Tambah MK
                                </button>
                            </form>
                            {(courseForm.errors.code || courseForm.errors.name) && (
                                <p className="mt-2 text-xs text-[var(--danger)]">
                                    {courseForm.errors.code || courseForm.errors.name}
                                </p>
                            )}
                            </SectionCard>
                        )}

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
                                    {canManageAcademic && (
                                        <button
                                            type="button"
                                            onClick={() => setShowCreateCourse((v) => !v)}
                                            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                                        >
                                            <Plus className="h-3.5 w-3.5" />
                                            {showCreateCourse ? 'Tutup Form' : 'Tambah MK'}
                                        </button>
                                    )}
                                </div>
                            }
                        >
                            {/* Mobile Cards */}
                            <div className="space-y-2.5 md:hidden">
                                {pagedCourses.map((c) => {
                                    const classesCount = Number(c.classes_count ?? 0);
                                    return (
                                        <div key={c.id} className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3">
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="min-w-0">
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        <span className="font-mono text-xs font-semibold text-[var(--accent-fg)]">{c.code}</span>
                                                        <StatusBadge status={c.is_active ? 'aktif' : 'nonaktif'} />
                                                    </div>
                                                    <div className="mt-1 text-sm font-semibold leading-snug text-[var(--text)]">{c.name}</div>
                                                    <div className="text-[11px] text-[var(--text-3)]">
                                                        {c.program?.code} · Sem {c.semester} · {c.sks} SKS · {classesCount} Kelas
                                                    </div>
                                                </div>
                                                {canManageAcademic && (
                                                    <div className="flex items-center gap-1">
                                                        <button
                                                            type="button"
                                                            onClick={() => router.post(`/admin/courses/${c.id}/toggle-active`)}
                                                            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 text-[11px]"
                                                        >
                                                            <Power className="h-3 w-3" />
                                                            {c.is_active ? 'Nonaktif' : 'Aktifkan'}
                                                        </button>
                                                        <button
                                                            type="button"
                                                            disabled={classesCount > 0}
                                                            title={classesCount > 0 ? `Dipakai ${classesCount} kelas` : 'Hapus mata kuliah'}
                                                            onClick={() => setDeleteCourseTarget(c)}
                                                            className={cn(
                                                                'inline-flex h-8 items-center justify-center rounded-md border px-2 text-[11px]',
                                                                classesCount === 0
                                                                    ? 'border-[var(--danger)]/35 bg-[var(--surface)] text-[var(--danger)] hover:bg-[var(--danger-soft)]'
                                                                    : 'cursor-not-allowed border-[var(--border)] bg-[var(--surface-2)]/60 text-[var(--text-3)] opacity-50',
                                                            )}
                                                        >
                                                            <Trash2 className="h-3 w-3" />
                                                        </button>
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>

                            {/* Desktop Table */}
                            <div className="hidden overflow-x-auto md:block">
                                <table className="w-full text-left text-xs">
                                    <thead>
                                        <tr className="border-b border-[var(--border)] text-[11px] text-[var(--text-3)]">
                                            <th className="py-2 pr-3">Kode MK</th>
                                            <th className="py-2 pr-3">Nama Mata Kuliah</th>
                                            <th className="py-2 pr-3">Prodi &amp; Sem</th>
                                            <th className="py-2 pr-3">SKS</th>
                                            <th className="py-2 pr-3">Kelas</th>
                                            <th className="py-2 pr-3">Status</th>
                                            <th className="py-2 text-right">Aksi</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-[var(--border)]">
                                        {pagedCourses.map((c) => {
                                            const isEditingCourse = canManageAcademic && editingCourseId === c.id;
                                            const classesCount = Number(c.classes_count ?? 0);
                                            const canDeleteCourse = classesCount === 0;
                                            if (isEditingCourse) {
                                                return (
                                                    <tr key={c.id} className="bg-[var(--bg)]">
                                                        <td colSpan={7} className="p-2.5">
                                                            <form
                                                                onSubmit={(e) => {
                                                                    e.preventDefault();
                                                                    courseEditForm.post(`/admin/courses/${c.id}/update`, {
                                                                        preserveScroll: true,
                                                                        onSuccess: () => setEditingCourseId(null),
                                                                    });
                                                                }}
                                                                className="flex flex-wrap items-end gap-2"
                                                            >
                                                                <div>
                                                                    <label className="mb-1 block text-[10px] font-medium text-[var(--text-3)]">Prodi</label>
                                                                    <Select
                                                                        value={courseEditForm.data.program_id}
                                                                        onChange={(e) => courseEditForm.setData('program_id', e.target.value)}
                                                                        className="h-8 min-w-[160px]"
                                                                    >
                                                                        {programs.map((pr) => (
                                                                            <option key={pr.id} value={pr.id}>
                                                                                {pr.code} - {pr.name}
                                                                            </option>
                                                                        ))}
                                                                    </Select>
                                                                </div>
                                                                <div>
                                                                    <label className="mb-1 block text-[10px] font-medium text-[var(--text-3)]">Kode MK</label>
                                                                    <input
                                                                        type="text"
                                                                        required
                                                                        value={courseEditForm.data.code}
                                                                        onChange={(e) => courseEditForm.setData('code', e.target.value.toUpperCase())}
                                                                        className="h-8 w-24 rounded border border-[var(--border)] bg-[var(--surface)] px-2 font-mono text-xs"
                                                                    />
                                                                </div>
                                                                <div className="min-w-[200px] flex-1">
                                                                    <label className="mb-1 block text-[10px] font-medium text-[var(--text-3)]">Nama Mata Kuliah</label>
                                                                    <input
                                                                        type="text"
                                                                        required
                                                                        value={courseEditForm.data.name}
                                                                        onChange={(e) => courseEditForm.setData('name', e.target.value)}
                                                                        className="h-8 w-full rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs"
                                                                    />
                                                                </div>
                                                                <div>
                                                                    <label className="mb-1 block text-[10px] font-medium text-[var(--text-3)]">SKS</label>
                                                                    <input
                                                                        type="number"
                                                                        min={1}
                                                                        max={6}
                                                                        value={courseEditForm.data.sks}
                                                                        onChange={(e) => courseEditForm.setData('sks', Number(e.target.value))}
                                                                        className="h-8 w-14 rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 font-mono text-xs"
                                                                    />
                                                                </div>
                                                                <div>
                                                                    <label className="mb-1 block text-[10px] font-medium text-[var(--text-3)]">Sem</label>
                                                                    <input
                                                                        type="number"
                                                                        min={1}
                                                                        max={8}
                                                                        value={courseEditForm.data.semester}
                                                                        onChange={(e) => courseEditForm.setData('semester', Number(e.target.value))}
                                                                        className="h-8 w-14 rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 font-mono text-xs"
                                                                    />
                                                                </div>
                                                                <button
                                                                    type="submit"
                                                                    disabled={courseEditForm.processing}
                                                                    className="h-8 rounded bg-[var(--accent)] px-3 text-[11px] font-medium text-white hover:bg-[var(--accent-hover)]"
                                                                >
                                                                    Simpan
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setEditingCourseId(null)}
                                                                    className="h-8 px-2 text-[11px] text-[var(--text-3)]"
                                                                >
                                                                    Batal
                                                                </button>
                                                            </form>
                                                        </td>
                                                    </tr>
                                                );
                                            }
                                            return (
                                                <tr key={c.id}>
                                                    <td className="py-2.5 pr-3 font-mono font-semibold text-[var(--accent-fg)]">{c.code}</td>
                                                    <td className="py-2.5 pr-3 font-medium text-[var(--text)]">{c.name}</td>
                                                    <td className="py-2.5 pr-3 text-[var(--text-2)]">
                                                        {c.program?.code} · Sem {c.semester}
                                                    </td>
                                                    <td className="py-2.5 pr-3 font-mono">{c.sks}</td>
                                                    <td className="py-2.5 pr-3 font-mono text-[var(--text-3)]">{classesCount}</td>
                                                    <td className="py-2.5 pr-3">
                                                        <StatusBadge status={c.is_active ? 'aktif' : 'nonaktif'} />
                                                    </td>
                                                    <td className="py-2.5 text-right">
                                                        {canManageAcademic ? (
                                                            <div className="inline-flex items-center gap-1.5">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => {
                                                                        setEditingCourseId(c.id);
                                                                        courseEditForm.setData({
                                                                            program_id: String(c.program_id),
                                                                            code: c.code,
                                                                            name: c.name,
                                                                            sks: Number(c.sks),
                                                                            semester: Number(c.semester ?? 4),
                                                                        });
                                                                        courseEditForm.clearErrors();
                                                                    }}
                                                                    className="inline-flex h-7 items-center gap-1 rounded border border-[var(--border)] px-2 text-[11px] text-[var(--text-2)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                                                >
                                                                    <Pencil className="h-3 w-3" />
                                                                    Ubah
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => router.post(`/admin/courses/${c.id}/toggle-active`)}
                                                                    className="inline-flex h-7 items-center gap-1 rounded border border-[var(--border)] px-2 text-[11px] hover:border-[var(--accent)]"
                                                                >
                                                                    <Power className="h-3 w-3" />
                                                                    {c.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    disabled={!canDeleteCourse}
                                                                    title={canDeleteCourse ? 'Hapus mata kuliah kosong' : `Masih dipakai ${classesCount} kelas`}
                                                                    onClick={() => setDeleteCourseTarget(c)}
                                                                    className={cn(
                                                                        'inline-flex h-7 items-center justify-center rounded border px-2 text-[11px]',
                                                                        canDeleteCourse
                                                                            ? 'border-[var(--danger)]/35 bg-[var(--surface)] text-[var(--danger)] hover:bg-[var(--danger-soft)]'
                                                                            : 'cursor-not-allowed border-[var(--border)] bg-[var(--surface-2)]/60 text-[var(--text-3)] opacity-50',
                                                                    )}
                                                                >
                                                                    <Trash2 className="h-3 w-3" />
                                                                </button>
                                                            </div>
                                                        ) : (
                                                            <span className="text-[11px] text-[var(--text-3)]">Hanya Lihat</span>
                                                        )}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                            <Pagination
                                page={coursePage}
                                totalPages={courseTotalPages}
                                totalItems={courseTotalItems}
                                pageSize={coursePageSize}
                                onPageChange={setCoursePage}
                                onPageSizeChange={setCoursePageSize}
                                pageSizeOptions={[8, 15, 30]}
                                itemLabel="mata kuliah"
                            />
                        </SectionCard>
                    </div>
                )}

                {/* TAB 5: LECTURERS MANAGEMENT (Synced with RBAC academic.lecturers) */}
                {tab === 'dosen' && (
                    <div className="space-y-5">
                        {!canManageLecturers ? (
                            <SectionCard
                                title="Akses Kelola Dosen Dibatasi RBAC"
                                subtitle="Izin modular academic.lecturers belum diberikan kepada peran Anda oleh Admin Sistem."
                            >
                                <p className="text-xs text-[var(--text-2)]">
                                    Hubungi Admin Sistem untuk mengaktifkan izin <strong>Kelola Data Dosen &amp; Pengampu</strong> pada matriks RBAC jika diperlukan.
                                </p>
                            </SectionCard>
                        ) : (showCreateLecturer || Boolean(lecturerForm.errors.identifier || lecturerForm.errors.name || lecturerForm.errors.email)) ? (
                            <SectionCard
                                title="Tambah Dosen / Dosen PA / Kaprodi Baru"
                                subtitle="Sandi awal otomatis sama dengan NIDN/ID Dosen (wajib diganti saat login pertama). Akun langsung tersinkron ke dropdown Pengampu & Dosen PA."
                            >
                                <form
                                    onSubmit={(e) => {
                                        e.preventDefault();
                                        lecturerForm.post('/admin/lecturers', {
                                            preserveScroll: true,
                                            onSuccess: () => lecturerForm.setData({ ...lecturerForm.data, identifier: '', name: '', email: '' }),
                                        });
                                    }}
                                    className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-6"
                                >
                                    <div>
                                        <label className="mb-1 block text-[11px] font-medium text-[var(--text-2)]">NIDN / ID Dosen</label>
                                        <input
                                            type="text"
                                            required
                                            placeholder="Mis: 0429018908"
                                            value={lecturerForm.data.identifier}
                                            onChange={(e) => lecturerForm.setData('identifier', e.target.value)}
                                            className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs"
                                        />
                                    </div>
                                    <div className="lg:col-span-2">
                                        <label className="mb-1 block text-[11px] font-medium text-[var(--text-2)]">Nama Lengkap &amp; Gelar</label>
                                        <input
                                            type="text"
                                            required
                                            placeholder="Nama Lengkap & Gelar"
                                            value={lecturerForm.data.name}
                                            onChange={(e) => lecturerForm.setData('name', e.target.value)}
                                            className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs"
                                        />
                                    </div>
                                    <div>
                                        <label className="mb-1 block text-[11px] font-medium text-[var(--text-2)]">Peran Akademik</label>
                                        <Select
                                            value={lecturerForm.data.role}
                                            onChange={(e) => lecturerForm.setData('role', e.target.value as 'dosen' | 'dosen_pa' | 'kaprodi')}
                                            className="h-9 w-full"
                                        >
                                            <option value="dosen">Dosen Pengampu</option>
                                            <option value="dosen_pa">Dosen PA (Perwalian)</option>
                                            <option value="kaprodi">Ketua Program Studi</option>
                                        </Select>
                                    </div>
                                    <div>
                                        <label className="mb-1 block text-[11px] font-medium text-[var(--text-2)]">Program Studi</label>
                                        <Select
                                            value={lecturerForm.data.prodi}
                                            onChange={(e) => lecturerForm.setData('prodi', e.target.value)}
                                            className="h-9 w-full"
                                        >
                                            {programs.map((pr) => (
                                                <option key={pr.id} value={`${pr.degree} ${pr.name}`}>
                                                    {pr.degree} {pr.name}
                                                </option>
                                            ))}
                                        </Select>
                                    </div>
                                    <button
                                        type="submit"
                                        disabled={lecturerForm.processing}
                                        className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
                                    >
                                        <UserPlus className="h-3.5 w-3.5" />
                                        Tambah Dosen
                                    </button>
                                    <div className="sm:col-span-2 lg:col-span-6">
                                        <label className="mb-1 block text-[11px] font-medium text-[var(--text-2)]">
                                            Email Kampus (Opsional, otomatis &#123;NIDN&#125;@poltekmi.ac.id jika kosong)
                                        </label>
                                        <input
                                            type="email"
                                            placeholder="Email kustom (opsional)"
                                            value={lecturerForm.data.email}
                                            onChange={(e) => lecturerForm.setData('email', e.target.value)}
                                            className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs"
                                        />
                                    </div>
                                </form>
                                {(lecturerForm.errors.identifier || lecturerForm.errors.name || lecturerForm.errors.email) && (
                                    <p className="mt-2 text-xs text-[var(--danger)]">
                                        {lecturerForm.errors.identifier || lecturerForm.errors.name || lecturerForm.errors.email}
                                    </p>
                                )}
                            </SectionCard>
                        ) : null}

                        <SectionCard
                            title={`Daftar Dosen, Dosen PA & Kaprodi (${filteredLecturers.length}/${lecturersList.length})`}
                            subtitle="Ubah peran, prodi penugasan, atau nonaktifkan dosen tanpa merusak riwayat kelas dan nilai"
                            action={
                                <div className="flex flex-wrap items-center gap-2">
                                    <div className="relative">
                                        <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-[var(--text-3)]" />
                                        <input
                                            type="search"
                                            value={lecturerSearch}
                                            onChange={(e) => {
                                                setLecturerSearch(e.target.value);
                                                setLecturerPage(1);
                                            }}
                                            onKeyDown={(e) => {
                                                if (e.key === 'Enter') e.preventDefault();
                                            }}
                                            placeholder="Cari NIDN, nama, atau prodi..."
                                            className="h-8 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] pr-2.5 pl-8 text-xs sm:w-52"
                                        />
                                    </div>
                                    <Select
                                        value={lecturerRoleFilter}
                                        onChange={(e) => {
                                            setLecturerRoleFilter(e.target.value);
                                            setLecturerPage(1);
                                        }}
                                        className="h-8 min-w-[150px]"
                                    >
                                        <option value="all">Semua Peran</option>
                                        <option value="dosen">Dosen Pengampu</option>
                                        <option value="dosen_pa">Dosen PA</option>
                                        <option value="kaprodi">Kaprodi</option>
                                    </Select>
                                    {canManageLecturers && (
                                        <button
                                            type="button"
                                            onClick={() => setShowCreateLecturer((v) => !v)}
                                            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                                        >
                                            <UserPlus className="h-3.5 w-3.5" />
                                            {showCreateLecturer ? 'Tutup Form' : 'Tambah Dosen'}
                                        </button>
                                    )}
                                </div>
                            }
                        >
                            {/* Mobile Lecturers Cards */}
                            <div className="space-y-2.5 md:hidden">
                                {pagedLecturers.map((l) => (
                                    <div key={`m-lec-${l.id}`} className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 text-xs">
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="min-w-0">
                                                <div className="font-mono font-semibold text-[var(--accent-fg)]">{l.identifier}</div>
                                                <div className="text-sm font-semibold text-[var(--text)]">{l.name}</div>
                                                <div className="truncate font-mono text-[11px] text-[var(--text-3)]">{l.email}</div>
                                            </div>
                                            <StatusBadge status={l.is_active ? 'aktif' : 'nonaktif'} />
                                        </div>
                                        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[var(--text-2)]">
                                            <span className="font-medium text-[var(--text)]">{l.role_label}</span>
                                            <span>· {l.prodi ?? '-'}</span>
                                            <span>· {l.taught_classes_count} Kelas · {l.advisees_count} PA</span>
                                        </div>
                                        {canManageLecturers && (
                                            <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-[var(--border)] pt-2">
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        router.post(`/admin/lecturers/${l.id}/toggle-active`, {}, { preserveScroll: true })
                                                    }
                                                    className="inline-flex h-8 items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11px]"
                                                >
                                                    <Power className="h-3 w-3" />
                                                    {l.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                ))}
                            </div>

                            {/* Desktop Lecturers Table */}
                            <div className="hidden overflow-x-auto md:block">
                                <table className="w-full text-left text-xs">
                                    <thead>
                                        <tr className="border-b border-[var(--border)] text-[11px] text-[var(--text-3)]">
                                            <th className="py-2 pr-3">NIDN / ID</th>
                                            <th className="py-2 pr-3">Nama &amp; Email</th>
                                            <th className="py-2 pr-3">Peran &amp; Prodi</th>
                                            <th className="py-2 pr-3">Beban</th>
                                            <th className="py-2 pr-3">Status</th>
                                            {canManageLecturers && <th className="py-2 text-right">Aksi</th>}
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-[var(--border)]">
                                        {pagedLecturers.map((l) => {
                                            const isEditing = editingLecturerId === l.id;
                                            const totalLinks = l.taught_classes_count + l.advisees_count + l.led_programs_count;
                                            const canDeleteLecturer = totalLinks === 0;
                                            if (isEditing && canManageLecturers) {
                                                return (
                                                    <tr key={l.id} className="bg-[var(--bg)]">
                                                        <td colSpan={6} className="p-2.5">
                                                            <form
                                                                onSubmit={(e) => {
                                                                    e.preventDefault();
                                                                    lecturerEditForm.post(`/admin/lecturers/${l.id}`, {
                                                                        preserveScroll: true,
                                                                        onSuccess: () => setEditingLecturerId(null),
                                                                    });
                                                                }}
                                                                className="grid gap-2 sm:grid-cols-2 lg:grid-cols-6"
                                                            >
                                                                <input
                                                                    type="text"
                                                                    required
                                                                    value={lecturerEditForm.data.identifier}
                                                                    onChange={(e) => lecturerEditForm.setData('identifier', e.target.value)}
                                                                    className="h-8 rounded border border-[var(--border)] bg-[var(--surface)] px-2 font-mono text-xs"
                                                                />
                                                                <input
                                                                    type="text"
                                                                    required
                                                                    value={lecturerEditForm.data.name}
                                                                    onChange={(e) => lecturerEditForm.setData('name', e.target.value)}
                                                                    className="h-8 rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs"
                                                                />
                                                                <input
                                                                    type="email"
                                                                    required
                                                                    value={lecturerEditForm.data.email}
                                                                    onChange={(e) => lecturerEditForm.setData('email', e.target.value)}
                                                                    className="h-8 rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs"
                                                                />
                                                                <Select
                                                                    value={lecturerEditForm.data.role}
                                                                    onChange={(e) =>
                                                                        lecturerEditForm.setData('role', e.target.value as 'dosen' | 'dosen_pa' | 'kaprodi')
                                                                    }
                                                                    className="h-8 w-full"
                                                                >
                                                                    <option value="dosen">Dosen Pengampu</option>
                                                                    <option value="dosen_pa">Dosen PA</option>
                                                                    <option value="kaprodi">Kaprodi</option>
                                                                </Select>
                                                                <Select
                                                                    value={lecturerEditForm.data.prodi}
                                                                    onChange={(e) => lecturerEditForm.setData('prodi', e.target.value)}
                                                                    className="h-8 w-full"
                                                                >
                                                                    {programs.map((pr) => (
                                                                        <option key={pr.id} value={`${pr.degree} ${pr.name}`}>
                                                                            {pr.degree} {pr.name}
                                                                        </option>
                                                                    ))}
                                                                </Select>
                                                                <div className="flex items-center justify-end gap-1.5">
                                                                    <button
                                                                        type="submit"
                                                                        disabled={lecturerEditForm.processing}
                                                                        className="h-8 rounded bg-[var(--accent)] px-3 text-[11px] font-medium text-white hover:bg-[var(--accent-hover)]"
                                                                    >
                                                                        Simpan
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => setEditingLecturerId(null)}
                                                                        className="h-8 px-2 text-[11px] text-[var(--text-3)]"
                                                                    >
                                                                        Batal
                                                                    </button>
                                                                </div>
                                                            </form>
                                                        </td>
                                                    </tr>
                                                );
                                            }
                                            return (
                                                <tr key={l.id}>
                                                    <td className="py-2.5 pr-3 font-mono font-semibold text-[var(--accent-fg)]">{l.identifier}</td>
                                                    <td className="py-2.5 pr-3">
                                                        <div className="font-medium text-[var(--text)]">{l.name}</div>
                                                        <div className="font-mono text-[11px] text-[var(--text-3)]">{l.email}</div>
                                                    </td>
                                                    <td className="py-2.5 pr-3">
                                                        <StatusBadge status="info" labelOverride={l.role_label} />
                                                        <div className="mt-1 text-[11px] text-[var(--text-2)]">{l.prodi ?? '-'}</div>
                                                    </td>
                                                    <td className="py-2.5 pr-3 font-mono text-[11px] text-[var(--text-2)]">
                                                        {l.taught_classes_count} Kls · {l.advisees_count} PA · {l.led_programs_count} Prodi
                                                    </td>
                                                    <td className="py-2.5 pr-3">
                                                        <StatusBadge status={l.is_active ? 'aktif' : 'nonaktif'} />
                                                    </td>
                                                    {canManageLecturers && (
                                                        <td className="py-2.5 text-right">
                                                            <div className="inline-flex items-center gap-1.5">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => {
                                                                        setEditingLecturerId(l.id);
                                                                        lecturerEditForm.setData({
                                                                            identifier: l.identifier,
                                                                            name: l.name,
                                                                            email: l.email,
                                                                            role: l.role,
                                                                            prodi: l.prodi ?? defaultProdiLabel,
                                                                        });
                                                                        lecturerEditForm.clearErrors();
                                                                    }}
                                                                    className="inline-flex h-7 items-center gap-1 rounded border border-[var(--border)] px-2 text-[11px] text-[var(--text-2)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                                                >
                                                                    <Pencil className="h-3 w-3" />
                                                                    Ubah
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                        router.post(`/admin/lecturers/${l.id}/toggle-active`, {}, { preserveScroll: true })
                                                                    }
                                                                    className="inline-flex h-7 items-center gap-1 rounded border border-[var(--border)] px-2 text-[11px] hover:border-[var(--accent)]"
                                                                >
                                                                    <Power className="h-3 w-3" />
                                                                    {l.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    disabled={!canDeleteLecturer}
                                                                    title={
                                                                        canDeleteLecturer
                                                                            ? 'Hapus data dosen'
                                                                            : `Masih mengampu ${l.taught_classes_count} kelas, ${l.advisees_count} PA, ${l.led_programs_count} prodi`
                                                                    }
                                                                    onClick={() => setDeleteLecturerTarget(l)}
                                                                    className={cn(
                                                                        'inline-flex h-7 items-center justify-center rounded border px-2 text-[11px]',
                                                                        canDeleteLecturer
                                                                            ? 'border-[var(--danger)]/35 bg-[var(--surface)] text-[var(--danger)] hover:bg-[var(--danger-soft)]'
                                                                            : 'cursor-not-allowed border-[var(--border)] bg-[var(--surface-2)]/60 text-[var(--text-3)] opacity-50',
                                                                    )}
                                                                >
                                                                    <Trash2 className="h-3 w-3" />
                                                                </button>
                                                            </div>
                                                        </td>
                                                    )}
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>

                            <Pagination
                                page={lecturerPage}
                                totalPages={lecturerTotalPages}
                                totalItems={lecturerTotalItems}
                                pageSize={lecturerPageSize}
                                onPageChange={setLecturerPage}
                                onPageSizeChange={setLecturerPageSize}
                                pageSizeOptions={[8, 15, 30]}
                                itemLabel="dosen"
                            />
                        </SectionCard>
                    </div>
                )}

                {/* TAB 3: GRADE SCALES */}
                {tab === 'skala' && (
                    <SectionCard
                        title="Konfigurasi Skala Huruf Mutu (A-E)"
                        subtitle="Perubahan ambang batas otomatis menghitung ulang huruf mutu kelas aktif"
                        action={
                            canManageAcademic ? (
                                <button
                                    type="button"
                                    onClick={() => router.post('/admin/grade-scales', { scales: scalesDraft }, { preserveScroll: true })}
                                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                                >
                                    <Save className="h-3.5 w-3.5" />
                                    Simpan Skala Nilai
                                </button>
                            ) : null
                        }
                    >
                        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
                            {scalesDraft.map((sc, idx) => (
                                <div key={sc.id} className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3">
                                    <div className="flex items-center justify-between">
                                        <span className="font-mono text-sm font-bold text-[var(--accent-fg)]">{sc.letter}</span>
                                        <span className="text-[10px] text-[var(--text-3)]">{sc.predicate}</span>
                                    </div>
                                    <div className="mt-2 grid grid-cols-2 gap-1.5">
                                        <div>
                                            <label className="block text-[10px] text-[var(--text-3)]">Min</label>
                                            <input
                                                type="number"
                                                step="0.01"
                                                disabled={!canManageAcademic}
                                                value={sc.min_score}
                                                onChange={(e) => {
                                                    const next = [...scalesDraft];
                                                    next[idx] = { ...sc, min_score: Number(e.target.value) };
                                                    setScalesDraft(next);
                                                }}
                                                className="mt-0.5 h-8 w-full rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 font-mono text-xs tabular-nums disabled:opacity-60"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-[10px] text-[var(--text-3)]">Maks</label>
                                            <input
                                                type="number"
                                                step="0.01"
                                                disabled={!canManageAcademic}
                                                value={sc.max_score}
                                                onChange={(e) => {
                                                    const next = [...scalesDraft];
                                                    next[idx] = { ...sc, max_score: Number(e.target.value) };
                                                    setScalesDraft(next);
                                                }}
                                                className="mt-0.5 h-8 w-full rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 font-mono text-xs tabular-nums disabled:opacity-60"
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
                        <div className={cn('space-y-5', canManageAcademic ? 'lg:col-span-7' : 'lg:col-span-12')}>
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
                                                            <span className="font-mono text-xs font-bold text-[var(--accent-fg)]">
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

                                                {canManageAcademic && req.status === 'pending' ? (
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
                                                                        className="h-9 min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 font-mono text-xs"
                                                                    />
                                                                    <button
                                                                        type="button"
                                                                        onClick={() =>
                                                                            setRequestPasswords((prev) => ({
                                                                                ...prev,
                                                                                [req.id]: generateTempPassword(),
                                                                            }))
                                                                        }
                                                                        className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11px] font-medium hover:border-[var(--accent)]"
                                                                        title="Buat sandi sementara"
                                                                    >
                                                                        <RefreshCw className="h-3 w-3 text-[var(--accent-fg)]" />
                                                                        Buat Sandi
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
                                                                    className="mt-1 h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs"
                                                                />
                                                            </div>
                                                        </div>
                                                        <div className="flex flex-wrap gap-2">
                                                            <button
                                                                type="submit"
                                                                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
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
                                                                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text-2)] hover:border-[var(--danger)] hover:text-[var(--danger)]"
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

                        {canManageAcademic && (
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
                                                    {st.identifier} - {st.name} ({st.email})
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
                                                <RefreshCw className="h-3.5 w-3.5 text-[var(--accent-fg)]" />
                                                Buat Sandi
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
                        )}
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

            <ConfirmDialog
                open={Boolean(activatePeriodTarget)}
                title="Aktifkan Periode Akademik Ini?"
                description={`Periode ${activatePeriodTarget?.code ?? ''} (${activatePeriodTarget?.name ?? ''}) akan diaktifkan bersama periode lain yang sedang aktif tanpa menonaktifkan periode berjalan lainnya.`}
                confirmLabel="Ya, Aktifkan"
                onCancel={() => setActivatePeriodTarget(null)}
                onConfirm={() => {
                    if (!activatePeriodTarget) return;
                    const id = activatePeriodTarget.id;
                    setActivatePeriodTarget(null);
                    router.post(`/admin/periods/${id}/activate`, {}, { preserveScroll: true });
                }}
            />

            <ConfirmDialog
                open={Boolean(deletePeriodTarget)}
                danger
                title="Hapus Periode Akademik Kosong?"
                description={`Periode ${deletePeriodTarget?.code ?? ''} (${deletePeriodTarget?.name ?? ''}) belum memiliki kelas maupun agenda kalender sehingga aman dihapus permanen.`}
                confirmLabel="Hapus Periode"
                onCancel={() => setDeletePeriodTarget(null)}
                onConfirm={() => {
                    if (!deletePeriodTarget) return;
                    const id = deletePeriodTarget.id;
                    setDeletePeriodTarget(null);
                    router.delete(`/admin/periods/${id}`, {
                        preserveScroll: true,
                        onSuccess: () => {
                            if (editingPeriodId === id) setEditingPeriodId(null);
                        },
                    });
                }}
            />
            <ConfirmDialog
                open={Boolean(deleteCatTarget)}
                danger
                title="Hapus Kategori Agenda?"
                description={`Kategori "${deleteCatTarget?.name ?? ''}" belum dipakai agenda mana pun dan akan dihapus dari opsi dropdown kalender.`}
                confirmLabel="Hapus Kategori"
                onCancel={() => setDeleteCatTarget(null)}
                onConfirm={() => {
                    if (!deleteCatTarget) return;
                    const id = deleteCatTarget.id;
                    const slug = deleteCatTarget.slug;
                    setDeleteCatTarget(null);
                    router.delete(`/admin/academic-event-categories/${id}`, {
                        preserveScroll: true,
                        onSuccess: () => {
                            if (eventCategoryFilter === slug) setEventCategoryFilter('all');
                        },
                    });
                }}
            />

            <ConfirmDialog
                open={Boolean(deleteProgramTarget)}
                danger
                title="Hapus Program Studi?"
                description={`Program studi "${deleteProgramTarget?.code ?? ''} - ${deleteProgramTarget?.name ?? ''}" belum memiliki mata kuliah sehingga aman dihapus.`}
                confirmLabel="Hapus Prodi"
                onCancel={() => setDeleteProgramTarget(null)}
                onConfirm={() => {
                    if (!deleteProgramTarget) return;
                    const id = deleteProgramTarget.id;
                    setDeleteProgramTarget(null);
                    router.delete(`/admin/programs/${id}`, { preserveScroll: true });
                }}
            />

            <ConfirmDialog
                open={Boolean(deleteCourseTarget)}
                danger
                title="Hapus Mata Kuliah?"
                description={`Mata kuliah "${deleteCourseTarget?.code ?? ''} - ${deleteCourseTarget?.name ?? ''}" belum dipakai kelas mana pun sehingga aman dihapus permanen.`}
                confirmLabel="Hapus Mata Kuliah"
                onCancel={() => setDeleteCourseTarget(null)}
                onConfirm={() => {
                    if (!deleteCourseTarget) return;
                    const id = deleteCourseTarget.id;
                    setDeleteCourseTarget(null);
                    router.delete(`/admin/courses/${id}`, { preserveScroll: true });
                }}
            />

            <ConfirmDialog
                open={Boolean(deleteLecturerTarget)}
                danger
                title="Hapus Data Dosen?"
                description={`Dosen "${deleteLecturerTarget?.name ?? ''}" (${deleteLecturerTarget?.identifier ?? ''}) belum mengampu kelas, membimbing mahasiswa, maupun memimpin prodi sehingga aman dihapus.`}
                confirmLabel="Hapus Dosen"
                onCancel={() => setDeleteLecturerTarget(null)}
                onConfirm={() => {
                    if (!deleteLecturerTarget) return;
                    const id = deleteLecturerTarget.id;
                    setDeleteLecturerTarget(null);
                    router.delete(`/admin/lecturers/${id}`, { preserveScroll: true });
                }}
            />

            <ConfirmDialog
                open={Boolean(deleteLoTarget)}
                danger
                title="Hapus Capaian Pembelajaran Lulusan (CPL)?"
                description={`CPL "${deleteLoTarget?.code ?? ''}" akan dihapus dari kurikulum program studi dan dilepaskan dari pemetaan CPMK terkait.`}
                confirmLabel="Hapus CPL"
                onCancel={() => setDeleteLoTarget(null)}
                onConfirm={() => {
                    if (!deleteLoTarget) return;
                    const id = deleteLoTarget.id;
                    setDeleteLoTarget(null);
                    router.delete(`/admin/program-los/${id}`, { preserveScroll: true });
                }}
            />
        </AppShell>
    );
}
