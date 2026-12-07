import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Head, router, useForm } from '@inertiajs/react';
import {
    Calendar,
    CheckCircle2,
    Download,
    FileSpreadsheet,
    Filter,
    GraduationCap,
    MapPin,
    Plus,
    RotateCcw,
    Search,
    UploadCloud,
    UserPlus,
    Users,
} from 'lucide-react';
import AppShell from '@/layouts/AppShell';
import { ConfirmDialog, PageHeader, Pagination, SectionCard, Select, StatusBadge, cn, useClientPagination } from '@/components/ui';

interface ClassItem {
    id: number;
    code: string;
    section_name: string;
    enrolled_count?: number;
    period?: { code: string; name: string } | null;
    course: { id?: number; code?: string; name: string; program_id?: number };
}

interface ProgramItem {
    id: number;
    code: string;
    name: string;
    degree: string;
}

interface StudentItem {
    id: number;
    identifier: string;
    name: string;
    email: string;
    prodi: string | null;
    semester: number | null;
    cohort_year: number | null;
    gender: 'L' | 'P' | null;
    phone: string | null;
    city: string | null;
    district: string | null;
    village: string | null;
    address: string | null;
    advisor_name: string | null;
    is_active: boolean;
    class_ids: number[];
    class_codes: string[];
}

interface EnrollmentReport {
    total: number;
    imported: number;
    skipped: number;
    failed: number;
    rows: Array<{
        line: number;
        nim: string;
        class_code: string;
        status: string;
        message: string;
    }>;
}

interface StudentImportReport {
    total: number;
    imported: number;
    updated: number;
    skipped: number;
    failed: number;
    enrolled: number;
    rows: Array<{
        line: number;
        nim: string;
        name: string;
        prodi: string;
        gender: string;
        city: string;
        class_code: string;
        status: string;
        message: string;
    }>;
}

interface RefStudentItem {
    id: number;
    identifier: string;
    name: string;
    prodi: string | null;
    is_active: boolean;
}

interface ClassEnrollmentItem {
    id: number;
    class_id: number;
    student_id: number;
    student_identifier: string;
    student_name: string;
    student_prodi: string;
    status: string;
    source: string;
    enrolled_at: string | null;
}

interface Props {
    classes: ClassItem[];
    rosterClassId?: number;
    classEnrollments?: ClassEnrollmentItem[];
    programs: ProgramItem[];
    students: StudentItem[];
    studentsPagination?: {
        current_page: number;
        last_page: number;
        per_page: number;
        total: number;
    };
    totalAllStudents?: number;
    directoryStats?: {
        total_all?: number;
        filtered_total?: number;
        male: number;
        female: number;
        unique_cities?: number;
    };
    cohortStats?: Record<string, number>;
    refStudents?: RefStudentItem[];
    cities: string[];
    districts?: string[];
    villages?: string[];
    cohorts: number[];
    filters?: {
        scope?: string;
        prodi?: string;
        class_id?: string | number;
        gender?: string;
        city?: string;
        district?: string;
        village?: string;
        address?: string;
        cohort_year?: string | number;
        semester?: string | number;
        status?: string;
        search?: string;
        per_page?: number;
        ref_search?: string;
        tab?: string;
    };
    exportColumns: Record<string, string>;
    canImportStudents?: boolean;
    canExportStudents: boolean;
    lastReport?: EnrollmentReport | null;
    lastStudentReport?: StudentImportReport | null;
}

type ActiveTab = 'import_students' | 'import_classes' | 'export';

function splitCsvLine(line: string, delimiter: string): string[] {
    const out: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
            if (inQuotes && line[i + 1] === '"') {
                current += '"';
                i++;
            } else {
                inQuotes = !inQuotes;
            }
        } else if (ch === delimiter && !inQuotes) {
            out.push(current.trim());
            current = '';
        } else {
            current += ch;
        }
    }
    out.push(current.trim());
    return out;
}

function parseCsvPreview(raw: string): { headers: string[]; rows: string[][] } {
    const lines = raw
        .replace(/^\uFEFF/, '')
        .split(/\r\n|\r|\n/)
        .map((l) => l.trim())
        .filter(Boolean);
    if (lines.length === 0) return { headers: [], rows: [] };
    const delimiter = (lines[0].match(/;/g)?.length ?? 0) > (lines[0].match(/,/g)?.length ?? 0) ? ';' : ',';
    const first = splitCsvLine(lines[0], delimiter);
    const hasHeader = ['nim', 'identifier', 'npm', 'nama', 'name'].includes(first[0]?.toLowerCase() ?? '');
    const headers = hasHeader ? first : first.map((_, idx) => `Kolom ${idx + 1}`);
    const dataLines = hasHeader ? lines.slice(1) : lines;
    return {
        headers,
        rows: dataLines.map((l) => splitCsvLine(l, delimiter)),
    };
}

