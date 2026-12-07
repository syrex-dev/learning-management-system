import React, { useState } from 'react';
import { Head, router, useForm, usePage } from '@inertiajs/react';
import {
    ArrowLeft,
    ArrowRight,
    CheckCircle2,
    ChevronDown,
    Eye,
    EyeOff,
    GraduationCap,
    KeyRound,
    Lock,
    Mail,
    Moon,
    Send,
    ShieldCheck,
    Sun,
    UserCog,
} from 'lucide-react';
import { InAppToastViewport } from '@/components/InAppToast';
import { UserAvatar, cn } from '@/components/ui';
import type { SharedProps } from '@/types/lms';

interface DemoUser {
    id: number;
    identifier: string;
    name: string;
    email: string;
    avatar_url?: string | null;
    role: string;
    role_label: string;
    prodi: string | null;
    semester?: number | null;
    angkatan?: string | null;
    must_change_password?: boolean;
    needs_privacy_consent: boolean;
}

interface Props {
    oidcChallenge: {
        client_id: string;
        redirect_uri: string;
        code_challenge_method: string;
        code_challenge: string;
        state: string;
        external_oidc_enabled?: boolean;
    };
    demoMode?: boolean;
    demoUsers: DemoUser[];
}

export default function SsoLogin({ oidcChallenge, demoMode = false, demoUsers }: Props) {
    const showDemoPanel = Boolean(demoMode && demoUsers.length > 0);
    const { props } = usePage<SharedProps>();
    const flash = props.flash;

    const [showPassword, setShowPassword] = useState(false);
    const [roleGroup, setRoleGroup] = useState<'all' | 'mhs' | 'dosen' | 'admin'>('all');
    const [prodiFilter, setProdiFilter] = useState<string>('all');
    const [angkatanFilter, setAngkatanFilter] = useState<string>('all');
    const [demoSearch, setDemoSearch] = useState('');
    const [mobileMode, setMobileMode] = useState<'login' | 'demo'>('login');
    const [authView, setAuthView] = useState<'login' | 'forgot'>('login');
    const [forgotMode, setForgotMode] = useState<'otp' | 'admin'>('otp');
    const [sendingOtp, setSendingOtp] = useState(false);
    const [loadingDemoId, setLoadingDemoId] = useState<number | null>(null);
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
        identifier: showDemoPanel ? '2301010011' : '',
        password: showDemoPanel ? 'poltekmi2026' : '',
        totp_code: '',
    });

    const resetOtpForm = useForm({
        account: showDemoPanel ? '2301010011@poltekmi.ac.id' : '',
        otp_code: '',
        password: '',
        password_confirmation: '',
    });

    const adminRequestForm = useForm({
        account: showDemoPanel ? '2301010011@poltekmi.ac.id' : '',
        reason: '',
    });

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        form.post('/sso/login');
    };

    const handleSendForgotOtp = () => {
        setSendingOtp(true);
        router.post(
            '/sso/forgot-password/send-otp',
            { account: resetOtpForm.data.account },
            {
                preserveScroll: true,
                onFinish: () => setSendingOtp(false),
            },
        );
    };

    const handleResetWithOtp = (e: React.FormEvent) => {
        e.preventDefault();
        resetOtpForm.post('/sso/forgot-password/reset-otp', {
            preserveScroll: true,
            onSuccess: () => {
                resetOtpForm.reset('otp_code', 'password', 'password_confirmation');
                setAuthView('login');
            },
        });
    };

    const handleRequestAdminReset = (e: React.FormEvent) => {
        e.preventDefault();
        adminRequestForm.post('/sso/forgot-password/request-admin', {
            preserveScroll: true,
            onSuccess: () => {
                adminRequestForm.reset('reason');
            },
        });
    };

    const handleQuickDemo = (user: DemoUser) => {
        if (loadingDemoId !== null) return;
        setLoadingDemoId(user.id);
        router.post(
            '/sso/login',
            {
                identifier: user.identifier,
                demo_user_id: user.id,
            },
            {
                onFinish: () => setLoadingDemoId(null),
            },
        );
    };

    const filteredDemo = demoUsers.filter((u) => {
        if (roleGroup === 'mhs' && u.role !== 'mahasiswa') return false;
        if (roleGroup === 'dosen' && !['dosen', 'kaprodi', 'dosen_pa'].includes(u.role)) return false;
        if (roleGroup === 'admin' && !['admin_akademik', 'admin_sistem'].includes(u.role)) return false;
        if (prodiFilter !== 'all' && !(u.prodi ?? '').includes(prodiFilter)) return false;
        if (angkatanFilter !== 'all' && u.angkatan !== angkatanFilter) return false;
        const q = demoSearch.trim().toLowerCase();
        if (q) {
            return (
                u.name.toLowerCase().includes(q) ||
                u.identifier.toLowerCase().includes(q) ||
                (u.prodi ?? '').toLowerCase().includes(q)
            );
        }
        return true;
    });

    return (
        <div className="min-h-screen text-[var(--text)]">
            <Head title="Masuk PANDU - Politeknik Mardira Indonesia" />
            <InAppToastViewport flash={flash} className="sm:top-6" />

            <header className="border-b border-[var(--border)] bg-[var(--surface)] backdrop-blur-md">
                <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
                    <div className="flex items-center gap-2.5">
                        <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--accent)] text-white shadow-xs">
                            <GraduationCap className="h-4 w-4" />
                        </div>
                        <span className="text-sm font-bold tracking-tight text-[var(--text)]">PANDU</span>
                        <span className="hidden text-xs text-[var(--text-3)] sm:inline">
                            · Portal Pembelajaran Terpadu Politeknik Mardira Indonesia
                        </span>
                    </div>
                    <button
                        type="button"
                        onClick={toggleTheme}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/70 px-2.5 text-xs font-medium text-[var(--text-2)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text)]"
                    >
                        {dark ? <Sun className="h-3.5 w-3.5 text-amber-400" /> : <Moon className="h-3.5 w-3.5 text-[var(--accent-fg)]" />}
                        <span>{dark ? 'Mode Terang' : 'Mode Gelap'}</span>
                    </button>
                </div>
            </header>

            <div className="mx-auto flex min-h-[calc(100vh-3.5rem)] max-w-6xl flex-col justify-center px-4 py-6 sm:px-6 lg:py-12">

                {/* Mobile Mode Switcher (reduces scrolling on small phones) */}
                {showDemoPanel && (
                    <div className="mb-4 grid grid-cols-2 gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1 lg:hidden">
                        <button
                            type="button"
                            onClick={() => setMobileMode('login')}
                            className={cn(
                                'h-9 rounded-lg text-xs font-medium transition-colors',
                                mobileMode === 'login' ? 'bg-[var(--accent)] text-white' : 'text-[var(--text-2)]',
                            )}
                        >
                            {authView === 'forgot' ? 'Pemulihan Sandi' : 'Masuk NIM / NIDN'}
                        </button>
                        <button
                            type="button"
                            onClick={() => setMobileMode('demo')}
                            className={cn(
                                'h-9 rounded-lg text-xs font-medium transition-colors',
                                mobileMode === 'demo' ? 'bg-[var(--accent)] text-white' : 'text-[var(--text-2)]',
                            )}
                        >
                            Akses Cepat Demo ({demoUsers.length})
                        </button>
                    </div>
                )}

                <div className={cn('grid grid-cols-1 gap-6 lg:items-stretch', showDemoPanel ? 'lg:grid-cols-12' : 'mx-auto w-full max-w-md')}>
                    {/* Left: Official Poltekmi SSO Gateway OR Forgot Password Flow */}
                    <div className={cn('min-w-0 lg:flex lg:flex-col', showDemoPanel ? 'lg:col-span-5' : '', mobileMode === 'login' || !showDemoPanel ? 'block' : 'hidden')}>
                        <div className="card-surface flex h-full flex-col justify-between overflow-hidden rounded-xl border-t-2 border-t-[var(--accent)]">
                            <div className="p-5 sm:p-7">
                                <div className="flex items-center gap-3.5">
                                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)] text-white shadow-sm">
                                        <GraduationCap className="h-6 w-6" />
                                    </div>
                                    <div>
                                        <div className="text-xs font-medium text-[var(--accent-fg)]">
                                            Portal Pembelajaran Digital
                                        </div>
                                        <h1 className="text-base font-semibold tracking-tight text-[var(--text)]">
                                            Politeknik Mardira Indonesia
                                        </h1>
                                    </div>
                                </div>

                                {authView === 'login' ? (
                                    <>
                                        <p className="mt-4 border-t border-[var(--border)] pt-4 text-xs leading-relaxed text-[var(--text-2)]">
                                            Masuk dengan akun kampus ke <strong className="text-[var(--text)]">PANDU</strong> untuk mengakses materi perkuliahan, tugas, kuis, presensi, dan nilai.
                                        </p>

                                        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
                                            <div>
                                                <label className="block text-xs font-medium text-[var(--text)]">
                                                    NIM / NIDN / ID Staf
                                                </label>
                                                <input
                                                    type="text"
                                                    value={form.data.identifier}
                                                    onChange={(e) => form.setData('identifier', e.target.value)}
                                                    placeholder="Contoh: 2301010011 atau 0415088501"
                                                    className="mt-1.5 h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-sm text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
                                                />
                                                {form.errors.identifier && (
                                                    <p className="mt-1 text-xs text-[var(--danger)]">{form.errors.identifier}</p>
                                                )}
                                            </div>

                                            <div>
                                                <div className="flex items-center justify-between gap-2">
                                                    <label className="block text-xs font-medium text-[var(--text)]">Kata Sandi</label>
                                                    <button
                                                        type="button"
                                                        onClick={() => setAuthView('forgot')}
                                                        className="text-[11px] font-medium text-[var(--accent-fg)] hover:underline"
                                                    >
                                                        Lupa kata sandi?
                                                    </button>
                                                </div>
                                                <div className="relative mt-1.5">
                                                    <input
                                                        type={showPassword ? 'text' : 'password'}
                                                        value={form.data.password}
                                                        onChange={(e) => form.setData('password', e.target.value)}
                                                        className="h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] pr-10 pl-3 text-sm text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
                                                    />
                                                    <button
                                                        type="button"
                                                        onClick={() => setShowPassword(!showPassword)}
                                                        aria-label="Tampilkan sandi"
                                                        className="absolute top-2 right-2 rounded p-1.5 text-[var(--text-3)] hover:text-[var(--text)]"
                                                    >
                                                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                                    </button>
                                                </div>
                                                {showDemoPanel && (
                                                    <div className="mt-1 font-mono text-[10.5px] text-[var(--text-3)]">
                                                        Sandi default demo: poltekmi2026
                                                    </div>
                                                )}
                                            </div>

                                            {(form.errors.totp_code || form.data.totp_code !== '') && (
                                                <div>
                                                    <label className="block text-xs font-medium text-[var(--text)]">
                                                        Kode Autentikasi Dua Faktor (TOTP / Pemulihan)
                                                    </label>
                                                    <input
                                                        type="text"
                                                        value={form.data.totp_code}
                                                        onChange={(e) => form.setData('totp_code', e.target.value)}
                                                        placeholder="Masukkan 6 digit kode TOTP atau kode pemulihan"
                                                        autoFocus
                                                        className="mt-1.5 h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-sm tracking-wider text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
                                                    />
                                                    {form.errors.totp_code && (
                                                        <p className="mt-1 text-xs text-[var(--danger)]">{form.errors.totp_code}</p>
                                                    )}
                                                </div>
                                            )}

                                            <button
                                                type="submit"
                                                disabled={form.processing}
                                                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 text-sm font-medium text-white shadow-xs transition-all hover:bg-[var(--accent-hover)] active:scale-[0.99] disabled:opacity-60"
                                            >
                                                <KeyRound className="h-4 w-4" />
                                                {form.processing ? 'Memverifikasi Akun...' : 'Masuk ke PANDU'}
                                            </button>

                                            {oidcChallenge.external_oidc_enabled && (
                                                <a
                                                    href="/sso/redirect"
                                                    className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-[var(--accent)] bg-[var(--accent-soft)] px-4 text-xs font-semibold text-[var(--accent-fg)] transition-colors hover:bg-[var(--accent)] hover:text-white"
                                                >
                                                    <ShieldCheck className="h-4 w-4" />
                                                    Masuk via SSO Kampus
                                                </a>
                                            )}
                                        </form>
                                    </>
                                ) : (
                                    <div className="mt-4 space-y-4">
                                        <button
                                            type="button"
                                            onClick={() => setAuthView('login')}
                                            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-2)] hover:text-[var(--accent-fg)]"
                                        >
                                            <ArrowLeft className="h-3.5 w-3.5" />
                                            Kembali ke Halaman Masuk
                                        </button>

                                        <div>
                                            <h2 className="text-sm font-semibold text-[var(--text)]">Pemulihan Kata Sandi Akun SSO</h2>
                                            <p className="mt-0.5 text-[11.5px] text-[var(--text-2)]">
                                                Pilih verifikasi kode OTP melalui email atau ajukan pembaruan langsung ke Admin Akademik.
                                            </p>
                                        </div>

                                        <div className="grid grid-cols-2 gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/70 p-1">
                                            <button
                                                type="button"
                                                onClick={() => setForgotMode('otp')}
                                                className={cn(
                                                    'flex h-8 items-center justify-center gap-1.5 rounded-md text-[11px] font-medium transition-colors',
                                                    forgotMode === 'otp'
                                                        ? 'bg-[var(--surface)] text-[var(--accent-fg)] shadow-2xs'
                                                        : 'text-[var(--text-2)] hover:text-[var(--text)]',
                                                )}
                                            >
                                                <Mail className="h-3.5 w-3.5" />
                                                OTP Email
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setForgotMode('admin')}
                                                className={cn(
                                                    'flex h-8 items-center justify-center gap-1.5 rounded-md text-[11px] font-medium transition-colors',
                                                    forgotMode === 'admin'
                                                        ? 'bg-[var(--surface)] text-[var(--accent-fg)] shadow-2xs'
                                                        : 'text-[var(--text-2)] hover:text-[var(--text)]',
                                                )}
                                            >
                                                <UserCog className="h-3.5 w-3.5" />
                                                Ajukan Admin
                                            </button>
                                        </div>

                                        {forgotMode === 'otp' ? (
                                            <form onSubmit={handleResetWithOtp} className="space-y-3">
                                                <div>
                                                    <label className="block text-xs font-medium text-[var(--text)]">
                                                        Email Kampus, Email Pribadi, atau NIM/NIDN
                                                    </label>
                                                    <div className="mt-1 flex gap-2">
                                                        <input
                                                            type="text"
                                                            required
                                                            value={resetOtpForm.data.account}
                                                            onChange={(e) => resetOtpForm.setData('account', e.target.value)}
                                                            placeholder="2301010011 atau email pribadi"
                                                            className="h-9 min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs"
                                                        />
                                                        <button
                                                            type="button"
                                                            disabled={sendingOtp}
                                                            onClick={handleSendForgotOtp}
                                                            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-[var(--accent)] bg-[var(--accent-soft)] px-3 text-[11px] font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent)] hover:text-white disabled:opacity-60"
                                                        >
                                                            <Send className="h-3.5 w-3.5" />
                                                            {sendingOtp ? 'Mengirim...' : 'Kirim OTP'}
                                                        </button>
                                                    </div>
                                                    {(resetOtpForm.errors.account || (props.errors as any)?.account) && (
                                                        <p className="mt-1 text-xs text-[var(--danger)]">
                                                            {resetOtpForm.errors.account || (props.errors as any)?.account}
                                                        </p>
                                                    )}
                                                </div>

                                                <div>
                                                    <label className="block text-xs font-medium text-[var(--text)]">
                                                        Kode OTP Email (6 Digit)
                                                    </label>
                                                    <input
                                                        type="text"
                                                        required
                                                        maxLength={6}
                                                        inputMode="numeric"
                                                        value={resetOtpForm.data.otp_code}
                                                        onChange={(e) => resetOtpForm.setData('otp_code', e.target.value.replace(/\D/g, ''))}
                                                        placeholder="Masukkan 6 digit kode dari email"
                                                        className="mt-1 h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-sm tracking-widest"
                                                    />
                                                    <p className="mt-1 text-[10.5px] text-[var(--text-3)]">
                                                        Kode OTP dikirim otomatis ke email pribadi terverifikasi Anda (bila sudah ditautkan).
                                                    </p>
                                                    {resetOtpForm.errors.otp_code && (
                                                        <p className="mt-1 text-xs text-[var(--danger)]">{resetOtpForm.errors.otp_code}</p>
                                                    )}
                                                </div>

                                                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                                                    <div>
                                                        <label className="block text-xs font-medium text-[var(--text)]">Sandi Baru</label>
                                                        <input
                                                            type="password"
                                                            required
                                                            minLength={8}
                                                            value={resetOtpForm.data.password}
                                                            onChange={(e) => resetOtpForm.setData('password', e.target.value)}
                                                            className="mt-1 h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs"
                                                        />
                                                    </div>
                                                    <div>
                                                        <label className="block text-xs font-medium text-[var(--text)]">Ulangi Sandi</label>
                                                        <input
                                                            type="password"
                                                            required
                                                            minLength={8}
                                                            value={resetOtpForm.data.password_confirmation}
                                                            onChange={(e) => resetOtpForm.setData('password_confirmation', e.target.value)}
                                                            className="mt-1 h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs"
                                                        />
                                                    </div>
                                                </div>
                                                {resetOtpForm.errors.password && (
                                                    <p className="text-xs text-[var(--danger)]">{resetOtpForm.errors.password}</p>
                                                )}

                                                <button
                                                    type="submit"
                                                    disabled={resetOtpForm.processing}
                                                    className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
                                                >
                                                    <Lock className="h-3.5 w-3.5" />
                                                    {resetOtpForm.processing ? 'Memverifikasi OTP...' : 'Verifikasi OTP & Simpan Sandi Baru'}
                                                </button>
                                            </form>
                                        ) : (
                                            <form onSubmit={handleRequestAdminReset} className="space-y-3">
                                                <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/60 p-3 text-[11px] leading-relaxed text-[var(--text-2)]">
                                                    Jika tidak dapat mengakses OTP email, kirim pengajuan agar <strong>Admin Akademik</strong> dapat langsung memperbarui kata sandi akun Anda.
                                                </div>
                                                <div>
                                                    <label className="block text-xs font-medium text-[var(--text)]">
                                                        Email Kampus atau NIM/NIDN
                                                    </label>
                                                    <input
                                                        type="text"
                                                        required
                                                        value={adminRequestForm.data.account}
                                                        onChange={(e) => adminRequestForm.setData('account', e.target.value)}
                                                        placeholder="2301010011 atau email@poltekmi.ac.id"
                                                        className="mt-1 h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs"
                                                    />
                                                    {adminRequestForm.errors.account && (
                                                        <p className="mt-1 text-xs text-[var(--danger)]">{adminRequestForm.errors.account}</p>
                                                    )}
                                                </div>
                                                <div>
                                                    <label className="block text-xs font-medium text-[var(--text)]">
                                                        Alasan / Catatan Pengajuan
                                                    </label>
                                                    <textarea
                                                        rows={2}
                                                        value={adminRequestForm.data.reason}
                                                        onChange={(e) => adminRequestForm.setData('reason', e.target.value)}
                                                        placeholder="Contoh: Lupa kata sandi SSO & email kampus belum sinkron di perangkat baru."
                                                        className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2.5 text-xs"
                                                    />
                                                </div>
                                                <button
                                                    type="submit"
                                                    disabled={adminRequestForm.processing}
                                                    className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
                                                >
                                                    <UserCog className="h-3.5 w-3.5" />
                                                    {adminRequestForm.processing ? 'Mengirim Pengajuan...' : 'Kirim Pengajuan ke Admin Akademik'}
                                                </button>
                                            </form>
                                        )}
                                    </div>
                                )}

                                {/* Collapsible Technical Info for Auditors without cluttering UI */}
                                <details className="mt-4 rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/60 p-2.5 text-[11px] text-[var(--text-2)]">
                                    <summary className="flex cursor-pointer items-center justify-between font-medium text-[var(--text)]">
                                        <span className="inline-flex items-center gap-1.5">
                                            <ShieldCheck className="h-3.5 w-3.5 text-[var(--success)]" />
                                            Detail Keamanan SSO ({oidcChallenge.code_challenge_method})
                                        </span>
                                        <ChevronDown className="h-3.5 w-3.5 text-[var(--text-3)]" />
                                    </summary>
                                    <div className="mt-2 space-y-1 border-t border-[var(--border)] pt-2 font-mono text-[10.5px]">
                                        <div className="flex justify-between gap-2">
                                            <span className="text-[var(--text-3)]">client_id</span>
                                            <span className="truncate">{oidcChallenge.client_id}</span>
                                        </div>
                                        <div className="flex justify-between gap-2">
                                            <span className="text-[var(--text-3)]">PKCE Challenge</span>
                                            <span className="max-w-[160px] truncate">{oidcChallenge.code_challenge}</span>
                                        </div>
                                        <div className="pt-1 font-sans text-[10.5px] text-[var(--text-3)]">
                                            Dilindungi verifikasi OTP email, otorisasi Admin Akademik, serta persetujuan UU No. 27/2022.
                                        </div>
                                    </div>
                                </details>
                            </div>
                        </div>
                    </div>

                    {/* Right: Quick Role Switcher Directory */}
                    {showDemoPanel && (
                        <div className={cn('min-w-0 lg:col-span-7 lg:block', mobileMode === 'demo' ? 'block' : 'hidden')}>
                        <div className="card-surface rounded-xl p-5 sm:p-6">
                            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-4">
                                <div>
                                    <div className="text-[11px] font-medium text-[var(--text-3)]">
                                        Direktori Akun Demo
                                    </div>
                                    <h2 className="mt-0.5 text-base font-semibold text-[var(--text)]">
                                        Pilih Peran Civitas Kampus
                                    </h2>
                                </div>

                                <div className="flex flex-wrap gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/70 p-1">
                                    {[
                                        { id: 'all', label: 'Semua' },
                                        { id: 'mhs', label: 'Mahasiswa' },
                                        { id: 'dosen', label: 'Dosen & Kaprodi' },
                                        { id: 'admin', label: 'Admin' },
                                    ].map((tab) => (
                                        <button
                                            key={tab.id}
                                            type="button"
                                            onClick={() => setRoleGroup(tab.id as any)}
                                            className={cn(
                                                'rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors',
                                                roleGroup === tab.id
                                                    ? 'bg-[var(--surface)] text-[var(--text)] shadow-2xs'
                                                    : 'text-[var(--text-2)] hover:text-[var(--text)]',
                                            )}
                                        >
                                            {tab.label}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Filter Prodi & Angkatan (2023-2026) + Cari Cepat */}
                            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
                                <input
                                    type="search"
                                    value={demoSearch}
                                    onChange={(e) => setDemoSearch(e.target.value)}
                                    placeholder="Cari nama, NIM/NIDN, atau prodi..."
                                    className="h-8 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-[11px] text-[var(--text)] focus:border-[var(--accent)] focus:outline-none sm:min-w-[180px] sm:flex-1"
                                />
                                <div className="flex flex-wrap items-center gap-1.5">
                                    {[
                                        { id: 'all', label: 'Semua Prodi' },
                                        { id: 'Perangkat Lunak', label: 'TRPL' },
                                        { id: 'Multimedia', label: 'TRM' },
                                        { id: 'Bisnis Digital', label: 'Bisnis Digital' },
                                    ].map((pr) => (
                                        <button
                                            key={pr.id}
                                            type="button"
                                            onClick={() => setProdiFilter(pr.id)}
                                            className={cn(
                                                'rounded-md border px-2 py-1 text-[10.5px] font-medium transition-colors',
                                                prodiFilter === pr.id
                                                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-fg)]'
                                                    : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text-2)] hover:text-[var(--text)]',
                                            )}
                                        >
                                            {pr.label}
                                        </button>
                                    ))}
                                </div>
                                <div className="flex items-center gap-1">
                                    {['all', '2023', '2024', '2025', '2026'].map((yr) => (
                                        <button
                                            key={yr}
                                            type="button"
                                            onClick={() => setAngkatanFilter(yr)}
                                            className={cn(
                                                'rounded-md border px-2 py-1 font-mono text-[10.5px] font-medium transition-colors',
                                                angkatanFilter === yr
                                                    ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                                                    : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text-2)] hover:text-[var(--text)]',
                                            )}
                                        >
                                            {yr === 'all' ? 'All' : yr}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div className="mt-3 grid max-h-[540px] gap-3 overflow-y-auto pr-1 sm:grid-cols-2">
                                {filteredDemo.map((u) => (
                                    <button
                                        key={u.id}
                                        type="button"
                                        disabled={loadingDemoId !== null}
                                        onClick={() => handleQuickDemo(u)}
                                        className={cn(
                                            'interactive-card group flex flex-col justify-between rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5 text-left disabled:opacity-60',
                                            loadingDemoId === u.id && 'border-[var(--accent)] bg-[var(--accent-soft)]/35',
                                            (u.must_change_password || u.needs_privacy_consent) && 'border-dashed border-[var(--warning)]',
                                        )}
                                    >
                                        <div className="flex items-center justify-between gap-2">
                                            <div className="flex items-center gap-2.5">
                                                <UserAvatar name={u.name} avatarUrl={u.avatar_url} size="sm" />
                                                <span className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--accent-fg)]">
                                                    {u.role_label}
                                                </span>
                                            </div>
                                            <ArrowRight className="h-4 w-4 text-[var(--text-3)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--accent-fg)]" />
                                        </div>

                                        <div className="mt-2.5">
                                            <div className="truncate text-[13px] font-semibold text-[var(--text)]">{u.name}</div>
                                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-[var(--text-2)]">
                                                <span>{u.identifier}</span>
                                                {u.angkatan && (
                                                    <span className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-fg)]">
                                                        Angkatan {u.angkatan}{u.semester ? ` · Sem ${u.semester}` : ''}
                                                    </span>
                                                )}
                                            </div>
                                            <div className="mt-0.5 truncate text-[11px] text-[var(--text-3)]">{u.prodi ?? 'Poltekmi'}</div>
                                        </div>

                                        {(u.must_change_password || u.needs_privacy_consent) && (
                                            <div className="mt-2.5 flex items-center gap-1.5 rounded-md bg-[var(--warning-soft)] px-2 py-1 text-[10px] font-medium text-[var(--warning)]">
                                                <Lock className="h-3 w-3 shrink-0" />
                                                {u.must_change_password && u.needs_privacy_consent
                                                    ? 'Wajib ganti sandi awal & privasi PDP'
                                                    : u.must_change_password
                                                      ? 'Wajib ganti kata sandi awal'
                                                      : 'Memerlukan persetujuan privasi awal'}
                                            </div>
                                        )}
                                    </button>
                                ))}
                            </div>
                        </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
