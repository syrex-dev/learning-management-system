import React, { useCallback, useEffect, useRef, useState } from 'react';
import { router } from '@inertiajs/react';
import { AlertCircle, AlertTriangle, Bell, CheckCircle2, Mail, X } from 'lucide-react';
import type { NotificationItem, SharedProps } from '@/types/lms';
import { cn } from '@/components/ui';

export type ToastTone = 'success' | 'error' | 'warning' | 'info';

interface ToastEntry {
    uid: string;
    tone: ToastTone;
    title: string;
    message: string;
    durationMs: number;
    actionLabel?: string;
    onAction?: () => void;
}

function ToastBubble({
    item,
    onDismiss,
}: {
    item: ToastEntry;
    onDismiss: (uid: string) => void;
}) {
    const [paused, setPaused] = useState(false);
    const remainingRef = useRef(item.durationMs);
    const startedAtRef = useRef<number>(Date.now());

    useEffect(() => {
        if (paused) return;
        startedAtRef.current = Date.now();
        const timer = window.setTimeout(() => {
            onDismiss(item.uid);
        }, remainingRef.current);

        return () => {
            window.clearTimeout(timer);
            const elapsed = Date.now() - startedAtRef.current;
            remainingRef.current = Math.max(400, remainingRef.current - elapsed);
        };
    }, [paused, item.uid, onDismiss]);

    const toneStyles: Record<
        ToastTone,
        {
            border: string;
            iconWrap: string;
            titleColor: string;
            progress: string;
            Icon: typeof CheckCircle2;
        }
    > = {
        success: {
            border: 'border-emerald-500/35 dark:border-emerald-500/40',
            iconWrap: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
            titleColor: 'text-emerald-700 dark:text-emerald-300',
            progress: 'bg-emerald-500',
            Icon: CheckCircle2,
        },
        error: {
            border: 'border-rose-500/40 dark:border-rose-500/45',
            iconWrap: 'bg-rose-500/15 text-rose-600 dark:text-rose-400',
            titleColor: 'text-rose-700 dark:text-rose-300',
            progress: 'bg-rose-500',
            Icon: AlertCircle,
        },
        warning: {
            border: 'border-amber-500/40 dark:border-amber-500/45',
            iconWrap: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
            titleColor: 'text-amber-700 dark:text-amber-300',
            progress: 'bg-amber-500',
            Icon: AlertTriangle,
        },
        info: {
            border: 'border-[var(--accent)]/45',
            iconWrap: 'bg-[var(--accent-soft)] text-[var(--accent-fg)]',
            titleColor: 'text-[var(--accent-fg)]',
            progress: 'bg-[var(--accent)]',
            Icon: item.title.includes('OTP') ? Mail : Bell,
        },
    };

    const style = toneStyles[item.tone];
    const Icon = style.Icon;

    return (
        <div
            role={item.tone === 'error' ? 'alert' : 'status'}
            onMouseEnter={() => setPaused(true)}
            onMouseLeave={() => setPaused(false)}
            className={cn(
                'toast-pop-in pointer-events-auto relative overflow-hidden rounded-xl border bg-[var(--surface-popover)] p-3.5 shadow-[var(--shadow-elevated)]',
                style.border,
            )}
        >
            <div className="flex items-start gap-3">
                <span className={cn('mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg', style.iconWrap)}>
                    <Icon className="h-4 w-4" />
                </span>

                <div className="min-w-0 flex-1">
                    <div className={cn('text-xs font-semibold', style.titleColor)}>
                        {item.title}
                    </div>
                    <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-2)]">
                        {item.message}
                    </p>
                    {item.actionLabel && item.onAction && (
                        <button
                            type="button"
                            onClick={() => {
                                item.onAction?.();
                                onDismiss(item.uid);
                            }}
                            className="mt-2 inline-flex items-center gap-1 rounded-lg bg-[var(--accent-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-fg)] transition-colors hover:bg-[var(--accent)] hover:text-white"
                        >
                            {item.actionLabel}
                        </button>
                    )}
                </div>

                <button
                    type="button"
                    onClick={() => onDismiss(item.uid)}
                    aria-label="Tutup notifikasi"
                    className="-mt-0.5 -mr-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[var(--text-3)] transition-colors hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
                >
                    <X className="h-3.5 w-3.5" />
                </button>
            </div>

            <div className="absolute right-0 bottom-0 left-0 h-[3px] bg-[var(--surface-2)]/70">
                <div
                    className={cn('toast-progress-bar h-full origin-left', style.progress)}
                    style={{
                        animationDuration: `${item.durationMs}ms`,
                        animationPlayState: paused ? 'paused' : 'running',
                    }}
                />
            </div>
        </div>
    );
}

