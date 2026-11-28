import React, { useState } from 'react';
import { Head, router, useForm, usePage } from '@inertiajs/react';
import { Camera, Download, KeyRound, Lock, LogOut, Mail, Send, ShieldCheck, Trash2, Upload, UserCheck, UserCog } from 'lucide-react';
import AppShell from '@/layouts/AppShell';
import { PageHeader, SectionCard, StatCard, StatusBadge, UserAvatar, cn, formatDateTimeId } from '@/components/ui';
import type { SharedProps } from '@/types/lms';

interface PasswordResetRequestItem {
    id: number;
    channel: string;
    reason: string | null;
    status: string;
    admin_note: string | null;
    handled_at: string | null;
    created_at: string;
    handler?: { id: number; name: string } | null;
}

interface Props {
    advisor: { name: string; identifier: string; email: string } | null;
    stats: {
        enrolled_classes: number;
        taught_classes: number;
        published_grades: number;
        audit_events: number;
    };
    recentActivity: Array<{
        id: number;
        action: string;
        summary: string;
        ip_address: string | null;
        created_at: string;
    }>;
    passwordRequests: PasswordResetRequestItem[];
    hasActiveOtp: boolean;
}

export default function ProfileIndex({ advisor, stats, recentActivity, passwordRequests, hasActiveOtp }: Props) {
    const { props } = usePage<SharedProps>();
    const user = props.auth.user!;
    const sso = props.auth.sso_session;
    const flash = props.flash;

    const [securityTab, setSecurityTab] = useState<'otp' | 'admin'>('otp');
    const [sendingOtp, setSendingOtp] = useState(false);
    const [avatarPreview, setAvatarPreview] = useState<string | null>(null);

    const avatarForm = useForm<{ avatar: File | null }>({
        avatar: null,
    });

    const handleAvatarUpload = (e: React.FormEvent) => {
        e.preventDefault();
        if (!avatarForm.data.avatar) return;
        avatarForm.post('/profile/avatar', {
            forceFormData: true,
            preserveScroll: true,
            onSuccess: () => {
                avatarForm.reset();
                setAvatarPreview(null);
            },
        });
    };

    const pwForm = useForm({
        current_password: '',
        otp_code: '',
        password: '',
        password_confirmation: '',
    });

    const reqAdminForm = useForm({
        reason: '',
    });

    const handleSendOtp = () => {
        setSendingOtp(true);
        router.post(
            '/profile/password/send-otp',
            {},
            {
                preserveScroll: true,
                onFinish: () => setSendingOtp(false),
            },
        );
    };

    const handleChangePassword = (e: React.FormEvent) => {
        e.preventDefault();
        pwForm.post('/profile/password', {
            preserveScroll: true,
            onSuccess: () => pwForm.reset(),
        });
    };

    const handleRequestAdmin = (e: React.FormEvent) => {
        e.preventDefault();
        reqAdminForm.post('/profile/password/request-admin', {
            preserveScroll: true,
            onSuccess: () => reqAdminForm.reset(),
        });
    };

    return (
        <AppShell>
            <Head title="Profil Saya & Keamanan" />

            <div className="w-full min-w-0 space-y-4 py-1 sm:space-y-6 sm:py-2">
                <PageHeader
                    breadcrumbs={[
                        { label: 'Beranda', href: '/dashboard' },
                        { label: 'Profil Saya' },
                    ]}
                    eyebrow="Akun & Privasi Data"
                    title={user.name}
                    description={`${user.role_label} · ${user.identifier} · ${user.prodi ?? 'Politeknik Mardira Indonesia'}`}
                    actions={
                        <div className="flex flex-wrap gap-2">
                            <a
                                href="/profile/export-my-data"
                                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                            >
                                <Download className="h-3.5 w-3.5" />
                                Unduh Data Pribadi (JSON)
                            </a>
                            <button
                                type="button"
                                onClick={() => router.post('/sso/logout')}
                                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 text-xs font-medium text-[var(--text-2)] hover:border-[var(--danger)] hover:text-[var(--danger)]"
                            >
                                <LogOut className="h-3.5 w-3.5" />
                                Keluar Akun
                            </button>
                        </div>
                    }
                />

                <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
                    <StatCard label="Kelas Diikuti" value={stats.enrolled_classes} icon={UserCheck} tone="info" />
                    <StatCard label="Kelas Diampu" value={stats.taught_classes} icon={KeyRound} />
                    <StatCard label="Nilai Terbit" value={stats.published_grades} icon={ShieldCheck} tone="success" />
                    <StatCard label="Jejak Aktivitas Akun" value={stats.audit_events} icon={ShieldCheck} />
                </div>

                <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start [&>*]:min-w-0">
                    {/* Left Column (Sticky Identity + Admin Password Requests Status) */}
                    <div className="space-y-5 lg:sticky lg:top-20 lg:col-span-5 lg:self-start">
                        <SectionCard title="Identitas &amp; Foto Profil Publik" subtitle="Terlihat oleh seluruh civitas kampus &amp; halaman portal publik">
                            <div className="flex items-center gap-3.5 border-b border-[var(--border)] pb-4">
                                <UserAvatar
                                    name={user.name}
                                    avatarUrl={avatarPreview ?? user.avatar_url}
                                    size="xl"
                                />
                                <div className="min-w-0 flex-1">
                                    <div className="truncate text-sm font-semibold text-[var(--text)]">{user.name}</div>
                                    <div className="truncate font-mono text-xs text-[var(--text-3)]">{user.email}</div>
                                    <div className="mt-1 inline-flex items-center gap-1 rounded bg-[var(--accent-soft)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--accent)]">
                                        {user.role_label} · Tampil Publik
                                    </div>
                                </div>
                            </div>

                            <form onSubmit={handleAvatarUpload} className="mt-4 space-y-2.5 border-b border-[var(--border)] pb-4">
                                <label className="block text-xs font-medium text-[var(--text)]">
                                    Ubah Foto Profil (JPG, PNG, WebP · Maks. 3 MB)
                                </label>
                                <label className="flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs text-[var(--text-2)] hover:border-[var(--accent)]">
                                    <Camera className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                                    <input
                                        type="file"
                                        accept="image/png,image/jpeg,image/webp,image/gif"
                                        onChange={(e) => {
                                            const file = e.target.files?.[0] ?? null;
                                            avatarForm.setData('avatar', file);
                                            setAvatarPreview(file ? URL.createObjectURL(file) : null);
                                        }}
                                        className="w-full cursor-pointer text-xs file:mr-2 file:cursor-pointer file:rounded file:border-0 file:bg-[var(--accent-soft)] file:px-2 file:py-0.5 file:text-[11px] file:font-medium file:text-[var(--accent)]"
                                    />
                                </label>
                                {avatarForm.errors.avatar && (
                                    <p className="text-xs text-[var(--danger)]">{avatarForm.errors.avatar}</p>
                                )}
                                <div className="flex flex-wrap gap-2">
                                    <button
                                        type="submit"
                                        disabled={!avatarForm.data.avatar || avatarForm.processing}
                                        className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
                                    >
                                        <Upload className="h-3.5 w-3.5" />
                                        {avatarForm.processing ? 'Mengunggah...' : 'Simpan Foto Profil'}
                                    </button>
                                    {user.avatar_url && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setAvatarPreview(null);
                                                router.delete('/profile/avatar', { preserveScroll: true });
                                            }}
                                            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--danger)] hover:border-[var(--danger)]"
                                        >
                                            <Trash2 className="h-3.5 w-3.5" />
                                            Hapus
                                        </button>
                                    )}
                                </div>
                            </form>

                            <dl className="mt-4 space-y-2.5 text-xs">
                                <div className="flex justify-between gap-2">
                                    <dt className="text-[var(--text-3)]">ID SSO Subject</dt>
                                    <dd className="truncate font-mono font-medium text-[var(--text)]">{user.sso_sub}</dd>
                                </div>
                                <div className="flex justify-between gap-2">
                                    <dt className="text-[var(--text-3)]">Aplikasi</dt>
                                    <dd className="font-mono text-[var(--text)]">{sso.client_id}</dd>
                                </div>
                                <div className="flex justify-between gap-2">
                                    <dt className="text-[var(--text-3)]">Terakhir Masuk</dt>
                                    <dd className="font-mono text-[var(--text)]">{formatDateTimeId(sso.auth_time)}</dd>
                                </div>
                                <div className="flex justify-between gap-2">
                                    <dt className="text-[var(--text-3)]">Persetujuan UU PDP</dt>
                                    <dd className="font-mono text-[var(--success)]">
                                        {formatDateTimeId(user.privacy_accepted_at)}
                                    </dd>
                                </div>
                                {advisor && (
                                    <div className="flex justify-between gap-2 border-t border-[var(--border)] pt-2.5">
                                        <dt className="text-[var(--text-3)]">Dosen PA</dt>
                                        <dd className="font-medium text-[var(--text)]">{advisor.name}</dd>
                                    </div>
                                )}
                            </dl>
                        </SectionCard>

                        <SectionCard
                            title="Status Pengajuan Sandi ke Admin"
                            subtitle="Pembaruan kata sandi melalui Admin Akademik"
                        >
                            {passwordRequests.length === 0 ? (
                                <p className="text-xs leading-relaxed text-[var(--text-3)]">
                                    Belum ada pengajuan pembaruan kata sandi ke Admin Akademik. Anda dapat mengganti sandi dengan OTP email atau mengajukan bantuan Admin kapan saja.
                                </p>
                            ) : (
                                <div className="space-y-2.5">
                                    {passwordRequests.map((req) => (
                                        <div key={req.id} className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 text-xs">
                                            <div className="flex items-center justify-between gap-2">
                                                <StatusBadge
                                                    status={
                                                        req.status === 'approved'
                                                            ? 'disetujui'
                                                            : req.status === 'rejected'
                                                              ? 'ditolak'
                                                              : 'menunggu'
                                                    }
                                                />
                                                <span className="font-mono text-[10.5px] text-[var(--text-3)]">
                                                    {formatDateTimeId(req.created_at)}
                                                </span>
                                            </div>
                                            {req.reason && <p className="mt-1.5 text-[var(--text-2)]">{req.reason}</p>}
                                            {req.admin_note && (
                                                <p className="mt-1.5 rounded bg-[var(--surface)] px-2 py-1 text-[11px] text-[var(--text)]">
                                                    <strong>Catatan Admin{req.handler ? ` (${req.handler.name})` : ''}:</strong>{' '}
                                                    {req.admin_note}
                                                </p>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            )}
                        </SectionCard>
                    </div>

                    {/* Right Column (Security / OTP Change Password + Audit Activity) */}
                    <div className="space-y-5 lg:col-span-7">
                        <SectionCard
                            title="Ubah & Pembaruan Kata Sandi Akun"
                            subtitle="Wajib verifikasi kode OTP email kampus atau ajukan langsung ke Admin Akademik"
                        >
                            <div className="mb-4 grid grid-cols-2 gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/70 p-1">
                                <button
                                    type="button"
                                    onClick={() => setSecurityTab('otp')}
                                    className={cn(
                                        'flex h-8.5 items-center justify-center gap-1.5 rounded-md text-xs font-medium transition-colors',
                                        securityTab === 'otp'
                                            ? 'bg-[var(--surface)] text-[var(--accent)] shadow-2xs'
                                            : 'text-[var(--text-2)] hover:text-[var(--text)]',
                                    )}
                                >
                                    <Mail className="h-3.5 w-3.5" />
                                    Ubah via OTP Email
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setSecurityTab('admin')}
                                    className={cn(
                                        'flex h-8.5 items-center justify-center gap-1.5 rounded-md text-xs font-medium transition-colors',
                                        securityTab === 'admin'
                                            ? 'bg-[var(--surface)] text-[var(--accent)] shadow-2xs'
                                            : 'text-[var(--text-2)] hover:text-[var(--text)]',
                                    )}
                                >
                                    <UserCog className="h-3.5 w-3.5" />
                                    Ajukan ke Admin Akademik
                                </button>
                            </div>

                            {flash?.dev_otp && (
                                <div className="mb-4 rounded-lg border border-dashed border-[var(--accent)] bg-[var(--accent-soft)] px-3.5 py-2.5 text-xs text-[var(--accent)]">
                                    Pratinjau Email Lokal (MAIL_MAILER=log): Kode OTP untuk <strong>{user.email}</strong> adalah{' '}
                                    <strong className="font-mono text-sm tracking-widest">{flash.dev_otp}</strong>
                                </div>
                            )}

                            {securityTab === 'otp' ? (
                                <form onSubmit={handleChangePassword} className="space-y-3.5">
                                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 text-xs">
                                        <div className="min-w-0">
                                            <div className="font-medium text-[var(--text)]">Langkah 1: Kirim Kode OTP ke Email</div>
                                            <div className="truncate font-mono text-[11px] text-[var(--text-3)]">
                                                Tujuan: {user.email} {hasActiveOtp ? '· OTP aktif tersedia' : ''}
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            disabled={sendingOtp}
                                            onClick={handleSendOtp}
                                            className="inline-flex h-8.5 shrink-0 items-center gap-1.5 rounded-lg border border-[var(--accent)] bg-[var(--accent-soft)] px-3 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent)] hover:text-white disabled:opacity-60"
                                        >
                                            <Send className="h-3.5 w-3.5" />
                                            {sendingOtp ? 'Mengirim OTP...' : hasActiveOtp ? 'Kirim Ulang OTP' : 'Kirim Kode OTP'}
                                        </button>
                                    </div>

                                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                        <div>
                                            <label className="block text-xs font-medium text-[var(--text)]">Kata Sandi Saat Ini</label>
                                            <input
                                                type="password"
                                                required
                                                value={pwForm.data.current_password}
                                                onChange={(e) => pwForm.setData('current_password', e.target.value)}
                                                className="mt-1 h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs"
                                            />
                                            {pwForm.errors.current_password && (
                                                <p className="mt-1 text-xs text-[var(--danger)]">{pwForm.errors.current_password}</p>
                                            )}
                                        </div>

                                        <div>
                                            <label className="block text-xs font-medium text-[var(--text)]">Kode OTP Email (6 Digit)</label>
                                            <input
                                                type="text"
                                                required
                                                maxLength={6}
                                                inputMode="numeric"
                                                placeholder="Contoh: 123456"
                                                value={pwForm.data.otp_code}
                                                onChange={(e) => pwForm.setData('otp_code', e.target.value.replace(/\D/g, ''))}
                                                className="mt-1 h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-sm tracking-widest"
                                            />
                                            {pwForm.errors.otp_code && (
                                                <p className="mt-1 text-xs text-[var(--danger)]">{pwForm.errors.otp_code}</p>
                                            )}
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                        <div>
                                            <label className="block text-xs font-medium text-[var(--text)]">Kata Sandi Baru (Min. 8 Karakter)</label>
                                            <input
                                                type="password"
                                                required
                                                minLength={8}
                                                value={pwForm.data.password}
                                                onChange={(e) => pwForm.setData('password', e.target.value)}
                                                className="mt-1 h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs"
                                            />
                                            {pwForm.errors.password && (
                                                <p className="mt-1 text-xs text-[var(--danger)]">{pwForm.errors.password}</p>
                                            )}
                                        </div>
                                        <div>
                                            <label className="block text-xs font-medium text-[var(--text)]">Konfirmasi Kata Sandi Baru</label>
                                            <input
                                                type="password"
                                                required
                                                minLength={8}
                                                value={pwForm.data.password_confirmation}
                                                onChange={(e) => pwForm.setData('password_confirmation', e.target.value)}
                                                className="mt-1 h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs"
                                            />
                                        </div>
                                    </div>

                                    <button
                                        type="submit"
                                        disabled={pwForm.processing}
                                        className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
                                    >
                                        <Lock className="h-3.5 w-3.5" />
                                        {pwForm.processing ? 'Memverifikasi OTP...' : 'Verifikasi OTP & Perbarui Kata Sandi'}
                                    </button>
                                </form>
                            ) : (
                                <form onSubmit={handleRequestAdmin} className="space-y-3">
                                    <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 text-xs leading-relaxed text-[var(--text-2)]">
                                        Gunakan jalur ini jika email kampus tidak aktif atau Anda ingin <strong>Admin Akademik</strong> memperbarui kata sandi akun Anda secara langsung.
                                    </div>
                                    <div>
                                        <label className="block text-xs font-medium text-[var(--text)]">
                                            Catatan / Alasan Pembaruan Sandi
                                        </label>
                                        <textarea
                                            rows={3}
                                            value={reqAdminForm.data.reason}
                                            onChange={(e) => reqAdminForm.setData('reason', e.target.value)}
                                            placeholder="Contoh: Mohon pembaruan kata sandi oleh Admin Akademik karena belum menerima OTP di email lama."
                                            className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2.5 text-xs"
                                        />
                                    </div>
                                    <button
                                        type="submit"
                                        disabled={reqAdminForm.processing}
                                        className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
                                    >
                                        <UserCog className="h-3.5 w-3.5" />
                                        {reqAdminForm.processing ? 'Mengirim Pengajuan...' : 'Ajukan Pembaruan Sandi ke Admin Akademik'}
                                    </button>
                                </form>
                            )}
                        </SectionCard>

                        <SectionCard
                            title="Riwayat Keamanan & Aktivitas Terakhir"
                            subtitle="Tercatat otomatis pada jejak audit sistem"
                        >
                            {recentActivity.length === 0 ? (
                                <p className="text-xs text-[var(--text-3)]">Belum ada catatan aktivitas terbaru.</p>
                            ) : (
                                <div className="divide-y divide-[var(--border)]">
                                    {recentActivity.map((log) => (
                                        <div key={log.id} className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                                            <div>
                                                <span className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--accent)]">
                                                    {log.action}
                                                </span>
                                                <p className="mt-1 text-xs text-[var(--text)]">{log.summary}</p>
                                            </div>
                                            <span className="shrink-0 font-mono text-[11px] text-[var(--text-3)]">
                                                {formatDateTimeId(log.created_at)}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </SectionCard>
                    </div>
                </div>
            </div>
        </AppShell>
    );
}
