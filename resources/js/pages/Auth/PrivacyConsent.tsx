import React, { useState } from 'react';
import { Head, router, useForm, usePage } from '@inertiajs/react';
import {
    Check,
    CheckCircle2,
    GraduationCap,
    Lock,
    LogOut,
    Moon,
    Sun,
} from 'lucide-react';
import { InAppToastViewport } from '@/components/InAppToast';
import { UserAvatar } from '@/components/ui';
import type { SharedProps } from '@/types/lms';

export default function PrivacyConsent() {
    const { props } = usePage<SharedProps>();
    const user = props.auth.user;
    const flash = props.flash;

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
        agree_pdp: false,
    });

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        form.post('/privacy-consent');
    };

    return (
        <div className="min-h-screen text-[var(--text)]">
            <Head title="Persetujuan Privasi UU PDP 2022 - PANDU Poltekmi" />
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
                    {/* Left Context Column */}
                    <div className="space-y-6 lg:col-span-5">
                        <div className="inline-flex items-center gap-2 rounded-full border border-[var(--accent)]/30 bg-[var(--accent-soft)]/50 px-3 py-1 text-xs font-semibold text-[var(--accent-fg)]">
                            <Check className="h-3.5 w-3.5" />
                            <span>Aktivasi Akun · Persetujuan UU PDP 2022</span>
                        </div>

                        <div>
                            <p className="text-xs font-medium text-[var(--accent-fg)]">
                                Kepatuhan UU No. 27 Tahun 2022
                            </p>
                            <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-[var(--text)]">
                                Pemberitahuan Privasi Data Akademik
                            </h1>
                            <p className="mt-2 text-xs leading-relaxed text-[var(--text-2)]">
                                Pada login perdana Anda di portal pembelajaran{' '}
                                <strong className="text-[var(--text)]">PANDU</strong> Politeknik Mardira Indonesia, mohon tinjau dan setujui ketentuan pemrosesan data pribadi akademik di samping.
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

                        <div className="flex items-center gap-2 text-[11px] text-[var(--text-3)]">
                            <Lock className="h-3.5 w-3.5 shrink-0" />
                            <span>Persetujuan tercatat permanen dengan stempel waktu di log audit sistem.</span>
                        </div>
                    </div>

                    {/* Right Clauses & Consent Form */}
                    <div className="lg:col-span-7">
                        <div className="card-surface overflow-hidden rounded-xl border border-t-2 border-t-[var(--accent)] p-6 sm:p-8">
                            <dl className="divide-y divide-[var(--border)] text-xs leading-relaxed">
                                <div className="pb-4">
                                    <dt className="font-semibold text-[var(--text)]">
                                        1. Ruang Lingkup Data yang Diproses
                                    </dt>
                                    <dd className="mt-1 text-[var(--text-2)]">
                                        Identitas SSO (NIM/NIDN/ID Staf, nama resmi, email institusi), riwayat keterlibatan kelas 16 sesi, unggahan tugas, rekaman kuis daring, presensi, dan komponen nilai akhir.
                                    </dd>
                                </div>

                                <div className="py-4">
                                    <dt className="font-semibold text-[var(--text)]">
                                        2. Keamanan Penyimpanan &amp; Akses Terbatas
                                    </dt>
                                    <dd className="mt-1 text-[var(--text-2)]">
                                        Berkas pembelajaran disimpan terenkripsi dengan tautan unduhan sementara (5 menit), kontrol akses sesuai peran, serta catatan log audit permanen.
                                    </dd>
                                </div>

                                <div className="pt-4">
                                    <dt className="font-semibold text-[var(--text)]">
                                        3. Hak Subjek Data Mahasiswa &amp; Dosen
                                    </dt>
                                    <dd className="mt-1 text-[var(--text-2)]">
                                        Anda berhak mengajukan pengunduhan salinan data pribadi terstruktur (JSON) maupun permintaan anonimisasi PII setelah masa retensi akademik melalui Admin Sistem.
                                    </dd>
                                </div>
                            </dl>

                            <form onSubmit={handleSubmit} className="mt-6 border-t border-[var(--border)] pt-5">
                                <label className="flex cursor-pointer items-start gap-3">
                                    <input
                                        type="checkbox"
                                        checked={form.data.agree_pdp}
                                        onChange={(e) => form.setData('agree_pdp', e.target.checked)}
                                        className="mt-0.5 h-4 w-4 shrink-0 rounded border-[var(--border)] accent-[var(--accent)]"
                                    />
                                    <span className="text-xs leading-relaxed text-[var(--text)]">
                                        Saya telah membaca, memahami, dan menyetujui pemrosesan data pribadi akademik saya pada sistem pembelajaran PANDU Politeknik Mardira Indonesia sesuai ketentuan UU No. 27 Tahun 2022.
                                    </span>
                                </label>
                                {form.errors.agree_pdp && (
                                    <p className="mt-2 text-xs text-[var(--danger)]">{form.errors.agree_pdp}</p>
                                )}

                                <div className="mt-5 flex justify-end">
                                    <button
                                        type="submit"
                                        disabled={form.processing || !form.data.agree_pdp}
                                        className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--accent)] px-5 text-xs font-semibold text-white transition-colors hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-55"
                                    >
                                        <CheckCircle2 className="h-4 w-4" />
                                        {form.processing ? 'Memproses...' : 'Setujui & Masuk ke PANDU'}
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