export function InAppToastViewport({
    flash,
    notifications,
    userId,
    className,
}: {
    flash?: SharedProps['flash'];
    notifications?: NotificationItem[];
    userId?: number | null;
    className?: string;
}) {
    const [toasts, setToasts] = useState<ToastEntry[]>([]);
    const seqRef = useRef(0);

    const pushToast = useCallback((entry: Omit<ToastEntry, 'uid'>) => {
        seqRef.current += 1;
        const uid = `toast-${Date.now()}-${seqRef.current}`;
        setToasts((prev) => [{ ...entry, uid }, ...prev].slice(0, 4));
    }, []);

    const dismissToast = useCallback((uid: string) => {
        setToasts((prev) => prev.filter((t) => t.uid !== uid));
    }, []);

    useEffect(() => {
        if (!flash) return;
        if (flash.success) {
            pushToast({
                tone: 'success',
                title: 'Berhasil',
                message: flash.success,
                durationMs: 5500,
            });
        }
        if (flash.warning) {
            pushToast({
                tone: 'warning',
                title: 'Peringatan',
                message: flash.warning,
                durationMs: 7000,
            });
        }
        if (flash.error) {
            pushToast({
                tone: 'error',
                title: 'Gagal / Perhatian',
                message: flash.error,
                durationMs: 8000,
            });
        }
        if (flash.dev_otp) {
            pushToast({
                tone: 'info',
                title: 'Kode OTP Email Lokal',
                message: `Gunakan kode OTP ${flash.dev_otp} untuk melanjutkan verifikasi keamanan akun Anda.`,
                durationMs: 14000,
            });
        }
    }, [flash, pushToast]);

    // Pop newly arriving unread in-app bell notifications once per session
    useEffect(() => {
        if (!userId || !notifications || notifications.length === 0) return;

        const storageKey = `poltekmi-popped-notifs-${userId}`;
        let seenIds: number[] = [];
        try {
            const raw = sessionStorage.getItem(storageKey);
            seenIds = raw ? (JSON.parse(raw) as number[]) : [];
        } catch {
            seenIds = [];
        }

        const unreadUnseen = notifications.filter((n) => !n.read_at && !seenIds.includes(n.id)).slice(0, 2);
        if (unreadUnseen.length === 0) return;

        try {
            const merged = Array.from(new Set([...seenIds, ...unreadUnseen.map((n) => n.id)]));
            sessionStorage.setItem(storageKey, JSON.stringify(merged));
        } catch {
            // Ignore storage restrictions
        }

        unreadUnseen.forEach((n) => {
            pushToast({
                tone: 'info',
                title: n.title,
                message: n.body,
                durationMs: 7500,
                actionLabel: n.action_url ? 'Buka Detail →' : undefined,
                onAction: n.action_url
                    ? () => {
                          const targetUrl = n.action_url ?? '/dashboard';
                          router.post(
                              `/notifications/${n.id}/read`,
                              {},
                              {
                                  preserveScroll: true,
                                  onFinish: () => router.visit(targetUrl),
                              },
                          );
                      }
                    : undefined,
            });
        });
    }, [userId, notifications, pushToast]);

    if (toasts.length === 0) return null;

    return (
        <div
            aria-live="polite"
            className={cn(
                'no-print pointer-events-none fixed right-3.5 bottom-20 z-50 flex w-[calc(100vw-1.75rem)] max-w-sm flex-col gap-2.5 sm:top-[4.5rem] sm:right-6 sm:bottom-auto',
                className,
            )}
        >
            {toasts.length > 1 && (
                <div className="pointer-events-auto flex justify-end">
                    <button
                        type="button"
                        onClick={() => setToasts([])}
                        className="rounded-full border border-[var(--border)] bg-[var(--surface)]/95 px-2.5 py-1 text-[10.5px] font-medium text-[var(--text-2)] shadow-sm backdrop-blur hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                    >
                        Tutup Semua ({toasts.length})
                    </button>
                </div>
            )}
            {toasts.map((item) => (
                <ToastBubble key={item.uid} item={item} onDismiss={dismissToast} />
            ))}
        </div>
    );
}
