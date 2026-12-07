import React, { useState } from 'react';
import { Head, Link, router } from '@inertiajs/react';
import { Bell, CheckCheck, ExternalLink, Search } from 'lucide-react';
import AppShell from '@/layouts/AppShell';
import { PageHeader, SectionCard, Select, cn, formatDateTimeId } from '@/components/ui';

interface NotificationItem {
    id: number;
    title: string;
    body: string | null;
    category: string | null;
    action_url: string | null;
    read_at: string | null;
    created_at: string;
}

interface PaginatedNotifications {
    data: NotificationItem[];
    current_page: number;
    last_page: number;
    per_page: number;
    total: number;
    prev_page_url: string | null;
    next_page_url: string | null;
}

interface NotificationsPageProps {
    notifications: PaginatedNotifications;
    categories: string[];
    stats: {
        total: number;
        unread: number;
    };
    filters: {
        status: string;
        category: string;
        search: string;
    };
}

const CATEGORY_LABELS: Record<string, string> = {
    tugas: 'Tugas',
    grade: 'Nilai',
    nilai: 'Nilai',
    kuis: 'Kuis',
    forum: 'Forum',
    rps: 'RPS',
    keamanan: 'Keamanan',
    presensi: 'Presensi',
    pengumuman: 'Pengumuman',
};

