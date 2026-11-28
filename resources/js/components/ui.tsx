import React from 'react';
import { createPortal } from 'react-dom';
import { Link } from '@inertiajs/react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { Check, ChevronDown, ChevronRight, Search, ShieldAlert, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export function cn(...inputs: ClassValue[]) {
    return twMerge(clsx(inputs));
}

type StatusTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'accent';

const STATUS_MAP: Record<string, { label: string; tone: StatusTone }> = {
    disetujui: { label: 'Disetujui', tone: 'success' },
    diajukan: { label: 'Menunggu Validasi', tone: 'warning' },
    perlu_revisi: { label: 'Perlu Revisi', tone: 'danger' },
    draf: { label: 'Draf', tone: 'neutral' },
    tepat_waktu: { label: 'Tepat Waktu', tone: 'info' },
    terlambat: { label: 'Terlambat', tone: 'warning' },
    dinilai: { label: 'Dinilai', tone: 'success' },
    belum_kumpul: { label: 'Belum Kumpul', tone: 'warning' },
    terlewat: { label: 'Melewati Tenggat', tone: 'danger' },
    siap_dikerjakan: { label: 'Siap Dikerjakan', tone: 'accent' },
    sedang_mengerjakan: { label: 'Sedang Berlangsung', tone: 'info' },
    selesai_otomatis: { label: 'Selesai (Otomatis)', tone: 'success' },
    perlu_koreksi_esai: { label: 'Menunggu Koreksi Esai', tone: 'warning' },
    hadir: { label: 'Hadir', tone: 'success' },
    izin: { label: 'Izin', tone: 'info' },
    sakit: { label: 'Sakit', tone: 'warning' },
    alpa: { label: 'Alpa', tone: 'danger' },
    normal: { label: 'Normal', tone: 'success' },
    pantau: { label: 'Perlu Pantauan', tone: 'warning' },
    prioritas: { label: 'Prioritas PA', tone: 'danger' },
    aktif: { label: 'Aktif', tone: 'success' },
    nonaktif: { label: 'Nonaktif', tone: 'neutral' },
    berhasil: { label: 'Berhasil', tone: 'success' },
    duplikat: { label: 'Duplikat Dilewati', tone: 'warning' },
    gagal: { label: 'Gagal Validasi', tone: 'danger' },
};

const TONE_CLASSES: Record<StatusTone, string> = {
    neutral: 'bg-[var(--surface-2)] text-[var(--text-2)] border-[var(--border)]',
    info: 'bg-[var(--info-soft)] text-[var(--info)] border-[color-mix(in_srgb,var(--info)_25%,transparent)]',
    success: 'bg-[var(--success-soft)] text-[var(--success)] border-[color-mix(in_srgb,var(--success)_25%,transparent)]',
    warning: 'bg-[var(--warning-soft)] text-[var(--warning)] border-[color-mix(in_srgb,var(--warning)_25%,transparent)]',
    danger: 'bg-[var(--danger-soft)] text-[var(--danger)] border-[color-mix(in_srgb,var(--danger)_25%,transparent)]',
    accent: 'bg-[var(--accent-soft)] text-[var(--accent)] border-[color-mix(in_srgb,var(--accent)_25%,transparent)]',
};

const COURSE_PALETTES = [
    { bar: 'bg-blue-600', soft: 'bg-blue-600/10 text-blue-700 dark:text-blue-400', ring: '#2563eb' },
    { bar: 'bg-emerald-600', soft: 'bg-emerald-600/10 text-emerald-700 dark:text-emerald-400', ring: '#059669' },
    { bar: 'bg-amber-600', soft: 'bg-amber-600/10 text-amber-700 dark:text-amber-400', ring: '#d97706' },
    { bar: 'bg-cyan-600', soft: 'bg-cyan-600/10 text-cyan-700 dark:text-cyan-400', ring: '#0891b2' },
];

export function getCourseTone(code: string) {
    let hash = 0;
    for (let i = 0; i < code.length; i++) {
        hash = (hash * 31 + code.charCodeAt(i)) % 997;
    }
    return COURSE_PALETTES[hash % COURSE_PALETTES.length];
}

