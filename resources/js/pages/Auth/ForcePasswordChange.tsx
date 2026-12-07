import React, { useMemo, useState } from 'react';
import { Head, router, useForm, usePage } from '@inertiajs/react';
import {
    Check,
    Clock,
    Eye,
    EyeOff,
    GraduationCap,
    KeyRound,
    LogOut,
    Moon,
    Sun,
} from 'lucide-react';
import { InAppToastViewport } from '@/components/InAppToast';
import { UserAvatar, cn, formatDateTimeId } from '@/components/ui';
import type { SharedProps } from '@/types/lms';

interface Props {
    expiresAt?: string | null;
    needsPrivacyConsent?: boolean;
}

function evaluatePasswordStrength(pw: string): { score: number; label: string; barClass: string; textClass: string } {
    if (!pw) return { score: 0, label: 'Belum diisi', barClass: 'bg-[var(--border)]', textClass: 'text-[var(--text-3)]' };
    let pts = 0;
    if (pw.length >= 8) pts++;
    if (pw.length >= 12) pts++;
    if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) pts++;
    if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) pts++;
    else if (/\d/.test(pw)) pts = Math.min(4, pts + 0.5);

    const score = Math.max(1, Math.min(4, Math.round(pts)));
    if (score <= 1) return { score: 1, label: 'Lemah', barClass: 'bg-[var(--danger)]', textClass: 'text-[var(--danger)]' };
    if (score === 2) return { score: 2, label: 'Cukup', barClass: 'bg-amber-500', textClass: 'text-amber-600 dark:text-amber-400' };
    if (score === 3) return { score: 3, label: 'Kuat', barClass: 'bg-[var(--accent)]', textClass: 'text-[var(--accent-fg)]' };
    return { score: 4, label: 'Sangat Kuat', barClass: 'bg-[var(--success)]', textClass: 'text-[var(--success)]' };
}