export default function EnrollmentImport({
    classes,
    rosterClassId = 0,
    classEnrollments = [],
    programs,
    students,
    studentsPagination,
    totalAllStudents,
    directoryStats,
    cohortStats = {},
    refStudents = [],
    cities,
    districts = [],
    villages = [],
    cohorts,
    filters = {},
    exportColumns,
    canImportStudents = false,
    canExportStudents,
    lastReport,
    lastStudentReport,
}: Props) {
    const initialTab: ActiveTab =
        filters.tab === 'export' || (!canImportStudents && canExportStudents)
            ? 'export'
            : filters.tab === 'import_classes' || (lastReport && !lastStudentReport)
              ? 'import_classes'
              : 'import_students';

    const manualEnrollForm = useForm({
        class_id: String(rosterClassId || classes[0]?.id || ''),
        student_id: '',
    });
    const [toggleEnrollTarget, setToggleEnrollTarget] = useState<ClassEnrollmentItem | null>(null);
    const [activeTab, setActiveTab] = useState<ActiveTab>(initialTab);
    const [showQuickStudent, setShowQuickStudent] = useState(false);

    useEffect(() => {
        if (!canImportStudents && canExportStudents) {
            setActiveTab('export');
            return;
        }
        if (lastStudentReport) setActiveTab('import_students');
        else if (lastReport) setActiveTab('import_classes');
    }, [canImportStudents, canExportStudents, lastReport, lastStudentReport]);

    // ------------------------------------------------------------------
    // Tab 1: Impor Biodata & Akun Mahasiswa Baru
    // ------------------------------------------------------------------
    const defaultProdiLabel = programs[0]
        ? `${programs[0].degree} ${programs[0].name}`
        : 'D4 Teknologi Rekayasa Perangkat Lunak';

    const studentImportForm = useForm<{
        csv_text: string;
        csv_file: File | null;
        update_existing: boolean;
        default_class_code: string;
    }>({
        csv_text: '',
        csv_file: null,
        update_existing: false,
        default_class_code: '',
    });

    const quickStudentForm = useForm({
        identifier: '',
        name: '',
        prodi: defaultProdiLabel,
        cohort_year: cohorts[0] ?? 2026,
        semester: 1,
        gender: 'L' as 'L' | 'P',
        city: '',
        district: '',
        village: '',
        address: '',
        phone: '',
        email: '',
        class_code: '',
    });

    const studentCsvPreview = useMemo(() => parseCsvPreview(studentImportForm.data.csv_text), [studentImportForm.data.csv_text]);

    const handleStudentCsvFileChange = (file: File | null) => {
        studentImportForm.setData('csv_file', file);
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
            if (typeof reader.result === 'string') {
                studentImportForm.setData('csv_text', reader.result);
            }
        };
        reader.readAsText(file, 'UTF-8');
    };

    const handleStudentImportSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        studentImportForm.post('/admin/students-import', {
            forceFormData: true,
            preserveScroll: true,
        });
    };

    const handleQuickStudentSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        quickStudentForm.post('/admin/students/quick-store', {
            preserveScroll: true,
            onSuccess: () => quickStudentForm.reset('identifier', 'name', 'city', 'district', 'village', 'address', 'phone', 'email'),
        });
    };

    // ------------------------------------------------------------------
    // Tab 2: Impor Peserta Kelas (nim, kode_kelas)
    // ------------------------------------------------------------------
    const enrollmentForm = useForm<{
        csv_text: string;
        csv_file: File | null;
        default_class_code: string;
    }>({
        csv_text: '',
        csv_file: null,
        default_class_code: '',
    });

    const [refSearch, setRefSearch] = useState(filters.ref_search ?? '');
    const enrollmentPreview = useMemo(() => parseCsvPreview(enrollmentForm.data.csv_text), [enrollmentForm.data.csv_text]);
    const refPool = refStudents.length > 0 ? refStudents : students;
    const studentByNim = useMemo(() => new Map(refPool.map((s) => [s.identifier, s])), [refPool]);
    const classCodesSet = useMemo(() => new Set(classes.map((c) => c.code)), [classes]);

    const handleEnrollmentFileChange = (file: File | null) => {
        enrollmentForm.setData('csv_file', file);
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
            if (typeof reader.result === 'string') {
                enrollmentForm.setData('csv_text', reader.result);
            }
        };
        reader.readAsText(file, 'UTF-8');
    };

    const appendStudentToEnrollmentCsv = (nim: string) => {
        const clsCode = enrollmentForm.data.default_class_code || classes[0]?.code || 'TRPL401-A';
        const current = enrollmentForm.data.csv_text.trim();
        const prefix = current === '' ? 'nim,kode_kelas\n' : `${current}\n`;
        enrollmentForm.setData('csv_text', `${prefix}${nim},${clsCode}`);
    };

    const handleEnrollmentSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        enrollmentForm.post('/admin/enrollment-import', {
            forceFormData: true,
            preserveScroll: true,
        });
    };

    const {
        page: refPage,
        setPage: setRefPage,
        pageSize: refPageSize,
        totalItems: refTotalItems,
        totalPages: refTotalPages,
        pagedItems: pagedRefStudents,
    } = useClientPagination(refPool.filter((s) => s.is_active), 10);

    // ------------------------------------------------------------------
    // Tab 3: Ekspor & Filter Direktori Mahasiswa (Server-side SQL Pagination)
    // ------------------------------------------------------------------
    const [scope, setScope] = useState<'all' | 'prodi' | 'cohort' | 'class'>((filters.scope as any) || 'all');
    const [selectedProdi, setSelectedProdi] = useState<string>(filters.prodi || defaultProdiLabel);
    const [selectedCohort, setSelectedCohort] = useState<string>(
        filters.cohort_year && filters.cohort_year !== 'all' ? String(filters.cohort_year) : cohorts[0] ? String(cohorts[0]) : '',
    );
    const [selectedClassId, setSelectedClassId] = useState<string>(
        filters.class_id ? String(filters.class_id) : classes[0] ? String(classes[0].id) : '',
    );
    const [genderFilter, setGenderFilter] = useState<'all' | 'L' | 'P'>((filters.gender as any) || 'all');
    const [cityFilter, setCityFilter] = useState<string>(filters.city || 'all');
    const [districtFilter, setDistrictFilter] = useState<string>(filters.district || 'all');
    const [villageFilter, setVillageFilter] = useState<string>(filters.village || 'all');
    const [addressKeyword, setAddressKeyword] = useState<string>(filters.address ?? '');
    const [cohortFilter, setCohortFilter] = useState<string>(
        filters.cohort_year && filters.scope !== 'cohort' ? String(filters.cohort_year) : 'all',
    );
    const [semesterFilter, setSemesterFilter] = useState<string>(filters.semester ? String(filters.semester) : 'all');
    const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>((filters.status as any) || 'all');
    const [searchQuery, setSearchQuery] = useState<string>(filters.search ?? '');
    const [selectedColumns, setSelectedColumns] = useState<string[]>(() => Object.keys(exportColumns));

    const districtOptions = districts;
    const villageOptions = villages;

    const prodiOptions = useMemo(() => {
        const set = new Set<string>();
        programs.forEach((p) => set.add(`${p.degree} ${p.name}`));
        students.forEach((s) => {
            if (s.prodi) set.add(s.prodi);
        });
        return Array.from(set);
    }, [programs, students]);

    const previewPage = studentsPagination?.current_page ?? 1;
    const totalPages = studentsPagination?.last_page ?? 1;
    const previewPageSize = studentsPagination?.per_page ?? filters.per_page ?? 12;
    const previewTotalItems = studentsPagination?.total ?? students.length;
    const pagedStudents = students;

    const syncServerDirectory = (
        overrides: Partial<{
            tab: ActiveTab;
            scope: string;
            prodi: string;
            class_id: string;
            gender: string;
            city: string;
            district: string;
            village: string;
            address: string;
            cohort_year: string;
            semester: string;
            status: string;
            search: string;
            ref_search: string;
            page: number;
            per_page: number;
        }> = {},
    ) => {
        const nextTab = overrides.tab ?? activeTab;
        const nextScope = overrides.scope ?? scope;
        const nextProdi = overrides.prodi ?? (nextScope === 'prodi' ? selectedProdi : '');
        const nextClassId = overrides.class_id ?? (nextScope === 'class' ? selectedClassId : '');
        const nextCohort =
            overrides.cohort_year ?? (nextScope === 'cohort' ? selectedCohort : cohortFilter !== 'all' ? cohortFilter : '');
        const nextGender = overrides.gender ?? genderFilter;
        const nextCity = overrides.city ?? cityFilter;
        const nextDistrict = overrides.district ?? districtFilter;
        const nextVillage = overrides.village ?? villageFilter;
        const nextAddress = overrides.address ?? addressKeyword;
        const nextSemester = overrides.semester ?? semesterFilter;
        const nextStatus = overrides.status ?? statusFilter;
        const nextSearch = overrides.search ?? searchQuery;
        const nextRefSearch = overrides.ref_search ?? refSearch;
        const nextPage = overrides.page ?? 1;
        const nextPerPage = overrides.per_page ?? previewPageSize;

        router.get(
            '/admin/enrollment-import',
            {
                ...(nextTab !== 'import_students' ? { tab: nextTab } : {}),
                ...(nextScope !== 'all' ? { scope: nextScope } : {}),
                ...(nextProdi ? { prodi: nextProdi } : {}),
                ...(nextClassId ? { class_id: nextClassId } : {}),
                ...(nextCohort && nextCohort !== 'all' ? { cohort_year: nextCohort } : {}),
                ...(nextGender !== 'all' ? { gender: nextGender } : {}),
                ...(nextCity !== 'all' ? { city: nextCity } : {}),
                ...(nextDistrict !== 'all' ? { district: nextDistrict } : {}),
                ...(nextVillage !== 'all' ? { village: nextVillage } : {}),
                ...(nextAddress.trim() ? { address: nextAddress.trim() } : {}),
                ...(nextSemester !== 'all' ? { semester: nextSemester } : {}),
                ...(nextStatus !== 'all' ? { status: nextStatus } : {}),
                ...(nextSearch.trim() ? { search: nextSearch.trim() } : {}),
                ...(nextRefSearch.trim() ? { ref_search: nextRefSearch.trim() } : {}),
                ...(nextPage > 1 ? { page: nextPage } : {}),
                ...(nextPerPage !== 12 ? { per_page: nextPerPage } : {}),
            },
            { preserveState: true, preserveScroll: true, replace: true },
        );
    };

    const isInitialMountRef = useRef(true);
    useEffect(() => {
        if (isInitialMountRef.current) {
            isInitialMountRef.current = false;
            return;
        }
        const timer = window.setTimeout(() => {
            syncServerDirectory({ search: searchQuery, address: addressKeyword, ref_search: refSearch, page: 1 });
        }, 250);
        return () => window.clearTimeout(timer);
    }, [searchQuery, addressKeyword, refSearch]);

    const exportStats = {
        male: directoryStats?.male ?? students.filter((s) => s.gender === 'L').length,
        female: directoryStats?.female ?? students.filter((s) => s.gender === 'P').length,
        uniqueCities: directoryStats?.unique_cities ?? new Set(students.map((s) => s.city).filter(Boolean)).size,
    };
    const totalDirectoryStudents = directoryStats?.total_all ?? totalAllStudents ?? previewTotalItems;

    const cohortCounts = useMemo(() => {
        const counts = new Map<number, number>();
        Object.entries(cohortStats).forEach(([yr, cnt]) => counts.set(Number(yr), Number(cnt)));
        return counts;
    }, [cohortStats]);

    const buildExportUrl = (format: 'xlsx' | 'csv') => {
        const params = new URLSearchParams();
        params.set('format', format);
        params.set('scope', scope);
        if (scope === 'prodi' && selectedProdi) params.set('prodi', selectedProdi);
        if (scope === 'cohort' && selectedCohort) params.set('cohort_year', selectedCohort);
        if (scope === 'class' && selectedClassId) params.set('class_id', selectedClassId);
        if (genderFilter !== 'all') params.set('gender', genderFilter);
        if (cityFilter !== 'all') params.set('city', cityFilter);
        if (districtFilter !== 'all') params.set('district', districtFilter);
        if (villageFilter !== 'all') params.set('village', villageFilter);
        if (addressKeyword.trim()) params.set('address', addressKeyword.trim());
        if (scope !== 'cohort' && cohortFilter !== 'all') params.set('cohort_year', cohortFilter);
        if (semesterFilter !== 'all') params.set('semester', semesterFilter);
        if (statusFilter !== 'all') params.set('status', statusFilter);
        if (searchQuery.trim()) params.set('search', searchQuery.trim());
        if (selectedColumns.length > 0 && selectedColumns.length < Object.keys(exportColumns).length) {
            params.set('columns', selectedColumns.join(','));
        }
        return `/admin/students/export?${params.toString()}`;
    };

    const resetFilters = () => {
        setScope('all');
        setGenderFilter('all');
        setCityFilter('all');
        setDistrictFilter('all');
        setVillageFilter('all');
        setAddressKeyword('');
        setCohortFilter('all');
        setSemesterFilter('all');
        setStatusFilter('all');
        setSearchQuery('');
        syncServerDirectory({
            tab: 'export',
            scope: 'all',
            prodi: '',
            class_id: '',
            gender: 'all',
            city: 'all',
            district: 'all',
            village: 'all',
            address: '',
            cohort_year: 'all',
            semester: 'all',
            status: 'all',
            search: '',
            page: 1,
        });
    };

    const toggleColumn = (key: string) => {
        setSelectedColumns((prev) => {
            if (prev.includes(key)) {
                return prev.length > 1 ? prev.filter((k) => k !== key) : prev;
            }
            return [...prev, key];
        });
    };

    return (
        <AppShell>
            <Head title="Impor & Ekspor Mahasiswa" />

            <div className="w-full min-w-0 space-y-4 py-1 sm:space-y-6 sm:py-2">
                <PageHeader
                    breadcrumbs={[
                        { label: 'Beranda', href: '/dashboard' },
                        { label: 'Impor & Ekspor Mahasiswa' },
                    ]}
                    title="Impor Mahasiswa, Peserta Kelas & Ekspor Data"
                    description="Impor massal biodata mahasiswa dan pendaftaran peserta kelas dari CSV dengan pratinjau validasi, serta ekspor direktori tersaring."
                    actions={
                        canImportStudents ? (
                            <div className="flex flex-wrap items-center gap-2">
                                <a
                                    href="/admin/students-import/template"
                                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)]"
                                >
                                    <Download className="h-3.5 w-3.5 text-[var(--accent-fg)]" />
                                    Template Mahasiswa CSV
                                </a>
                                <a
                                    href="/admin/enrollment-import/template"
                                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)]"
                                >
                                    <Download className="h-3.5 w-3.5 text-[var(--text-2)]" />
                                    Template Kelas CSV
                                </a>
                            </div>
                        ) : undefined
                    }
                />

                {/* Clean Underline Tab Bar */}
                <div className="flex gap-1 overflow-x-auto border-b border-[var(--border)] pb-px">
                    {canImportStudents && (
                        <>
                            <button
                                type="button"
                                onClick={() => setActiveTab('import_students')}
                                className={cn(
                                    'inline-flex shrink-0 items-center gap-2 border-b-2 px-4 py-2.5 text-xs transition-colors',
                                    activeTab === 'import_students'
                                        ? 'border-[var(--accent)] font-semibold text-[var(--accent-fg)]'
                                        : 'border-transparent font-medium text-[var(--text-2)] hover:text-[var(--text)]',
                                )}
                            >
                                <UserPlus className="h-3.5 w-3.5" />
                                <span>Impor Mahasiswa Baru</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => setActiveTab('import_classes')}
                                className={cn(
                                    'inline-flex shrink-0 items-center gap-2 border-b-2 px-4 py-2.5 text-xs transition-colors',
                                    activeTab === 'import_classes'
                                        ? 'border-[var(--accent)] font-semibold text-[var(--accent-fg)]'
                                        : 'border-transparent font-medium text-[var(--text-2)] hover:text-[var(--text)]',
                                )}
                            >
                                <UploadCloud className="h-3.5 w-3.5" />
                                <span>Impor Peserta Kelas</span>
                            </button>
                        </>
                    )}
                    {canExportStudents && (
                        <button
                            type="button"
                            onClick={() => setActiveTab('export')}
                            className={cn(
                                'inline-flex shrink-0 items-center gap-2 border-b-2 px-4 py-2.5 text-xs transition-colors',
                                activeTab === 'export'
                                    ? 'border-[var(--accent)] font-semibold text-[var(--accent-fg)]'
                                    : 'border-transparent font-medium text-[var(--text-2)] hover:text-[var(--text)]',
                            )}
                        >
                            <FileSpreadsheet className="h-3.5 w-3.5" />
                            <span>Ekspor &amp; Filter Mahasiswa ({students.length})</span>
                        </button>
                    )}
                </div>

                {/* ================================================================= */}
                {/* TAB 1: IMPOR DATA MAHASISWA BARU                                  */}
                {/* ================================================================= */}
                {canImportStudents && activeTab === 'import_students' && (
                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                        <div className="min-w-0 space-y-5 lg:col-span-7">
                            <SectionCard
                                title="Impor Massal Biodata &amp; Akun Mahasiswa (CSV)"
                                subtitle="Mendukung pemisah koma (,) atau titik koma (;) dari Excel. Sandi awal otomatis sama dengan NIM dan wajib diganti saat login pertama."
                            >
                                <form onSubmit={handleStudentImportSubmit} className="space-y-4">
                                    <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 text-xs">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <span className="font-medium text-[var(--text-2)]">Kolom yang didukung:</span>
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    studentImportForm.setData(
                                                        'csv_text',
                                                        'nim,nama,prodi,angkatan,semester,jenis_kelamin,kota,kecamatan,desa,alamat,no_hp,email,kode_kelas\n' +
                                                            '2601010051,Naufal Hakim,TRPL,2026,1,L,Bandung,Coblong,Dago,"Jl. Ganesha No. 12, Dago",081234560051,,TRPL101-A',
                                                    )
                                                }
                                                className="text-[11px] font-medium text-[var(--accent-fg)] hover:underline"
                                            >
                                                Muat Contoh CSV
                                            </button>
                                        </div>
                                        <p className="mt-1 font-mono text-[11px] leading-relaxed text-[var(--text-3)]">
                                            <span className="font-semibold text-[var(--accent-fg)]">nim*, nama*</span>, prodi, angkatan, semester, jenis_kelamin (L/P), kota, kecamatan, desa, alamat, no_hp, email, kode_kelas
                                        </p>
                                    </div>

                                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                        <div>
                                            <label className="mb-1 block text-xs font-medium text-[var(--text-2)]">
                                                Kelas Target Default (Opsional)
                                            </label>
                                            <Select
                                                value={studentImportForm.data.default_class_code}
                                                onChange={(e) => studentImportForm.setData('default_class_code', e.target.value)}
                                                className="h-9 text-xs"
                                                aria-label="Kelas Target Default"
                                            >
                                                <option value="">Tidak otomatis masuk kelas</option>
                                                {classes.map((c) => (
                                                    <option key={c.id} value={c.code}>
                                                        {c.code} - {c.course.name}
                                                    </option>
                                                ))}
                                            </Select>
                                        </div>

                                        <div className="flex items-end">
                                            <label className="flex h-9 w-full cursor-pointer items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)]">
                                                <input
                                                    type="checkbox"
                                                    checked={studentImportForm.data.update_existing}
                                                    onChange={(e) => studentImportForm.setData('update_existing', e.target.checked)}
                                                    className="h-4 w-4 rounded accent-[var(--accent)]"
                                                />
                                                <span className="truncate">Perbarui biodata jika NIM sudah ada</span>
                                            </label>
                                        </div>
                                    </div>

                                    <div>
                                        <label className="mb-1 block text-xs font-medium text-[var(--text-2)]">
                                            Unggah File .CSV dari Komputer / Excel (Opsional, otomatis tampil di pratinjau)
                                        </label>
                                        <input
                                            type="file"
                                            accept=".csv,text/csv"
                                            onChange={(e) => handleStudentCsvFileChange(e.target.files?.[0] ?? null)}
                                            className="block w-full rounded-lg border border-dashed border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--text-2)] file:mr-3 file:rounded-md file:border-0 file:bg-[var(--accent-soft)] file:px-3 file:py-1 file:text-xs file:font-semibold file:text-[var(--accent-fg)] hover:border-[var(--accent)]"
                                        />
                                    </div>

                                    <div>
                                        <label className="mb-1 block text-xs font-medium text-[var(--text-2)]">
                                            Atau Tempel / Sunting Isi CSV Mahasiswa
                                        </label>
                                        <textarea
                                            rows={5}
                                            value={studentImportForm.data.csv_text}
                                            onChange={(e) => studentImportForm.setData('csv_text', e.target.value)}
                                            placeholder={'nim,nama,prodi,angkatan,semester\n2601010051,Nama Mahasiswa,TRPL,2026,1'}
                                            className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 font-mono text-xs text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
                                        />
                                    </div>

                                    {studentCsvPreview.rows.length > 0 && (
                                        <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3">
                                            <div className="mb-2 flex items-center justify-between text-xs">
                                                <span className="font-semibold text-[var(--text)]">
                                                    Pratinjau CSV ({studentCsvPreview.rows.length} baris siap diproses)
                                                </span>
                                                <span className="text-[11px] text-[var(--text-3)]">
                                                    Menampilkan maks. 6 baris pertama
                                                </span>
                                            </div>
                                            <div className="overflow-x-auto">
                                                <table className="w-full text-left text-[11px]">
                                                    <thead>
                                                        <tr className="border-b border-[var(--border)] text-[var(--text-3)]">
                                                            {studentCsvPreview.headers.slice(0, 7).map((h, i) => (
                                                                <th key={i} className="py-1.5 pr-3 font-mono font-semibold">
                                                                    {h}
                                                                </th>
                                                            ))}
                                                        </tr>
                                                    </thead>
                                                    <tbody className="divide-y divide-[var(--border)]">
                                                        {studentCsvPreview.rows.slice(0, 6).map((cols, rIdx) => (
                                                            <tr key={rIdx}>
                                                                {studentCsvPreview.headers.slice(0, 7).map((_, cIdx) => (
                                                                    <td key={cIdx} className="max-w-[160px] truncate py-1.5 pr-3 text-[var(--text-2)]">
                                                                        {cols[cIdx] || '-'}
                                                                    </td>
                                                                ))}
                                                            </tr>
                                                        ))}
                                                    </tbody>
                                                </table>
                                            </div>
                                        </div>
                                    )}

                                    <button
                                        type="submit"
                                        disabled={studentImportForm.processing}
                                        className="inline-flex h-10 items-center gap-2 rounded-xl bg-[var(--accent)] px-5 text-xs font-semibold text-white shadow-2xs hover:bg-[var(--accent-hover)] disabled:opacity-60"
                                    >
                                        <UploadCloud className="h-4 w-4" />
                                        {studentImportForm.processing ? 'Memproses...' : 'Jalankan Impor Mahasiswa'}
                                    </button>
                                </form>
                            </SectionCard>

                            {lastStudentReport && (
                                <SectionCard
                                    title="Laporan Hasil Impor Mahasiswa"
                                    subtitle={`Total ${lastStudentReport.total} baris · ${lastStudentReport.imported} baru · ${lastStudentReport.updated} diperbarui · ${lastStudentReport.skipped} duplikat · ${lastStudentReport.failed} gagal · ${lastStudentReport.enrolled} masuk kelas`}
                                >
                                    <div className="overflow-x-auto">
                                        <table className="w-full text-left text-xs">
                                            <thead>
                                                <tr className="border-b border-[var(--border)] text-[11px] text-[var(--text-3)]">
                                                    <th className="py-2 pr-3">Baris</th>
                                                    <th className="py-2 pr-3">NIM</th>
                                                    <th className="py-2 pr-3">Nama &amp; Prodi</th>
                                                    <th className="py-2 pr-3">JK / Kota</th>
                                                    <th className="py-2 pr-3">Status</th>
                                                    <th className="py-2">Keterangan</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-[var(--border)]">
                                                {lastStudentReport.rows.map((r, i) => (
                                                    <tr key={i}>
                                                        <td className="py-2.5 pr-3 font-mono">#{r.line}</td>
                                                        <td className="py-2.5 pr-3 font-mono font-semibold">{r.nim || '-'}</td>
                                                        <td className="py-2.5 pr-3">
                                                            <div className="font-medium text-[var(--text)]">{r.name || '-'}</div>
                                                            <div className="text-[11px] text-[var(--text-3)]">{r.prodi || '-'}</div>
                                                        </td>
                                                        <td className="py-2.5 pr-3 text-[var(--text-2)]">
                                                            {r.gender || '-'} · {r.city || '-'}
                                                        </td>
                                                        <td className="py-2.5 pr-3">
                                                            <StatusBadge status={r.status} />
                                                        </td>
                                                        <td className="py-2.5 text-[var(--text-2)]">{r.message}</td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </SectionCard>
                            )}

                            {/* Quick Single Student Form (collapsible) */}
                            <div className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
                                <div className="min-w-0">
                                    <div className="text-xs font-semibold text-[var(--text)]">Tambah 1 Mahasiswa Baru Secara Langsung</div>
                                    <div className="text-[11px] text-[var(--text-3)]">Alternatif cepat tanpa berkas CSV</div>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setShowQuickStudent((v) => !v)}
                                    className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs font-medium text-[var(--accent-fg)] hover:border-[var(--accent)]"
                                >
                                    <UserPlus className="h-3.5 w-3.5" />
                                    {showQuickStudent ? 'Tutup Form' : 'Buka Form'}
                                </button>
                            </div>

                            {(showQuickStudent || Boolean(quickStudentForm.errors.identifier || quickStudentForm.errors.name)) && (
                            <SectionCard
                                title="Input 1 Mahasiswa Baru"
                                subtitle="Sandi awal otomatis sama dengan NIM (wajib diganti saat login pertama)"
                            >
                                <form onSubmit={handleQuickStudentSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                                    <div className="sm:col-span-4">
                                        <label className="mb-1 block text-xs font-medium text-[var(--text-2)]">NIM *</label>
                                        <input
                                            type="text"
                                            required
                                            placeholder="2601010090"
                                            value={quickStudentForm.data.identifier}
                                            onChange={(e) => quickStudentForm.setData('identifier', e.target.value)}
                                            className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs"
                                        />
                                        {quickStudentForm.errors.identifier && (
                                            <p className="mt-1 text-[11px] text-[var(--danger)]">{quickStudentForm.errors.identifier}</p>
                                        )}
                                    </div>

                                    <div className="sm:col-span-5">
                                        <label className="mb-1 block text-xs font-medium text-[var(--text-2)]">Nama Lengkap *</label>
                                        <input
                                            type="text"
                                            required
                                            placeholder="Nama lengkap mahasiswa"
                                            value={quickStudentForm.data.name}
                                            onChange={(e) => quickStudentForm.setData('name', e.target.value)}
                                            className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs"
                                        />
                                    </div>

                                    <div className="sm:col-span-3">
                                        <label className="mb-1 block text-xs font-medium text-[var(--text-2)]">Jenis Kelamin *</label>
                                        <Select
                                            value={quickStudentForm.data.gender}
                                            onChange={(e) => quickStudentForm.setData('gender', e.target.value as 'L' | 'P')}
                                            className="h-9 text-xs"
                                            aria-label="Jenis Kelamin"
                                        >
                                            <option value="L">Laki-laki (L)</option>
                                            <option value="P">Perempuan (P)</option>
                                        </Select>
                                    </div>

                                    <div className="sm:col-span-6">
                                        <label className="mb-1 block text-xs font-medium text-[var(--text-2)]">Program Studi *</label>
                                        <Select
                                            value={quickStudentForm.data.prodi}
                                            onChange={(e) => quickStudentForm.setData('prodi', e.target.value)}
                                            className="h-9 text-xs"
                                            aria-label="Program Studi"
                                        >
                                            {prodiOptions.map((p) => (
                                                <option key={p} value={p}>
                                                    {p}
                                                </option>
                                            ))}
                                        </Select>
                                    </div>

                                    <div className="sm:col-span-3">
                                        <label className="mb-1 block text-xs font-medium text-[var(--text-2)]">Angkatan *</label>
                                        <input
                                            type="number"
                                            min={2015}
                                            max={2040}
                                            required
                                            value={quickStudentForm.data.cohort_year}
                                            onChange={(e) => quickStudentForm.setData('cohort_year', Number(e.target.value))}
                                            className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs"
                                        />
                                    </div>

                                    <div className="sm:col-span-3">
                                        <label className="mb-1 block text-xs font-medium text-[var(--text-2)]">Semester *</label>
                                        <Select
                                            value={String(quickStudentForm.data.semester)}
                                            onChange={(e) => quickStudentForm.setData('semester', Number(e.target.value))}
                                            className="h-9 text-xs"
                                            aria-label="Semester"
                                        >
                                            {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                                                <option key={s} value={s}>
                                                    Semester {s}
                                                </option>
                                            ))}
                                        </Select>
                                    </div>

                                    <div className="sm:col-span-4">
                                        <label className="mb-1 block text-xs font-medium text-[var(--text-2)]">Kota / Kabupaten</label>
                                        <input
                                            type="text"
                                            placeholder="Mis. Bandung"
                                            value={quickStudentForm.data.city}
                                            onChange={(e) => quickStudentForm.setData('city', e.target.value)}
                                            className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs"
                                        />
                                    </div>

                                    <div className="sm:col-span-4">
                                        <label className="mb-1 block text-xs font-medium text-[var(--text-2)]">Kecamatan</label>
                                        <input
                                            type="text"
                                            placeholder="Mis. Coblong"
                                            value={quickStudentForm.data.district}
                                            onChange={(e) => quickStudentForm.setData('district', e.target.value)}
                                            className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs"
                                        />
                                    </div>

                                    <div className="sm:col-span-4">
                                        <label className="mb-1 block text-xs font-medium text-[var(--text-2)]">Desa / Kelurahan</label>
                                        <input
                                            type="text"
                                            placeholder="Mis. Dago"
                                            value={quickStudentForm.data.village}
                                            onChange={(e) => quickStudentForm.setData('village', e.target.value)}
                                            className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs"
                                        />
                                    </div>

                                    <div className="sm:col-span-6">
                                        <label className="mb-1 block text-xs font-medium text-[var(--text-2)]">No. HP / WhatsApp</label>
                                        <input
                                            type="text"
                                            placeholder="0812xxxxxxxx"
                                            value={quickStudentForm.data.phone}
                                            onChange={(e) => quickStudentForm.setData('phone', e.target.value)}
                                            className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs"
                                        />
                                    </div>

                                    <div className="sm:col-span-6">
                                        <label className="mb-1 block text-xs font-medium text-[var(--text-2)]">Email (Opsional)</label>
                                        <input
                                            type="email"
                                            placeholder="Otomatis {NIM}@poltekmi.ac.id"
                                            value={quickStudentForm.data.email}
                                            onChange={(e) => quickStudentForm.setData('email', e.target.value)}
                                            className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs"
                                        />
                                    </div>

                                    <div className="sm:col-span-7">
                                        <label className="mb-1 block text-xs font-medium text-[var(--text-2)]">Alamat Lengkap</label>
                                        <input
                                            type="text"
                                            placeholder="Jl. Nama Jalan, Kecamatan, Kota..."
                                            value={quickStudentForm.data.address}
                                            onChange={(e) => quickStudentForm.setData('address', e.target.value)}
                                            className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs"
                                        />
                                    </div>

                                    <div className="sm:col-span-5">
                                        <label className="mb-1 block text-xs font-medium text-[var(--text-2)]">Masukkan ke Kelas (Opsional)</label>
                                        <Select
                                            value={quickStudentForm.data.class_code}
                                            onChange={(e) => quickStudentForm.setData('class_code', e.target.value)}
                                            className="h-9 text-xs"
                                            aria-label="Kelas Awal"
                                        >
                                            <option value="">Tidak pilih kelas dulu</option>
                                            {classes.map((c) => (
                                                <option key={c.id} value={c.code}>
                                                    {c.code} - {c.course.name}
                                                </option>
                                            ))}
                                        </Select>
                                    </div>

                                    <div className="sm:col-span-12">
                                        <button
                                            type="submit"
                                            disabled={quickStudentForm.processing}
                                            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
                                        >
                                            <Plus className="h-3.5 w-3.5" />
                                            Simpan Mahasiswa Baru
                                        </button>
                                    </div>
                                </form>
                            </SectionCard>
                            )}
                        </div>

                        {/* Sidebar Referensi (Ringkas 1 Kartu) */}
                        <div className="min-w-0 space-y-4 lg:sticky lg:top-20 lg:col-span-5 lg:self-start">
                            <SectionCard title="Referensi Kode Prodi &amp; Kelas" subtitle="Klik kode kelas untuk menjadikannya Kelas Target Default">
                                <div className="mb-3 flex flex-wrap gap-1.5">
                                    {programs.map((p) => (
                                        <span key={p.id} className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-[11px]">
                                            <span className="font-mono font-bold text-[var(--accent-fg)]">{p.code}</span>
                                            <span className="text-[var(--text-2)]">{p.degree} {p.name}</span>
                                        </span>
                                    ))}
                                </div>
                                <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1 text-xs">
                                    {classes.map((c) => (
                                        <button
                                            key={c.id}
                                            type="button"
                                            onClick={() => studentImportForm.setData('default_class_code', c.code)}
                                            className={cn(
                                                'flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left transition-colors',
                                                studentImportForm.data.default_class_code === c.code
                                                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                                                    : 'border-[var(--border)] bg-[var(--bg)] hover:border-[var(--accent)]',
                                            )}
                                        >
                                            <span className="font-mono font-semibold text-[var(--accent-fg)]">{c.code}</span>
                                            <span className="max-w-[200px] truncate text-[var(--text-2)]">{c.course.name}</span>
                                        </button>
                                    ))}
                                </div>
                            </SectionCard>
                        </div>
                    </div>
                )}

                {/* ================================================================= */}
                {/* TAB 2: IMPOR PESERTA KELAS (nim,kode_kelas)                       */}
                {/* ================================================================= */}
                {canImportStudents && activeTab === 'import_classes' && (
                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                        <div className="min-w-0 space-y-5 lg:col-span-7">
                            <SectionCard
                                title="Unggah Berkas atau Tempel CSV Peserta Kelas"
                                subtitle="Daftarkan mahasiswa aktif yang sudah memiliki akun ke kelas perkuliahan tertentu (nim,kode_kelas)."
                            >
                                <form onSubmit={handleEnrollmentSubmit} className="space-y-4">
                                    <div>
                                        <label className="mb-1 block text-xs font-medium text-[var(--text-2)]">
                                            Kelas Target Default (Opsional, dipakai jika CSV hanya berisi NIM atau saat klik NIM referensi)
                                        </label>
                                        <Select
                                            value={enrollmentForm.data.default_class_code}
                                            onChange={(e) => enrollmentForm.setData('default_class_code', e.target.value)}
                                            className="h-9 text-xs"
                                            aria-label="Kelas Target Default Enrollment"
                                        >
                                            <option value="">Sesuai kolom kode_kelas di CSV</option>
                                            {classes.map((c) => (
                                                <option key={c.id} value={c.code}>
                                                    {c.code} - {c.course.name} ({c.enrolled_count ?? 0} mhs)
                                                </option>
                                            ))}
                                        </Select>
                                    </div>

                                    <div>
                                        <label className="mb-1 block text-xs font-medium text-[var(--text-2)]">
                                            Isi Data CSV (kolom: nim,kode_kelas)
                                        </label>
                                        <textarea
                                            rows={6}
                                            value={enrollmentForm.data.csv_text}
                                            onChange={(e) => enrollmentForm.setData('csv_text', e.target.value)}
                                            className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 font-mono text-xs text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
                                        />
                                    </div>

                                    <div>
                                        <label className="mb-1 block text-xs font-medium text-[var(--text-2)]">
                                            Atau Unggah File .CSV Lokal (Opsional)
                                        </label>
                                        <input
                                            type="file"
                                            accept=".csv,text/csv"
                                            onChange={(e) => handleEnrollmentFileChange(e.target.files?.[0] ?? null)}
                                            className="block w-full rounded-lg border border-dashed border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--text-2)] file:mr-3 file:rounded-md file:border-0 file:bg-[var(--accent-soft)] file:px-3 file:py-1 file:text-xs file:font-semibold file:text-[var(--accent-fg)] hover:border-[var(--accent)]"
                                        />
                                    </div>

                                    {enrollmentPreview.rows.length > 0 && (
                                        <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3">
                                            <div className="mb-2 text-xs font-semibold text-[var(--text)]">
                                                Pratinjau Cepat ({enrollmentPreview.rows.length} baris terdeteksi)
                                            </div>
                                            <div className="max-h-44 overflow-y-auto">
                                                <table className="w-full text-left text-[11px]">
                                                    <thead>
                                                        <tr className="border-b border-[var(--border)] text-[var(--text-3)]">
                                                            <th className="py-1 pr-3">NIM</th>
                                                            <th className="py-1 pr-3">Nama Mahasiswa</th>
                                                            <th className="py-1">Kode Kelas</th>
                                                        </tr>
                                                    </thead>
                                                    <tbody className="divide-y divide-[var(--border)]">
                                                        {enrollmentPreview.rows.slice(0, 8).map((cols, idx) => {
                                                            const nim = cols[0] ?? '';
                                                            const cls = cols.length >= 3 ? cols[2] : (cols[1] || enrollmentForm.data.default_class_code);
                                                            const mhs = studentByNim.get(nim);
                                                            const clsValid = classCodesSet.has(cls);
                                                            return (
                                                                <tr key={idx}>
                                                                    <td className="py-1 pr-3 font-mono">{nim || '-'}</td>
                                                                    <td className={cn('py-1 pr-3', mhs ? 'text-[var(--text)]' : 'text-[var(--danger)]')}>
                                                                        {mhs ? mhs.name : 'NIM tidak terdaftar'}
                                                                    </td>
                                                                    <td className={cn('py-1 font-mono', clsValid ? 'text-[var(--accent-fg)]' : 'text-[var(--danger)]')}>
                                                                        {cls || '-'}
                                                                    </td>
                                                                </tr>
                                                            );
                                                        })}
                                                    </tbody>
                                                </table>
                                            </div>
                                        </div>
                                    )}

                                    <button
                                        type="submit"
                                        disabled={enrollmentForm.processing}
                                        className="inline-flex h-10 items-center gap-2 rounded-xl bg-[var(--accent)] px-5 text-xs font-semibold text-white shadow-2xs hover:bg-[var(--accent-hover)] disabled:opacity-60"
                                    >
                                        <UploadCloud className="h-4 w-4" />
                                        Jalankan Validasi &amp; Impor CSV
                                    </button>
                                </form>
                            </SectionCard>

                            {/* Pendaftaran Manual & Kelola Peserta Kelas (Drop Aman + Proteksi SIAKAD) */}
                            <SectionCard
                                title="Pendaftaran Manual &amp; Kelola Peserta Kelas"
                                subtitle="Tambahkan mahasiswa satu per satu atau batalkan kepesertaan kelas secara aman tanpa menghapus riwayat nilai dan presensi."
                            >
                                <div className="space-y-4">
                                    <form
                                        onSubmit={(e) => {
                                            e.preventDefault();
                                            manualEnrollForm.post('/admin/enrollments/manual', {
                                                preserveScroll: true,
                                                onSuccess: () => manualEnrollForm.setData('student_id', ''),
                                            });
                                        }}
                                        className="grid gap-2.5 sm:grid-cols-12"
                                    >
                                        <div className="sm:col-span-5">
                                            <label className="mb-1 block text-[11px] font-medium text-[var(--text-2)]">
                                                Pilih Kelas
                                            </label>
                                            <Select
                                                value={String(rosterClassId || manualEnrollForm.data.class_id)}
                                                onChange={(e) => {
                                                    const nextId = e.target.value;
                                                    manualEnrollForm.setData('class_id', nextId);
                                                    router.get(
                                                        '/admin/enrollment-import',
                                                        { tab: 'import_classes', roster_class_id: nextId },
                                                        { preserveState: true, preserveScroll: true },
                                                    );
                                                }}
                                                className="h-9 text-xs"
                                            >
                                                {classes.map((c) => (
                                                    <option key={c.id} value={c.id}>
                                                        {c.code} - {c.course.name} ({c.enrolled_count ?? 0})
                                                    </option>
                                                ))}
                                            </Select>
                                        </div>
                                        <div className="sm:col-span-5">
                                            <label className="mb-1 block text-[11px] font-medium text-[var(--text-2)]">
                                                Pilih Mahasiswa
                                            </label>
                                            <Select
                                                value={manualEnrollForm.data.student_id}
                                                onChange={(e) => manualEnrollForm.setData('student_id', e.target.value)}
                                                className="h-9 text-xs"
                                            >
                                                <option value="">-- Pilih Mahasiswa --</option>
                                                {refStudents.map((st) => (
                                                    <option key={st.id} value={st.id}>
                                                        {st.identifier} · {st.name}
                                                    </option>
                                                ))}
                                            </Select>
                                        </div>
                                        <div className="flex items-end sm:col-span-2">
                                            <button
                                                type="submit"
                                                disabled={manualEnrollForm.processing || !manualEnrollForm.data.student_id}
                                                className="inline-flex h-9 w-full items-center justify-center gap-1 rounded-lg bg-[var(--accent)] px-3 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
                                            >
                                                <Plus className="h-3.5 w-3.5" />
                                                Daftar
                                            </button>
                                        </div>
                                    </form>

                                    <div className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--bg)]">
                                        {classEnrollments.length === 0 ? (
                                            <div className="px-4 py-6 text-center text-xs text-[var(--text-3)]">
                                                Belum ada peserta terdaftar pada kelas ini.
                                            </div>
                                        ) : (
                                            classEnrollments.map((enr) => {
                                                const isSiakad = enr.source === 'siakad';
                                                return (
                                                    <div
                                                        key={enr.id}
                                                        className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                                                    >
                                                        <div className="min-w-0">
                                                            <div className="flex flex-wrap items-center gap-1.5">
                                                                <span className="font-mono font-semibold text-[var(--accent-fg)]">
                                                                    {enr.student_identifier}
                                                                </span>
                                                                <span className="font-medium text-[var(--text)]">
                                                                    {enr.student_name}
                                                                </span>
                                                            </div>
                                                            <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                                                <StatusBadge
                                                                    status={enr.status === 'aktif' ? 'aktif' : 'nonaktif'}
                                                                    labelOverride={enr.status === 'aktif' ? 'Aktif' : 'Dibatalkan'}
                                                                />
                                                                <span className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-2)]">
                                                                    {isSiakad
                                                                        ? 'SIAKAD (Hanya-Baca)'
                                                                        : enr.source === 'manual'
                                                                          ? 'Manual'
                                                                          : 'CSV'}
                                                                </span>
                                                            </div>
                                                        </div>
                                                        <div>
                                                            {isSiakad ? (
                                                                <span className="text-[11px] font-medium text-[var(--text-3)]">
                                                                    Terkunci SIAKAD
                                                                </span>
                                                            ) : (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setToggleEnrollTarget(enr)}
                                                                    className={cn(
                                                                        'h-7.5 rounded-lg border px-2.5 text-[11px] font-medium transition-colors',
                                                                        enr.status === 'aktif'
                                                                            ? 'border-[var(--border)] bg-[var(--surface)] text-[var(--danger)] hover:border-[var(--danger)]'
                                                                            : 'border-[var(--border)] bg-[var(--surface)] text-[var(--success)] hover:border-[var(--success)]',
                                                                    )}
                                                                >
                                                                    {enr.status === 'aktif' ? 'Batalkan (Drop)' : 'Aktifkan Kembali'}
                                                                </button>
                                                            )}
                                                        </div>
                                                    </div>
                                                );
                                            })
                                        )}
                                    </div>
                                </div>
                                <ConfirmDialog
                                    open={Boolean(toggleEnrollTarget)}
                                    danger={toggleEnrollTarget?.status === 'aktif'}
                                    title={
                                        toggleEnrollTarget?.status === 'aktif'
                                            ? 'Batalkan Kepesertaan Kelas?'
                                            : 'Aktifkan Kembali Kepesertaan?'
                                    }
                                    description={
                                        toggleEnrollTarget?.status === 'aktif'
                                            ? `${toggleEnrollTarget?.student_name ?? ''} (${toggleEnrollTarget?.student_identifier ?? ''}) akan dinonaktifkan dari kelas ini. Seluruh riwayat nilai dan presensi tetap tersimpan aman untuk audit akademik.`
                                            : `${toggleEnrollTarget?.student_name ?? ''} akan diaktifkan kembali pada kelas ini.`
                                    }
                                    confirmLabel={
                                        toggleEnrollTarget?.status === 'aktif' ? 'Ya, Batalkan' : 'Ya, Aktifkan'
                                    }
                                    onCancel={() => setToggleEnrollTarget(null)}
                                    onConfirm={() => {
                                        if (!toggleEnrollTarget) return;
                                        const id = toggleEnrollTarget.id;
                                        setToggleEnrollTarget(null);
                                        router.post(`/admin/enrollments/${id}/toggle-status`, {}, { preserveScroll: true });
                                    }}
                                />
                            </SectionCard>

                            {lastReport && (
                                <SectionCard
                                    title="Laporan Validasi Baris CSV"
                                    subtitle={`Total ${lastReport.total} baris · ${lastReport.imported} berhasil · ${lastReport.skipped} duplikat · ${lastReport.failed} gagal`}
                                >
                                    <div className="overflow-x-auto">
                                        <table className="w-full text-left text-xs">
                                            <thead>
                                                <tr className="border-b border-[var(--border)] text-[11px] text-[var(--text-3)]">
                                                    <th className="py-2 pr-3">Baris</th>
                                                    <th className="py-2 pr-3">NIM</th>
                                                    <th className="py-2 pr-3">Kelas</th>
                                                    <th className="py-2 pr-3">Status</th>
                                                    <th className="py-2">Keterangan</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-[var(--border)]">
                                                {lastReport.rows.map((r, i) => (
                                                    <tr key={i}>
                                                        <td className="py-2.5 pr-3 font-mono">#{r.line}</td>
                                                        <td className="py-2.5 pr-3 font-mono">{r.nim}</td>
                                                        <td className="py-2.5 pr-3 font-mono">{r.class_code}</td>
                                                        <td className="py-2.5 pr-3">
                                                            <StatusBadge status={r.status} />
                                                        </td>
                                                        <td className="py-2.5 text-[var(--text-2)]">{r.message}</td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </SectionCard>
                            )}
                        </div>

                        <div className="min-w-0 space-y-4 lg:sticky lg:top-20 lg:col-span-5 lg:self-start">
                            <SectionCard title="Referensi Kode Kelas Aktif" subtitle="Klik untuk memilih sebagai Kelas Target Default">
                                <div className="max-h-64 space-y-1.5 overflow-y-auto pr-1 text-xs">
                                    {classes.map((c) => (
                                        <button
                                            key={c.id}
                                            type="button"
                                            onClick={() => enrollmentForm.setData('default_class_code', c.code)}
                                            className={cn(
                                                'flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left transition-colors',
                                                enrollmentForm.data.default_class_code === c.code
                                                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                                                    : 'border-[var(--border)] bg-[var(--bg)] hover:border-[var(--accent)]',
                                            )}
                                        >
                                            <span className="font-mono font-semibold text-[var(--accent-fg)]">{c.code}</span>
                                            <span className="max-w-[200px] truncate text-[var(--text-2)]">{c.course.name}</span>
                                        </button>
                                    ))}
                                </div>
                            </SectionCard>

                            <SectionCard title="Referensi NIM Mahasiswa Aktif" subtitle="Klik mahasiswa untuk menambahkan baris ke CSV di kiri">
                                <div className="mb-2.5 relative">
                                    <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-[var(--text-3)]" />
                                    <input
                                        type="search"
                                        value={refSearch}
                                        onChange={(e) => {
                                            setRefSearch(e.target.value);
                                            setRefPage(1);
                                        }}
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter') e.preventDefault();
                                        }}
                                        placeholder="Cari NIM atau nama mahasiswa..."
                                        className="h-8 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] pr-3 pl-8 text-xs"
                                    />
                                </div>
                                <div className="space-y-1.5 text-xs">
                                    {pagedRefStudents.map((s) => (
                                        <button
                                            key={s.id}
                                            type="button"
                                            onClick={() => appendStudentToEnrollmentCsv(s.identifier)}
                                            className="flex w-full items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-left hover:border-[var(--accent)]"
                                        >
                                            <div className="min-w-0 flex-1 pr-2">
                                                <span className="font-mono font-semibold text-[var(--text)]">{s.identifier}</span>
                                                <span className="ml-2 truncate text-[11px] text-[var(--text-3)]">{s.prodi}</span>
                                            </div>
                                            <span className="max-w-[45%] truncate text-right text-[var(--text-2)]">+ {s.name}</span>
                                        </button>
                                    ))}
                                </div>
                                <Pagination
                                    page={refPage}
                                    totalPages={refTotalPages}
                                    totalItems={refTotalItems}
                                    pageSize={refPageSize}
                                    onPageChange={setRefPage}
                                    itemLabel="mahasiswa"
                                />
                            </SectionCard>
                        </div>
                    </div>
                )}

                {/* ================================================================= */}
                {/* TAB 3: EKSPOR & FILTER DIREKTORI MAHASISWA                        */}
                {/* ================================================================= */}
                {activeTab === 'export' && canExportStudents && (
                    <div className="space-y-5">
                        {/* Filter Builder */}
                        <SectionCard
                            title="Filter & Ekspor Data Mahasiswa"
                            action={
                                <div className="flex flex-wrap items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={resetFilters}
                                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text-2)] hover:border-[var(--accent)] hover:text-[var(--text)]"
                                    >
                                        <RotateCcw className="h-3.5 w-3.5" />
                                        Reset Filter
                                    </button>
                                    {previewTotalItems > 0 ? (
                                        <>
                                            <a
                                                href={buildExportUrl('csv')}
                                                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)]"
                                            >
                                                <Download className="h-3.5 w-3.5 text-[var(--text-2)]" />
                                                Unduh CSV ({previewTotalItems})
                                            </a>
                                            <a
                                                href={buildExportUrl('xlsx')}
                                                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
                                            >
                                                <FileSpreadsheet className="h-3.5 w-3.5" />
                                                Unduh Excel .XLSX ({previewTotalItems})
                                            </a>
                                        </>
                                    ) : (
                                        <span className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-1.5 text-[11px] font-medium text-[var(--text-3)]">
                                            Tidak ada data untuk diunduh
                                        </span>
                                    )}
                                </div>
                            }
                        >
                            <div className="space-y-4">
                                {/* Scope Selector: All / Prodi / Class */}
                                <div>
                                    <label className="mb-1.5 block text-xs font-semibold text-[var(--text-2)]">
                                        Cakupan Data Mahasiswa
                                    </label>
                                    <div className="flex flex-wrap gap-2">
                                        {[
                                            { id: 'all', label: 'Keseluruhan Mahasiswa', icon: Users },
                                            { id: 'prodi', label: 'Per Program Studi', icon: GraduationCap },
                                            { id: 'cohort', label: 'Per Angkatan', icon: Calendar },
                                            { id: 'class', label: 'Per Kelas Perkuliahan', icon: Filter },
                                        ].map(({ id, label, icon: Icon }) => (
                                            <button
                                                key={id}
                                                type="button"
                                                onClick={() => {
                                                    const nextScope = id as 'all' | 'prodi' | 'cohort' | 'class';
                                                    setScope(nextScope);
                                                    syncServerDirectory({ tab: 'export', scope: nextScope, page: 1 });
                                                }}
                                                className={cn(
                                                    'inline-flex h-9 items-center gap-2 rounded-lg border px-3.5 text-xs font-medium transition-colors',
                                                    scope === id
                                                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] font-semibold text-[var(--accent-fg)]'
                                                        : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text-2)] hover:border-[var(--accent)]',
                                                )}
                                            >
                                                <Icon className="h-3.5 w-3.5" />
                                                {label}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                {/* Dynamic Scope Sub-filter + Attribute Filters */}
                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                                    {scope === 'prodi' && (
                                        <div className="sm:col-span-2 lg:col-span-2">
                                            <label className="mb-1 block text-xs font-medium text-[var(--text-2)]">
                                                Pilih Program Studi
                                            </label>
                                            <Select
                                                value={selectedProdi}
                                                onChange={(e) => {
                                                    setSelectedProdi(e.target.value);
                                                    syncServerDirectory({ tab: 'export', scope: 'prodi', prodi: e.target.value, page: 1 });
                                                }}
                                                className="h-9 text-xs"
                                                aria-label="Pilih Program Studi"
                                            >
                                                {prodiOptions.map((p) => (
                                                    <option key={p} value={p}>
                                                        {p}
                                                    </option>
                                                ))}
                                            </Select>
                                        </div>
                                    )}

                                    {scope === 'cohort' && (
                                        <div className="sm:col-span-2 lg:col-span-2">
                                            <label className="mb-1 block text-xs font-medium text-[var(--text-2)]">
                                                Pilih Angkatan
                                            </label>
                                            <Select
                                                value={selectedCohort}
                                                onChange={(e) => {
                                                    setSelectedCohort(e.target.value);
                                                    syncServerDirectory({ tab: 'export', scope: 'cohort', cohort_year: e.target.value, page: 1 });
                                                }}
                                                className="h-9 text-xs"
                                                aria-label="Pilih Angkatan"
                                            >
                                                {cohorts.length === 0 ? (
                                                    <option value="">Belum ada data angkatan</option>
                                                ) : (
                                                    cohorts.map((yr) => (
                                                        <option key={yr} value={String(yr)}>
                                                            Angkatan {yr} ({cohortCounts.get(yr) ?? 0} mhs)
                                                        </option>
                                                    ))
                                                )}
                                            </Select>
                                        </div>
                                    )}

                                    {scope === 'class' && (
                                        <div className="sm:col-span-2 lg:col-span-2">
                                            <label className="mb-1 block text-xs font-medium text-[var(--text-2)]">
                                                Pilih Kelas Perkuliahan
                                            </label>
                                            <Select
                                                value={selectedClassId}
                                                onChange={(e) => {
                                                    setSelectedClassId(e.target.value);
                                                    syncServerDirectory({ tab: 'export', scope: 'class', class_id: e.target.value, page: 1 });
                                                }}
                                                className="h-9 text-xs"
                                                aria-label="Pilih Kelas Perkuliahan"
                                            >
                                                {classes.map((c) => (
                                                    <option key={c.id} value={String(c.id)}>
                                                        {c.code} - {c.course.name} ({c.enrolled_count ?? 0} mhs)
                                                    </option>
                                                ))}
                                            </Select>
                                        </div>
                                    )}

                                    <div>
                                        <label className="mb-1 block text-xs font-medium text-[var(--text-2)]">
                                            Jenis Kelamin
                                        </label>
                                        <Select
                                            value={genderFilter}
                                            onChange={(e) => {
                                                const v = e.target.value as 'all' | 'L' | 'P';
                                                setGenderFilter(v);
                                                syncServerDirectory({ tab: 'export', gender: v, page: 1 });
                                            }}
                                            className="h-9 text-xs"
                                            aria-label="Filter Jenis Kelamin"
                                        >
                                            <option value="all">Semua Jenis Kelamin</option>
                                            <option value="L">Laki-laki (L)</option>
                                            <option value="P">Perempuan (P)</option>
                                        </Select>
                                    </div>

                                    <div>
                                        <label className="mb-1 block text-xs font-medium text-[var(--text-2)]">
                                            Kota / Kabupaten
                                        </label>
                                        <Select
                                            value={cityFilter}
                                            onChange={(e) => {
                                                setCityFilter(e.target.value);
                                                setDistrictFilter('all');
                                                setVillageFilter('all');
                                                syncServerDirectory({
                                                    tab: 'export',
                                                    city: e.target.value,
                                                    district: 'all',
                                                    village: 'all',
                                                    page: 1,
                                                });
                                            }}
                                            className="h-9 text-xs"
                                            aria-label="Filter Kota"
                                        >
                                            <option value="all">Semua Kota/Kab ({cities.length})</option>
                                            {cities.map((c) => (
                                                <option key={c} value={c}>
                                                    {c}
                                                </option>
                                            ))}
                                        </Select>
                                    </div>

                                    <div>
                                        <label className="mb-1 block text-xs font-medium text-[var(--text-2)]">
                                            Kecamatan
                                        </label>
                                        <Select
                                            value={districtFilter}
                                            onChange={(e) => {
                                                setDistrictFilter(e.target.value);
                                                setVillageFilter('all');
                                                syncServerDirectory({
                                                    tab: 'export',
                                                    district: e.target.value,
                                                    village: 'all',
                                                    page: 1,
                                                });
                                            }}
                                            className="h-9 text-xs"
                                            aria-label="Filter Kecamatan"
                                        >
                                            <option value="all">Semua Kecamatan ({districtOptions.length})</option>
                                            {districtOptions.map((d) => (
                                                <option key={d} value={d}>
                                                    {d}
                                                </option>
                                            ))}
                                        </Select>
                                    </div>

                                    <div>
                                        <label className="mb-1 block text-xs font-medium text-[var(--text-2)]">
                                            Desa / Kelurahan
                                        </label>
                                        <Select
                                            value={villageFilter}
                                            onChange={(e) => {
                                                setVillageFilter(e.target.value);
                                                syncServerDirectory({ tab: 'export', village: e.target.value, page: 1 });
                                            }}
                                            className="h-9 text-xs"
                                            aria-label="Filter Desa atau Kelurahan"
                                        >
                                            <option value="all">Semua Desa/Kel ({villageOptions.length})</option>
                                            {villageOptions.map((v) => (
                                                <option key={v} value={v}>
                                                    {v}
                                                </option>
                                            ))}
                                        </Select>
                                    </div>

                                    <div>
                                        <label className="mb-1 block text-xs font-medium text-[var(--text-2)]">
                                            Cari Alamat / Jalan
                                        </label>
                                        <div className="relative">
                                            <MapPin className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-[var(--text-3)]" />
                                            <input
                                                type="text"
                                                value={addressKeyword}
                                                onChange={(e) => setAddressKeyword(e.target.value)}
                                                placeholder="Nama jalan, RT/RW..."
                                                className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] pr-3 pl-8 text-xs"
                                            />
                                        </div>
                                    </div>

                                    {scope !== 'cohort' && (
                                        <div>
                                            <label className="mb-1 block text-xs font-medium text-[var(--text-2)]">
                                                Angkatan
                                            </label>
                                            <Select
                                                value={cohortFilter}
                                                onChange={(e) => {
                                                    setCohortFilter(e.target.value);
                                                    syncServerDirectory({ tab: 'export', cohort_year: e.target.value, page: 1 });
                                                }}
                                                className="h-9 text-xs"
                                                aria-label="Filter Angkatan"
                                            >
                                                <option value="all">Semua Angkatan</option>
                                                {cohorts.map((yr) => (
                                                    <option key={yr} value={String(yr)}>
                                                        Angkatan {yr}
                                                    </option>
                                                ))}
                                            </Select>
                                        </div>
                                    )}

                                    <div>
                                        <label className="mb-1 block text-xs font-medium text-[var(--text-2)]">
                                            Semester
                                        </label>
                                        <Select
                                            value={semesterFilter}
                                            onChange={(e) => {
                                                setSemesterFilter(e.target.value);
                                                syncServerDirectory({ tab: 'export', semester: e.target.value, page: 1 });
                                            }}
                                            className="h-9 text-xs"
                                            aria-label="Filter Semester"
                                        >
                                            <option value="all">Semua Semester</option>
                                            {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                                                <option key={s} value={String(s)}>
                                                    Semester {s}
                                                </option>
                                            ))}
                                        </Select>
                                    </div>

                                    <div>
                                        <label className="mb-1 block text-xs font-medium text-[var(--text-2)]">
                                            Status Akun
                                        </label>
                                        <Select
                                            value={statusFilter}
                                            onChange={(e) => {
                                                const v = e.target.value as 'all' | 'active' | 'inactive';
                                                setStatusFilter(v);
                                                syncServerDirectory({ tab: 'export', status: v, page: 1 });
                                            }}
                                            className="h-9 text-xs"
                                            aria-label="Filter Status Akun"
                                        >
                                            <option value="all">Semua Status</option>
                                            <option value="active">Aktif Saja</option>
                                            <option value="inactive">Nonaktif Saja</option>
                                        </Select>
                                    </div>

                                    <div className={scope === 'all' || scope === 'cohort' ? 'sm:col-span-2' : ''}>
                                        <label className="mb-1 block text-xs font-medium text-[var(--text-2)]">
                                            Cari NIM, Nama, Email, atau No. HP
                                        </label>
                                        <div className="relative">
                                            <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-[var(--text-3)]" />
                                            <input
                                                type="search"
                                                value={searchQuery}
                                                onChange={(e) => setSearchQuery(e.target.value)}
                                                onKeyDown={(e) => {
                                                    if (e.key === 'Enter') e.preventDefault();
                                                }}
                                                placeholder="Ketik kata kunci pencarian..."
                                                className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] pr-3 pl-8 text-xs"
                                            />
                                        </div>
                                    </div>
                                </div>

                                {/* Selectable Export Columns */}
                                <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3">
                                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                                        <span className="text-xs font-semibold text-[var(--text-2)]">
                                            Kolom dalam File Ekspor ({selectedColumns.length}/{Object.keys(exportColumns).length} dipilih)
                                        </span>
                                        <div className="flex items-center gap-2 text-[11px]">
                                            <button
                                                type="button"
                                                onClick={() => setSelectedColumns(Object.keys(exportColumns))}
                                                className="font-semibold text-[var(--accent-fg)] hover:underline"
                                            >
                                                Pilih Semua
                                            </button>
                                            <span className="text-[var(--text-3)]">·</span>
                                            <button
                                                type="button"
                                                onClick={() => setSelectedColumns(['nim', 'name', 'gender', 'prodi', 'cohort_year', 'city', 'district', 'village', 'address', 'phone'])}
                                                className="font-medium text-[var(--text-2)] hover:text-[var(--text)]"
                                            >
                                                Mode Ringkas Biodata
                                            </button>
                                        </div>
                                    </div>
                                    <div className="flex flex-wrap gap-1.5">
                                        {Object.entries(exportColumns).map(([key, label]) => {
                                            const active = selectedColumns.includes(key);
                                            return (
                                                <button
                                                    key={key}
                                                    type="button"
                                                    onClick={() => toggleColumn(key)}
                                                    className={cn(
                                                        'inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors',
                                                        active
                                                            ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-fg)]'
                                                            : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-3)] hover:text-[var(--text)]',
                                                    )}
                                                >
                                                    {active && <CheckCircle2 className="h-3 w-3" />}
                                                    {label}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            </div>
                        </SectionCard>

                        {/* Live Filtered Directory Preview */}
                        <SectionCard
                            title={`Pratinjau Data Mahasiswa Terfilter (${previewTotalItems})`}
                            subtitle={`Total ${previewTotalItems} dari ${totalDirectoryStudents} mahasiswa · ${exportStats.male} Laki-laki · ${exportStats.female} Perempuan · ${exportStats.uniqueCities} kota/kab.`}
                        >
                            {pagedStudents.length === 0 ? (
                                <div className="py-10 text-center text-xs text-[var(--text-3)]">
                                    Tidak ada mahasiswa yang cocok dengan kombinasi filter saat ini. Coba ubah atau reset filter.
                                </div>
                            ) : (
                                <>
                                    {/* Mobile Cards */}
                                    <div className="space-y-2.5 md:hidden">
                                        {pagedStudents.map((s) => (
                                            <div key={s.id} className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 text-xs">
                                                <div className="flex items-start justify-between gap-2">
                                                    <div>
                                                        <div className="font-mono font-bold text-[var(--accent-fg)]">{s.identifier}</div>
                                                        <div className="font-semibold text-[var(--text)]">{s.name}</div>
                                                    </div>
                                                    <div className="flex items-center gap-2">
                                                        <span className="text-[11px] font-medium text-[var(--text-2)]">
                                                            {s.gender === 'P' ? 'Perempuan' : s.gender === 'L' ? 'Laki-laki' : '-'}
                                                        </span>
                                                        <StatusBadge status={s.is_active ? 'aktif' : 'nonaktif'} />
                                                    </div>
                                                </div>
                                                <div className="mt-2 space-y-1 text-[11px] text-[var(--text-2)]">
                                                    <div>{s.prodi ?? '-'} · Angk. {s.cohort_year ?? '-'} · Sem. {s.semester ?? '-'}</div>
                                                    <div className="text-[var(--text-3)]">
                                                        {[s.village, s.district, s.city].filter(Boolean).join(', ') || 'Wilayah belum diisi'}
                                                        {s.address ? ` - ${s.address}` : ''}
                                                    </div>
                                                    {s.class_codes.length > 0 && (
                                                        <div className="flex flex-wrap gap-1 pt-1">
                                                            {s.class_codes.map((c) => (
                                                                <span key={c} className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-2)]">
                                                                    {c}
                                                                </span>
                                                            ))}
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        ))}
                                    </div>

                                    {/* Desktop Table */}
                                    <div className="hidden overflow-x-auto md:block">
                                        <table className="w-full text-left text-xs">
                                            <thead>
                                                <tr className="border-b border-[var(--border)] text-[11px] text-[var(--text-3)]">
                                                    <th className="py-2 pr-3">NIM</th>
                                                    <th className="py-2 pr-3">Nama &amp; Kontak</th>
                                                    <th className="py-2 pr-3">JK</th>
                                                    <th className="py-2 pr-3">Prodi / Angkatan</th>
                                                    <th className="py-2 pr-3">Wilayah (Desa, Kec, Kab/Kota) &amp; Alamat</th>
                                                    <th className="py-2 pr-3">Kelas Aktif</th>
                                                    <th className="py-2">Status</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-[var(--border)]">
                                                {pagedStudents.map((s) => (
                                                    <tr key={s.id} className="hover:bg-[var(--surface-2)]/40">
                                                        <td className="py-2.5 pr-3 font-mono font-semibold text-[var(--accent-fg)]">
                                                            {s.identifier}
                                                        </td>
                                                        <td className="py-2.5 pr-3">
                                                            <div className="font-semibold text-[var(--text)]">{s.name}</div>
                                                            <div className="text-[11px] text-[var(--text-3)]">
                                                                {s.email} {s.phone ? `· ${s.phone}` : ''}
                                                            </div>
                                                        </td>
                                                        <td className="py-2.5 pr-3 font-medium text-[var(--text-2)]">
                                                            {s.gender ?? '-'}
                                                        </td>
                                                        <td className="py-2.5 pr-3">
                                                            <div className="max-w-[200px] truncate text-[var(--text)]">{s.prodi ?? '-'}</div>
                                                            <div className="text-[11px] text-[var(--text-3)]">
                                                                Angk. {s.cohort_year ?? '-'} · Sem. {s.semester ?? '-'}
                                                            </div>
                                                        </td>
                                                        <td className="py-2.5 pr-3">
                                                            <div className="font-medium text-[var(--text)]">
                                                                {[s.village, s.district, s.city].filter(Boolean).join(', ') || '-'}
                                                            </div>
                                                            <div className="max-w-[260px] truncate text-[11px] text-[var(--text-3)]" title={s.address ?? ''}>
                                                                {s.address ?? '-'}
                                                            </div>
                                                        </td>
                                                        <td className="py-2.5 pr-3">
                                                            {s.class_codes.length > 0 ? (
                                                                <div className="flex max-w-[200px] flex-wrap gap-1">
                                                                    {s.class_codes.slice(0, 3).map((code) => (
                                                                        <span
                                                                            key={code}
                                                                            className="rounded border border-[var(--border)] bg-[var(--bg)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-2)]"
                                                                        >
                                                                            {code}
                                                                        </span>
                                                                    ))}
                                                                    {s.class_codes.length > 3 && (
                                                                        <span className="text-[10px] text-[var(--text-3)]">
                                                                            +{s.class_codes.length - 3}
                                                                        </span>
                                                                    )}
                                                                </div>
                                                            ) : (
                                                                <span className="text-[11px] text-[var(--text-3)]">-</span>
                                                            )}
                                                        </td>
                                                        <td className="py-2.5">
                                                            <StatusBadge status={s.is_active ? 'aktif' : 'nonaktif'} />
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>

                                    <Pagination
                                        page={previewPage}
                                        totalPages={totalPages}
                                        totalItems={previewTotalItems}
                                        pageSize={previewPageSize}
                                        onPageChange={(next) => syncServerDirectory({ tab: 'export', page: next })}
                                        onPageSizeChange={(next) => syncServerDirectory({ tab: 'export', per_page: next, page: 1 })}
                                        pageSizeOptions={[12, 25, 50]}
                                        itemLabel="mahasiswa"
                                    />
                                </>
                            )}
                        </SectionCard>
                    </div>
                )}
            </div>
        </AppShell>
    );
}