export function getInitials(name: string): string {
    return name
        .replace(/,.*$/, '')
        .split(/\s+/)
        .filter((part) => part && !/^(Dr\.|Ir\.|M\.T\.|M\.Kom\.|S\.Kom\.|S\.T\.)$/i.test(part))
        .slice(0, 2)
        .map((p) => p[0]?.toUpperCase() ?? '')
        .join('') || 'PM';
}

export function UserAvatar({
    name,
    avatarUrl,
    size = 'md',
    className,
}: {
    name: string;
    avatarUrl?: string | null;
    size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
    className?: string;
}) {
    const [imgFailed, setImgFailed] = React.useState(false);

    React.useEffect(() => {
        setImgFailed(false);
    }, [avatarUrl]);

    const sizeCls: Record<typeof size, string> = {
        xs: 'h-6 w-6 rounded-md text-[10px]',
        sm: 'h-8 w-8 rounded-lg text-[11px]',
        md: 'h-9 w-9 rounded-lg text-xs',
        lg: 'h-12 w-12 rounded-xl text-sm',
        xl: 'h-16 w-16 rounded-2xl text-lg',
    };

    if (avatarUrl && !imgFailed) {
        return (
            <img
                src={avatarUrl}
                alt={name}
                onError={() => setImgFailed(true)}
                className={cn(
                    'shrink-0 border border-[var(--border)] bg-[var(--surface-2)] object-cover',
                    sizeCls[size],
                    className,
                )}
            />
        );
    }

    return (
        <span
            aria-label={name}
            className={cn(
                'flex shrink-0 items-center justify-center bg-[var(--accent-soft)] font-mono font-bold text-[var(--accent)]',
                sizeCls[size],
                className,
            )}
        >
            {getInitials(name)}
        </span>
    );
}

export function StatusBadge({ status, labelOverride }: { status: string; labelOverride?: string }) {
    const mapped = STATUS_MAP[status] ?? { label: status, tone: 'neutral' as StatusTone };
    return (
        <span
            className={cn(
                'inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap',
                TONE_CLASSES[mapped.tone],
            )}
        >
            {labelOverride ?? mapped.label}
        </span>
    );
}

export function StatCard({
    label,
    value,
    sub,
    tone = 'default',
    icon: Icon,
    href,
}: {
    label: string;
    value: string | number;
    sub?: string;
    tone?: 'default' | 'info' | 'warning' | 'success';
    icon?: LucideIcon;
    href?: string;
}) {
    const iconTone =
        tone === 'warning'
            ? 'bg-[var(--warning-soft)] text-[var(--warning)]'
            : tone === 'info'
                ? 'bg-[var(--info-soft)] text-[var(--info)]'
                : tone === 'success'
                    ? 'bg-[var(--success-soft)] text-[var(--success)]'
                    : 'bg-[var(--surface-2)] text-[var(--text-2)]';

    const borderHighlight =
        tone === 'warning'
            ? 'border-t-2 border-t-[var(--warning)]'
            : tone === 'info'
                ? 'border-t-2 border-t-[var(--info)]'
                : tone === 'success'
                    ? 'border-t-2 border-t-[var(--success)]'
                    : '';

    const content = (
        <>
            <div className="flex items-start justify-between gap-2">
                <span className="text-[11.5px] font-medium text-[var(--text-2)] group-hover:text-[var(--text)] sm:text-[12px]">
                    {label}
                </span>
                {Icon && (
                    <span className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-transform group-hover:scale-105', iconTone)}>
                        <Icon className="h-3.5 w-3.5" />
                    </span>
                )}
            </div>
            <div className="mt-2 sm:mt-2.5">
                <div className="text-xl font-semibold tracking-tight text-[var(--text)] tabular-nums sm:text-2xl">{value}</div>
                <div className="mt-0.5 flex items-center justify-between gap-1 sm:mt-1">
                    {sub ? <p className="truncate text-[11px] text-[var(--text-3)]">{sub}</p> : <span />}
                    {href && (
                        <span className="shrink-0 text-[11px] font-medium text-[var(--accent)] opacity-75 transition-all group-hover:translate-x-0.5 group-hover:opacity-100">
                            Buka →
                        </span>
                    )}
                </div>
            </div>
        </>
    );

    if (href) {
        return (
            <Link
                href={href}
                className={cn(
                    'card-surface interactive-card group flex min-h-[100px] min-w-0 flex-col justify-between rounded-xl p-3.5 sm:min-h-[112px] sm:p-4',
                    borderHighlight,
                )}
            >
                {content}
            </Link>
        );
    }

    return (
        <div
            className={cn(
                'card-surface flex min-h-[100px] min-w-0 flex-col justify-between rounded-xl p-3.5 sm:min-h-[112px] sm:p-4',
                borderHighlight,
            )}
        >
            {content}
        </div>
    );
}