export default function NotificationsIndex({
    notifications,
    categories,
    stats,
    filters,
}: NotificationsPageProps) {
    const [search, setSearch] = useState(filters.search);

    const applyFilter = (next: Partial<NotificationsPageProps['filters']>) => {
        const merged = {
            status: next.status ?? filters.status,
            category: next.category ?? filters.category,
            search: next.search !== undefined ? next.search : search,
        };
        router.get('/notifications', merged, { preserveState: true, preserveScroll: true });
    };

    const handleOpen = (item: NotificationItem) => {
        if (!item.read_at) {
            router.post(
                `/notifications/${item.id}/read`,
                {},
                {
                    preserveScroll: true,
                    onSuccess: () => {
                        if (item.action_url) {
                            router.visit(item.action_url);
                        }
                    },
                },
            );
            return;
        }
        if (item.action_url) {
            router.visit(item.action_url);
        }
    };

    return (
        <AppShell>
            <Head title="Arsip Notifikasi" />

            <div className="space-y-5">
                <PageHeader
                    breadcrumbs={[
                        { label: 'Beranda', href: '/dashboard' },
                        { label: 'Arsip Notifikasi' },
                    ]}
                    title="Pusat & Arsip Notifikasi"
                    description={`Menampilkan ${stats.total} riwayat notifikasi (${stats.unread} belum dibaca).`}
                    actions={
                        stats.unread > 0 ? (
                            <button
                                type="button"
                                onClick={() => router.post('/notifications/read-all', {}, { preserveScroll: true })}
                                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--text)] hover:border-[var(--accent)]"
                            >
                                <CheckCheck className="h-4 w-4 text-[var(--accent)]" />
                                Tandai Semua Dibaca
                            </button>
                        ) : null
                    }
                />

                <SectionCard>
                    <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex flex-wrap items-center gap-1.5">
                            {[
                                { id: 'all', label: `Semua (${stats.total})` },
                                { id: 'unread', label: `Belum Dibaca (${stats.unread})` },
                                { id: 'read', label: 'Sudah Dibaca' },
                            ].map((tab) => (
                                <button
                                    key={tab.id}
                                    type="button"
                                    onClick={() => applyFilter({ status: tab.id })}
                                    className={cn(
                                        'h-8 rounded-lg px-3 text-xs font-medium transition-colors',
                                        filters.status === tab.id
                                            ? 'bg-[var(--accent)] text-white'
                                            : 'border border-[var(--border)] bg-[var(--bg)] text-[var(--text-2)] hover:text-[var(--text)]',
                                    )}
                                >
                                    {tab.label}
                                </button>
                            ))}
                        </div>

                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                            <Select
                                value={filters.category}
                                onChange={(e) => applyFilter({ category: e.target.value })}
                                aria-label="Filter kategori notifikasi"
                                className="h-9 min-w-[160px] rounded-lg border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs text-[var(--text)]"
                            >
                                <option value="all">Semua Kategori</option>
                                {categories.map((cat) => (
                                    <option key={cat} value={cat}>
                                        {CATEGORY_LABELS[cat] ?? cat}
                                    </option>
                                ))}
                            </Select>

                            <form
                                onSubmit={(e) => {
                                    e.preventDefault();
                                    applyFilter({ search });
                                }}
                                className="relative"
                            >
                                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-[var(--text-3)]" />
                                <input
                                    type="text"
                                    value={search}
                                    onChange={(e) => setSearch(e.target.value)}
                                    placeholder="Cari judul atau isi..."
                                    className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] pl-8 pr-3 text-xs sm:w-56"
                                />
                            </form>
                        </div>
                    </div>

                    {notifications.data.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--bg)] px-4 py-10 text-center">
                            <Bell className="mx-auto h-7 w-7 text-[var(--text-3)]" />
                            <p className="mt-2 text-sm font-semibold text-[var(--text)]">Tidak ada notifikasi</p>
                            <p className="mt-1 text-xs text-[var(--text-3)]">
                                Belum ada notifikasi yang sesuai dengan filter yang dipilih.
                            </p>
                        </div>
                    ) : (
                        <div className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--surface)]">
                            {notifications.data.map((n) => {
                                const isUnread = !n.read_at;
                                const catLabel = n.category ? CATEGORY_LABELS[n.category] ?? n.category : 'Umum';
                                return (
                                    <div
                                        key={n.id}
                                        className={cn(
                                            'flex flex-col gap-2 p-4 transition-colors sm:flex-row sm:items-start sm:justify-between',
                                            isUnread ? 'bg-[var(--accent-soft)]/35' : 'bg-transparent',
                                        )}
                                    >
                                        <div className="min-w-0 flex-1">
                                            <div className="flex flex-wrap items-center gap-2">
                                                {isUnread && (
                                                    <span
                                                        className="h-2 w-2 shrink-0 rounded-full bg-[var(--accent)]"
                                                        aria-label="Belum dibaca"
                                                    />
                                                )}
                                                <span className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-2)]">
                                                    {catLabel}
                                                </span>
                                                <span className="font-mono text-[11px] text-[var(--text-3)]">
                                                    {formatDateTimeId(n.created_at)}
                                                </span>
                                            </div>
                                            <h3 className="mt-1.5 text-sm font-semibold text-[var(--text)]">
                                                {n.title}
                                            </h3>
                                            {n.body && (
                                                <p className="mt-1 text-xs leading-relaxed text-[var(--text-2)]">
                                                    {n.body}
                                                </p>
                                            )}
                                        </div>

                                        <div className="flex shrink-0 items-center gap-2 pt-1 sm:pt-0">
                                            {isUnread && (
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        router.post(`/notifications/${n.id}/read`, {}, { preserveScroll: true })
                                                    }
                                                    className="h-8 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-[11px] font-medium text-[var(--text-2)] hover:border-[var(--accent)] hover:text-[var(--text)]"
                                                >
                                                    Tandai Dibaca
                                                </button>
                                            )}
                                            {n.action_url && (
                                                <button
                                                    type="button"
                                                    onClick={() => handleOpen(n)}
                                                    className="inline-flex h-8 items-center gap-1 rounded-lg bg-[var(--accent)] px-3 text-[11px] font-semibold text-white hover:bg-[var(--accent-hover)]"
                                                >
                                                    Buka
                                                    <ExternalLink className="h-3 w-3" />
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}

                    {notifications.last_page > 1 && (
                        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-2)]">
                            <span>
                                Halaman {notifications.current_page} dari {notifications.last_page} ({notifications.total}{' '}
                                notifikasi)
                            </span>
                            <div className="flex items-center gap-2">
                                {notifications.prev_page_url ? (
                                    <Link
                                        href={notifications.prev_page_url}
                                        preserveScroll
                                        className="rounded-lg border border-[var(--border)] px-3 py-1.5 font-medium hover:border-[var(--accent)]"
                                    >
                                        Sebelumnya
                                    </Link>
                                ) : null}
                                {notifications.next_page_url ? (
                                    <Link
                                        href={notifications.next_page_url}
                                        preserveScroll
                                        className="rounded-lg border border-[var(--border)] px-3 py-1.5 font-medium hover:border-[var(--accent)]"
                                    >
                                        Berikutnya
                                    </Link>
                                ) : null}
                            </div>
                        </div>
                    )}
                </SectionCard>
            </div>
        </AppShell>
    );
}
