import React, { useEffect, useRef, useState } from 'react';
import { Link, router, usePage } from '@inertiajs/react';
import {
    Award,
    Bell,
    BookOpen,
    Calendar,
    CalendarCheck,
    CheckCircle2,
    Command,
    FileSpreadsheet,
    GraduationCap,
    KeyRound,
    LayoutDashboard,
    Lock,
    LogOut,
    Menu,
    Moon,
    Search,
    ShieldCheck,
    Sun,
    UploadCloud,
    User,
    Users,
    X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { SharedProps, UserRole } from '@/types/lms';
import { ConfirmDialog, UserAvatar, cn, formatDateTimeId, getXsrfToken } from '@/components/ui';

interface NavItem {
    href: string;
    label: string;
    shortLabel: string;
    icon: LucideIcon;
    matchPrefix: string;
}

function getNavItems(permissions: string[], role: UserRole): NavItem[] {
    const can = (perm: string) => role === 'admin_sistem' || permissions.includes(perm);
    const items: NavItem[] = [
        { href: '/dashboard', label: 'Beranda Terpadu', shortLabel: 'Beranda', icon: LayoutDashboard, matchPrefix: '/dashboard' },
    ];

    if (can('rbac.view')) {
        items.push({ href: '/admin/rbac', label: 'Hak Akses & Peran', shortLabel: 'RBAC', icon: KeyRound, matchPrefix: '/admin/rbac' });
    }
    if (can('rbac.manage')) {
        items.push({ href: '/admin/users', label: 'Akun & Pengguna SSO', shortLabel: 'Pengguna', icon: Users, matchPrefix: '/admin/users' });
    }
    if (can('audit.view') && (role === 'admin_sistem' || !can('academic.manage'))) {
        items.push({ href: '/admin/audit-logs', label: 'Catatan Aktivitas', shortLabel: 'Audit Log', icon: ShieldCheck, matchPrefix: '/admin/audit-logs' });
    }
    if (can('privacy.view') && can('privacy.manage')) {
        items.push({ href: '/admin/privacy', label: 'Privasi Data (UU PDP)', shortLabel: 'Privasi', icon: Lock, matchPrefix: '/admin/privacy' });
    }
    if (can('academic.view')) {
        items.push({ href: '/admin/academic', label: 'Periode & Kelas Kuliah', shortLabel: 'Akademik', icon: FileSpreadsheet, matchPrefix: '/admin/academic' });
    }
    if (can('enrollment.import')) {
        items.push({ href: '/admin/enrollment-import', label: 'Impor Peserta CSV', shortLabel: 'Impor CSV', icon: UploadCloud, matchPrefix: '/admin/enrollment-import' });
    }
    if (can('advising.view') && (role === 'dosen_pa' || role === 'kaprodi' || !can('classes.update'))) {
        items.push({ href: '/advising', label: 'Bimbingan PA', shortLabel: 'Perwalian', icon: Users, matchPrefix: '/advising' });
    }
    if (can('classes.view') && role !== 'admin_sistem') {
        items.push({ href: '/classes', label: 'Ruang Kuliah & RPS', shortLabel: 'Kelas', icon: BookOpen, matchPrefix: '/classes' });
        items.push({ href: '/calendar', label: 'Kalender & Jadwal', shortLabel: 'Kalender', icon: Calendar, matchPrefix: '/calendar' });
    }
    if (can('attendance.view') && role !== 'admin_sistem' && role !== 'admin_akademik' && role !== 'kaprodi') {
        items.push({ href: '/attendance', label: 'Presensi Kelas', shortLabel: 'Presensi', icon: CalendarCheck, matchPrefix: '/attendance' });
    }
    if (can('grades.view') && role !== 'admin_sistem') {
        items.push({ href: '/grades', label: 'Buku Nilai & IPS', shortLabel: 'Nilai', icon: Award, matchPrefix: '/grades' });
    }

    items.push({ href: '/profile', label: 'Profil Saya', shortLabel: 'Profil', icon: User, matchPrefix: '/profile' });

    return items;
}

export default function AppShell({ children }: { children: React.ReactNode }) {
    const { props, url } = usePage<SharedProps>();
    const user = props.auth.user;
    const activePeriod = props.activePeriod;
    const quickClasses = props.quickClasses ?? [];
    const quickDeadlines = props.quickDeadlines ?? [];
    const notifications = props.notifications;
    const flash = props.flash;

    const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
    const [notifOpen, setNotifOpen] = useState(false);
    const [paletteOpen, setPaletteOpen] = useState(false);
    const [paletteQuery, setPaletteQuery] = useState('');
    const [dark, setDark] = useState(false);
    const [idleWarningOpen, setIdleWarningOpen] = useState(false);

    const lastActivityRef = useRef<number>(Date.now());
    const idleWarningOpenRef = useRef<boolean>(false);

    useEffect(() => {
        setDark(document.documentElement.classList.contains('dark'));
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
            if (e.key === 'Escape') {
                setMobileDrawerOpen(false);
                setNotifOpen(false);
                setPaletteOpen(false);
            }
        };
        window.addEventListener('keydown', handleKey);
        return () => window.removeEventListener('keydown', handleKey);
    }, []);

    const toggleTheme = () => {
        const next = !dark;
        setDark(next);
        document.documentElement.classList.toggle('dark', next);
        localStorage.setItem('poltekmi-theme', next ? 'dark' : 'light');
    };

    if (!user) {
        return <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">{children}</div>;
    }

    const navItems = getNavItems(user.permissions ?? [], user.role);
    const hasMoreNav = navItems.length > 4;
    const bottomNavItems = hasMoreNav ? navItems.slice(0, 3) : navItems.slice(0, 4);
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

    const SidebarContent = (
        <div className="flex h-full flex-col justify-between overflow-y-auto bg-[var(--surface)]">
            <div>
                {/* Institutional Brand */}
                <div className="flex h-15 items-center gap-2.5 border-b border-[var(--border)] px-4">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)] text-white shadow-xs">
                        <GraduationCap className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                        <div className="truncate text-[13.5px] font-semibold tracking-tight text-[var(--text)]">
                            LMS Poltekmi
                        </div>
                        <div className="truncate text-[10.5px] text-[var(--text-3)]">
                            Portal Akademik Vokasi
                        </div>
                    </div>
                </div>

                {/* Active Period */}
                {activePeriod && (
                    <div className="mx-3 mt-3 rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/70 px-3 py-2">
                        <div className="text-[10px] font-semibold tracking-wider text-[var(--text-3)] uppercase">
                            Semester Aktif
                        </div>
                        <div className="mt-0.5 flex items-center justify-between gap-2">
                            <span className="truncate text-xs font-semibold text-[var(--text)]">{activePeriod.name}</span>
                            <span className="rounded bg-[var(--surface)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--accent)] border border-[var(--border)]">
                                {activePeriod.code}
                            </span>
                        </div>
                    </div>
                )}

                {/* Nav Links */}
                <nav className="mt-3 space-y-0.5 px-3" aria-label="Menu Utama LMS">
                    {navItems.map((item) => {
                        const active = url.startsWith(item.matchPrefix);
                        const Icon = item.icon;
                        return (
                            <Link
                                key={item.href}
                                href={item.href}
                                onClick={() => setMobileDrawerOpen(false)}
                                className={cn(
                                    'relative flex min-h-[39px] items-center gap-2.5 rounded-lg px-3 text-[13px] font-medium transition-colors',
                                    active
                                        ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                                        : 'text-[var(--text-2)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]',
                                )}
                            >
                                {active && (
                                    <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-[var(--accent)]" />
                                )}
                                <Icon className="h-4 w-4 shrink-0" />
                                <span className="truncate">{item.label}</span>
                            </Link>
                        );
                    })}
                </nav>
            </div>

            {/* Footer User & SSO Session */}
            <div className="border-t border-[var(--border)] p-3">
                <Link
                    href="/profile"
                    onClick={() => setMobileDrawerOpen(false)}
                    className="interactive-row group flex items-center gap-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2.5"
                >
                    <UserAvatar name={user.name} avatarUrl={user.avatar_url} size="sm" />
                    <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-semibold text-[var(--text)]">{user.name}</div>
                        <div className="mt-0.5 flex items-center justify-between gap-1 text-[10.5px] text-[var(--text-3)]">
                            <span className="font-mono">{user.identifier}</span>
                            <span className="truncate text-[var(--accent)]">{user.role_label}</span>
                        </div>
                    </div>
                </Link>

                <button
                    type="button"
                    onClick={handleLogout}
                    className="mt-2 flex min-h-[38px] w-full items-center justify-center gap-2 rounded-lg border border-[var(--border)] px-3 text-xs font-medium text-[var(--text-2)] transition-colors hover:border-[var(--danger)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                >
                    <LogOut className="h-3.5 w-3.5" />
                    Keluar Akun
                </button>
            </div>
        </div>
    );

    return (
        <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
            {/* Desktop Sidebar */}
            <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-[var(--border)] lg:block">
                {SidebarContent}
            </aside>

            {/* Mobile Drawer */}
            {mobileDrawerOpen && (
                <div className="no-print fixed inset-0 z-50 flex lg:hidden">
                    <div
                        className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
                        onClick={() => setMobileDrawerOpen(false)}
                    />
                    <div className="relative z-10 h-full w-72 max-w-[85vw] border-r border-[var(--border)] bg-[var(--surface)] shadow-xl">
                        <button
                            type="button"
                            onClick={() => setMobileDrawerOpen(false)}
                            aria-label="Tutup menu"
                            className="absolute top-3.5 right-3 rounded-md p-1.5 text-[var(--text-2)] hover:bg-[var(--surface-2)]"
                        >
                            <X className="h-4 w-4" />
                        </button>
                        {SidebarContent}
                    </div>
                </div>
            )}

            {/* Global Command Palette Modal (Ctrl+K) */}
            {paletteOpen && (
                <div className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-16 sm:pt-24">
                    <div className="fixed inset-0 bg-black/50 backdrop-blur-[2px]" onClick={() => setPaletteOpen(false)} />
                    <div className="relative z-10 w-full max-w-lg overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl">
                        <div className="flex items-center gap-2.5 border-b border-[var(--border)] px-3.5 py-2.5">
                            <Search className="h-4 w-4 text-[var(--text-3)]" />
                            <input
                                type="text"
                                autoFocus
                                value={paletteQuery}
                                onChange={(e) => setPaletteQuery(e.target.value)}
                                placeholder="Lompat cepat ke kelas, kalender, nilai, atau modul..."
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
                            {filteredClasses.length > 0 && (
                                <div className="mb-2">
                                    <div className="px-2 py-1 font-mono text-[10px] font-semibold text-[var(--text-3)] uppercase">
                                        Ruang Kuliah Cepat
                                    </div>
                                    {filteredClasses.map((cls) => (
                                        <Link
                                            key={cls.id}
                                            href={`/classes/${cls.id}`}
                                            onClick={() => setPaletteOpen(false)}
                                            className="flex items-center justify-between rounded-lg px-2.5 py-2 text-xs hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
                                        >
                                            <span className="font-medium">{cls.name}</span>
                                            <span className="font-mono text-[11px] text-[var(--text-3)]">{cls.code}</span>
                                        </Link>
                                    ))}
                                </div>
                            )}

                            {filteredDeadlines.length > 0 && (
                                <div className="mb-2">
                                    <div className="px-2 py-1 font-mono text-[10px] font-semibold text-[var(--text-3)] uppercase">
                                        Tugas &amp; Kuis Aktif
                                    </div>
                                    {filteredDeadlines.map((d) => (
                                        <Link
                                            key={`${d.kind}-${d.id}`}
                                            href={d.url}
                                            onClick={() => setPaletteOpen(false)}
                                            className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
                                        >
                                            <span className="truncate font-medium">{d.title}</span>
                                            <span className="shrink-0 rounded bg-[var(--surface-2)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-3)]">
                                                {d.kind.toUpperCase()} · {d.class_code}
                                            </span>
                                        </Link>
                                    ))}
                                </div>
                            )}

                            <div className="px-2 py-1 font-mono text-[10px] font-semibold text-[var(--text-3)] uppercase">
                                Menu Navigasi
                            </div>
                            {filteredNav.map((item) => {
                                const Icon = item.icon;
                                return (
                                    <Link
                                        key={item.href}
                                        href={item.href}
                                        onClick={() => setPaletteOpen(false)}
                                        className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs text-[var(--text)] hover:bg-[var(--surface-2)]"
                                    >
                                        <Icon className="h-3.5 w-3.5 text-[var(--text-3)]" />
                                        <span>{item.label}</span>
                                    </Link>
                                );
                            })}
                        </div>
                    </div>
                </div>
            )}

            {/* Main Area */}
            <div className="flex min-h-screen w-full min-w-0 flex-col lg:pl-64 print:pl-0">
                {/* Sticky Top Header */}
                <header className="no-print sticky top-0 z-20 flex h-14 items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface)]/95 px-4 backdrop-blur sm:h-15 sm:px-6">
                    <div className="flex min-w-0 items-center gap-2.5">
                        <button
                            type="button"
                            onClick={() => setMobileDrawerOpen(true)}
                            aria-label="Buka navigasi"
                            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--text-2)] hover:bg-[var(--surface-2)] lg:hidden"
                        >
                            <Menu className="h-4 w-4" />
                        </button>
                        <div className="min-w-0 lg:hidden">
                            <div className="truncate text-sm font-semibold text-[var(--text)]">LMS Poltekmi</div>
                            <div className="truncate font-mono text-[10px] text-[var(--accent)]">{user.role_label}</div>
                        </div>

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
                                <Command className="h-2.5 w-2.5" />K
                            </span>
                        </button>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                        <span className="hidden items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1 text-[11px] text-[var(--text-2)] xl:inline-flex">
                            <span className="h-1.5 w-1.5 rounded-full bg-[var(--success)]" />
                            Sesi SSO Aktif
                        </span>

                        <button
                            type="button"
                            onClick={() => setPaletteOpen(true)}
                            aria-label="Pencarian cepat"
                            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--text-2)] hover:bg-[var(--surface-2)] sm:hidden"
                        >
                            <Search className="h-4 w-4" />
                        </button>

                        {/* Notification Bell */}
                        <div className="relative">
                            <button
                                type="button"
                                onClick={() => setNotifOpen(!notifOpen)}
                                aria-label="Notifikasi LMS"
                                className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--text-2)] hover:bg-[var(--surface-2)]"
                            >
                                <Bell className="h-4 w-4" />
                                {notifications.unread_count > 0 && (
                                    <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--accent)] px-1 font-mono text-[10px] font-semibold text-white">
                                        {notifications.unread_count}
                                    </span>
                                )}
                            </button>

                            {notifOpen && (
                                <div className="fixed inset-x-3 top-16 z-40 rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-xl sm:absolute sm:inset-x-auto sm:top-auto sm:right-0 sm:mt-2 sm:w-80">
                                    <div className="flex items-center justify-between border-b border-[var(--border)] px-3.5 py-2.5">
                                        <span className="text-xs font-semibold text-[var(--text)]">Notifikasi Terpadu</span>
                                        {notifications.unread_count > 0 && (
                                            <button
                                                type="button"
                                                onClick={handleMarkAllRead}
                                                className="text-[11px] font-medium text-[var(--accent)] hover:underline"
                                            >
                                                Tandai semua dibaca
                                            </button>
                                        )}
                                    </div>
                                    <div className="max-h-72 divide-y divide-[var(--border)] overflow-y-auto">
                                        {notifications.items.length === 0 ? (
                                            <div className="p-4 text-center text-xs text-[var(--text-3)]">
                                                Belum ada notifikasi baru.
                                            </div>
                                        ) : (
                                            notifications.items.map((n) => (
                                                <Link
                                                    key={n.id}
                                                    href={n.action_url ?? '/dashboard'}
                                                    onClick={(e) => {
                                                        e.preventDefault();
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
                                                        'block px-3.5 py-2.5 transition-colors hover:bg-[var(--surface-2)]',
                                                        !n.read_at && 'bg-[var(--accent-soft)]/50',
                                                    )}
                                                >
                                                    <div className="flex items-center justify-between gap-2">
                                                        <span className="text-xs font-medium text-[var(--text)]">{n.title}</span>
                                                        {!n.read_at && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]" />}
                                                    </div>
                                                    <p className="mt-0.5 line-clamp-2 text-[11px] text-[var(--text-2)]">{n.body}</p>
                                                    <span className="mt-1 block font-mono text-[10px] text-[var(--text-3)]">
                                                        {formatDateTimeId(n.created_at)}
                                                    </span>
                                                </Link>
                                            ))
                                        )}
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Dark/Light Toggle */}
                        <button
                            type="button"
                            onClick={toggleTheme}
                            aria-label="Ubah tema tampilan"
                            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--text-2)] hover:bg-[var(--surface-2)]"
                        >
                            {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                        </button>
                    </div>
                </header>

                {/* Flash Banners */}
                <div className="no-print mx-auto w-full max-w-[1440px] px-3.5 pt-4 sm:px-6 lg:px-8">
                    {flash.success && (
                        <div className="mb-3 flex items-center gap-2 rounded-lg border border-[color-mix(in_srgb,var(--success)_35%,transparent)] bg-[var(--success-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--success)]">
                            <CheckCircle2 className="h-4 w-4 shrink-0" />
                            <span>{flash.success}</span>
                        </div>
                    )}
                    {flash.error && (
                        <div className="mb-3 rounded-lg border border-[color-mix(in_srgb,var(--danger)_35%,transparent)] bg-[var(--danger-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--danger)]">
                            {flash.error}
                        </div>
                    )}
                </div>

                {/* Page Body */}
                <main className="mx-auto w-full min-w-0 max-w-[1440px] flex-1 px-3.5 pb-24 sm:px-6 lg:px-8 lg:pb-10 print:px-0 print:pb-0">{children}</main>
            </div>

            {/* Mobile Sticky Bottom Navigation */}
            <nav
                aria-label="Navigasi Cepat Mobile"
                className={cn(
                    'no-print fixed inset-x-0 bottom-0 z-30 grid border-t border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur lg:hidden',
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
                                'flex min-h-[58px] flex-col items-center justify-center gap-1 px-1 text-[11px] font-medium',
                                active ? 'text-[var(--accent)] font-semibold' : 'text-[var(--text-2)]',
                            )}
                        >
                            <Icon className="h-4.5 w-4.5" />
                            <span className="max-w-[72px] truncate">{item.shortLabel}</span>
                        </Link>
                    );
                })}
                {hasMoreNav && (
                    <button
                        type="button"
                        onClick={() => setMobileDrawerOpen(true)}
                        className="flex min-h-[58px] flex-col items-center justify-center gap-1 px-1 text-[11px] font-medium text-[var(--text-2)] hover:text-[var(--accent)]"
                    >
                        <Menu className="h-4.5 w-4.5" />
                        <span>Lainnya</span>
                    </button>
                )}
            </nav>

            <ConfirmDialog
                open={idleWarningOpen}
                title="Peringatan Batas Sesi Idle (30 Menit)"
                description="Sesi SSO OIDC Anda tidak aktif selama 28 menit dan akan berakhir otomatis dalam 2 menit sesuai kebijakan keamanan. Perpanjang sesi sekarang untuk melanjutkan aktivitas."
                confirmLabel="Perpanjang Sesi SSO"
                onConfirm={() => {
                    void handleExtendSession();
                }}
                onCancel={handleDismissIdleWarning}
            />
        </div>
    );
}
