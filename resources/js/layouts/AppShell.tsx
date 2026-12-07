import React, { useEffect, useRef, useState } from 'react';
import { Link, router, usePage } from '@inertiajs/react';
import {
    Award,
    Bell,
    BookOpen,
    Calendar,
    CalendarCheck,
    CheckCircle2,
    ChevronDown,
    Command,
    FileSpreadsheet,
    GraduationCap,
    KeyRound,
    LayoutDashboard,
    Lock,
    LogOut,
    Menu,
    MessageSquare,
    Moon,
    PanelLeftClose,
    PanelLeftOpen,
    Search,
    ShieldCheck,
    Star,
    Sun,
    UploadCloud,
    User,
    Users,
    X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { SharedProps, UserRole } from '@/types/lms';
import { InAppToastViewport } from '@/components/InAppToast';
import { ConfirmDialog, UserAvatar, cn, formatDateTimeId, getXsrfToken } from '@/components/ui';

interface NavItem {
    href: string;
    label: string;
    shortLabel: string;
    icon: LucideIcon;
    matchPrefix: string;
    badge?: string | number;
    badgeTone?: 'accent' | 'warning' | 'danger' | 'info';
}

interface NavSection {
    id: string;
    title: string;
    items: NavItem[];
}

function getNavSections(
    permissions: string[],
    role: UserRole,
    stats: Record<string, string | number | null | undefined> = {},
): NavSection[] {
    const can = (perm: string) => role === 'admin_sistem' || permissions.includes(perm);
    const num = (key: string) => Number(stats[key] ?? 0) || 0;

    const utama: NavItem[] = [
        {
            href: '/dashboard',
            label: 'Beranda',
            shortLabel: 'Beranda',
            icon: LayoutDashboard,
            matchPrefix: '/dashboard',
        },
    ];

    const sections: NavSection[] = [{ id: 'utama', title: 'Utama', items: utama }];

    if (role !== 'admin_sistem' && role !== 'admin_akademik') {
        const learningItems: NavItem[] = [];

        if (can('advising.view')) {
            const adviseesCount = num('advisees_count');
            learningItems.push({
                href: '/advising',
                label: role === 'kaprodi' ? 'Perwalian Prodi' : 'Mahasiswa Bimbingan',
                shortLabel: 'Perwalian',
                icon: Users,
                matchPrefix: '/advising',
                badge: adviseesCount > 0 ? adviseesCount : undefined,
                badgeTone: 'info',
            });
        }

        if (can('classes.view')) {
            const pendingRps = num('pending_rps');
            learningItems.push({
                href: '/classes',
                label:
                    role === 'mahasiswa'
                        ? 'Mata Kuliah Saya'
                        : role === 'kaprodi'
                          ? 'Validasi RPS & Kelas'
                          : 'Ruang Kuliah & RPS',
                shortLabel: 'Kelas',
                icon: BookOpen,
                matchPrefix: '/classes',
                badge: role === 'kaprodi' && pendingRps > 0 ? `${pendingRps} RPS` : undefined,
                badgeTone: 'warning',
            });
            learningItems.push({
                href: '/calendar',
                label: 'Kalender & Jadwal',
                shortLabel: 'Kalender',
                icon: Calendar,
                matchPrefix: '/calendar',
            });
        }

        if (can('attendance.view') && (role !== 'kaprodi' || can('attendance.manage'))) {
            learningItems.push({
                href: '/attendance',
                label: role === 'mahasiswa' ? 'Presensi Kelas' : 'Presensi Perkuliahan',
                shortLabel: 'Presensi',
                icon: CalendarCheck,
                matchPrefix: '/attendance',
            });
        }

        if (can('grades.view')) {
            learningItems.push({
                href: '/grades',
                label:
                    role === 'mahasiswa'
                        ? 'Buku Nilai & IPS'
                        : role === 'kaprodi'
                          ? 'Rekap Nilai Prodi'
                          : 'Buku Nilai Kelas',
                shortLabel: 'Nilai',
                icon: Award,
                matchPrefix: '/grades',
            });
        }

        if (can('classes.view')) {
            learningItems.push({
                href: '/evaluations',
                label: role === 'mahasiswa' ? 'Evaluasi Dosen (EDOM)' : 'Analitik EDOM',
                shortLabel: 'EDOM',
                icon: Star,
                matchPrefix: '/evaluations',
            });
        }

        if (learningItems.length > 0) {
            sections.push({
                id: 'perkuliahan',
                title:
                    role === 'kaprodi'
                        ? 'Kendali Prodi'
                        : role === 'mahasiswa'
                          ? 'Perkuliahan'
                          : 'Pengajaran & Perwalian',
                items: learningItems,
            });
        }
    }

    const academicItems: NavItem[] = [];
    if (can('academic.view')) {
        const pendingPw = num('pending_password_requests');
        academicItems.push({
            href: '/admin/academic',
            label: 'Periode, Prodi & Kelas',
            shortLabel: 'Akademik',
            icon: FileSpreadsheet,
            matchPrefix: '/admin/academic',
            badge: pendingPw > 0 ? `${pendingPw} Sandi` : undefined,
            badgeTone: 'warning',
        });
    }
    if (can('enrollment.import') || can('students.export')) {
        academicItems.push({
            href: '/admin/enrollment-import',
            label: 'Impor & Ekspor Mahasiswa',
            shortLabel: 'Mhs & CSV',
            icon: UploadCloud,
            matchPrefix: '/admin/enrollment-import',
        });
    }
    if (role === 'admin_akademik' && can('classes.view')) {
        academicItems.push({
            href: '/calendar',
            label: 'Kalender Akademik',
            shortLabel: 'Kalender',
            icon: Calendar,
            matchPrefix: '/calendar',
        });
    }
    if (academicItems.length > 0) {
        sections.push({
            id: 'akademik',
            title: 'Master Akademik',
            items: academicItems,
        });
    }

    if (role === 'admin_akademik') {
        const monitoringItems: NavItem[] = [];
        if (can('classes.view')) {
            monitoringItems.push({
                href: '/classes',
                label: 'Daftar Ruang Kuliah',
                shortLabel: 'Kelas',
                icon: BookOpen,
                matchPrefix: '/classes',
            });
        }
        if (can('grades.view')) {
            monitoringItems.push({
                href: '/grades',
                label: 'Rekap Nilai Kampus',
                shortLabel: 'Nilai',
                icon: Award,
                matchPrefix: '/grades',
            });
        }
        if (can('advising.view')) {
            monitoringItems.push({
                href: '/advising',
                label: 'Monitoring Perwalian',
                shortLabel: 'Perwalian',
                icon: Users,
                matchPrefix: '/advising',
            });
        }
        if (can('classes.view') || can('academic.view')) {
            monitoringItems.push({
                href: '/evaluations',
                label: 'Rekap Evaluasi EDOM',
                shortLabel: 'EDOM',
                icon: Star,
                matchPrefix: '/evaluations',
            });
        }
        if (can('audit.view')) {
            monitoringItems.push({
                href: '/admin/audit-logs',
                label: 'Log Aktivitas Akademik',
                shortLabel: 'Audit Log',
                icon: ShieldCheck,
                matchPrefix: '/admin/audit-logs',
            });
        }
        if (monitoringItems.length > 0) {
            sections.push({
                id: 'monitoring',
                title: 'Monitoring Kampus',
                items: monitoringItems,
            });
        }
    }

    const systemItems: NavItem[] = [];
    if (can('rbac.view')) {
        systemItems.push({
            href: '/admin/rbac',
            label: 'Hak Akses & Peran',
            shortLabel: 'RBAC',
            icon: KeyRound,
            matchPrefix: '/admin/rbac',
        });
    }
    if (can('rbac.manage')) {
        const lockedCount = num('locked_accounts');
        systemItems.push({
            href: '/admin/users',
            label: 'Akun & Pengguna SSO',
            shortLabel: 'Pengguna',
            icon: Users,
            matchPrefix: '/admin/users',
            badge: lockedCount > 0 ? `${lockedCount} Terkunci` : undefined,
            badgeTone: 'danger',
        });
    }
    if (can('privacy.view')) {
        systemItems.push({
            href: '/admin/privacy',
            label: 'Privasi Data',
            shortLabel: 'Privasi',
            icon: Lock,
            matchPrefix: '/admin/privacy',
        });
    }
    if (can('audit.view') && role !== 'admin_akademik') {
        systemItems.push({
            href: '/admin/audit-logs',
            label: 'Catatan Aktivitas',
            shortLabel: 'Audit Log',
            icon: ShieldCheck,
            matchPrefix: '/admin/audit-logs',
        });
    }
    if (systemItems.length > 0) {
        sections.push({
            id: 'sistem',
            title: 'Keamanan & Tata Kelola',
            items: systemItems,
        });
    }

    if (role === 'admin_sistem') {
        sections.push({
            id: 'tinjauan_akademik',
            title: 'Tinjauan Akademik',
            items: [
                {
                    href: '/classes',
                    label: 'Daftar Ruang Kuliah',
                    shortLabel: 'Kelas',
                    icon: BookOpen,
                    matchPrefix: '/classes',
                },
                {
                    href: '/grades',
                    label: 'Rekap Nilai Kampus',
                    shortLabel: 'Nilai',
                    icon: Award,
                    matchPrefix: '/grades',
                },
                {
                    href: '/evaluations',
                    label: 'Analitik EDOM',
                    shortLabel: 'EDOM',
                    icon: Star,
                    matchPrefix: '/evaluations',
                },
            ],
        });
    }

    return sections;
}

export default function AppShell({ children }: { children: React.ReactNode }) {
    const { props, url } = usePage<SharedProps>();
    const user = props.auth.user;
    const quickClasses = props.quickClasses ?? [];
    const quickDeadlines = props.quickDeadlines ?? [];
    const sidebarStats = props.sidebarStats ?? {};
    const notifications = props.notifications;
    const flash = props.flash;

    const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
    const [notifOpen, setNotifOpen] = useState(false);
    const [notifFilter, setNotifFilter] = useState<'all' | 'unread'>('all');
    const [profileOpen, setProfileOpen] = useState(false);
    const [paletteOpen, setPaletteOpen] = useState(false);
    const [paletteQuery, setPaletteQuery] = useState('');
    const [paletteIdx, setPaletteIdx] = useState(0);
    const [isMac, setIsMac] = useState(false);
    const [dark, setDark] = useState<boolean>(() =>
        typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : false,
    );
    const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() =>
        typeof window !== 'undefined' ? window.localStorage.getItem('poltekmi-sidebar-collapsed') === '1' : false,
    );
    const [sidebarAnimating, setSidebarAnimating] = useState(false);
    const [idleWarningOpen, setIdleWarningOpen] = useState(false);

    const notifWrapRef = useRef<HTMLDivElement | null>(null);
    const profileWrapRef = useRef<HTMLDivElement | null>(null);
    const lastActivityRef = useRef<number>(Date.now());
    const idleWarningOpenRef = useRef<boolean>(false);

    useEffect(() => {
        setDark(document.documentElement.classList.contains('dark'));
        setIsMac(typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent));
    }, []);

    useEffect(() => {
        if (!user) return;

        const IDLE_WARNING_MS = 28 * 60 * 1000;
        const IDLE_TIMEOUT_MS = 30 * 60 * 1000;
        const events: Array<keyof WindowEventMap> = ['mousemove', 'keydown', 'click', 'scroll', 'touchstart'];

        const markActive = () => {
            if (!idleWarningOpenRef.current) {
                lastActivityRef.current = Date.now();
            }
        };

        events.forEach((evt) => window.addEventListener(evt, markActive, { passive: true }));

        const timer = window.setInterval(() => {
            const isQuizActive = Boolean(document.querySelector('[data-quiz-running="true"]'));
            if (isQuizActive) {
                lastActivityRef.current = Date.now();
                if (idleWarningOpenRef.current) {
                    idleWarningOpenRef.current = false;
                    setIdleWarningOpen(false);
                }
                return;
            }

            const elapsed = Date.now() - lastActivityRef.current;
            if (elapsed >= IDLE_TIMEOUT_MS) {
                window.clearInterval(timer);
                idleWarningOpenRef.current = false;
                setIdleWarningOpen(false);
                router.post('/sso/logout');
            } else if (elapsed >= IDLE_WARNING_MS && !idleWarningOpenRef.current) {
                idleWarningOpenRef.current = true;
                setIdleWarningOpen(true);
            }
        }, 15_000);

        return () => {
            events.forEach((evt) => window.removeEventListener(evt, markActive));
            window.clearInterval(timer);
        };
    }, [user?.id]);

    useEffect(() => {
        const handleKey = (e: KeyboardEvent) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
                e.preventDefault();
                setPaletteOpen((prev) => !prev);
                setPaletteQuery('');
            }
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
                e.preventDefault();
                setSidebarAnimating(true);
                setSidebarCollapsed((prev) => {
                    const next = !prev;
                    localStorage.setItem('poltekmi-sidebar-collapsed', next ? '1' : '0');
                    return next;
                });
            }
            if (e.key === 'Escape') {
                setMobileDrawerOpen(false);
                setNotifOpen(false);
                setProfileOpen(false);
                setPaletteOpen(false);
            }
        };
        const handleOutside = (e: MouseEvent) => {
            const target = e.target as Node;
            if (notifWrapRef.current && !notifWrapRef.current.contains(target)) {
                setNotifOpen(false);
            }
            if (profileWrapRef.current && !profileWrapRef.current.contains(target)) {
                setProfileOpen(false);
            }
        };
        window.addEventListener('keydown', handleKey);
        document.addEventListener('mousedown', handleOutside);
        return () => {
            window.removeEventListener('keydown', handleKey);
            document.removeEventListener('mousedown', handleOutside);
        };
    }, []);

    const toggleTheme = () => {
        const next = !dark;
        setDark(next);
        document.documentElement.classList.toggle('dark', next);
        localStorage.setItem('poltekmi-theme', next ? 'dark' : 'light');
    };

    const toggleSidebar = () => {
        setSidebarAnimating(true);
        const next = !sidebarCollapsed;
        setSidebarCollapsed(next);
        localStorage.setItem('poltekmi-sidebar-collapsed', next ? '1' : '0');
    };

    if (!user) {
        return <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">{children}</div>;
    }

    const navSections = getNavSections(user.permissions ?? [], user.role, sidebarStats);
    const navItems = navSections.flatMap((sec) => sec.items);
    const hasMoreNav = navItems.length > 4;
    const bottomNavItems = hasMoreNav ? navItems.slice(0, 3) : navItems.slice(0, 4);
    const overflowNavHasBadge = hasMoreNav && navItems.slice(3).some((item) => item.badge !== undefined);
    const bottomGridCols =
        bottomNavItems.length + (hasMoreNav ? 1 : 0) === 1
            ? 'grid-cols-1'
            : bottomNavItems.length + (hasMoreNav ? 1 : 0) === 2
                ? 'grid-cols-2'
                : bottomNavItems.length + (hasMoreNav ? 1 : 0) === 3
                    ? 'grid-cols-3'
                    : 'grid-cols-4';

    const handleLogout = () => {
        router.post('/sso/logout');
    };

    const handleExtendSession = async () => {
        try {
            await fetch('/sso/keep-alive', {
                method: 'POST',
                credentials: 'same-origin',
                headers: {
                    'X-XSRF-TOKEN': getXsrfToken(),
                    'X-Requested-With': 'XMLHttpRequest',
                    Accept: 'application/json',
                },
            });
        } finally {
            lastActivityRef.current = Date.now();
            idleWarningOpenRef.current = false;
            setIdleWarningOpen(false);
        }
    };

    const handleDismissIdleWarning = () => {
        lastActivityRef.current = Date.now();
        idleWarningOpenRef.current = false;
        setIdleWarningOpen(false);
    };

    const handleMarkAllRead = () => {
        router.post('/notifications/read-all', {}, { preserveScroll: true });
    };

    const q = paletteQuery.toLowerCase().trim();
    const filteredNav = navItems.filter((n) => n.label.toLowerCase().includes(q));
    const filteredClasses = quickClasses.filter(
        (c) => c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q),
    );
    const filteredDeadlines = quickDeadlines.filter(
        (d) =>
            d.title.toLowerCase().includes(q) ||
            d.class_code.toLowerCase().includes(q) ||
            d.kind.toLowerCase().includes(q),
    );

    type PaletteEntry = {
        key: string;
        group: 'Ruang Kuliah Cepat' | 'Tugas & Kuis Aktif' | 'Menu Navigasi' | 'Aksi Cepat';
        label: string;
        meta?: string;
        icon?: LucideIcon;
        onSelect: () => void;
    };

    const paletteEntries: PaletteEntry[] = [
        ...filteredClasses.map((cls) => ({
            key: `cls-${cls.id}`,
            group: 'Ruang Kuliah Cepat' as const,
            label: cls.name,
            meta: cls.code,
            onSelect: () => {
                setPaletteOpen(false);
                router.visit(`/classes/${cls.id}`);
            },
        })),
        ...filteredDeadlines.map((d) => ({
            key: `dl-${d.kind}-${d.id}`,
            group: 'Tugas & Kuis Aktif' as const,
            label: d.title,
            meta: `${d.kind.toUpperCase()} · ${d.class_code}`,
            onSelect: () => {
                setPaletteOpen(false);
                router.visit(d.url);
            },
        })),
        ...filteredNav.map((item) => ({
            key: `nav-${item.href}`,
            group: 'Menu Navigasi' as const,
            label: item.label,
            icon: item.icon,
            onSelect: () => {
                setPaletteOpen(false);
                router.visit(item.href);
            },
        })),
        ...[
            {
                key: 'act-profile',
                group: 'Aksi Cepat' as const,
                label: 'Profil Saya & Keamanan Akun (2FA / Sandi)',
                icon: User,
                onSelect: () => {
                    setPaletteOpen(false);
                    router.visit('/profile');
                },
            },
            {
                key: 'act-theme',
                group: 'Aksi Cepat' as const,
                label: dark ? 'Beralih ke Mode Terang' : 'Beralih ke Mode Gelap',
                icon: dark ? Sun : Moon,
                onSelect: () => {
                    toggleTheme();
                    setPaletteOpen(false);
                },
            },
        ].filter((a) => !q || a.label.toLowerCase().includes(q)),
    ];

    const safePaletteIdx = paletteEntries.length > 0 ? Math.min(paletteIdx, paletteEntries.length - 1) : 0;

    const BADGE_CLASSES: Record<NonNullable<NavItem['badgeTone']>, string> = {
        accent: 'bg-[var(--accent-soft)] text-[var(--accent-fg)]',
        info: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
        warning: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
        danger: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
    };

    const renderSidebarBody = (collapsed: boolean) => (
        <div className="flex h-full flex-col justify-between overflow-y-auto bg-[var(--surface)] backdrop-blur-md">
            <div className="pb-4">
                {/* Institutional Brand */}
                <div
                    className={cn(
                        'flex h-14 items-center border-b border-[var(--border)] sm:h-15',
                        collapsed ? 'justify-center px-2' : 'px-4',
                    )}
                >
                    <Link
                        href="/dashboard"
                        onClick={() => setMobileDrawerOpen(false)}
                        title="PANDU - Politeknik Mardira Indonesia"
                        className="flex min-w-0 items-center gap-2.5"
                    >
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)] text-white shadow-xs">
                            <GraduationCap className="h-4.5 w-4.5" />
                        </div>
                        {!collapsed && (
                            <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                    <span className="truncate text-sm font-bold tracking-tight text-[var(--text)]">
                                        PANDU
                                    </span>
                                    <span className="text-[11px] font-medium text-[var(--text-3)]">
                                        Poltekmi
                                    </span>
                                </div>
                                <div className="truncate text-[11px] text-[var(--text-3)]">
                                    {user.role_label}
                                </div>
                            </div>
                        )}
                    </Link>
                </div>

                {/* Grouped Navigation Links */}
                <div className={cn('space-y-4', collapsed ? 'mt-3 px-2' : 'mt-3.5 px-3')}>
                    {navSections.map((section, sIdx) => (
                        <div key={section.id}>
                            {!collapsed && (sIdx > 0 || navSections.length > 1) && (
                                <div className="mb-1 px-2 text-[11px] font-medium text-[var(--text-3)]">
                                    {section.title}
                                </div>
                            )}
                            <nav className="space-y-0.5" aria-label={section.title}>
                                {section.items.map((item) => {
                                    const active = url.startsWith(item.matchPrefix);
                                    const Icon = item.icon;
                                    return (
                                        <Link
                                            key={item.href}
                                            href={item.href}
                                            onClick={() => setMobileDrawerOpen(false)}
                                            title={collapsed ? item.label : undefined}
                                            className={cn(
                                                'group relative flex min-h-[38px] items-center rounded-lg text-[12.5px] transition-colors',
                                                collapsed ? 'justify-center px-0' : 'gap-2.5 px-2.5',
                                                active
                                                    ? 'bg-[var(--accent-soft)] font-semibold text-[var(--accent-fg)]'
                                                    : 'font-medium text-[var(--text-2)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]',
                                            )}
                                        >
                                            <Icon
                                                className={cn(
                                                    'h-4 w-4 shrink-0 transition-colors',
                                                    active ? 'text-[var(--accent-fg)]' : 'text-[var(--text-3)] group-hover:text-[var(--text)]',
                                                )}
                                            />
                                            {!collapsed && <span className="min-w-0 flex-1 truncate">{item.label}</span>}
                                            {!collapsed && item.badge !== undefined && (
                                                <span
                                                    className={cn(
                                                        'shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[10px] font-semibold',
                                                        BADGE_CLASSES[item.badgeTone ?? 'accent'],
                                                    )}
                                                >
                                                    {item.badge}
                                                </span>
                                            )}
                                            {collapsed && item.badge !== undefined && (
                                                <span
                                                    aria-hidden="true"
                                                    className={cn(
                                                        'absolute top-1.5 right-1.5 h-2 w-2 rounded-full ring-2 ring-[var(--surface)]',
                                                        item.badgeTone === 'danger'
                                                            ? 'bg-[var(--danger)]'
                                                            : item.badgeTone === 'warning'
                                                              ? 'bg-[var(--warning)]'
                                                              : 'bg-[var(--accent)]',
                                                    )}
                                                />
                                            )}
                                        </Link>
                                    );
                                })}
                            </nav>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );

    return (
        <div className="min-h-screen text-[var(--text)]">
            <a
                href="#main-content"
                className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:rounded-lg focus:bg-[var(--accent)] focus:px-3.5 focus:py-2 focus:text-xs focus:font-semibold focus:text-white focus:shadow-lg"
            >
                Langsung ke konten utama
            </a>
            {/* Desktop Sidebar + Edge Rail */}
            <aside
                className={cn(
                    'no-print fixed inset-y-0 left-0 z-30 hidden border-r border-[var(--border)] bg-[var(--surface)] backdrop-blur-md dark:backdrop-blur-none lg:block',
                    sidebarAnimating && 'transition-[width] duration-200 ease-linear',
                    sidebarCollapsed ? 'w-[68px]' : 'w-64',
                )}
            >
                {renderSidebarBody(sidebarCollapsed)}
                <button
                    type="button"
                    onClick={toggleSidebar}
                    aria-label={sidebarCollapsed ? 'Lebarkan sidebar (Ctrl+B)' : 'Ciutkan sidebar (Ctrl+B)'}
                    title={sidebarCollapsed ? 'Lebarkan sidebar (Ctrl+B)' : 'Ciutkan sidebar (Ctrl+B)'}
                    className={cn(
                        'absolute inset-y-0 -right-2 z-20 hidden w-3.5 transition-colors after:absolute after:inset-y-0 after:left-1/2 after:w-[2px] after:-translate-x-1/2 after:transition-colors hover:after:bg-[var(--accent)] lg:block',
                        sidebarCollapsed ? 'cursor-e-resize' : 'cursor-w-resize',
                    )}
                />
            </aside>

            {/* Mobile Drawer */}
            {mobileDrawerOpen && (
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-label="Menu Navigasi"
                    className="no-print fixed inset-0 z-50 flex lg:hidden"
                >
                    <div
                        className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
                        onClick={() => setMobileDrawerOpen(false)}
                    />
                    <div className="popover-surface relative z-10 h-full w-72 max-w-[85vw] border-r">
                        <button
                            type="button"
                            onClick={() => setMobileDrawerOpen(false)}
                            aria-label="Tutup menu"
                            className="absolute top-3.5 right-3 z-20 rounded-md p-1.5 text-[var(--text-2)] hover:bg-[var(--surface-2)]"
                        >
                            <X className="h-4 w-4" />
                        </button>
                        {renderSidebarBody(false)}
                    </div>
                </div>
            )}

            {/* Global Command Palette Modal (Ctrl+K) */}
            {paletteOpen && (
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-label="Pencarian Cepat PANDU"
                    className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-16 sm:pt-24"
                >
                    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setPaletteOpen(false)} />
                    <div className="popover-surface relative z-10 w-full max-w-lg overflow-hidden rounded-xl border">
                        <div className="flex items-center gap-2.5 border-b border-[var(--border)] px-3.5 py-2.5">
                            <Search className="h-4 w-4 text-[var(--text-3)]" />
                            <input
                                type="text"
                                autoFocus
                                value={paletteQuery}
                                onChange={(e) => {
                                    setPaletteQuery(e.target.value);
                                    setPaletteIdx(0);
                                }}
                                onKeyDown={(e) => {
                                    if (paletteEntries.length === 0) return;
                                    if (e.key === 'ArrowDown') {
                                        e.preventDefault();
                                        setPaletteIdx((prev) => (prev + 1) % paletteEntries.length);
                                    } else if (e.key === 'ArrowUp') {
                                        e.preventDefault();
                                        setPaletteIdx((prev) => (prev - 1 + paletteEntries.length) % paletteEntries.length);
                                    } else if (e.key === 'Enter') {
                                        e.preventDefault();
                                        paletteEntries[safePaletteIdx]?.onSelect();
                                    }
                                }}
                                placeholder="Cari kelas, jadwal, nilai, menu, atau aksi..."
                                className="h-7 flex-1 bg-transparent text-xs text-[var(--text)] focus:outline-none"
                            />
                            <button
                                type="button"
                                onClick={() => setPaletteOpen(false)}
                                className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-3)]"
                            >
                                ESC
                            </button>
                        </div>

                        <div className="max-h-80 overflow-y-auto p-2">
                            {paletteEntries.length === 0 ? (
                                <div className="px-4 py-8 text-center text-xs text-[var(--text-3)]">
                                    Tidak ada kelas, menu, atau aksi yang cocok dengan &ldquo;{paletteQuery}&rdquo;.
                                </div>
                            ) : (
                                (
                                    ['Ruang Kuliah Cepat', 'Tugas & Kuis Aktif', 'Menu Navigasi', 'Aksi Cepat'] as const
                                ).map((groupName) => {
                                    const items = paletteEntries
                                        .map((entry, flatIndex) => ({ entry, flatIndex }))
                                        .filter((x) => x.entry.group === groupName);
                                    if (items.length === 0) return null;
                                    return (
                                        <div key={groupName} className="mb-2 last:mb-0">
                                            <div className="px-2 py-1 text-[11px] font-medium text-[var(--text-3)]">
                                                {groupName}
                                            </div>
                                            {items.map(({ entry, flatIndex }) => {
                                                const Icon = entry.icon;
                                                const isFocused = flatIndex === safePaletteIdx;
                                                return (
                                                    <button
                                                        key={entry.key}
                                                        type="button"
                                                        onMouseEnter={() => setPaletteIdx(flatIndex)}
                                                        onClick={entry.onSelect}
                                                        className={cn(
                                                            'flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors',
                                                            isFocused
                                                                ? 'bg-[var(--accent-soft)] font-semibold text-[var(--accent-fg)]'
                                                                : 'text-[var(--text)] hover:bg-[var(--surface-2)]',
                                                        )}
                                                    >
                                                        <span className="flex min-w-0 items-center gap-2.5">
                                                            {Icon && (
                                                                <Icon
                                                                    className={cn(
                                                                        'h-3.5 w-3.5 shrink-0',
                                                                        isFocused ? 'text-[var(--accent-fg)]' : 'text-[var(--text-3)]',
                                                                    )}
                                                                />
                                                            )}
                                                            <span className="truncate">{entry.label}</span>
                                                        </span>
                                                        {entry.meta && (
                                                            <span className="shrink-0 rounded bg-[var(--surface-2)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-3)]">
                                                                {entry.meta}
                                                            </span>
                                                        )}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    );
                                })
                            )}
                        </div>
                        <div className="hidden items-center justify-between border-t border-[var(--border)] bg-[var(--surface-2)]/60 px-3.5 py-1.5 text-[10.5px] text-[var(--text-3)] sm:flex">
                            <span>Navigasi: ↑ ↓ · Buka: Enter · Tutup: Esc</span>
                            <span>{paletteEntries.length} hasil</span>
                        </div>
                    </div>
                </div>
            )}

            {/* Main Area */}
            <div
                className={cn(
                    'flex min-h-screen w-full min-w-0 flex-col print:pl-0',
                    sidebarAnimating && 'transition-[padding] duration-200 ease-linear',
                    sidebarCollapsed ? 'lg:pl-[68px]' : 'lg:pl-64',
                )}
            >
                {/* Focus Scrim when Notification Popover is Open */}
                {notifOpen && (
                    <div
                        aria-hidden="true"
                        onClick={() => setNotifOpen(false)}
                        className="no-print fixed inset-0 z-[35] bg-slate-950/20 backdrop-blur-[1.5px] dark:bg-black/55"
                    />
                )}

                {/* Sticky Top Header */}
                <header
                    className={cn(
                        'no-print sticky top-0 flex h-14 items-center justify-between gap-2 border-b border-[var(--border)] px-3 sm:h-15 sm:px-6',
                        notifOpen || profileOpen
                            ? 'z-40 bg-[var(--surface-solid)]'
                            : 'z-20 bg-[var(--surface)]/92 backdrop-blur-md dark:bg-[#0d0f13]/95',
                    )}
                >
                    <div className="flex min-w-0 items-center gap-2">
                        <Link
                            href="/dashboard"
                            className="flex min-w-0 items-center gap-2.5 lg:hidden"
                        >
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)] text-white">
                                <GraduationCap className="h-4 w-4" />
                            </div>
                            <div className="min-w-0">
                                <div className="truncate text-sm font-bold tracking-tight text-[var(--text)]">PANDU Poltekmi</div>
                                <div className="truncate text-[11px] text-[var(--text-3)]">{user.role_label}</div>
                            </div>
                        </Link>
                        <button
                            type="button"
                            onClick={toggleSidebar}
                            aria-label={sidebarCollapsed ? 'Lebarkan sidebar (Ctrl+B)' : 'Ciutkan sidebar (Ctrl+B)'}
                            title={sidebarCollapsed ? 'Lebarkan sidebar (Ctrl+B)' : 'Ciutkan sidebar (Ctrl+B)'}
                            className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--text-2)] transition-colors hover:bg-[var(--surface-2)] hover:text-[var(--text)] lg:inline-flex"
                        >
                            {sidebarCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
                        </button>
                        <div className="hidden h-4 w-px bg-[var(--border)] lg:block" />

                        {/* Global Quick Search Trigger */}
                        <button
                            type="button"
                            onClick={() => {
                                setPaletteQuery('');
                                setPaletteOpen(true);
                            }}
                            className="hidden h-9 w-72 items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs text-[var(--text-3)] transition-colors hover:border-[var(--border-strong)] sm:inline-flex"
                        >
                            <span className="inline-flex items-center gap-2">
                                <Search className="h-3.5 w-3.5" />
                                <span>Cari kelas atau menu...</span>
                            </span>
                            <span className="inline-flex items-center gap-0.5 rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 font-mono text-[10px]">
                                {isMac ? (
                                    <>
                                        <Command className="h-2.5 w-2.5" />K
                                    </>
                                ) : (
                                    'Ctrl+K'
                                )}
                            </span>
                        </button>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                        <button
                            type="button"
                            onClick={() => {
                                setPaletteQuery('');
                                setPaletteIdx(0);
                                setPaletteOpen(true);
                            }}
                            aria-label="Pencarian cepat"
                            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--text-2)] hover:bg-[var(--surface-2)] sm:hidden"
                        >
                            <Search className="h-4 w-4" />
                        </button>

                        <button
                            type="button"
                            onClick={toggleTheme}
                            aria-label={dark ? 'Ganti ke mode terang' : 'Ganti ke mode gelap'}
                            title={dark ? 'Beralih ke Mode Terang' : 'Beralih ke Mode Gelap'}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--text-2)] transition-colors hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
                        >
                            {dark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
                        </button>

                        {/* Notification Bell */}
                        <div className="relative" ref={notifWrapRef}>
                            <button
                                type="button"
                                onClick={() => {
                                    setProfileOpen(false);
                                    setNotifOpen(!notifOpen);
                                }}
                                aria-label="Notifikasi LMS"
                                className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--text-2)] hover:bg-[var(--surface-2)]"
                            >
                                <Bell className="h-4 w-4" />
                                {notifications.unread_count > 0 && (
                                    <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--accent)] px-1 font-mono text-[10px] font-semibold text-white">
                                        {notifications.unread_count > 99 ? '99+' : notifications.unread_count}
                                    </span>
                                )}
                            </button>

                            {notifOpen && (() => {
                                const unreadItems = notifications.items.filter((item) => !item.read_at);
                                const visibleNotifs = notifFilter === 'unread' ? unreadItems : notifications.items;
                                const categoryMeta = (category: string) => {
                                    switch (category) {
                                        case 'tugas':
                                            return { label: 'Tugas', badgeClass: 'bg-sky-50 text-sky-700 dark:bg-sky-950/70 dark:text-sky-300', Icon: BookOpen };
                                        case 'kuis':
                                            return { label: 'Kuis', badgeClass: 'bg-[var(--accent-soft)] text-[var(--accent-fg)]', Icon: Award };
                                        case 'presensi':
                                            return { label: 'Presensi', badgeClass: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300', Icon: CalendarCheck };
                                        case 'forum':
                                            return { label: 'Forum', badgeClass: 'bg-amber-50 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300', Icon: MessageSquare };
                                        case 'keamanan':
                                            return { label: 'Keamanan', badgeClass: 'bg-rose-50 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300', Icon: ShieldCheck };
                                        default:
                                            return { label: 'Akademik', badgeClass: 'bg-[var(--surface-2)] text-[var(--accent-fg)]', Icon: GraduationCap };
                                    }
                                };

                                return (
                                    <div
                                        role="dialog"
                                        aria-label="Pusat Notifikasi"
                                        className="popover-surface fixed inset-x-3 top-16 z-50 overflow-hidden rounded-xl border sm:absolute sm:inset-x-auto sm:top-full sm:right-0 sm:mt-2.5 sm:w-[400px]"
                                    >
                                            <div className="border-b border-[var(--border)] bg-[var(--surface-popover)] px-4 pt-3 pb-2.5">
                                                <div className="flex items-center justify-between gap-2">
                                                    <div className="flex items-center gap-2">
                                                        <span className="text-sm font-semibold text-[var(--text)]">Notifikasi</span>
                                                        <span
                                                            className={cn(
                                                                'rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums',
                                                                notifications.unread_count > 0
                                                                    ? 'bg-[var(--accent-soft)] text-[var(--accent-fg)]'
                                                                    : 'bg-[var(--surface-2)] text-[var(--text-3)]',
                                                            )}
                                                        >
                                                            {notifications.unread_count > 0
                                                                ? `${notifications.unread_count} baru`
                                                                : 'Semua terbaca'}
                                                        </span>
                                                    </div>
                                                    <div className="flex items-center gap-2">
                                                        {notifications.unread_count > 0 && (
                                                            <button
                                                                type="button"
                                                                onClick={handleMarkAllRead}
                                                                className="rounded-md px-1.5 py-0.5 text-[11px] font-medium text-[var(--accent-fg)] transition-colors hover:bg-[var(--accent-soft)]"
                                                            >
                                                                Tandai semua dibaca
                                                            </button>
                                                        )}
                                                        <button
                                                            type="button"
                                                            onClick={() => setNotifOpen(false)}
                                                            aria-label="Tutup panel notifikasi"
                                                            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--text-3)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
                                                        >
                                                            <X className="h-3.5 w-3.5" />
                                                        </button>
                                                    </div>
                                                </div>

                                                <div className="mt-2.5 flex items-center gap-1 rounded-lg bg-[var(--surface-2)] p-1">
                                                    <button
                                                        type="button"
                                                        onClick={() => setNotifFilter('all')}
                                                        className={cn(
                                                            'flex-1 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors',
                                                            notifFilter === 'all'
                                                                ? 'bg-[var(--surface-popover)] text-[var(--text)] shadow-xs'
                                                                : 'text-[var(--text-2)] hover:text-[var(--text)]',
                                                        )}
                                                    >
                                                        Semua ({notifications.items.length})
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => setNotifFilter('unread')}
                                                        className={cn(
                                                            'flex-1 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors',
                                                            notifFilter === 'unread'
                                                                ? 'bg-[var(--surface-popover)] text-[var(--text)] shadow-xs'
                                                                : 'text-[var(--text-2)] hover:text-[var(--text)]',
                                                        )}
                                                    >
                                                        Belum Dibaca ({unreadItems.length})
                                                    </button>
                                                </div>
                                            </div>

                                            <div className="max-h-[24rem] divide-y divide-[var(--border)] overflow-y-auto bg-[var(--surface-popover)]">
                                                {visibleNotifs.length === 0 ? (
                                                    <div className="flex flex-col items-center justify-center gap-1.5 px-4 py-8 text-center">
                                                        <CheckCircle2 className="h-6 w-6 text-[var(--text-3)]" />
                                                        <p className="text-xs font-medium text-[var(--text-2)]">
                                                            {notifFilter === 'unread'
                                                                ? 'Semua notifikasi sudah dibaca.'
                                                                : 'Belum ada notifikasi baru.'}
                                                        </p>
                                                    </div>
                                                ) : (
                                                    visibleNotifs.map((n) => {
                                                        const meta = categoryMeta(n.category);
                                                        const CatIcon = meta.Icon;
                                                        return (
                                                            <button
                                                                key={n.id}
                                                                type="button"
                                                                onClick={() => {
                                                                    setNotifOpen(false);
                                                                    const targetUrl = n.action_url ?? '/dashboard';
                                                                    if (!n.read_at) {
                                                                        router.post(
                                                                            `/notifications/${n.id}/read`,
                                                                            {},
                                                                            {
                                                                                preserveScroll: true,
                                                                                onFinish: () => router.visit(targetUrl),
                                                                            },
                                                                        );
                                                                    } else {
                                                                        router.visit(targetUrl);
                                                                    }
                                                                }}
                                                                className={cn(
                                                                    'flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--surface-2)]',
                                                                    !n.read_at
                                                                        ? 'border-l-[3px] border-l-[var(--accent)] bg-[#f4f8ff] dark:bg-[#192234]'
                                                                        : 'bg-[var(--surface-popover)]',
                                                                )}
                                                            >
                                                                <span
                                                                    className={cn(
                                                                        'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg',
                                                                        meta.badgeClass,
                                                                    )}
                                                                >
                                                                    <CatIcon className="h-3.5 w-3.5" />
                                                                </span>
                                                                <div className="min-w-0 flex-1">
                                                                    <div className="flex items-start justify-between gap-2">
                                                                        <span
                                                                            className={cn(
                                                                                'text-xs leading-snug text-[var(--text)]',
                                                                                !n.read_at ? 'font-semibold' : 'font-medium',
                                                                            )}
                                                                        >
                                                                            {n.title}
                                                                        </span>
                                                                        {!n.read_at && (
                                                                            <span
                                                                                aria-label="Belum dibaca"
                                                                                className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[var(--accent)]"
                                                                            />
                                                                        )}
                                                                    </div>
                                                                    <p className="mt-1 line-clamp-2 text-[11.5px] leading-relaxed text-[var(--text-2)]">
                                                                        {n.body}
                                                                    </p>
                                                                    <div className="mt-1.5 flex items-center gap-2 text-[10px] text-[var(--text-3)]">
                                                                        <span className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 font-medium text-[var(--text-2)]">
                                                                            {meta.label}
                                                                        </span>
                                                                        <span className="font-mono">{formatDateTimeId(n.created_at)}</span>
                                                                    </div>
                                                                </div>
                                                            </button>
                                                        );
                                                    })
                                                )}
                                            </div>

                                            <div className="flex items-center justify-between gap-2 border-t border-[var(--border)] bg-[var(--surface-2)] px-4 py-2 text-[11px]">
                                                <span className="text-[var(--text-3)]">
                                                    {notifications.items.length > 0
                                                        ? `${visibleNotifs.length} dari ${notifications.items.length} terbaru`
                                                        : 'Arsip riwayat'}
                                                </span>
                                                <Link
                                                    href="/notifications"
                                                    onClick={() => setNotifOpen(false)}
                                                    className="font-semibold text-[var(--accent-fg)] hover:underline"
                                                >
                                                    Lihat Semua Notifikasi &rarr;
                                                </Link>
                                            </div>
                                    </div>
                                );
                            })()}
                        </div>

                        {/* Top-Right Navbar Profile Menu */}
                        <div className="relative" ref={profileWrapRef}>
                            <button
                                type="button"
                                onClick={() => {
                                    setNotifOpen(false);
                                    setProfileOpen(!profileOpen);
                                }}
                                aria-label="Menu profil pengguna"
                                aria-expanded={profileOpen}
                                className={cn(
                                    'flex h-9 items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-1.5 transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-2)] sm:pr-2.5',
                                    url.startsWith('/profile') && 'border-[var(--accent)] bg-[var(--accent-soft)]/60',
                                )}
                            >
                                <UserAvatar name={user.name} avatarUrl={user.avatar_url} size="xs" />
                                <div className="hidden min-w-0 text-left md:block">
                                    <div className="max-w-[220px] truncate text-xs font-semibold leading-tight text-[var(--text)]">
                                        {user.name}
                                    </div>
                                    <div className="font-mono text-[10px] leading-tight text-[var(--text-3)]">
                                        {user.identifier} · {user.role_label}
                                    </div>
                                </div>
                                <ChevronDown
                                    className={cn(
                                        'hidden h-3.5 w-3.5 text-[var(--text-3)] transition-transform sm:block',
                                        profileOpen && 'rotate-180',
                                    )}
                                />
                            </button>

                            {profileOpen && (
                                <div className="popover-surface absolute right-0 z-40 mt-2 w-64 overflow-hidden rounded-xl border">
                                    <div className="border-b border-[var(--border)] bg-[var(--surface-2)]/60 px-3.5 py-3">
                                        <div className="flex items-center gap-2.5">
                                            <UserAvatar name={user.name} avatarUrl={user.avatar_url} size="sm" />
                                            <div className="min-w-0 flex-1">
                                                <div className="truncate text-xs font-bold text-[var(--text)]">{user.name}</div>
                                                <div className="truncate font-mono text-[10.5px] text-[var(--accent-fg)]">
                                                    {user.identifier} · {user.role_label}
                                                </div>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="p-1.5">
                                        <Link
                                            href="/profile"
                                            onClick={() => setProfileOpen(false)}
                                            className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-[var(--text)] transition-colors hover:bg-[var(--accent-soft)] hover:text-[var(--accent-fg)]"
                                        >
                                            <User className="h-3.5 w-3.5 shrink-0" />
                                            <span>Profil Saya &amp; Keamanan Akun</span>
                                        </Link>
                                        <button
                                            type="button"
                                            onClick={toggleTheme}
                                            className="flex w-full items-center justify-between gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-[var(--text)] transition-colors hover:bg-[var(--surface-2)]"
                                        >
                                            <span className="flex items-center gap-2.5">
                                                {dark ? (
                                                    <Moon className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                                                ) : (
                                                    <Sun className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                                                )}
                                                <span>Tema Tampilan</span>
                                            </span>
                                            <span className="rounded-md border border-[var(--border)] bg-[var(--bg)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--text-2)]">
                                                {dark ? 'Gelap' : 'Terang'}
                                            </span>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setProfileOpen(false);
                                                handleLogout();
                                            }}
                                            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-[var(--danger)] transition-colors hover:bg-[var(--danger-soft)]"
                                        >
                                            <LogOut className="h-3.5 w-3.5 shrink-0" />
                                            <span>Keluar Akun</span>
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                </header>

                {/* Page Body */}
                <main id="main-content" className="mx-auto w-full min-w-0 max-w-[1520px] flex-1 px-3 pt-3 pb-24 sm:px-6 sm:pt-4 lg:px-8 lg:pb-10 print:px-0 print:pb-0">{children}</main>
            </div>

            <InAppToastViewport
                flash={flash}
                notifications={notifications.items}
                userId={user?.id}
            />

            {/* Mobile Sticky Bottom Navigation */}
            <nav
                aria-label="Navigasi Cepat Mobile"
                className={cn(
                    'no-print fixed inset-x-0 bottom-0 z-30 grid border-t border-[var(--border)] bg-[var(--surface)]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden',
                    bottomGridCols,
                )}
            >
                {bottomNavItems.map((item) => {
                    const active = url.startsWith(item.matchPrefix);
                    const Icon = item.icon;
                    return (
                        <Link
                            key={item.href}
                            href={item.href}
                            className={cn(
                                'flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-1 text-[10.5px] font-medium transition-colors',
                                active ? 'font-semibold text-[var(--accent-fg)]' : 'text-[var(--text-2)]',
                            )}
                        >
                            <span
                                className={cn(
                                    'flex h-7 w-11 items-center justify-center rounded-full transition-colors',
                                    active && 'bg-[var(--accent-soft)]',
                                )}
                            >
                                <Icon className="h-4 w-4" />
                            </span>
                            <span className="max-w-[74px] truncate">{item.shortLabel}</span>
                        </Link>
                    );
                })}
                {hasMoreNav && (
                    <button
                        type="button"
                        onClick={() => setMobileDrawerOpen(true)}
                        className="relative flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-1 text-[10.5px] font-medium text-[var(--text-2)] hover:text-[var(--accent-fg)]"
                    >
                        <span className="relative flex h-7 w-11 items-center justify-center rounded-full">
                            <Menu className="h-4 w-4" />
                            {overflowNavHasBadge && (
                                <span
                                    aria-hidden="true"
                                    className="absolute top-0.5 right-2 h-2 w-2 rounded-full bg-[var(--warning)] ring-2 ring-[var(--surface)]"
                                />
                            )}
                        </span>
                        <span>Lainnya</span>
                    </button>
                )}
            </nav>

            <ConfirmDialog
                open={idleWarningOpen}
                title="Sesi Akan Segera Berakhir"
                description="Anda tidak aktif selama 28 menit. Sesi akan berakhir otomatis dalam 2 menit. Perpanjang sesi sekarang untuk melanjutkan aktivitas."
                confirmLabel="Perpanjang Sesi"
                onConfirm={() => {
                    void handleExtendSession();
                }}
                onCancel={handleDismissIdleWarning}
            />
        </div>
    );
}