export function SectionCard({
    title,
    subtitle,
    action,
    children,
    className,
    bodyClassName,
}: {
    title?: string;
    subtitle?: string;
    action?: React.ReactNode;
    children: React.ReactNode;
    className?: string;
    bodyClassName?: string;
}) {
    return (
        <section className={cn('card-surface w-full min-w-0 overflow-hidden rounded-xl', className)}>
            {(title || action) && (
                <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--border)] bg-[var(--surface-2)]/45 px-3.5 py-2.5 sm:gap-3 sm:px-5 sm:py-3">
                    <div className="min-w-0 flex-1">
                        {title && <h2 className="truncate text-[13.5px] font-semibold text-[var(--text)]">{title}</h2>}
                        {subtitle && <p className="mt-0.5 text-[11px] leading-snug text-[var(--text-3)] sm:text-[11.5px]">{subtitle}</p>}
                    </div>
                    {action && <div className="flex max-w-full flex-wrap items-center gap-2">{action}</div>}
                </div>
            )}
            <div className={cn('min-w-0 p-3.5 sm:p-5', bodyClassName)}>{children}</div>
        </section>
    );
}

export function PageHeader({
    eyebrow,
    title,
    description,
    breadcrumbs,
    actions,
}: {
    eyebrow?: string;
    title: string;
    description?: string;
    breadcrumbs?: Array<{ label: string; href?: string }>;
    actions?: React.ReactNode;
}) {
    return (
        <div className="flex w-full min-w-0 flex-col gap-2.5 sm:flex-row sm:items-end sm:justify-between sm:gap-3">
            <div className="min-w-0">
                {breadcrumbs && breadcrumbs.length > 0 && (
                    <nav className="mb-1 flex flex-wrap items-center gap-1 text-[11px] text-[var(--text-3)] sm:mb-1.5" aria-label="Breadcrumb">
                        {breadcrumbs.map((b, idx) => (
                            <React.Fragment key={idx}>
                                {idx > 0 && <ChevronRight className="h-3 w-3" />}
                                {b.href ? (
                                    <Link href={b.href} className="hover:text-[var(--accent)]">
                                        {b.label}
                                    </Link>
                                ) : (
                                    <span className="font-medium text-[var(--text-2)]">{b.label}</span>
                                )}
                            </React.Fragment>
                        ))}
                    </nav>
                )}
                {eyebrow && (
                    <div className="font-mono text-[10.5px] font-medium tracking-wider text-[var(--accent)] uppercase sm:text-[11px]">
                        {eyebrow}
                    </div>
                )}
                <h1 className="mt-0.5 text-lg font-semibold tracking-tight text-[var(--text)] sm:text-2xl">{title}</h1>
                {description && <p className="mt-1 max-w-2xl text-xs leading-relaxed text-[var(--text-2)] sm:text-[13px]">{description}</p>}
            </div>
            {actions && <div className="flex max-w-full flex-wrap items-center gap-2">{actions}</div>}
        </div>
    );
}

