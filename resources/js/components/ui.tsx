import React from 'react';
import { createPortal } from 'react-dom';
import { Link } from '@inertiajs/react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { ArrowLeft, Check, ChevronDown, ChevronLeft, ChevronRight, Search, ShieldAlert, X } from 'lucide-react';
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
    menunggu_rilis: { label: 'Menunggu Rilis', tone: 'info' },
    dikumpulkan: { label: 'Dikumpulkan', tone: 'info' },
    belum: { label: 'Belum Kumpul', tone: 'warning' },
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
    libur: { label: 'Libur', tone: 'warning' },
    ditolak: { label: 'Ditolak', tone: 'danger' },
    menunggu: { label: 'Menunggu', tone: 'warning' },
    berhasil: { label: 'Berhasil', tone: 'success' },
    diperbarui: { label: 'Diperbarui', tone: 'info' },
    duplikat: { label: 'Duplikat Dilewati', tone: 'warning' },
    gagal: { label: 'Gagal Validasi', tone: 'danger' },
};

const TONE_CLASSES: Record<StatusTone, string> = {
    neutral: 'bg-[var(--surface-2)] text-[var(--text-2)] border-[var(--border)]',
    info: 'bg-[var(--info-soft)] text-[var(--info)] border-[color-mix(in_srgb,var(--info)_25%,transparent)]',
    success: 'bg-[var(--success-soft)] text-[var(--success)] border-[color-mix(in_srgb,var(--success)_25%,transparent)]',
    warning: 'bg-[var(--warning-soft)] text-[var(--warning)] border-[color-mix(in_srgb,var(--warning)_25%,transparent)]',
    danger: 'bg-[var(--danger-soft)] text-[var(--danger)] border-[color-mix(in_srgb,var(--danger)_25%,transparent)]',
    accent: 'bg-[var(--accent-soft)] text-[var(--accent-fg)] border-[color-mix(in_srgb,var(--accent)_25%,transparent)]',
};

