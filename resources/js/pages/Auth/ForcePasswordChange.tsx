import React from 'react';
import { Head, router, useForm, usePage } from '@inertiajs/react';
import { KeyRound, LogOut, ShieldAlert } from 'lucide-react';
import { formatDateTimeId } from '@/components/ui';
import type { SharedProps } from '@/types/lms';

interface Props {
    expiresAt?: string | null;
}

export default function ForcePasswordChange({ expiresAt }: Props) {
    const { props } = usePage<SharedProps>();
    const user = props.auth.user;

    const form = useForm({
        password: '',
        password_confirmation: '',
    });

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        form.post('/password-required');
    };

    return (
        <div className="min-h-screen bg-[var(--bg)] px-4 py-10 text-[var(--text)]">
            <Head title="Ganti Kata Sandi Wajib — SSO Poltekmi" />

            <div className="mx-auto max-w-lg rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-sm sm:p-8">
                <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[var(--warning-soft)] text-[var(--warning)]">
                        <KeyRound className="h-5 w-5" />
                    </div>
                    <div>
                        <div className="font-mono text-[11px] font-semibold uppercase text-[var(--accent)]">
                            Kebijakan Keamanan Akun Baru / Reset (FR-IDN-03)
                        </div>
                        <h1 className="text-lg font-semibold text-[var(--text)]">
                            Penggantian Kata Sandi Wajib
                        </h1>
                    </div>
                </div>

                <div className="mt-4 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3.5 text-xs leading-relaxed text-[var(--text-2)]">
                    Anda masuk sebagai <strong className="text-[var(--text)]">{user?.name}</strong> (
                    <span className="font-mono">{user?.identifier}</span>) menggunakan kata sandi awal atau hasil reset Admin.
                    Demi keamanan akun akademik, Anda wajib membuat kata sandi pribadi baru (minimal 8 karakter &amp; tidak sama dengan ID).
                    {expiresAt && (
                        <div className="mt-1.5 flex items-center gap-1.5 font-mono text-[11px] text-[var(--warning)]">
                            <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                            <span>Batas berlaku sandi awal: {formatDateTimeId(expiresAt)}</span>
                        </div>
                    )}
                </div>

                <form onSubmit={handleSubmit} className="mt-5 space-y-4">
                    <div>
                        <label className="block text-xs font-medium text-[var(--text)]">Kata Sandi Baru (Min. 8 Karakter)</label>
                        <input
                            type="password"
                            required
                            minLength={8}
                            value={form.data.password}
                            onChange={(e) => form.setData('password', e.target.value)}
                            placeholder="Masukkan kata sandi pribadi baru..."
                            className="mt-1 h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs focus:border-[var(--accent)] focus:outline-none"
                        />
                        {form.errors.password && <p className="mt-1 text-xs text-[var(--danger)]">{form.errors.password}</p>}
                    </div>

                    <div>
                        <label className="block text-xs font-medium text-[var(--text)]">Konfirmasi Kata Sandi Baru</label>
                        <input
                            type="password"
                            required
                            minLength={8}
                            value={form.data.password_confirmation}
                            onChange={(e) => form.setData('password_confirmation', e.target.value)}
                            placeholder="Ketik ulang kata sandi baru..."
                            className="mt-1 h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs focus:border-[var(--accent)] focus:outline-none"
                        />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                        <button
                            type="button"
                            onClick={() => router.post('/sso/logout')}
                            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs font-medium text-[var(--text-2)] hover:text-[var(--text)]"
                        >
                            <LogOut className="h-3.5 w-3.5" />
                            Keluar Akun
                        </button>
                        <button
                            type="submit"
                            disabled={form.processing}
                            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
                        >
                            <KeyRound className="h-3.5 w-3.5" />
                            Simpan Kata Sandi &amp; Lanjutkan
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