export function ProgressRing({ percent, color = '#1d4ed8', size = 44 }: { percent: number; color?: string; size?: number }) {
    const stroke = 4;
    const radius = (size - stroke) / 2;
    const circumference = 2 * Math.PI * radius;
    const clamped = Math.max(0, Math.min(100, percent));
    const offset = circumference - (clamped / 100) * circumference;

    return (
        <div className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
            <svg width={size} height={size} className="-rotate-90">
                <circle
                    cx={size / 2}
                    cy={size / 2}
                    r={radius}
                    fill="none"
                    stroke="var(--surface-3)"
                    strokeWidth={stroke}
                />
                <circle
                    cx={size / 2}
                    cy={size / 2}
                    r={radius}
                    fill="none"
                    stroke={color}
                    strokeWidth={stroke}
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={offset}
                    className="transition-all duration-300"
                />
            </svg>
            <span className="absolute font-mono text-[10px] font-semibold tabular-nums text-[var(--text)]">
                {clamped}%
            </span>
        </div>
    );
}

export function GradeDistributionBars({ distribution }: { distribution: Record<string, number> }) {
    const maxVal = Math.max(1, ...Object.values(distribution));
    return (
        <div className="flex items-end gap-2 pt-1">
            {Object.entries(distribution).map(([letter, count]) => {
                const heightPct = Math.max(10, Math.round((count / maxVal) * 100));
                return (
                    <div key={letter} className="flex flex-1 flex-col items-center gap-1">
                        <span className="font-mono text-[10px] text-[var(--text-3)] tabular-nums">{count}</span>
                        <div className="flex h-10 w-full items-end rounded bg-[var(--surface-2)] p-0.5">
                            <div
                                className="w-full rounded-sm bg-[var(--accent)] transition-all"
                                style={{ height: `${count === 0 ? 8 : heightPct}%`, opacity: count === 0 ? 0.2 : 1 }}
                            />
                        </div>
                        <span className="font-mono text-[10px] font-semibold text-[var(--text-2)]">{letter}</span>
                    </div>
                );
            })}
        </div>
    );
}

export function ConfirmDialog({
    open,
    title,
    description,
    confirmLabel = 'Konfirmasi',
    danger = false,
    onConfirm,
    onCancel,
}: {
    open: boolean;
    title: string;
    description: string;
    confirmLabel?: string;
    danger?: boolean;
    onConfirm: () => void;
    onCancel: () => void;
}) {
    if (!open) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div className="fixed inset-0 bg-black/50 backdrop-blur-[2px]" onClick={onCancel} />
            <div className="relative z-10 w-full max-w-md rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-2xl">
                <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                        <span
                            className={cn(
                                'flex h-8 w-8 items-center justify-center rounded-lg',
                                danger ? 'bg-[var(--danger-soft)] text-[var(--danger)]' : 'bg-[var(--accent-soft)] text-[var(--accent)]',
                            )}
                        >
                            <ShieldAlert className="h-4 w-4" />
                        </span>
                        <h3 className="text-sm font-semibold text-[var(--text)]">{title}</h3>
                    </div>
                    <button
                        type="button"
                        onClick={onCancel}
                        className="rounded p-1 text-[var(--text-3)] hover:bg-[var(--surface-2)]"
                    >
                        <X className="h-4 w-4" />
                    </button>
                </div>
                <p className="mt-3 text-xs leading-relaxed text-[var(--text-2)]">{description}</p>
                <div className="mt-5 flex justify-end gap-2">
                    <button
                        type="button"
                        onClick={onCancel}
                        className="h-9 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3.5 text-xs font-medium text-[var(--text-2)] hover:bg-[var(--surface-2)]"
                    >
                        Batal
                    </button>
                    <button
                        type="button"
                        onClick={onConfirm}
                        className={cn(
                            'h-9 rounded-md px-4 text-xs font-medium text-white',
                            danger ? 'bg-[var(--danger)]' : 'bg-[var(--accent)] hover:bg-[var(--accent-hover)]',
                        )}
                    >
                        {confirmLabel}
                    </button>
                </div>
            </div>
        </div>
    );
}

export function getXsrfToken(): string {
    const match = document.cookie.match(/(?:^|;\s*)XSRF-TOKEN=([^;]*)/);
    return match ? decodeURIComponent(match[1]) : '';
}