/** Crisp monochrome academic badge for class codes without per-course color noise. */
export function CourseCodeBadge({ code, className }: { code: string; className?: string }) {
    return (
        <span
            className={cn(
                'inline-flex items-center rounded-md border border-[var(--border-strong)] bg-[var(--surface-2)]/80 px-2 py-0.5 font-mono text-[11px] font-semibold tracking-wide text-[var(--text)]',
                className,
            )}
        >
            {code}
        </span>
    );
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
                'flex shrink-0 items-center justify-center bg-[var(--accent-soft)] font-mono font-bold text-[var(--accent-fg)]',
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
    const iconTint =
        tone === 'warning'
            ? 'text-[var(--warning)]'
            : tone === 'info'
                ? 'text-[var(--info)]'
                : tone === 'success'
                    ? 'text-[var(--success)]'
                    : 'text-[var(--text-3)]';

    const valueTint =
        tone === 'warning'
            ? 'text-[var(--warning)]'
            : tone === 'success'
                ? 'text-[var(--success)]'
                : 'text-[var(--text)]';

    const content = (
        <>
            <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[var(--text-2)]">{label}</span>
                {Icon && <Icon className={cn('h-4 w-4 shrink-0', iconTint)} />}
            </div>
            <div className="mt-2 sm:mt-2.5">
                <div className={cn('text-2xl font-semibold tracking-tight tabular-nums sm:text-[26px]', valueTint)}>
                    {value}
                </div>
                <div className="mt-1 flex items-center justify-between gap-2">
                    {sub ? <p className="truncate text-[11.5px] text-[var(--text-3)]">{sub}</p> : <span />}
                    {href && (
                        <span className="shrink-0 text-[11px] font-medium text-[var(--accent-fg)]">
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
                className="card-surface interactive-card group flex h-full min-h-[100px] min-w-0 flex-col justify-between rounded-xl p-3.5 sm:min-h-[110px] sm:p-4"
            >
                {content}
            </Link>
        );
    }

    return (
        <div className="card-surface flex h-full min-h-[100px] min-w-0 flex-col justify-between rounded-xl p-3.5 sm:min-h-[110px] sm:p-4">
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
                <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--border)] px-4 py-3 sm:gap-3 sm:px-5 sm:py-3.5">
                    <div className="min-w-0 flex-1">
                        {title && <h2 className="truncate text-sm font-semibold text-[var(--text)]">{title}</h2>}
                        {subtitle && <p className="mt-0.5 text-xs leading-snug text-[var(--text-3)]">{subtitle}</p>}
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
    showDescription = true,
}: {
    eyebrow?: string;
    title: string;
    description?: string;
    breadcrumbs?: Array<{ label: string; href?: string }>;
    actions?: React.ReactNode;
    showDescription?: boolean;
}) {
    const showBreadcrumbs = Boolean(breadcrumbs && breadcrumbs.length >= 2);
    const parentCrumb =
        showBreadcrumbs && breadcrumbs && breadcrumbs.length >= 2
            ? breadcrumbs[breadcrumbs.length - 2]
            : null;
    const currentCrumb =
        showBreadcrumbs && breadcrumbs && breadcrumbs.length >= 1
            ? breadcrumbs[breadcrumbs.length - 1]
            : null;

    return (
        <div className="border-b border-[var(--border)] pb-3">
            {showBreadcrumbs && breadcrumbs && (
                <>
                    {/* Mobile: Clear Back Button + Active Class/Item Label */}
                    <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 sm:hidden">
                        {parentCrumb?.href ? (
                            <Link
                                href={parentCrumb.href}
                                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                            >
                                <ArrowLeft className="h-3.5 w-3.5 text-[var(--text-2)]" />
                                <span>{parentCrumb.label}</span>
                            </Link>
                        ) : (
                            <span />
                        )}
                        {currentCrumb && (
                            <span className="rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1 font-mono text-[11px] font-semibold text-[var(--text-2)]">
                                {currentCrumb.label}
                            </span>
                        )}
                    </div>

                    {/* Desktop/Tablet: Clear Readable Hierarchy Bar */}
                    <nav
                        className="mb-2 hidden flex-wrap items-center gap-1.5 text-xs text-[var(--text-3)] sm:inline-flex"
                        aria-label="Breadcrumb"
                    >
                        {breadcrumbs.map((b, idx) => (
                            <React.Fragment key={idx}>
                                {idx > 0 && <ChevronRight className="h-3.5 w-3.5 text-[var(--text-3)]/70" />}
                                {b.href ? (
                                    <Link
                                        href={b.href}
                                        className="rounded px-1.5 py-0.5 font-medium text-[var(--text-2)] transition-colors hover:bg-[var(--surface-2)] hover:text-[var(--accent-fg)]"
                                    >
                                        {b.label}
                                    </Link>
                                ) : (
                                    <span className="rounded-md bg-[var(--surface-2)] px-2 py-0.5 font-mono text-[11.5px] font-semibold text-[var(--text)]">
                                        {b.label}
                                    </span>
                                )}
                            </React.Fragment>
                        ))}
                    </nav>
                </>
            )}

            <div className="flex w-full min-w-0 flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                <div className="min-w-0 flex-1">
                    {eyebrow && (
                        <div className="mb-1 text-[11px] font-semibold tracking-wider text-[var(--accent-fg)] uppercase">{eyebrow}</div>
                    )}
                    <h1 className="text-lg font-semibold tracking-tight text-[var(--text)] sm:text-xl">{title}</h1>
                    {showDescription && description && (
                        <p className="mt-1 max-w-2xl text-xs leading-relaxed text-[var(--text-2)]">{description}</p>
                    )}
                </div>

                {actions && <div className="flex max-w-full shrink-0 flex-wrap items-center gap-2">{actions}</div>}
            </div>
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
    const entries = Object.entries(distribution);
    const maxVal = Math.max(1, ...Object.values(distribution));
    const barColor = (letter: string) => {
        if (letter === 'A' || letter === 'AB') return 'bg-[var(--success)]';
        if (letter === 'B' || letter === 'BC') return 'bg-[var(--accent)]';
        if (letter === 'C') return 'bg-[var(--warning)]';
        if (letter === 'D' || letter === 'E') return 'bg-[var(--danger)]';
        return 'bg-[var(--accent)]';
    };

    return (
        <div className="flex items-end gap-1.5 pt-1">
            {entries.map(([letter, count]) => {
                const heightPct = Math.max(16, Math.round((count / maxVal) * 100));
                return (
                    <div
                        key={letter}
                        title={`${letter}: ${count} mahasiswa`}
                        className="flex flex-1 flex-col items-center gap-1"
                    >
                        <span
                            className={cn(
                                'font-mono text-[10px] tabular-nums',
                                count > 0 ? 'font-semibold text-[var(--text)]' : 'text-[var(--text-3)]',
                            )}
                        >
                            {count}
                        </span>
                        <div className="flex h-10 w-full items-end rounded-md bg-[var(--surface-2)]/80 p-0.5">
                            <div
                                className={cn('w-full rounded-[3px] transition-all', count > 0 ? barColor(letter) : 'bg-[var(--border)]')}
                                style={{ height: `${count === 0 ? 10 : heightPct}%`, opacity: count === 0 ? 0.55 : 0.92 }}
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
    loading = false,
    onConfirm,
    onCancel,
}: {
    open: boolean;
    title: string;
    description: string;
    confirmLabel?: string;
    danger?: boolean;
    loading?: boolean;
    onConfirm: () => void;
    onCancel: () => void;
}) {
    const titleId = React.useId();

    React.useEffect(() => {
        if (!open) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && !loading) {
                onCancel();
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [open, loading, onCancel]);

    if (!open) return null;

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
            <div
                className="fixed inset-0 bg-black/50 backdrop-blur-sm"
                onClick={() => {
                    if (!loading) onCancel();
                }}
            />
            <div className="popover-surface relative z-10 w-full max-w-md rounded-xl border p-5">
                <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                        <span
                            className={cn(
                                'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                                danger ? 'bg-[var(--danger-soft)] text-[var(--danger)]' : 'bg-[var(--accent-soft)] text-[var(--accent-fg)]',
                            )}
                        >
                            <ShieldAlert className="h-4 w-4" />
                        </span>
                        <h3 id={titleId} className="text-sm font-semibold text-[var(--text)]">
                            {title}
                        </h3>
                    </div>
                    <button
                        type="button"
                        disabled={loading}
                        aria-label="Tutup dialog"
                        onClick={onCancel}
                        className="rounded p-1 text-[var(--text-3)] hover:bg-[var(--surface-2)] disabled:opacity-50"
                    >
                        <X className="h-4 w-4" />
                    </button>
                </div>
                <p className="mt-3 text-xs leading-relaxed text-[var(--text-2)]">{description}</p>
                <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                    <button
                        type="button"
                        autoFocus
                        disabled={loading}
                        onClick={onCancel}
                        className="h-9 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3.5 text-xs font-medium text-[var(--text-2)] hover:bg-[var(--surface-2)] disabled:opacity-50"
                    >
                        Batal
                    </button>
                    <button
                        type="button"
                        disabled={loading}
                        onClick={onConfirm}
                        className={cn(
                            'h-9 rounded-md px-4 text-xs font-medium text-white disabled:opacity-60',
                            danger ? 'bg-[var(--danger)] hover:opacity-90' : 'bg-[var(--accent)] hover:bg-[var(--accent-hover)]',
                        )}
                    >
                        {loading ? 'Memproses...' : confirmLabel}
                    </button>
                </div>
            </div>
        </div>
    );
}

export function EmptyState({
    icon: Icon,
    title,
    description,
    action,
    className,
}: {
    icon?: LucideIcon;
    title: string;
    description?: string;
    action?: React.ReactNode;
    className?: string;
}) {
    return (
        <div
            className={cn(
                'flex flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border)] bg-[var(--bg)]/60 px-4 py-8 text-center',
                className,
            )}
        >
            {Icon && (
                <span className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text-3)]">
                    <Icon className="h-5 w-5" />
                </span>
            )}
            <p className="text-xs font-semibold text-[var(--text)]">{title}</p>
            {description && <p className="mt-1 max-w-md text-[11.5px] leading-relaxed text-[var(--text-3)]">{description}</p>}
            {action && <div className="mt-3.5">{action}</div>}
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
    group?: string;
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

function collectSelectOptions(
    children: React.ReactNode,
    acc: ParsedOption[] = [],
    currentGroup?: string,
): ParsedOption[] {
    React.Children.forEach(children, (child) => {
        if (!React.isValidElement(child)) return;
        const props = child.props as {
            value?: string | number;
            label?: string;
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
                group: currentGroup,
            });
        } else if (child.type === 'optgroup' && props?.children) {
            collectSelectOptions(props.children, acc, props.label ? String(props.label) : currentGroup);
        } else if (props?.children) {
            collectSelectOptions(props.children, acc, currentGroup);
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
        const menuWidth = Math.min(Math.max(rect.width, 112), window.innerWidth - 16);
        setCoords({
            top: placeAbove ? rect.top - 6 : rect.bottom + 6,
            left: Math.max(8, Math.min(rect.left, window.innerWidth - menuWidth - 8)),
            width: menuWidth,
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
            if (e.key === 'Escape') {
                setOpen(false);
                triggerRef.current?.focus();
            } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                const buttons = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('button[role="option"]:not(:disabled)') ?? []);
                if (buttons.length === 0) return;
                e.preventDefault();
                const currentIdx = buttons.findIndex((b) => b === document.activeElement);
                const nextIdx =
                    e.key === 'ArrowDown'
                        ? (currentIdx + 1) % buttons.length
                        : (currentIdx - 1 + buttons.length) % buttons.length;
                buttons[nextIdx]?.focus();
            }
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
        return options.filter(
            (o) =>
                o.label.toLowerCase().includes(q) ||
                o.value.toLowerCase().includes(q) ||
                (o.group ?? '').toLowerCase().includes(q),
        );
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
        triggerRef.current?.focus();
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
                        open && 'rotate-180 text-[var(--accent-fg)]',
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
                        className="popover-surface overflow-hidden rounded-xl border p-1.5 text-[var(--text)]"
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
                                visibleOptions.map((opt, idx) => {
                                    const isSelected = selectedOption?.value === opt.value;
                                    const prevGroup = idx > 0 ? visibleOptions[idx - 1]?.group : undefined;
                                    const showGroupHeader = Boolean(opt.group) && opt.group !== prevGroup;
                                    return (
                                        <React.Fragment key={`${opt.group ?? ''}-${opt.value}-${opt.label}`}>
                                            {showGroupHeader && (
                                                <div
                                                    className={cn(
                                                        'px-2.5 pt-2 pb-1 text-[10px] font-semibold tracking-wide text-[var(--text-3)] uppercase',
                                                        idx > 0 && 'mt-1 border-t border-[var(--border)]',
                                                    )}
                                                >
                                                    {opt.group}
                                                </div>
                                            )}
                                            <button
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
                                                            ? 'bg-[var(--accent-soft)] font-semibold text-[var(--accent-fg)]'
                                                            : 'text-[var(--text)] hover:bg-[var(--surface-2)] hover:text-[var(--accent-fg)]',
                                                )}
                                            >
                                                <span className="truncate">{opt.label}</span>
                                                {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-[var(--accent-fg)]" />}
                                            </button>
                                        </React.Fragment>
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

/** Shared client-side pagination state helper with automatic bounds clamping. */
export function useClientPagination<T>(items: T[], defaultPageSize = 12) {
    const [page, setPage] = React.useState(1);
    const [pageSize, setPageSize] = React.useState(defaultPageSize);

    const totalItems = items.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
    const safePage = Math.min(page, totalPages);

    React.useEffect(() => {
        if (page > totalPages) {
            setPage(totalPages);
        }
    }, [page, totalPages]);

    const pagedItems = React.useMemo(
        () => items.slice((safePage - 1) * pageSize, safePage * pageSize),
        [items, safePage, pageSize],
    );

    return {
        page: safePage,
        setPage,
        pageSize,
        setPageSize: (nextSize: number) => {
            setPageSize(nextSize);
            setPage(1);
        },
        totalItems,
        totalPages,
        pagedItems,
    };
}

function buildPageNumbers(current: number, total: number): Array<number | 'ellipsis'> {
    if (total <= 7) {
        return Array.from({ length: total }, (_, i) => i + 1);
    }
    const pages: Array<number | 'ellipsis'> = [1];
    const start = Math.max(2, current - 1);
    const end = Math.min(total - 1, current + 1);

    if (start > 2) pages.push('ellipsis');
    for (let i = start; i <= end; i++) pages.push(i);
    if (end < total - 1) pages.push('ellipsis');
    pages.push(total);
    return pages;
}

/** Consistent pagination bar with item range, per-page switcher, and smart page numbers. */
export function Pagination({
    page,
    totalPages,
    totalItems,
    pageSize,
    onPageChange,
    onPageSizeChange,
    pageSizeOptions = [10, 12, 25, 50],
    itemLabel = 'data',
    className,
}: {
    page: number;
    totalPages: number;
    totalItems: number;
    pageSize: number;
    onPageChange: (nextPage: number) => void;
    onPageSizeChange?: (nextSize: number) => void;
    pageSizeOptions?: number[];
    itemLabel?: string;
    className?: string;
}) {
    if (totalItems === 0) return null;

    const from = (page - 1) * pageSize + 1;
    const to = Math.min(totalItems, page * pageSize);
    const tokens = buildPageNumbers(page, totalPages);

    return (
        <div
            className={cn(
                'mt-4 flex flex-col gap-3 border-t border-[var(--border)] pt-3.5 text-xs text-[var(--text-3)] sm:flex-row sm:items-center sm:justify-between',
                className,
            )}
        >
            <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-mono tabular-nums">
                    Menampilkan <strong className="text-[var(--text)]">{from}-{to}</strong> dari{' '}
                    <strong className="text-[var(--text)]">{totalItems}</strong> {itemLabel}
                </span>
                {onPageSizeChange && totalItems > Math.min(...pageSizeOptions) && (
                    <div className="flex items-center gap-1.5">
                        <span className="text-[11px]">Baris:</span>
                        <Select
                            value={String(pageSize)}
                            onChange={(e) => onPageSizeChange(Number(e.target.value))}
                            aria-label="Jumlah baris per halaman"
                            className="h-8 min-w-[68px] px-2.5 font-mono text-[11px] font-medium"
                        >
                            {Array.from(new Set([...pageSizeOptions, pageSize]))
                                .sort((a, b) => a - b)
                                .map((sz) => (
                                    <option key={sz} value={String(sz)}>
                                        {sz}
                                    </option>
                                ))}
                        </Select>
                    </div>
                )}
            </div>

            {totalPages > 1 && (
                <div className="flex flex-wrap items-center gap-1">
                    <button
                        type="button"
                        disabled={page <= 1}
                        onClick={() => onPageChange(page - 1)}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11px] font-medium text-[var(--text)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent-fg)] disabled:pointer-events-none disabled:opacity-40"
                    >
                        <ChevronLeft className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Sebelumnya</span>
                    </button>

                    {tokens.map((tok, i) =>
                        tok === 'ellipsis' ? (
                            <span key={`el-${i}`} className="px-1.5 font-mono text-[11px] text-[var(--text-3)]">
                                …
                            </span>
                        ) : (
                            <button
                                key={tok}
                                type="button"
                                onClick={() => onPageChange(tok)}
                                aria-current={tok === page ? 'page' : undefined}
                                className={cn(
                                    'inline-flex h-8 min-w-[2rem] items-center justify-center rounded-lg border px-2 font-mono text-[11px] font-medium tabular-nums transition-colors',
                                    tok === page
                                        ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                                        : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-2)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]',
                                )}
                            >
                                {tok}
                            </button>
                        ),
                    )}

                    <button
                        type="button"
                        disabled={page >= totalPages}
                        onClick={() => onPageChange(page + 1)}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11px] font-medium text-[var(--text)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent-fg)] disabled:pointer-events-none disabled:opacity-40"
                    >
                        <span className="hidden sm:inline">Berikutnya</span>
                        <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                </div>
            )}
        </div>
    );
}
