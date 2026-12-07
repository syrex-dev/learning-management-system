import React, { useState } from 'react';
import { router, useForm } from '@inertiajs/react';
import { Download, Paperclip, Pencil, Pin, Trash2, X } from 'lucide-react';
import { ConfirmDialog, SectionCard, UserAvatar, cn, formatDateTimeId } from '@/components/ui';

export interface ClassAnnouncementItem {
    id: number;
    title: string;
    body: string;
    is_pinned?: boolean;
    created_at: string;
    published_at?: string | null;
    attachment_path?: string | null;
    attachment_name?: string | null;
    author: {
        name: string;
        avatar_url?: string | null;
    };
}

interface AnnouncementsPanelProps {
    classId: number;
    announcements: ClassAnnouncementItem[];
    canCreateAnnouncement: boolean;
}

export default function AnnouncementsPanel({
    classId,
    announcements,
    canCreateAnnouncement,
}: AnnouncementsPanelProps) {
    const [deleteTarget, setDeleteTarget] = useState<ClassAnnouncementItem | null>(null);
    const [editingId, setEditingId] = useState<number | null>(null);
    const editForm = useForm<{
        title: string;
        body: string;
        published_at: string;
        attachment: File | null;
        remove_attachment: boolean;
    }>({
        title: '',
        body: '',
        published_at: '',
        attachment: null,
        remove_attachment: false,
    });

    const startEdit = (item: ClassAnnouncementItem) => {
        setEditingId(item.id);
        editForm.setData({
            title: item.title,
            body: item.body,
            published_at: item.published_at ? item.published_at.slice(0, 16) : '',
            attachment: null,
            remove_attachment: false,
        });
    };
    const announcementForm = useForm<{
        title: string;
        body: string;
        published_at: string;
        attachment: File | null;
    }>({
        title: '',
        body: '',
        published_at: '',
        attachment: null,
    });

    return (
        <SectionCard title="Pengumuman Kelas">
            {canCreateAnnouncement && (
                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        announcementForm.post(`/classes/${classId}/announcements`, {
                            forceFormData: true,
                            preserveScroll: true,
                            onSuccess: () => announcementForm.reset(),
                        });
                    }}
                    className="mb-4 space-y-2 rounded-md border border-[var(--border)] bg-[var(--bg)] p-3"
                >
                    <input
                        type="text"
                        required
                        placeholder="Judul pengumuman kelas..."
                        value={announcementForm.data.title}
                        onChange={(e) => announcementForm.setData('title', e.target.value)}
                        className="h-9 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-xs"
                    />
                    <textarea
                        required
                        rows={2}
                        placeholder="Isi pengumuman untuk seluruh peserta kelas..."
                        value={announcementForm.data.body}
                        onChange={(e) => announcementForm.setData('body', e.target.value)}
                        className="w-full rounded-md border border-[var(--border)] bg-[var(--surface)] p-2.5 text-xs"
                    />
                    <div className="grid gap-2 sm:grid-cols-2">
                        <div>
                            <label className="block text-[10.5px] text-[var(--text-3)]">
                                Jadwalkan Rilis (opsional)
                            </label>
                            <input
                                type="datetime-local"
                                value={announcementForm.data.published_at}
                                onChange={(e) => announcementForm.setData('published_at', e.target.value)}
                                className="mt-1 h-8 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 font-mono text-xs"
                            />
                        </div>
                        <div>
                            <label className="block text-[10.5px] text-[var(--text-3)]">
                                Lampiran Berkas (opsional, maks 10 MB)
                            </label>
                            <label className="mt-1 flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-dashed border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11px] text-[var(--text-2)] hover:border-[var(--accent)]">
                                <Paperclip className="h-3.5 w-3.5 shrink-0 text-[var(--text-3)]" />
                                <span className="truncate">
                                    {announcementForm.data.attachment
                                        ? announcementForm.data.attachment.name
                                        : 'Pilih lampiran...'}
                                </span>
                                <input
                                    type="file"
                                    className="sr-only"
                                    onChange={(e) =>
                                        announcementForm.setData('attachment', e.target.files?.[0] ?? null)
                                    }
                                />
                            </label>
                        </div>
                    </div>
                    {announcementForm.errors.attachment && (
                        <p className="text-[11px] text-[var(--danger)]">{announcementForm.errors.attachment}</p>
                    )}
                    <button
                        type="submit"
                        disabled={announcementForm.processing}
                        className="h-8 rounded-md bg-[var(--accent)] px-3 text-xs font-medium text-white disabled:opacity-60"
                    >
                        Publikasikan Pengumuman
                    </button>
                </form>
            )}

            <div className="space-y-3">
                {announcements.length === 0 ? (
                    <div className="rounded-md border border-dashed border-[var(--border)] p-4 text-center text-xs text-[var(--text-3)]">
                        Belum ada pengumuman pada kelas ini.
                    </div>
                ) : (
                    announcements.map((a) => (
                        <div
                            key={a.id}
                            className={cn(
                                'rounded-md border p-3',
                                a.is_pinned
                                    ? 'border-[var(--accent)]/40 bg-[var(--accent-soft)]/35'
                                    : 'border-[var(--border)] bg-[var(--bg)]',
                            )}
                        >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-1.5">
                                    {a.is_pinned && (
                                        <span className="inline-flex items-center gap-1 rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-fg)]">
                                            <Pin className="h-2.5 w-2.5" />
                                            Disematkan
                                        </span>
                                    )}
                                    <div className="text-xs font-semibold text-[var(--text)]">{a.title}</div>
                                </div>
                                <div className="flex items-center gap-1.5">
                                    {a.published_at && new Date(a.published_at).getTime() > Date.now() && (
                                        <span className="rounded bg-[var(--warning-soft)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--warning)]">
                                            Terjadwal
                                        </span>
                                    )}
                                    {canCreateAnnouncement && (
                                        <>
                                            <button
                                                type="button"
                                                title="Edit pengumuman"
                                                aria-label={`Edit pengumuman ${a.title}`}
                                                onClick={() => (editingId === a.id ? setEditingId(null) : startEdit(a))}
                                                className="rounded p-1 text-[var(--text-3)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--text)]"
                                            >
                                                {editingId === a.id ? (
                                                    <X className="h-3.5 w-3.5" />
                                                ) : (
                                                    <Pencil className="h-3.5 w-3.5" />
                                                )}
                                            </button>
                                            <button
                                                type="button"
                                                title={a.is_pinned ? 'Lepas semat' : 'Sematkan pengumuman'}
                                                onClick={() =>
                                                    router.post(`/announcements/${a.id}/toggle-pin`, {}, { preserveScroll: true })
                                                }
                                                className={cn(
                                                    'rounded p-1 transition-colors',
                                                    a.is_pinned
                                                        ? 'text-[var(--accent-fg)] hover:bg-[var(--surface)]'
                                                        : 'text-[var(--text-3)] hover:bg-[var(--surface)] hover:text-[var(--text)]',
                                                )}
                                            >
                                                <Pin className="h-3.5 w-3.5" />
                                            </button>
                                            <button
                                                type="button"
                                                title="Hapus pengumuman"
                                                aria-label={`Hapus pengumuman ${a.title}`}
                                                onClick={() => setDeleteTarget(a)}
                                                className="rounded p-1 text-[var(--text-3)] transition-colors hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                                            >
                                                <Trash2 className="h-3.5 w-3.5" />
                                            </button>
                                        </>
                                    )}
                                </div>
                            </div>
                            {editingId === a.id ? (
                                <form
                                    onSubmit={(e) => {
                                        e.preventDefault();
                                        editForm.post(`/announcements/${a.id}/update`, {
                                            forceFormData: true,
                                            preserveScroll: true,
                                            onSuccess: () => setEditingId(null),
                                        });
                                    }}
                                    className="mt-2 space-y-2 rounded-md border border-[var(--border)] bg-[var(--surface)] p-2.5"
                                >
                                    <input
                                        type="text"
                                        required
                                        value={editForm.data.title}
                                        onChange={(e) => editForm.setData('title', e.target.value)}
                                        className="h-8 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs"
                                    />
                                    <textarea
                                        required
                                        rows={2}
                                        value={editForm.data.body}
                                        onChange={(e) => editForm.setData('body', e.target.value)}
                                        className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] p-2 text-xs"
                                    />
                                    <div className="grid gap-2 sm:grid-cols-2">
                                        <input
                                            type="datetime-local"
                                            value={editForm.data.published_at}
                                            onChange={(e) => editForm.setData('published_at', e.target.value)}
                                            className="h-8 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-2 font-mono text-xs"
                                        />
                                        <input
                                            type="file"
                                            onChange={(e) => editForm.setData('attachment', e.target.files?.[0] ?? null)}
                                            className="h-8 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-[11px]"
                                        />
                                    </div>
                                    {a.attachment_path && (
                                        <label className="flex items-center gap-1.5 text-[11px] text-[var(--text-2)]">
                                            <input
                                                type="checkbox"
                                                checked={editForm.data.remove_attachment}
                                                onChange={(e) => editForm.setData('remove_attachment', e.target.checked)}
                                            />
                                            Hapus lampiran saat ini ({a.attachment_name})
                                        </label>
                                    )}
                                    <div className="flex items-center gap-2">
                                        <button
                                            type="submit"
                                            disabled={editForm.processing}
                                            className="h-7 rounded-md bg-[var(--accent)] px-3 text-[11px] font-semibold text-white disabled:opacity-60"
                                        >
                                            Simpan Perubahan
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setEditingId(null)}
                                            className="h-7 rounded-md border border-[var(--border)] px-2.5 text-[11px] text-[var(--text-2)]"
                                        >
                                            Batal
                                        </button>
                                    </div>
                                </form>
                            ) : (
                                <>
                                    <p className="mt-1 text-xs text-[var(--text-2)]">{a.body}</p>
                                    {a.attachment_path && (
                                        <a
                                            href={`/announcements/${a.id}/attachment`}
                                            className="mt-2 inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent-fg)] hover:border-[var(--accent)]"
                                        >
                                            <Download className="h-3 w-3" />
                                            {a.attachment_name || 'Unduh Lampiran'}
                                        </a>
                                    )}
                                </>
                            )}
                            <div className="mt-2 flex items-center gap-1.5 text-[10px] text-[var(--text-3)]">
                                <UserAvatar name={a.author.name} avatarUrl={a.author.avatar_url} size="xs" />
                                <span>
                                    {a.author.name} · {formatDateTimeId(a.created_at)}
                                </span>
                            </div>
                        </div>
                    ))
                )}
            </div>

            <ConfirmDialog
                open={Boolean(deleteTarget)}
                danger
                title="Hapus Pengumuman Kelas?"
                description={`Pengumuman "${deleteTarget?.title ?? ''}" akan dihapus permanen dan tidak lagi tampil bagi mahasiswa di kelas ini.`}
                confirmLabel="Ya, Hapus Pengumuman"
                onCancel={() => setDeleteTarget(null)}
                onConfirm={() => {
                    if (!deleteTarget) return;
                    const id = deleteTarget.id;
                    setDeleteTarget(null);
                    router.delete(`/announcements/${id}`, { preserveScroll: true });
                }}
            />
        </SectionCard>
    );
}