export function formatDateTimeId(iso: string | null | undefined): string {
    if (!iso) return '-';
    return new Intl.DateTimeFormat('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    }).format(new Date(iso));
}

export function formatDateId(iso: string | null | undefined): string {
    if (!iso) return '-';
    return new Intl.DateTimeFormat('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
    }).format(new Date(iso));
}

export function extractYouTubeEmbedUrl(url: string | null | undefined): string | null {
    if (!url) return null;
    const trimmed = url.trim();
    const match = trimmed.match(
        /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/,
    );
    if (!match?.[1]) return null;
    return `https://www.youtube.com/embed/${match[1]}?rel=0`;
}

interface ParsedOption {
    value: string;
    label: string;
    disabled: boolean;
}

function extractNodeText(node: React.ReactNode): string {
    if (node === null || node === undefined || typeof node === 'boolean') return '';
    if (typeof node === 'string' || typeof node === 'number') return String(node);
    if (Array.isArray(node)) return node.map(extractNodeText).join('');
    if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
        return extractNodeText(node.props.children);
    }
    return '';
}

function collectSelectOptions(children: React.ReactNode, acc: ParsedOption[] = []): ParsedOption[] {
    React.Children.forEach(children, (child) => {
        if (!React.isValidElement(child)) return;
        const props = child.props as {
            value?: string | number;
            disabled?: boolean;
            children?: React.ReactNode;
        };
        if (child.type === 'option') {
            const label = extractNodeText(props.children).trim();
            const val = props.value !== undefined ? String(props.value) : label;
            acc.push({
                value: val,
                label: label || val,
                disabled: Boolean(props.disabled),
            });
        } else if (props?.children) {
            collectSelectOptions(props.children, acc);
        }
    });
    return acc;
}

export interface CustomSelectProps {
    value?: string | number;
    onChange?: (e: React.ChangeEvent<HTMLSelectElement>) => void;
    disabled?: boolean;
    className?: string;
    placeholder?: string;
    'aria-label'?: string;
    children?: React.ReactNode;
}