export default function ForcePasswordChange({ expiresAt, needsPrivacyConsent = false }: Props) {
    const { props } = usePage<SharedProps>();
    const user = props.auth.user;
    const flash = props.flash;

    const [showPass, setShowPass] = useState(false);
    const [showConfirm, setShowConfirm] = useState(false);
    const [clientError, setClientError] = useState<{ password?: string; confirmation?: string }>({});
    const [dark, setDark] = useState<boolean>(() => {
        if (typeof window === 'undefined') return false;
        return document.documentElement.classList.contains('dark');
    });

    const toggleTheme = () => {
        const next = !dark;
        setDark(next);
        document.documentElement.classList.toggle('dark', next);
        localStorage.setItem('poltekmi-theme', next ? 'dark' : 'light');
    };

    const form = useForm({
        password: '',
        password_confirmation: '',
    });

    const pw = form.data.password;
    const confirm = form.data.password_confirmation;
    const strength = useMemo(() => evaluatePasswordStrength(pw), [pw]);

    const rules = useMemo(() => {
        const idLower = (user?.identifier ?? '').trim().toLowerCase();
        const notSameAsId = pw.length > 0 && (!idLower || pw.trim().toLowerCase() !== idLower);
        return [
            { label: 'Minimal 8 karakter', met: pw.length >= 8 },
            { label: 'Berbeda dari NIM / NIDN akun', met: notSameAsId },
            { label: 'Mengandung kombinasi huruf & angka', met: /[A-Za-z]/.test(pw) && /\d/.test(pw) },
            { label: 'Konfirmasi kata sandi cocok', met: pw.length > 0 && pw === confirm },
        ];
    }, [pw, confirm, user?.identifier]);

    const hasMismatch = confirm.length > 0 && pw !== confirm;

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        const errs: { password?: string; confirmation?: string } = {};
        if (pw.length < 8) {
            errs.password = 'Kata sandi baru minimal harus 8 karakter.';
        } else if (user?.identifier && pw.trim().toLowerCase() === user.identifier.trim().toLowerCase()) {
            errs.password = 'Kata sandi baru tidak boleh sama dengan NIM/NIDN Anda.';
        }
        if (!confirm) {
            errs.confirmation = 'Ketik ulang kata sandi baru untuk konfirmasi.';
        } else if (pw !== confirm) {
            errs.confirmation = 'Konfirmasi kata sandi tidak cocok.';
        }

        if (errs.password || errs.confirmation) {
            setClientError(errs);
            return;
        }

        setClientError({});
        form.post('/password-required');
    };

    return (
        <div className="min-h-screen text-[var(--text)]">
            <Head title="Ganti Kata Sandi Wajib - PANDU Poltekmi" />
            <InAppToastViewport flash={flash} className="sm:top-6" />

            {/* Top Institutional Header */}
            <header className="border-b border-[var(--border)] bg-[var(--surface)] backdrop-blur-md">
                <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
                    <div className="flex items-center gap-2.5">
                        <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--accent)] text-white shadow-xs">
                            <GraduationCap className="h-4 w-4" />
                        </div>
                        <span className="text-sm font-bold tracking-tight text-[var(--text)]">PANDU</span>
                        <span className="hidden text-xs text-[var(--text-3)] sm:inline">
                            · Politeknik Mardira Indonesia
                        </span>
                    </div>

                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={toggleTheme}
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/70 px-2.5 text-xs font-medium text-[var(--text-2)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text)]"
                        >
                            {dark ? <Sun className="h-3.5 w-3.5 text-amber-400" /> : <Moon className="h-3.5 w-3.5 text-[var(--accent-fg)]" />}
                            <span className="hidden sm:inline">{dark ? 'Mode Terang' : 'Mode Gelap'}</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => router.post('/sso/logout')}
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs font-medium text-[var(--text-2)] transition-colors hover:border-[var(--danger)]/40 hover:text-[var(--danger)]"
                        >
                            <LogOut className="h-3.5 w-3.5" />
                            <span>Keluar</span>
                        </button>
                    </div>
                </div>
            </header>

            <main className="mx-auto flex min-h-[calc(100vh-3.5rem)] max-w-5xl flex-col justify-center px-4 py-8 sm:px-6 lg:py-12">
                <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
                    {/* Left Context & Live Rule Verification */}
                    <div className="space-y-6 lg:col-span-5">
                        {needsPrivacyConsent && (
                            <div className="flex items-center gap-2 text-xs font-medium">
                                <span className="inline-flex items-center gap-1.5 text-[var(--accent-fg)]">
                                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--accent)] text-[10.5px] font-bold text-white">
                                        1
                                    </span>
                                    Ganti Sandi
                                </span>
                                <span className="h-px w-6 bg-[var(--border)]" />
                                <span className="inline-flex items-center gap-1.5 text-[var(--text-3)]">
                                    <span className="flex h-5 w-5 items-center justify-center rounded-full border border-[var(--border)] text-[10.5px] font-semibold">
                                        2
                                    </span>
                                    Persetujuan UU PDP
                                </span>
                            </div>
                        )}

                        <div>
                            <p className="text-xs font-medium text-[var(--accent-fg)]">
                                Aktivasi Keamanan Akun SSO
                            </p>
                            <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-[var(--text)]">
                                Tetapkan Kata Sandi Pribadi
                            </h1>
                            <p className="mt-2 text-xs leading-relaxed text-[var(--text-2)]">
                                Anda masuk menggunakan kata sandi awal atau hasil reset Admin Akademik. Demi melindungi data akademik Anda, buat kata sandi baru sebelum mengakses portal PANDU.
                            </p>
                        </div>

                        {user && (
                            <div className="flex items-center gap-3 border-y border-[var(--border)] py-3.5">
                                <UserAvatar name={user.name} avatarUrl={user.avatar_url} size="md" />
                                <div className="min-w-0 flex-1">
                                    <div className="truncate text-xs font-semibold text-[var(--text)]">
                                        {user.name}
                                    </div>
                                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-[var(--text-3)]">
                                        <span className="font-mono text-[var(--text-2)]">{user.identifier}</span>
                                        <span>·</span>
                                        <span>{user.role_label}</span>
                                    </div>
                                </div>
                            </div>
                        )}

                        <div className="space-y-2.5">
                            <div className="text-xs font-semibold text-[var(--text)]">
                                Kriteria Kata Sandi Baru
                            </div>
                            <ul className="space-y-2 text-xs">
                                {rules.map((rule) => (
                                    <li
                                        key={rule.label}
                                        className={cn(
                                            'flex items-center gap-2 transition-colors',
                                            rule.met ? 'text-[var(--text)]' : 'text-[var(--text-3)]',
                                        )}
                                    >
                                        <span
                                            className={cn(
                                                'flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors',
                                                rule.met
                                                    ? 'border-[var(--success)] bg-[var(--success)] text-white'
                                                    : 'border-[var(--border-strong)] bg-transparent',
                                            )}
                                        >
                                            {rule.met && <Check className="h-2.5 w-2.5" />}
                                        </span>
                                        <span>{rule.label}</span>
                                    </li>
                                ))}
                            </ul>
                        </div>

                        {expiresAt && (
                            <div className="flex items-center gap-2 font-mono text-[11px] text-amber-600 dark:text-amber-400">
                                <Clock className="h-3.5 w-3.5 shrink-0" />
                                <span>Batas masa berlaku sandi awal: {formatDateTimeId(expiresAt)}</span>
                            </div>
                        )}
                    </div>

                    {/* Right Primary Form Card */}
                    <div className="lg:col-span-7">
                        <div className="card-surface overflow-hidden rounded-xl border border-t-2 border-t-[var(--accent)] p-6 sm:p-8">
                            <div className="border-b border-[var(--border)] pb-4">
                                <h2 className="text-base font-semibold text-[var(--text)]">
                                    Pembaruan Kata Sandi
                                </h2>
                                <p className="mt-0.5 text-xs text-[var(--text-3)]">
                                    Gunakan sandi unik yang tidak dipakai di layanan lain.
                                </p>
                            </div>

                            <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-5">
                                <div>
                                    <label
                                        htmlFor="new-password"
                                        className="block text-xs font-semibold text-[var(--text)]"
                                    >
                                        Kata Sandi Baru
                                    </label>
                                    <div className="relative mt-1.5">
                                        <input
                                            id="new-password"
                                            type={showPass ? 'text' : 'password'}
                                            autoFocus
                                            autoComplete="new-password"
                                            value={pw}
                                            onChange={(e) => {
                                                form.setData('password', e.target.value);
                                                if (clientError.password) setClientError((p) => ({ ...p, password: undefined }));
                                            }}
                                            placeholder="Minimal 8 karakter (huruf & angka)"
                                            className="h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] pr-10 pl-3.5 text-xs text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
                                        />
                                        <button
                                            type="button"
                                            onClick={() => setShowPass(!showPass)}
                                            aria-label="Tampilkan sandi"
                                            className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-[var(--text-3)] hover:text-[var(--text)]"
                                        >
                                            {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                        </button>
                                    </div>

                                    {pw.length > 0 && (
                                        <div className="mt-2.5 flex items-center gap-3">
                                            <div className="grid flex-1 grid-cols-4 gap-1.5">
                                                {[1, 2, 3, 4].map((seg) => (
                                                    <div
                                                        key={seg}
                                                        className={cn(
                                                            'h-1.5 rounded-full transition-colors',
                                                            seg <= strength.score ? strength.barClass : 'bg-[var(--surface-2)]',
                                                        )}
                                                    />
                                                ))}
                                            </div>
                                            <span className={cn('text-[11px] font-medium', strength.textClass)}>
                                                {strength.label}
                                            </span>
                                        </div>
                                    )}

                                    {(clientError.password || form.errors.password) && (
                                        <p className="mt-1.5 text-xs text-[var(--danger)]">
                                            {clientError.password || form.errors.password}
                                        </p>
                                    )}
                                </div>

                                <div>
                                    <label
                                        htmlFor="confirm-password"
                                        className="block text-xs font-semibold text-[var(--text)]"
                                    >
                                        Konfirmasi Kata Sandi Baru
                                    </label>
                                    <div className="relative mt-1.5">
                                        <input
                                            id="confirm-password"
                                            type={showConfirm ? 'text' : 'password'}
                                            autoComplete="new-password"
                                            value={confirm}
                                            onChange={(e) => {
                                                form.setData('password_confirmation', e.target.value);
                                                if (clientError.confirmation) setClientError((p) => ({ ...p, confirmation: undefined }));
                                            }}
                                            placeholder="Ketik ulang kata sandi baru"
                                            className={cn(
                                                'h-10 w-full rounded-lg border bg-[var(--bg)] pr-10 pl-3.5 text-xs text-[var(--text)] focus:outline-none',
                                                hasMismatch
                                                    ? 'border-[var(--danger)] focus:border-[var(--danger)]'
                                                    : 'border-[var(--border)] focus:border-[var(--accent)]',
                                            )}
                                        />
                                        <button
                                            type="button"
                                            onClick={() => setShowConfirm(!showConfirm)}
                                            aria-label="Tampilkan konfirmasi sandi"
                                            className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-[var(--text-3)] hover:text-[var(--text)]"
                                        >
                                            {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                        </button>
                                    </div>

                                    {(clientError.confirmation || hasMismatch) && (
                                        <p className="mt-1.5 text-xs text-[var(--danger)]">
                                            {clientError.confirmation || 'Konfirmasi kata sandi tidak cocok.'}
                                        </p>
                                    )}
                                </div>

                                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-5">
                                    <span className="text-[11px] text-[var(--text-3)]">
                                        Sandi dienkripsi satu arah sebelum disimpan.
                                    </span>
                                    <button
                                        type="submit"
                                        disabled={form.processing}
                                        className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-60"
                                    >
                                        <KeyRound className="h-3.5 w-3.5" />
                                        {form.processing
                                            ? 'Menyimpan...'
                                            : needsPrivacyConsent
                                              ? 'Simpan & Lanjut ke Privasi'
                                              : 'Simpan & Masuk Portal'}
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                </div>
            </main>
        </div>
    );
}