export function Select({
    value,
    onChange,
    disabled = false,
    className,
    placeholder = 'Pilih opsi...',
    'aria-label': ariaLabel,
    children,
}: CustomSelectProps) {
    const [open, setOpen] = React.useState(false);
    const [query, setQuery] = React.useState('');
    const [coords, setCoords] = React.useState<{
        top: number;
        left: number;
        width: number;
        placeAbove: boolean;
    }>({ top: 0, left: 0, width: 200, placeAbove: false });

    const triggerRef = React.useRef<HTMLButtonElement>(null);
    const menuRef = React.useRef<HTMLDivElement>(null);

    const options = React.useMemo(() => collectSelectOptions(children), [children]);
    const strValue = value !== undefined && value !== null ? String(value) : '';
    const selectedOption = options.find((o) => o.value === strValue) ?? options[0] ?? null;

    const updatePosition = React.useCallback(() => {
        const el = triggerRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const spaceBelow = window.innerHeight - rect.bottom;
        const spaceAbove = rect.top;
        const placeAbove = spaceBelow < 240 && spaceAbove > spaceBelow;
        setCoords({
            top: placeAbove ? rect.top - 6 : rect.bottom + 6,
            left: Math.max(8, Math.min(rect.left, window.innerWidth - Math.max(rect.width, 220) - 8)),
            width: Math.max(rect.width, 160),
            placeAbove,
        });
    }, []);

    React.useEffect(() => {
        if (!open) return;
        updatePosition();

        const handleOutside = (e: MouseEvent) => {
            const target = e.target as Node;
            if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
            setOpen(false);
        };
        const handleKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setOpen(false);
        };
        const handleScroll = (e: Event) => {
            if (menuRef.current?.contains(e.target as Node)) return;
            updatePosition();
        };

        document.addEventListener('mousedown', handleOutside);
        document.addEventListener('keydown', handleKey);
        window.addEventListener('scroll', handleScroll, true);
        window.addEventListener('resize', updatePosition);
        return () => {
            document.removeEventListener('mousedown', handleOutside);
            document.removeEventListener('keydown', handleKey);
            window.removeEventListener('scroll', handleScroll, true);
            window.removeEventListener('resize', updatePosition);
        };
    }, [open, updatePosition]);

    const visibleOptions = React.useMemo(() => {
        const q = query.trim().toLowerCase();
        if (!q) return options;
        return options.filter((o) => o.label.toLowerCase().includes(q) || o.value.toLowerCase().includes(q));
    }, [options, query]);

    const handleSelect = (opt: ParsedOption) => {
        if (opt.disabled) return;
        if (onChange) {
            const syntheticEvent = {
                target: { value: opt.value },
                currentTarget: { value: opt.value },
            } as React.ChangeEvent<HTMLSelectElement>;
            onChange(syntheticEvent);
        }
        setOpen(false);
        setQuery('');
    };

    return (
        <>
            <button
                ref={triggerRef}
                type="button"
                disabled={disabled}
                aria-haspopup="listbox"
                aria-expanded={open}
                aria-label={ariaLabel}
                onClick={() => {
                    if (disabled) return;
                    setQuery('');
                    setOpen((prev) => !prev);
                }}
                className={cn(
                    'inline-flex h-9 items-center justify-between gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-left text-xs font-medium text-[var(--text)] shadow-2xs transition-colors hover:border-[var(--accent)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)] disabled:cursor-not-allowed disabled:opacity-60',
                    open && 'border-[var(--accent)] ring-2 ring-[var(--accent-soft)]',
                    className,
                )}
            >
                <span className="min-w-0 flex-1 truncate">
                    {selectedOption ? selectedOption.label : placeholder}
                </span>
                <ChevronDown
                    className={cn(
                        'h-3.5 w-3.5 shrink-0 text-[var(--text-3)] transition-transform duration-150',
                        open && 'rotate-180 text-[var(--accent)]',
                    )}
                />
            </button>

            {open &&
                typeof document !== 'undefined' &&
                createPortal(
                    <div
                        ref={menuRef}
                        role="listbox"
                        style={{
                            position: 'fixed',
                            top: coords.top,
                            left: coords.left,
                            minWidth: coords.width,
                            maxWidth: 'min(92vw, 420px)',
                            transform: coords.placeAbove ? 'translateY(-100%)' : undefined,
                            zIndex: 9999,
                        }}
                        className="overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] p-1.5 text-[var(--text)] shadow-[var(--shadow-elevated)]"
                    >
                        {options.length >= 8 && (
                            <div className="mb-1.5 border-b border-[var(--border)] px-1 pb-1.5">
                                <div className="relative">
                                    <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-[var(--text-3)]" />
                                    <input
                                        type="text"
                                        autoFocus
                                        value={query}
                                        onChange={(e) => setQuery(e.target.value)}
                                        placeholder="Cari opsi..."
                                        className="h-7.5 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] pr-2.5 pl-8 text-xs text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
                                    />
                                </div>
                            </div>
                        )}
                        <div className="max-h-60 space-y-0.5 overflow-y-auto">
                            {visibleOptions.length === 0 ? (
                                <div className="px-3 py-2 text-center text-[11px] text-[var(--text-3)]">
                                    Opsi tidak ditemukan
                                </div>
                            ) : (
                                visibleOptions.map((opt) => {
                                    const isSelected = selectedOption?.value === opt.value;
                                    return (
                                        <button
                                            key={`${opt.value}-${opt.label}`}
                                            type="button"
                                            role="option"
                                            aria-selected={isSelected}
                                            disabled={opt.disabled}
                                            onClick={() => handleSelect(opt)}
                                            className={cn(
                                                'flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors',
                                                opt.disabled
                                                    ? 'cursor-not-allowed opacity-45'
                                                    : isSelected
                                                        ? 'bg-[var(--accent-soft)] font-semibold text-[var(--accent)]'
                                                        : 'text-[var(--text)] hover:bg-[var(--surface-2)] hover:text-[var(--accent)]',
                                            )}
                                        >
                                            <span className="truncate">{opt.label}</span>
                                            {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />}
                                        </button>
                                    );
                                })
                            )}
                        </div>
                    </div>,
                    document.body,
                )}
        </>
    );
}
