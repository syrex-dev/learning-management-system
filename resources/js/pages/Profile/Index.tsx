import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Head, Link, router, useForm, usePage } from '@inertiajs/react';
import { QRCodeSVG } from 'qrcode.react';
import {
    Activity,
    Award,
    Bell,
    BookOpen,
    Camera,
    Check,
    CheckCircle2,
    Clock,
    Copy,
    Download,
    Eye,
    EyeOff,
    GraduationCap,
    KeyRound,
    Lock,
    LogOut,
    Mail,
    MapPin,
    Monitor,
    Phone,
    RefreshCw,
    Save,
    Search,
    Send,
    ShieldAlert,
    ShieldCheck,
    Smartphone,
    Star,
    Trash2,
    Upload,
    User,
    UserCog,
} from 'lucide-react';
import AppShell from '@/layouts/AppShell';
import {
    ConfirmDialog,
    PageHeader,
    Pagination,
    SectionCard,
    Select,
    StatusBadge,
    UserAvatar,
    cn,
    formatDateTimeId,
    useClientPagination,
} from '@/components/ui';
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

interface ActiveSessionItem {
    id: string;
    ip_address: string;
    user_agent: string;
    device_type?: 'mobile' | 'desktop';
    device_label?: string;
    last_active_at: string;
    is_current: boolean;
}

interface ContactProfile {
    phone: string;
    gender: string;
    city: string;
    district: string;
    village: string;
    address: string;
}

interface Props {
    advisor: { name: string; identifier: string; email: string } | null;
    contactProfile?: ContactProfile;
    stats: {
        enrolled_classes: number;
        taught_classes: number;
        advisees_count?: number;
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
    hasActivePersonalEmailOtp?: boolean;
    activeSessions?: ActiveSessionItem[];
    mySusSurvey?: {
        id: number;
        responses: number[];
        sus_score: number;
        feedback: string | null;
        updated_at: string;
    } | null;
    twoFactor?: {
        enabled: boolean;
        confirmed_at: string | null;
        has_pending_secret: boolean;
        pending_secret: string | null;
        pending_uri: string | null;
        recovery_codes_count: number;
    };
    notificationPreferences?: {
        in_app: boolean;
        email_assignments: boolean;
        email_grades: boolean;
        email_attendance: boolean;
        digest_daily: boolean;
    };
}

const SUS_ITEMS: string[] = [
    'Saya rasa saya ingin menggunakan LMS ini secara rutin.',
    'Saya merasa LMS ini terlalu rumit padahal seharusnya bisa lebih sederhana.',
    'Saya merasa LMS ini mudah digunakan.',
    'Saya merasa perlu bantuan teknis untuk dapat menggunakan LMS ini.',
    'Saya merasa berbagai fitur dalam LMS ini terintegrasi dengan baik.',
    'Saya merasa terlalu banyak ketidakkonsistenan dalam LMS ini.',
    'Saya membayangkan kebanyakan orang akan cepat mempelajari cara menggunakan LMS ini.',
    'Saya merasa LMS ini sangat merepotkan untuk digunakan.',
    'Saya merasa sangat percaya diri saat menggunakan LMS ini.',
    'Saya perlu mempelajari banyak hal terlebih dahulu sebelum bisa menggunakan LMS ini.',
];

function computeLiveSusScore(responses: number[]): number {
    let sum = 0;
    for (let i = 0; i < 10; i++) {
        const val = Number(responses[i] ?? 3);
        sum += i % 2 === 0 ? val - 1 : 5 - val;
    }
    return Math.round(sum * 2.5 * 10) / 10;
}

function getPasswordStrength(pw: string): { score: number; label: string; toneClass: string } {
    if (!pw) return { score: 0, label: 'Belum diisi', toneClass: 'bg-[var(--surface-3)]' };
    let pts = 0;
    if (pw.length >= 8) pts++;
    if (pw.length >= 12) pts++;
    if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) pts++;
    if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) pts++;
    if (pts <= 1) return { score: 1, label: 'Lemah', toneClass: 'bg-[var(--danger)]' };
    if (pts === 2) return { score: 2, label: 'Cukup', toneClass: 'bg-[var(--warning)]' };
    if (pts === 3) return { score: 3, label: 'Kuat', toneClass: 'bg-[var(--accent)]' };
    return { score: 4, label: 'Sangat Kuat', toneClass: 'bg-[var(--success)]' };
}

function getActivityCategory(action: string): 'auth' | 'security' | 'profile' | 'other' {
    const a = action.toUpperCase();
    if (a.includes('SSO') || a.includes('SESSION') || a.includes('LOGIN') || a.includes('LOGOUT')) return 'auth';
    if (a.includes('PASSWORD') || a.includes('2FA') || a.includes('OTP')) return 'security';
    if (a.includes('PROFILE') || a.includes('PDP') || a.includes('SUS')) return 'profile';
    return 'other';
}

export default function ProfileIndex({
    advisor,
    contactProfile,
    stats,
    recentActivity,
    passwordRequests,
    hasActiveOtp,
    hasActivePersonalEmailOtp = false,
    activeSessions = [],
    mySusSurvey = null,
    twoFactor,
    notificationPreferences,
}: Props) {
    const { props } = usePage<SharedProps>();
    const user = props.auth.user!;
    const sso = props.auth.sso_session;
    const flash = props.flash;

    const [activeTab, setActiveTab] = useState<'biodata' | 'security' | 'preferences' | 'activity' | 'sus'>('biodata');
    const [securityTab, setSecurityTab] = useState<'otp' | 'admin'>('otp');
    const [sendingOtp, setSendingOtp] = useState(false);
    const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
    const [showCurPw, setShowCurPw] = useState(false);
    const [showNewPw, setShowNewPw] = useState(false);
    const [copiedKey, setCopiedKey] = useState<string | null>(null);
    const [confirmDisable2fa, setConfirmDisable2fa] = useState(false);
    const [confirmLogoutOthers, setConfirmLogoutOthers] = useState(false);
    const [revokeSessionTarget, setRevokeSessionTarget] = useState<ActiveSessionItem | null>(null);
    const [confirmRemoveAvatar, setConfirmRemoveAvatar] = useState(false);
    const [confirmRemovePersonalEmail, setConfirmRemovePersonalEmail] = useState(false);
    const [editingPersonalEmail, setEditingPersonalEmail] = useState(false);
    const [otpCooldown, setOtpCooldown] = useState(0);
    const [activitySearch, setActivitySearch] = useState('');
    const [activityCategory, setActivityCategory] = useState<'all' | 'auth' | 'security' | 'profile' | 'other'>('all');
    const fileInputRef = useRef<HTMLInputElement | null>(null);
    const personalEmailSectionRef = useRef<HTMLDivElement | null>(null);
    const otpBoxRefs = useRef<Array<HTMLInputElement | null>>([]);

    useEffect(() => {
        if (otpCooldown <= 0) return;
        const timer = window.setInterval(() => {
            setOtpCooldown((prev) => (prev > 0 ? prev - 1 : 0));
        }, 1000);
        return () => window.clearInterval(timer);
    }, [otpCooldown]);

    const avatarForm = useForm<{ avatar: File | null }>({ avatar: null });
    const contactForm = useForm<ContactProfile>({
        phone: contactProfile?.phone ?? '',
        gender: contactProfile?.gender ?? '',
        city: contactProfile?.city ?? '',
        district: contactProfile?.district ?? '',
        village: contactProfile?.village ?? '',
        address: contactProfile?.address ?? '',
    });
    const pwForm = useForm({
        current_password: '',
        otp_code: '',
        password: '',
        password_confirmation: '',
    });
    const reqAdminForm = useForm({ reason: '' });
    const totpConfirmForm = useForm({ code: '' });
    const disable2faForm = useForm({ current_password: '' });
    const personalEmailSendForm = useForm({
        personal_email: user.pending_personal_email ?? '',
    });
    const personalEmailVerifyForm = useForm({ otp_code: '' });
    const notifPrefForm = useForm({
        in_app: notificationPreferences?.in_app ?? true,
        email_assignments: notificationPreferences?.email_assignments ?? true,
        email_grades: notificationPreferences?.email_grades ?? true,
        email_attendance: notificationPreferences?.email_attendance ?? false,
        digest_daily: notificationPreferences?.digest_daily ?? false,
    });
    const susForm = useForm<{ responses: number[]; feedback: string }>({
        responses:
            Array.isArray(mySusSurvey?.responses) && mySusSurvey.responses.length === 10
                ? mySusSurvey.responses.map((v) => Number(v))
                : [4, 2, 4, 2, 4, 2, 4, 2, 4, 2],
        feedback: mySusSurvey?.feedback ?? '',
    });

    const handleCopy = async (key: string, text: string) => {
        try {
            await navigator.clipboard?.writeText(text);
            setCopiedKey(key);
            setTimeout(() => setCopiedKey(null), 1800);
        } catch {
            // Clipboard permission not available
        }
    };

    const handleAvatarUpload = (e: React.FormEvent) => {
        e.preventDefault();
        if (!avatarForm.data.avatar) return;
        avatarForm.post('/profile/avatar', {
            forceFormData: true,
            preserveScroll: true,
            onSuccess: () => {
                avatarForm.reset();
                setAvatarPreview(null);
                if (fileInputRef.current) fileInputRef.current.value = '';
            },
        });
    };

    const handleSaveContact = (e: React.FormEvent) => {
        e.preventDefault();
        contactForm.post('/profile/contact', { preserveScroll: true });
    };

    const handleSendOtp = () => {
        setSendingOtp(true);
        router.post('/profile/password/send-otp', {}, { preserveScroll: true, onFinish: () => setSendingOtp(false) });
    };

    const handleChangePassword = (e: React.FormEvent) => {
        e.preventDefault();
        pwForm.post('/profile/password', { preserveScroll: true, onSuccess: () => pwForm.reset() });
    };

    const handleRequestAdmin = (e: React.FormEvent) => {
        e.preventDefault();
        reqAdminForm.post('/profile/password/request-admin', {
            preserveScroll: true,
            onSuccess: () => reqAdminForm.reset(),
        });
    };

    const handleEnableTwoFactor = () => router.post('/profile/two-factor/enable', {}, { preserveScroll: true });

    const handleConfirmTwoFactor = (e: React.FormEvent) => {
        e.preventDefault();
        totpConfirmForm.post('/profile/two-factor/confirm', {
            preserveScroll: true,
            onSuccess: () => totpConfirmForm.reset(),
        });
    };

    const handleSaveNotifPrefs = (e: React.FormEvent) => {
        e.preventDefault();
        notifPrefForm.post('/profile/notification-preferences', { preserveScroll: true });
    };

    const handleSendPersonalEmailOtp = (e: React.FormEvent) => {
        e.preventDefault();
        personalEmailSendForm.post('/profile/personal-email/send-otp', {
            preserveScroll: true,
            onSuccess: () => {
                setOtpCooldown(60);
                personalEmailVerifyForm.reset();
                window.setTimeout(() => otpBoxRefs.current[0]?.focus(), 80);
            },
        });
    };

    const handleResendPersonalEmailOtp = () => {
        const target = user.pending_personal_email || personalEmailSendForm.data.personal_email;
        if (!target || otpCooldown > 0) return;
        router.post(
            '/profile/personal-email/send-otp',
            { personal_email: target },
            {
                preserveScroll: true,
                onSuccess: () => {
                    setOtpCooldown(60);
                    personalEmailVerifyForm.reset();
                    window.setTimeout(() => otpBoxRefs.current[0]?.focus(), 80);
                },
            },
        );
    };

    const handleVerifyPersonalEmailOtp = (e: React.FormEvent) => {
        e.preventDefault();
        personalEmailVerifyForm.post('/profile/personal-email/verify', {
            preserveScroll: true,
            onSuccess: () => {
                personalEmailVerifyForm.reset();
                personalEmailSendForm.reset();
                setEditingPersonalEmail(false);
                setOtpCooldown(0);
            },
        });
    };

    const updateOtpAt = (index: number, raw: string) => {
        const digit = raw.replace(/\D/g, '').slice(-1);
        const chars = Array.from({ length: 6 }, (_, i) => personalEmailVerifyForm.data.otp_code[i] ?? '');
        chars[index] = digit;
        personalEmailVerifyForm.setData('otp_code', chars.join(''));
        if (digit && index < 5) {
            otpBoxRefs.current[index + 1]?.focus();
        }
    };

    const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Backspace') {
            const currentVal = personalEmailVerifyForm.data.otp_code[index] ?? '';
            if (!currentVal && index > 0) {
                e.preventDefault();
                const chars = Array.from({ length: 6 }, (_, i) => personalEmailVerifyForm.data.otp_code[i] ?? '');
                chars[index - 1] = '';
                personalEmailVerifyForm.setData('otp_code', chars.join(''));
                otpBoxRefs.current[index - 1]?.focus();
            }
        } else if (e.key === 'ArrowLeft' && index > 0) {
            e.preventDefault();
            otpBoxRefs.current[index - 1]?.focus();
        } else if (e.key === 'ArrowRight' && index < 5) {
            e.preventDefault();
            otpBoxRefs.current[index + 1]?.focus();
        }
    };

    const handleOtpPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
        const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
        if (!pasted) return;
        e.preventDefault();
        personalEmailVerifyForm.setData('otp_code', pasted);
        const nextIndex = Math.min(pasted.length, 5);
        otpBoxRefs.current[nextIndex]?.focus();
    };

    const jumpToPersonalEmail = () => {
        setActiveTab('biodata');
        window.requestAnimationFrame(() => {
            window.setTimeout(() => {
                personalEmailSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }, 40);
        });
    };

    const personalEmailVerified = Boolean(user.personal_email && user.personal_email_verified_at);
    const activeRecoveryEmail = personalEmailVerified ? user.personal_email! : user.email;
    const typedPersonalEmail = personalEmailSendForm.data.personal_email.trim().toLowerCase();
    const isCampusDomainTyped =
        typedPersonalEmail.includes('@') &&
        (typedPersonalEmail === user.email.toLowerCase() ||
            typedPersonalEmail.endsWith('.ac.id') ||
            typedPersonalEmail.endsWith('@ac.id'));

    const primaryRoleStat =
        user.role === 'dosen' || user.role === 'dosen_pa' || user.role === 'kaprodi'
            ? { label: 'Kelas Diampu', value: stats.taught_classes }
            : { label: 'Kelas Aktif', value: stats.enrolled_classes };

    const secondaryRoleStat =
        user.role === 'mahasiswa'
            ? { label: 'Nilai Terbit', value: stats.published_grades, toneClass: 'text-[var(--success)]' }
            : user.role === 'dosen_pa' || user.role === 'kaprodi'
              ? { label: 'Mhs Bimbingan', value: stats.advisees_count ?? 0, toneClass: 'text-[var(--accent-fg)]' }
              : { label: 'Jejak Audit', value: stats.audit_events, toneClass: 'text-[var(--text)]' };

    const pwStrength = getPasswordStrength(pwForm.data.password);
    const pwMismatch =
        pwForm.data.password_confirmation.length > 0 && pwForm.data.password !== pwForm.data.password_confirmation;

    const liveSusScore = useMemo(() => computeLiveSusScore(susForm.data.responses), [susForm.data.responses]);

    const filteredActivity = useMemo(() => {
        const q = activitySearch.trim().toLowerCase();
        return recentActivity.filter((log) => {
            if (activityCategory !== 'all' && getActivityCategory(log.action) !== activityCategory) return false;
            if (!q) return true;
            return (
                log.action.toLowerCase().includes(q) ||
                log.summary.toLowerCase().includes(q) ||
                (log.ip_address ?? '').toLowerCase().includes(q)
            );
        });
    }, [recentActivity, activitySearch, activityCategory]);

    const {
        page: actPage,
        setPage: setActPage,
        pageSize: actPageSize,
        setPageSize: setActPageSize,
        totalItems: actTotalItems,
        totalPages: actTotalPages,
        pagedItems: pagedActivity,
    } = useClientPagination(filteredActivity, 8);

    const otherSessionsCount = activeSessions.filter((s) => !s.is_current).length;

    const readinessChecks = [
        {
            key: 'privacy',
            label: 'Persetujuan UU PDP',
            done: Boolean(user.privacy_accepted_at),
            actionLabel: 'Lihat Privasi →',
            onAction: () => setActiveTab('biodata'),
        },
        {
            key: 'personalEmail',
            label: 'Email Pribadi Terverifikasi (OTP)',
            done: personalEmailVerified,
            actionLabel: 'Verifikasi Email →',
            onAction: jumpToPersonalEmail,
        },
        {
            key: 'contact',
            label: 'Kontak & Domisili',
            done: Boolean(contactProfile?.phone && contactProfile?.city),
            actionLabel: 'Lengkapi Kontak →',
            onAction: () => setActiveTab('biodata'),
        },
        {
            key: 'twofactor',
            label: 'Keamanan 2FA TOTP',
            done: Boolean(twoFactor?.enabled),
            actionLabel: 'Aktifkan 2FA →',
            onAction: () => setActiveTab('security'),
        },
    ];
    const readinessDoneCount = readinessChecks.filter((c) => c.done).length;
    const nextReadinessStep = readinessChecks.find((c) => !c.done) ?? null;

    return (
        <AppShell>
            <Head title="Profil & Keamanan Akun" />

            <div className="w-full min-w-0 space-y-5 py-1 sm:py-2">
                <PageHeader
                    breadcrumbs={[
                        { label: 'Beranda', href: '/dashboard' },
                        { label: 'Profil & Keamanan Akun' },
                    ]}
                    title="Profil & Pengaturan Akun"
                    description="Kelola biodata kontak, email pribadi verifikasi OTP, kata sandi, 2FA TOTP, sesi perangkat aktif, dan preferensi notifikasi."
                    actions={
                        <div className="flex flex-wrap items-center gap-2">
                            <a
                                href="/profile/export-my-data"
                                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                            >
                                <Download className="h-3.5 w-3.5 text-[var(--accent-fg)]" />
                                Unduh Data (JSON)
                            </a>
                            <button
                                type="button"
                                onClick={() => router.post('/sso/logout')}
                                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--danger)] transition-colors hover:border-[var(--danger)] hover:bg-[var(--danger-soft)]"
                            >
                                <LogOut className="h-3.5 w-3.5" />
                                Keluar
                            </button>
                        </div>
                    }
                />

                {/* Identity Header */}
                <section className="card-surface overflow-hidden rounded-2xl border shadow-xs">
                    <div className="relative h-14 border-b border-[var(--border)] bg-[var(--surface-2)]/80 sm:h-16">
                        <div className="flex h-full items-start justify-end gap-2 p-3 sm:px-6 sm:pt-3.5">
                            {user.cohort_year && (
                                <span className="hidden items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)]/90 px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--text-2)] backdrop-blur-xs sm:inline-flex">
                                    Angk. {user.cohort_year}
                                    {user.semester ? ` · Sem ${user.semester}` : ''}
                                </span>
                            )}
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)]/90 px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-2)] backdrop-blur-xs">
                                <span
                                    className={cn(
                                        'h-1.5 w-1.5 rounded-full',
                                        user.is_active ? 'bg-emerald-500' : 'bg-amber-500',
                                    )}
                                />
                                {user.is_active ? 'Akun SSO Aktif' : 'Menunggu Aktivasi'}
                            </span>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 divide-y divide-[var(--border)] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
                        {/* Left Identity Showcase */}
                        <div className="flex flex-col gap-4 px-5 pt-0 pb-5 sm:flex-row sm:items-start sm:px-6 sm:pb-6 lg:col-span-7">
                            <div className="relative z-10 -mt-10 shrink-0 self-start sm:-mt-12">
                                <UserAvatar
                                    name={user.name}
                                    avatarUrl={avatarPreview ?? user.avatar_url}
                                    size="xl"
                                    className="!h-20 !w-20 !rounded-2xl !text-2xl shadow-md ring-4 ring-[var(--surface)] sm:!h-24 sm:!w-24"
                                />
                                <input
                                    ref={fileInputRef}
                                    type="file"
                                    accept="image/png,image/jpeg,image/webp,image/gif"
                                    className="hidden"
                                    onChange={(e) => {
                                        const file = e.target.files?.[0] ?? null;
                                        avatarForm.setData('avatar', file);
                                        setAvatarPreview(file ? URL.createObjectURL(file) : null);
                                    }}
                                />
                                <button
                                    type="button"
                                    onClick={() => fileInputRef.current?.click()}
                                    title="Pilih foto profil baru"
                                    aria-label="Pilih foto profil baru"
                                    className="absolute -right-1.5 -bottom-1.5 flex h-8 w-8 items-center justify-center rounded-xl border-2 border-[var(--surface)] bg-[var(--accent)] text-white shadow-md transition-transform hover:scale-105 hover:bg-[var(--accent-hover)]"
                                >
                                    <Camera className="h-3.5 w-3.5" />
                                </button>
                            </div>

                            <div className="min-w-0 flex-1 sm:pt-3">
                                <div className="flex flex-wrap items-center gap-2">
                                    <h2 className="truncate text-xl font-bold tracking-tight text-[var(--text)] sm:text-2xl">
                                        {user.name}
                                    </h2>
                                    <span className="rounded-md bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-fg)]">
                                        {user.role_label}
                                    </span>
                                    <StatusBadge
                                        status={twoFactor?.enabled ? 'disetujui' : 'pantau'}
                                        labelOverride={twoFactor?.enabled ? '2FA TOTP Aktif' : '2FA Belum Aktif'}
                                    />
                                </div>

                                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[var(--text-2)]">
                                    <button
                                        type="button"
                                        onClick={() => handleCopy('id', user.identifier)}
                                        title="Salin NIM/NIDN"
                                        className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--text)] transition-colors hover:border-[var(--accent)]"
                                    >
                                        {user.identifier}
                                        {copiedKey === 'id' ? (
                                            <Check className="h-3 w-3 text-[var(--success)]" />
                                        ) : (
                                            <Copy className="h-3 w-3 text-[var(--text-3)]" />
                                        )}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => handleCopy('email', user.email)}
                                        title="Email login kampus (.ac.id hanya untuk masuk SSO)"
                                        className="inline-flex min-w-0 items-center gap-1.5 text-[var(--text-2)] transition-colors hover:text-[var(--accent-fg)]"
                                    >
                                        <Mail className="h-3.5 w-3.5 shrink-0 text-[var(--text-3)]" />
                                        <span className="truncate">{user.email}</span>
                                        <span className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 text-[10px] text-[var(--text-3)]">
                                            Login
                                        </span>
                                        {copiedKey === 'email' && (
                                            <Check className="h-3 w-3 shrink-0 text-[var(--success)]" />
                                        )}
                                    </button>
                                    {personalEmailVerified ? (
                                        <button
                                            type="button"
                                            onClick={() => handleCopy('personal_email', user.personal_email!)}
                                            title="Email pribadi aktif terverifikasi (tujuan informasi & OTP)"
                                            className="inline-flex min-w-0 items-center gap-1.5 rounded-md border border-[var(--success)]/35 bg-[var(--success-soft)]/50 px-2 py-0.5 text-[11px] font-medium text-[var(--text)] transition-colors hover:border-[var(--success)]"
                                        >
                                            <CheckCircle2 className="h-3 w-3 shrink-0 text-[var(--success)]" />
                                            <span className="truncate">{user.personal_email}</span>
                                            {copiedKey === 'personal_email' && (
                                                <Check className="h-3 w-3 shrink-0 text-[var(--success)]" />
                                            )}
                                        </button>
                                    ) : (
                                        <button
                                            type="button"
                                            onClick={jumpToPersonalEmail}
                                            className="inline-flex items-center gap-1 rounded-md border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-700 hover:bg-amber-500/20 dark:text-amber-300"
                                        >
                                            <ShieldAlert className="h-3 w-3 shrink-0" />
                                            Tautkan Email Pribadi
                                        </button>
                                    )}
                                    <span className="inline-flex min-w-0 items-center gap-1.5 text-[var(--text-2)]">
                                        <GraduationCap className="h-3.5 w-3.5 shrink-0 text-[var(--text-3)]" />
                                        <span className="truncate">{user.prodi ?? 'Politeknik Mardira Indonesia'}</span>
                                    </span>
                                </div>

                                <div className="mt-3 flex flex-wrap items-center gap-2">
                                    {avatarForm.data.avatar ? (
                                        <form onSubmit={handleAvatarUpload} className="flex flex-wrap items-center gap-2">
                                            <button
                                                type="submit"
                                                disabled={avatarForm.processing}
                                                className="inline-flex h-7.5 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-[11px] font-semibold text-white shadow-xs hover:bg-[var(--accent-hover)] disabled:opacity-60"
                                            >
                                                <Upload className="h-3 w-3" />
                                                {avatarForm.processing ? 'Menyimpan...' : 'Simpan Foto Baru'}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    avatarForm.reset();
                                                    setAvatarPreview(null);
                                                    if (fileInputRef.current) fileInputRef.current.value = '';
                                                }}
                                                className="inline-flex h-7.5 items-center rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11px] font-medium text-[var(--text-2)] hover:text-[var(--text)]"
                                            >
                                                Batal
                                            </button>
                                        </form>
                                    ) : (
                                        <button
                                            type="button"
                                            onClick={() => fileInputRef.current?.click()}
                                            className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 text-[11px] font-medium text-[var(--text-2)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                        >
                                            <Camera className="h-3 w-3" />
                                            Ganti Foto Profil
                                        </button>
                                    )}

                                    {user.avatar_url && !avatarForm.data.avatar && (
                                        <button
                                            type="button"
                                            onClick={() => setConfirmRemoveAvatar(true)}
                                            className="inline-flex h-7 items-center gap-1 rounded-lg border border-transparent px-2 text-[11px] font-medium text-[var(--danger)] transition-colors hover:border-[var(--danger)]/30 hover:bg-[var(--danger-soft)]"
                                        >
                                            <Trash2 className="h-3 w-3" />
                                            Hapus Foto
                                        </button>
                                    )}
                                </div>
                                {avatarForm.errors.avatar && (
                                    <p className="mt-1.5 text-xs text-[var(--danger)]">{avatarForm.errors.avatar}</p>
                                )}
                            </div>
                        </div>

                        {/* Account Summary & Readiness */}
                        <div className="flex flex-col justify-between gap-3 bg-[var(--bg)]/45 p-4 sm:p-5 lg:col-span-5">
                            <div className="grid grid-cols-3 gap-2.5">
                                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5">
                                    <div className="flex items-center justify-between text-[var(--text-3)]">
                                        <span className="truncate text-[11px] font-medium">{primaryRoleStat.label}</span>
                                        <BookOpen className="h-3.5 w-3.5 shrink-0 text-[var(--accent-fg)]" />
                                    </div>
                                    <div className="mt-1 font-mono text-xl font-bold text-[var(--text)] tabular-nums">
                                        {primaryRoleStat.value}
                                    </div>
                                </div>

                                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5">
                                    <div className="flex items-center justify-between text-[var(--text-3)]">
                                        <span className="truncate text-[11px] font-medium">{secondaryRoleStat.label}</span>
                                        <Award className="h-3.5 w-3.5 shrink-0 text-[var(--success)]" />
                                    </div>
                                    <div className={cn('mt-1 font-mono text-xl font-bold tabular-nums', secondaryRoleStat.toneClass)}>
                                        {secondaryRoleStat.value}
                                    </div>
                                </div>

                                <button
                                    type="button"
                                    onClick={() => setActiveTab('security')}
                                    className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-left transition-colors hover:border-[var(--accent)]"
                                >
                                    <div className="flex items-center justify-between text-[var(--text-3)]">
                                        <span className="truncate text-[11px] font-medium">Perangkat</span>
                                        <Monitor className="h-3.5 w-3.5 shrink-0 text-[var(--accent-fg)]" />
                                    </div>
                                    <div className="mt-1 font-mono text-xl font-bold text-[var(--accent-fg)] tabular-nums">
                                        {activeSessions.length}
                                    </div>
                                </button>
                            </div>

                            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5">
                                <div className="flex items-center justify-between gap-2 text-[11px]">
                                    <span className="font-medium text-[var(--text-2)]">
                                        Kelengkapan &amp; Proteksi Akun ({readinessDoneCount}/4)
                                    </span>
                                    {nextReadinessStep ? (
                                        <button
                                            type="button"
                                            onClick={nextReadinessStep.onAction}
                                            className="font-semibold text-[var(--accent-fg)] hover:underline"
                                        >
                                            {nextReadinessStep.actionLabel}
                                        </button>
                                    ) : (
                                        <span className="inline-flex items-center gap-1 font-semibold text-[var(--success)]">
                                            <ShieldCheck className="h-3.5 w-3.5" />
                                            Optimal
                                        </span>
                                    )}
                                </div>
                                <div className="mt-2 grid grid-cols-4 gap-1.5" aria-label="Progres kelengkapan akun">
                                    {[...readinessChecks]
                                        .sort((a, b) => Number(b.done) - Number(a.done))
                                        .map((check) => (
                                            <div
                                                key={check.key}
                                                title={`${check.label}: ${check.done ? 'Lengkap' : 'Belum lengkap'}`}
                                                className={cn(
                                                    'h-1.5 rounded-full transition-colors',
                                                    check.done ? 'bg-[var(--accent)]' : 'bg-[var(--surface-2)]',
                                                )}
                                            />
                                        ))}
                                </div>
                            </div>
                        </div>
                    </div>
                </section>

                {/* Clean 5-Tab Underline Navigation */}
                <div className="flex gap-1 overflow-x-auto border-b border-[var(--border)] pb-px">
                    {(
                        [
                            { id: 'biodata', label: 'Biodata & Kontak', icon: User },
                            { id: 'security', label: 'Keamanan & Sesi', icon: KeyRound },
                            { id: 'preferences', label: 'Preferensi Notifikasi', icon: Bell },
                            { id: 'activity', label: `Aktivitas (${recentActivity.length})`, icon: Activity },
                            { id: 'sus', label: mySusSurvey ? `Survei SUS (${mySusSurvey.sus_score})` : 'Survei SUS', icon: Star },
                        ] as const
                    ).map((tab) => {
                        const Icon = tab.icon;
                        const active = activeTab === tab.id;
                        return (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => setActiveTab(tab.id)}
                                className={cn(
                                    'inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-xs transition-colors',
                                    active
                                        ? 'border-[var(--accent)] font-semibold text-[var(--accent-fg)]'
                                        : 'border-transparent font-medium text-[var(--text-2)] hover:text-[var(--text)]',
                                )}
                            >
                                <Icon className="h-3.5 w-3.5 shrink-0" />
                                <span>{tab.label}</span>
                                {tab.id === 'security' && !twoFactor?.enabled && (
                                    <span
                                        title="2FA TOTP belum aktif"
                                        aria-label="2FA belum aktif"
                                        className="h-1.5 w-1.5 rounded-full bg-[var(--warning)]"
                                    />
                                )}
                            </button>
                        );
                    })}
                </div>

                {/* TAB 1: BIODATA RESMI & KONTAK MANDIRI */}
                {activeTab === 'biodata' && (
                    <div className="space-y-5">
                        {/* Row 1: Identitas Resmi SSO (7 cols) + Email Pribadi Verifikasi (5 cols) */}
                        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-stretch [&>*]:min-w-0">
                            <div className="flex flex-col lg:col-span-7">
                                <SectionCard
                                    title="Identitas Resmi SSO"
                                    subtitle="Data induk kampus yang tersinkron dari sistem SSO"
                                    className="flex h-full flex-col"
                                >
                                    <dl className="divide-y divide-[var(--border)]/70 text-xs">
                                        <div className="flex items-center justify-between gap-3 py-2.5 first:pt-0">
                                            <dt className="text-[var(--text-3)]">Nama Lengkap</dt>
                                            <dd className="text-right font-semibold text-[var(--text)]">{user.name}</dd>
                                        </div>
                                        <div className="flex items-center justify-between gap-3 py-2.5">
                                            <dt className="text-[var(--text-3)]">NIM / NIDN / ID</dt>
                                            <dd className="font-mono font-semibold text-[var(--text)]">{user.identifier}</dd>
                                        </div>
                                        <div className="flex items-center justify-between gap-3 py-2.5">
                                            <dt className="text-[var(--text-3)]">
                                                Email Login Kampus
                                                <span className="block text-[10px] text-[var(--text-3)]">Hanya untuk masuk SSO (.ac.id)</span>
                                            </dt>
                                            <dd className="flex items-center gap-1.5 truncate font-mono text-[var(--text)]">
                                                <span className="truncate">{user.email}</span>
                                                <button
                                                    type="button"
                                                    onClick={() => handleCopy('email', user.email)}
                                                    className="shrink-0 text-[var(--text-3)] hover:text-[var(--accent-fg)]"
                                                    title="Salin email kampus"
                                                >
                                                    {copiedKey === 'email' ? (
                                                        <Check className="h-3 w-3 text-[var(--success)]" />
                                                    ) : (
                                                        <Copy className="h-3 w-3" />
                                                    )}
                                                </button>
                                            </dd>
                                        </div>
                                        <div className="flex items-center justify-between gap-3 py-2.5">
                                            <dt className="text-[var(--text-3)]">Program Studi / Unit</dt>
                                            <dd className="text-right font-medium text-[var(--text)]">
                                                {user.prodi ?? 'Politeknik Mardira Indonesia'}
                                            </dd>
                                        </div>
                                        {(user.cohort_year || user.semester) && (
                                            <div className="flex items-center justify-between gap-3 py-2.5">
                                                <dt className="text-[var(--text-3)]">Angkatan &amp; Semester</dt>
                                                <dd className="font-mono font-medium text-[var(--text)]">
                                                    {user.cohort_year ? `Angkatan ${user.cohort_year}` : ''}
                                                    {user.cohort_year && user.semester ? ' · ' : ''}
                                                    {user.semester ? `Semester ${user.semester}` : ''}
                                                </dd>
                                            </div>
                                        )}
                                        {advisor && (
                                            <div className="flex items-center justify-between gap-3 py-2.5">
                                                <dt className="text-[var(--text-3)]">Dosen Pembimbing PA</dt>
                                                <dd className="text-right">
                                                    <div className="font-semibold text-[var(--accent-fg)]">{advisor.name}</div>
                                                    <div className="font-mono text-[10.5px] text-[var(--text-3)]">
                                                        {advisor.identifier} · {advisor.email}
                                                    </div>
                                                </dd>
                                            </div>
                                        )}
                                        <div className="flex items-center justify-between gap-3 py-2.5">
                                            <dt className="text-[var(--text-3)]">Persetujuan UU PDP 2022</dt>
                                            <dd className="font-mono text-[var(--success)]">
                                                {formatDateTimeId(user.privacy_accepted_at)}
                                            </dd>
                                        </div>
                                        <div className="flex items-center justify-between gap-3 py-2.5 last:pb-0">
                                            <dt className="text-[var(--text-3)]">Masuk Terakhir</dt>
                                            <dd className="font-mono text-[var(--text)]">{formatDateTimeId(sso.auth_time)}</dd>
                                        </div>
                                    </dl>

                                    <details className="mt-4 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 text-[11px] text-[var(--text-2)]">
                                        <summary className="cursor-pointer font-medium text-[var(--text)]">
                                            Informasi Teknis Akun &amp; Hak Akses
                                        </summary>
                                        <div className="mt-2 space-y-1.5 border-t border-[var(--border)] pt-2 font-mono">
                                            <div className="flex justify-between gap-2">
                                                <span className="text-[var(--text-3)]">Provider</span>
                                                <span className="truncate">{sso.provider}</span>
                                            </div>
                                            <div className="flex justify-between gap-2">
                                                <span className="text-[var(--text-3)]">SSO Subject</span>
                                                <span className="truncate">{user.sso_sub}</span>
                                            </div>
                                            <div className="flex justify-between gap-2">
                                                <span className="text-[var(--text-3)]">Client ID</span>
                                                <span>{sso.client_id}</span>
                                            </div>
                                            <div className="flex justify-between gap-2">
                                                <span className="text-[var(--text-3)]">Level / Izin RBAC</span>
                                                <span>L{user.role_level} · {user.permissions.length} Izin</span>
                                            </div>
                                        </div>
                                    </details>
                                </SectionCard>
                            </div>

                            <div ref={personalEmailSectionRef} className="flex flex-col lg:col-span-5">
                                <SectionCard
                                    title="Email Pribadi &amp; Notifikasi"
                                    subtitle="Tujuan resmi info akademik, pengumuman, nilai, &amp; OTP sandi"
                                    className="flex h-full flex-col"
                                    action={
                                        personalEmailVerified ? (
                                            <StatusBadge status="disetujui" labelOverride="Terverifikasi" />
                                        ) : user.pending_personal_email ? (
                                            <StatusBadge status="siap_dikerjakan" labelOverride="Verifikasi OTP" />
                                        ) : (
                                            <StatusBadge status="pantau" labelOverride="Belum Terhubung" />
                                        )
                                    }
                                >
                                    {personalEmailVerified && !editingPersonalEmail && !user.pending_personal_email ? (
                                        <div className="flex flex-1 flex-col justify-between gap-4 text-xs">
                                            <dl className="divide-y divide-[var(--border)]/70">
                                                <div className="flex items-center justify-between gap-3 py-2.5 first:pt-0">
                                                    <dt className="text-[var(--text-3)]">Email Informasi</dt>
                                                    <dd className="flex min-w-0 items-center gap-1.5 font-mono font-semibold text-[var(--text)]">
                                                        <span className="truncate">{user.personal_email}</span>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleCopy('personal_email_card', String(user.personal_email))}
                                                            className="shrink-0 text-[var(--text-3)] hover:text-[var(--accent-fg)]"
                                                            title="Salin email pribadi"
                                                        >
                                                            {copiedKey === 'personal_email_card' ? (
                                                                <Check className="h-3 w-3 text-[var(--success)]" />
                                                            ) : (
                                                                <Copy className="h-3 w-3" />
                                                            )}
                                                        </button>
                                                    </dd>
                                                </div>
                                                <div className="flex items-center justify-between gap-3 py-2.5">
                                                    <dt className="text-[var(--text-3)]">Terverifikasi Pada</dt>
                                                    <dd className="font-mono text-[var(--success)]">
                                                        {formatDateTimeId(user.personal_email_verified_at)}
                                                    </dd>
                                                </div>
                                                <div className="flex items-center justify-between gap-3 py-2.5">
                                                    <dt className="text-[var(--text-3)]">Email Login SSO</dt>
                                                    <dd className="truncate font-mono text-[var(--text-2)]">{user.email}</dd>
                                                </div>
                                                <div className="py-2.5 last:pb-0">
                                                    <dt className="text-[var(--text-3)]">Informasi Tersampaikan</dt>
                                                    <dd className="mt-1 leading-relaxed text-[var(--text-2)]">
                                                        Pengumuman kelas, tenggat tugas &amp; kuis, publikasi nilai, presensi, dan kode OTP pemulihan kata sandi.
                                                    </dd>
                                                </div>
                                            </dl>

                                            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3">
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setEditingPersonalEmail(true);
                                                        personalEmailSendForm.setData('personal_email', '');
                                                    }}
                                                    className="inline-flex h-8.5 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                                >
                                                    <Mail className="h-3.5 w-3.5" />
                                                    Ubah Email
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setConfirmRemovePersonalEmail(true)}
                                                    className="inline-flex h-8.5 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                                                >
                                                    <Trash2 className="h-3.5 w-3.5" />
                                                    Putuskan Tautan
                                                </button>
                                            </div>
                                        </div>
                                    ) : !user.pending_personal_email ? (
                                        <form onSubmit={handleSendPersonalEmailOtp} className="flex flex-1 flex-col justify-between gap-4 text-xs">
                                            <div className="space-y-3">
                                                <div>
                                                    <label className="block font-medium text-[var(--text)]">
                                                        Alamat Email Pribadi Aktif
                                                    </label>
                                                    <div className="relative mt-1.5">
                                                        <Mail className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-3)]" />
                                                        <input
                                                            type="email"
                                                            required
                                                            value={personalEmailSendForm.data.personal_email}
                                                            onChange={(e) => personalEmailSendForm.setData('personal_email', e.target.value)}
                                                            placeholder="nama.anda@gmail.com"
                                                            className={cn(
                                                                'h-9.5 w-full rounded-lg border bg-[var(--bg)] pr-3 pl-9 font-mono text-xs focus:outline-none',
                                                                isCampusDomainTyped
                                                                    ? 'border-amber-500/70 focus:border-amber-500'
                                                                    : 'border-[var(--border)] focus:border-[var(--accent)]',
                                                            )}
                                                        />
                                                    </div>
                                                    {isCampusDomainTyped && (
                                                        <p className="mt-1.5 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                                                            Email kampus (.ac.id) hanya untuk login. Gunakan Gmail, Outlook, atau Yahoo pribadi.
                                                        </p>
                                                    )}
                                                    {personalEmailSendForm.errors.personal_email && (
                                                        <p className="mt-1.5 text-[11px] font-medium text-[var(--danger)]">
                                                            {personalEmailSendForm.errors.personal_email}
                                                        </p>
                                                    )}
                                                </div>

                                                <p className="text-[11px] leading-relaxed text-[var(--text-3)]">
                                                    Alamat ini wajib diverifikasi kode OTP 6 digit terlebih dahulu sebelum aktif. Email login{' '}
                                                    <span className="font-mono text-[var(--text-2)]">{user.email}</span> tetap dipakai saat masuk SSO.
                                                </p>
                                            </div>

                                            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3">
                                                {editingPersonalEmail && user.personal_email ? (
                                                    <button
                                                        type="button"
                                                        onClick={() => setEditingPersonalEmail(false)}
                                                        className="text-[11px] font-medium text-[var(--text-2)] hover:text-[var(--text)] hover:underline"
                                                    >
                                                        ← Batal ubah
                                                    </button>
                                                ) : (
                                                    <span className="text-[11px] text-[var(--text-3)]">Langkah 1 dari 2</span>
                                                )}
                                                <button
                                                    type="submit"
                                                    disabled={personalEmailSendForm.processing || !typedPersonalEmail || isCampusDomainTyped}
                                                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-55"
                                                >
                                                    <Send className="h-3.5 w-3.5" />
                                                    {personalEmailSendForm.processing ? 'Mengirim...' : 'Kirim Kode OTP'}
                                                </button>
                                            </div>
                                        </form>
                                    ) : (
                                        <form onSubmit={handleVerifyPersonalEmailOtp} className="flex flex-1 flex-col justify-between gap-4 text-xs">
                                            <div className="space-y-3.5">
                                                <div className="flex items-start justify-between gap-2 border-b border-[var(--border)]/70 pb-3">
                                                    <div className="min-w-0">
                                                        <div className="text-[11px] text-[var(--text-3)]">Kode verifikasi dikirim ke</div>
                                                        <div className="truncate font-mono text-xs font-semibold text-[var(--text)]">
                                                            {user.pending_personal_email}
                                                        </div>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setOtpCooldown(0);
                                                            personalEmailVerifyForm.reset();
                                                            router.delete('/profile/personal-email/pending', { preserveScroll: true });
                                                        }}
                                                        className="shrink-0 text-[11px] font-medium text-[var(--accent-fg)] hover:underline"
                                                    >
                                                        Ganti email
                                                    </button>
                                                </div>

                                                <div>
                                                    <div className="mb-2 flex items-center justify-between gap-2">
                                                        <label className="font-medium text-[var(--text)]">Kode OTP 6 Digit</label>
                                                        <span className="inline-flex items-center gap-1 text-[10.5px] text-[var(--text-3)]">
                                                            <Clock className="h-3 w-3" />
                                                            {hasActivePersonalEmailOtp ? 'Berlaku 10 menit' : 'Kedaluwarsa'}
                                                        </span>
                                                    </div>
                                                    <div className="grid grid-cols-6 gap-2">
                                                        {Array.from({ length: 6 }, (_, idx) => (
                                                            <input
                                                                key={idx}
                                                                ref={(el) => {
                                                                    otpBoxRefs.current[idx] = el;
                                                                }}
                                                                type="text"
                                                                inputMode="numeric"
                                                                maxLength={1}
                                                                aria-label={`Digit OTP ke-${idx + 1}`}
                                                                value={personalEmailVerifyForm.data.otp_code[idx] ?? ''}
                                                                onChange={(e) => updateOtpAt(idx, e.target.value)}
                                                                onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                                                                onPaste={handleOtpPaste}
                                                                className="h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] text-center font-mono text-base font-bold text-[var(--text)] transition-colors focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20 focus:outline-none"
                                                            />
                                                        ))}
                                                    </div>
                                                    {personalEmailVerifyForm.errors.otp_code && (
                                                        <p className="mt-2 text-[11px] font-medium text-[var(--danger)]">
                                                            {personalEmailVerifyForm.errors.otp_code}
                                                        </p>
                                                    )}
                                                    {flash?.dev_otp && !String(flash.dev_otp).includes('·') && (
                                                        <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-[var(--text-3)]">
                                                            <span>
                                                                Simulasi lokal: <strong className="font-mono text-[var(--accent-fg)]">{flash.dev_otp}</strong>
                                                            </span>
                                                            <button
                                                                type="button"
                                                                onClick={() => personalEmailVerifyForm.setData('otp_code', String(flash.dev_otp).slice(0, 6))}
                                                                className="font-semibold text-[var(--accent-fg)] hover:underline"
                                                            >
                                                                Isi otomatis
                                                            </button>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>

                                            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3">
                                                <button
                                                    type="button"
                                                    disabled={otpCooldown > 0}
                                                    onClick={handleResendPersonalEmailOtp}
                                                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--text-2)] hover:text-[var(--accent-fg)] disabled:cursor-not-allowed disabled:opacity-55"
                                                >
                                                    <RefreshCw className="h-3 w-3" />
                                                    {otpCooldown > 0 ? `Kirim ulang (${otpCooldown}d)` : 'Kirim ulang OTP'}
                                                </button>
                                                <button
                                                    type="submit"
                                                    disabled={
                                                        personalEmailVerifyForm.processing ||
                                                        personalEmailVerifyForm.data.otp_code.length !== 6
                                                    }
                                                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-55"
                                                >
                                                    <ShieldCheck className="h-3.5 w-3.5" />
                                                    {personalEmailVerifyForm.processing ? 'Memverifikasi...' : 'Verifikasi & Aktifkan'}
                                                </button>
                                            </div>
                                        </form>
                                    )}
                                </SectionCard>
                            </div>
                        </div>

                        {/* Row 2: Kontak & Domisili Pribadi */}
                        <SectionCard
                            title="Kontak &amp; Domisili Pribadi"
                            subtitle="Hak rektifikasi data pribadi mandiri (UU PDP No. 27/2022) untuk kontak darurat dan biodata"
                        >
                            <form onSubmit={handleSaveContact} className="space-y-3.5 text-xs">
                                <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
                                    <div>
                                        <label className="mb-1 flex items-center gap-1.5 font-medium text-[var(--text)]">
                                            <Phone className="h-3.5 w-3.5 text-[var(--text-3)]" />
                                            No. HP / WhatsApp
                                        </label>
                                        <input
                                            type="text"
                                            placeholder="Mis: 081234567890"
                                            value={contactForm.data.phone}
                                            onChange={(e) => contactForm.setData('phone', e.target.value)}
                                            className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs focus:border-[var(--accent)] focus:outline-none"
                                        />
                                        {contactForm.errors.phone && (
                                            <p className="mt-1 text-[11px] text-[var(--danger)]">{contactForm.errors.phone}</p>
                                        )}
                                    </div>

                                    <div>
                                        <label className="mb-1 block font-medium text-[var(--text)]">Jenis Kelamin</label>
                                        <Select
                                            value={contactForm.data.gender}
                                            onChange={(e) => contactForm.setData('gender', e.target.value)}
                                            className="h-9 w-full"
                                        >
                                            <option value="">-- Belum Diisi --</option>
                                            <option value="L">Laki-laki (L)</option>
                                            <option value="P">Perempuan (P)</option>
                                        </Select>
                                    </div>

                                    <div>
                                        <label className="mb-1 block font-medium text-[var(--text)]">Kota / Kabupaten</label>
                                        <input
                                            type="text"
                                            placeholder="Kab. Cimahi"
                                            value={contactForm.data.city}
                                            onChange={(e) => contactForm.setData('city', e.target.value)}
                                            className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs focus:border-[var(--accent)] focus:outline-none"
                                        />
                                    </div>

                                    <div>
                                        <label className="mb-1 block font-medium text-[var(--text)]">Kecamatan</label>
                                        <input
                                            type="text"
                                            placeholder="Cimahi Tengah"
                                            value={contactForm.data.district}
                                            onChange={(e) => contactForm.setData('district', e.target.value)}
                                            className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs focus:border-[var(--accent)] focus:outline-none"
                                        />
                                    </div>
                                </div>

                                <div className="grid gap-3.5 lg:grid-cols-12">
                                    <div className="lg:col-span-3">
                                        <label className="mb-1 block font-medium text-[var(--text)]">Kelurahan / Desa</label>
                                        <input
                                            type="text"
                                            placeholder="Baros"
                                            value={contactForm.data.village}
                                            onChange={(e) => contactForm.setData('village', e.target.value)}
                                            className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs focus:border-[var(--accent)] focus:outline-none"
                                        />
                                    </div>

                                    <div className="lg:col-span-9">
                                        <label className="mb-1 flex items-center gap-1.5 font-medium text-[var(--text)]">
                                            <MapPin className="h-3.5 w-3.5 text-[var(--text-3)]" />
                                            Alamat Domisili Lengkap
                                        </label>
                                        <input
                                            type="text"
                                            placeholder="Nama jalan, nomor rumah, RT/RW..."
                                            value={contactForm.data.address}
                                            onChange={(e) => contactForm.setData('address', e.target.value)}
                                            className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs focus:border-[var(--accent)] focus:outline-none"
                                        />
                                        {contactForm.errors.address && (
                                            <p className="mt-1 text-[11px] text-[var(--danger)]">{contactForm.errors.address}</p>
                                        )}
                                    </div>
                                </div>

                                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3">
                                    <span className="text-[11px] text-[var(--text-3)]">
                                        Ikut terekspor pada arsip JSON pribadi Anda.
                                    </span>
                                    <button
                                        type="submit"
                                        disabled={contactForm.processing || !contactForm.isDirty}
                                        className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-50"
                                    >
                                        <Save className="h-3.5 w-3.5" />
                                        {contactForm.processing ? 'Menyimpan...' : 'Simpan Kontak'}
                                    </button>
                                </div>
                            </form>
                        </SectionCard>
                    </div>
                )}

                {/* TAB 2: KEAMANAN, 2FA & SESI PERANGKAT */}
                {activeTab === 'security' && (
                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start [&>*]:min-w-0">
                        <div className="space-y-5 lg:col-span-7">
                            <SectionCard
                                title="Ganti Kata Sandi Akun"
                                subtitle="Pilih verifikasi cepat via kode OTP email kampus atau minta bantuan Admin Akademik"
                            >
                                <div className="mb-4 grid grid-cols-2 gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)]/70 p-1">
                                    <button
                                        type="button"
                                        onClick={() => setSecurityTab('otp')}
                                        className={cn(
                                            'flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-medium transition-colors',
                                            securityTab === 'otp'
                                                ? 'bg-[var(--surface)] text-[var(--accent-fg)] shadow-2xs'
                                                : 'text-[var(--text-2)] hover:text-[var(--text)]',
                                        )}
                                    >
                                        <Mail className="h-3.5 w-3.5" />
                                        Via OTP Email
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setSecurityTab('admin')}
                                        className={cn(
                                            'flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-medium transition-colors',
                                            securityTab === 'admin'
                                                ? 'bg-[var(--surface)] text-[var(--accent-fg)] shadow-2xs'
                                                : 'text-[var(--text-2)] hover:text-[var(--text)]',
                                        )}
                                    >
                                        <UserCog className="h-3.5 w-3.5" />
                                        Bantuan Admin
                                    </button>
                                </div>

                                {flash?.dev_otp && !String(flash.dev_otp).includes('·') && (
                                    <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-[var(--accent)] bg-[var(--accent-soft)] px-3.5 py-2.5 text-xs text-[var(--accent-fg)]">
                                        <div>
                                            Kode Keamanan Lokal ({activeRecoveryEmail}):{' '}
                                            <strong className="font-mono text-sm tracking-widest">{flash.dev_otp}</strong>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => handleCopy('devotp', String(flash.dev_otp))}
                                            className="inline-flex items-center gap-1 rounded border border-[var(--accent)]/40 bg-[var(--surface)] px-2 py-0.5 font-mono text-[10.5px] font-semibold"
                                        >
                                            {copiedKey === 'devotp' ? 'Tersalin' : 'Salin'}
                                        </button>
                                    </div>
                                )}

                                {securityTab === 'otp' ? (
                                    <form onSubmit={handleChangePassword} className="space-y-3.5">
                                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5 text-xs">
                                            <div className="min-w-0">
                                                <div className="font-semibold text-[var(--text)]">
                                                    1. Kirim Kode OTP ke {personalEmailVerified ? 'Email Pribadi Terverifikasi' : 'Email'}
                                                </div>
                                                <div className="truncate font-mono text-[11px] text-[var(--text-3)]">
                                                    {activeRecoveryEmail} {hasActiveOtp ? '· OTP aktif tersedia' : ''}
                                                </div>
                                                {!personalEmailVerified && (
                                                    <button
                                                        type="button"
                                                        onClick={jumpToPersonalEmail}
                                                        className="mt-1 text-[11px] font-medium text-[var(--accent-fg)] hover:underline"
                                                    >
                                                        Tautkan email pribadi agar OTP tidak dikirim ke .ac.id →
                                                    </button>
                                                )}
                                            </div>
                                            <button
                                                type="button"
                                                disabled={sendingOtp}
                                                onClick={handleSendOtp}
                                                className="inline-flex h-8.5 shrink-0 items-center gap-1.5 rounded-lg border border-[var(--accent)] bg-[var(--accent-soft)] px-3 text-xs font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent)] hover:text-white disabled:opacity-60"
                                            >
                                                <Send className="h-3.5 w-3.5" />
                                                {sendingOtp ? 'Mengirim...' : hasActiveOtp ? 'Kirim Ulang OTP' : 'Kirim Kode OTP'}
                                            </button>
                                        </div>

                                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                            <div>
                                                <label className="block text-xs font-medium text-[var(--text)]">Kata Sandi Saat Ini</label>
                                                <div className="relative mt-1">
                                                    <input
                                                        type={showCurPw ? 'text' : 'password'}
                                                        required
                                                        value={pwForm.data.current_password}
                                                        onChange={(e) => pwForm.setData('current_password', e.target.value)}
                                                        className="h-9.5 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] pr-9 pl-3 text-xs focus:border-[var(--accent)] focus:outline-none"
                                                    />
                                                    <button
                                                        type="button"
                                                        onClick={() => setShowCurPw(!showCurPw)}
                                                        className="absolute top-1/2 right-2.5 -translate-y-1/2 text-[var(--text-3)] hover:text-[var(--text)]"
                                                        aria-label="Tampilkan sandi saat ini"
                                                    >
                                                        {showCurPw ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                                                    </button>
                                                </div>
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
                                                    placeholder="123456"
                                                    value={pwForm.data.otp_code}
                                                    onChange={(e) => pwForm.setData('otp_code', e.target.value.replace(/\D/g, ''))}
                                                    className="mt-1 h-9.5 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-sm tracking-widest focus:border-[var(--accent)] focus:outline-none"
                                                />
                                                {pwForm.errors.otp_code && (
                                                    <p className="mt-1 text-xs text-[var(--danger)]">{pwForm.errors.otp_code}</p>
                                                )}
                                            </div>
                                        </div>

                                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                            <div>
                                                <label className="block text-xs font-medium text-[var(--text)]">
                                                    Kata Sandi Baru (Min. 8 Karakter)
                                                </label>
                                                <div className="relative mt-1">
                                                    <input
                                                        type={showNewPw ? 'text' : 'password'}
                                                        required
                                                        minLength={8}
                                                        value={pwForm.data.password}
                                                        onChange={(e) => pwForm.setData('password', e.target.value)}
                                                        className="h-9.5 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] pr-9 pl-3 text-xs focus:border-[var(--accent)] focus:outline-none"
                                                    />
                                                    <button
                                                        type="button"
                                                        onClick={() => setShowNewPw(!showNewPw)}
                                                        className="absolute top-1/2 right-2.5 -translate-y-1/2 text-[var(--text-3)] hover:text-[var(--text)]"
                                                        aria-label="Tampilkan sandi baru"
                                                    >
                                                        {showNewPw ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                                                    </button>
                                                </div>
                                                {pwForm.data.password && (
                                                    <div className="mt-1.5 space-y-1">
                                                        <div className="grid grid-cols-4 gap-1">
                                                            {[1, 2, 3, 4].map((step) => (
                                                                <span
                                                                    key={step}
                                                                    className={cn(
                                                                        'h-1 rounded-full transition-colors',
                                                                        pwStrength.score >= step ? pwStrength.toneClass : 'bg-[var(--surface-3)]',
                                                                    )}
                                                                />
                                                            ))}
                                                        </div>
                                                        <div className="text-[10.5px] text-[var(--text-3)]">
                                                            Kekuatan: <strong className="text-[var(--text-2)]">{pwStrength.label}</strong>
                                                        </div>
                                                    </div>
                                                )}
                                                {pwForm.errors.password && (
                                                    <p className="mt-1 text-xs text-[var(--danger)]">{pwForm.errors.password}</p>
                                                )}
                                            </div>

                                            <div>
                                                <label className="block text-xs font-medium text-[var(--text)]">Konfirmasi Kata Sandi Baru</label>
                                                <input
                                                    type={showNewPw ? 'text' : 'password'}
                                                    required
                                                    minLength={8}
                                                    value={pwForm.data.password_confirmation}
                                                    onChange={(e) => pwForm.setData('password_confirmation', e.target.value)}
                                                    className="mt-1 h-9.5 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-xs focus:border-[var(--accent)] focus:outline-none"
                                                />
                                                {pwMismatch && (
                                                    <p className="mt-1 text-[11px] text-[var(--danger)]">Konfirmasi sandi belum sama.</p>
                                                )}
                                            </div>
                                        </div>

                                        <button
                                            type="submit"
                                            disabled={pwForm.processing || pwMismatch}
                                            className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
                                        >
                                            <Lock className="h-3.5 w-3.5" />
                                            {pwForm.processing ? 'Memverifikasi OTP...' : 'Simpan Kata Sandi Baru'}
                                        </button>
                                    </form>
                                ) : (
                                    <form onSubmit={handleRequestAdmin} className="space-y-3">
                                        <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5 text-xs leading-relaxed text-[var(--text-2)]">
                                            Ajukan pembaruan kata sandi ke <strong>Admin Akademik</strong> bila Anda tidak menerima email OTP kampus.
                                        </div>
                                        <div>
                                            <label className="block text-xs font-medium text-[var(--text)]">Alasan / Catatan Pengajuan</label>
                                            <textarea
                                                rows={3}
                                                value={reqAdminForm.data.reason}
                                                onChange={(e) => reqAdminForm.setData('reason', e.target.value)}
                                                placeholder="Contoh: Belum menerima kode OTP di email kampus."
                                                className="mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 text-xs focus:border-[var(--accent)] focus:outline-none"
                                            />
                                        </div>
                                        <button
                                            type="submit"
                                            disabled={reqAdminForm.processing}
                                            className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
                                        >
                                            <UserCog className="h-3.5 w-3.5" />
                                            {reqAdminForm.processing ? 'Mengirim Pengajuan...' : 'Kirim Pengajuan ke Admin Akademik'}
                                        </button>
                                    </form>
                                )}
                            </SectionCard>

                            {passwordRequests.length > 0 && (
                                <SectionCard title={`Riwayat Pengajuan Sandi (${passwordRequests.length})`}>
                                    <div className="space-y-2.5">
                                        {passwordRequests.map((req) => (
                                            <div key={req.id} className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5 text-xs">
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
                                                    <p className="mt-1.5 rounded-lg bg-[var(--surface)] px-2.5 py-1.5 text-[11px] text-[var(--text)]">
                                                        <strong>Catatan Admin{req.handler ? ` (${req.handler.name})` : ''}:</strong>{' '}
                                                        {req.admin_note}
                                                    </p>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                </SectionCard>
                            )}

                            <SectionCard
                                title="Autentikasi Dua Faktor (2FA TOTP)"
                                subtitle="Lapisan keamanan tambahan saat login SSO menggunakan kode 6 digit dari aplikasi autentikator HP"
                                action={
                                    twoFactor?.enabled ? (
                                        <StatusBadge status="disetujui" labelOverride="Aktif Terverifikasi" />
                                    ) : twoFactor?.has_pending_secret ? (
                                        <StatusBadge status="siap_dikerjakan" labelOverride="Menunggu Scan & Konfirmasi" />
                                    ) : (
                                        <StatusBadge status="pantau" labelOverride="Belum Aktif" />
                                    )
                                }
                            >
                                {twoFactor?.enabled ? (
                                    <div className="space-y-3">
                                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--success)]/40 bg-[var(--success-soft)]/45 p-3.5 text-xs">
                                            <div>
                                                <div className="flex items-center gap-1.5 font-semibold text-[var(--text)]">
                                                    <CheckCircle2 className="h-4 w-4 text-[var(--success)]" />
                                                    2FA Aktif Terverifikasi
                                                </div>
                                                <div className="mt-0.5 text-[11px] text-[var(--text-2)]">
                                                    Tersisa {twoFactor.recovery_codes_count} kode pemulihan cadangan
                                                    {twoFactor.confirmed_at ? ` · Aktif sejak ${formatDateTimeId(twoFactor.confirmed_at)}` : ''}.
                                                </div>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => setConfirmDisable2fa(true)}
                                                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--danger)]/40 bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--danger)] hover:bg-[var(--danger)] hover:text-white"
                                            >
                                                Nonaktifkan 2FA
                                            </button>
                                        </div>
                                        {flash?.dev_otp && String(flash.dev_otp).includes('·') && (
                                            <div className="rounded-xl border border-dashed border-[var(--accent)] bg-[var(--accent-soft)] px-3.5 py-3 text-xs text-[var(--accent-fg)]">
                                                <div className="flex flex-wrap items-center justify-between gap-2">
                                                    <span className="font-semibold">
                                                        Kode Pemulihan Cadangan (simpan di tempat aman):
                                                    </span>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleCopy('recovery_codes', String(flash.dev_otp))}
                                                        className="inline-flex items-center gap-1 rounded border border-[var(--accent)]/40 bg-[var(--surface)] px-2 py-0.5 font-mono text-[10.5px] font-semibold"
                                                    >
                                                        {copiedKey === 'recovery_codes' ? 'Tersalin' : 'Salin Semua'}
                                                    </button>
                                                </div>
                                                <div className="mt-1.5 font-mono text-xs font-bold tracking-wider select-all">
                                                    {flash.dev_otp}
                                                </div>
                                            </div>
                                        )}
                                        <p className="text-[11px] text-[var(--text-3)]">
                                            Saat masuk ke akun SSO, selain kata sandi Anda akan diminta mengetik kode 6 digit terkini yang muncul di aplikasi autentikator HP (atau salah satu kode pemulihan cadangan).
                                        </p>
                                    </div>
                                ) : twoFactor?.has_pending_secret ? (
                                    <form onSubmit={handleConfirmTwoFactor} className="space-y-4 text-xs">
                                        {/* Panduan Singkat Langkah 1-2 */}
                                        <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4">
                                            <div className="space-y-1">
                                                <div className="font-semibold text-[var(--text)]">
                                                    1. Pindai QR Code dengan Aplikasi Autentikator
                                                </div>
                                                <p className="text-[11px] leading-relaxed text-[var(--text-2)]">
                                                    Buka aplikasi <strong>Google Authenticator</strong>, <strong>Microsoft Authenticator</strong>, atau <strong>Authy</strong> di HP Anda, pilih tombol tambah (<span className="font-mono">+</span>), lalu pindai QR code di bawah ini.
                                                </p>
                                            </div>

                                            <div className="mt-3.5 flex flex-col items-start gap-4 sm:flex-row sm:items-center">
                                                {twoFactor.pending_uri && (
                                                    <div className="shrink-0 rounded-xl border border-[var(--border)] bg-white p-2.5 shadow-2xs">
                                                        <QRCodeSVG
                                                            value={twoFactor.pending_uri}
                                                            size={132}
                                                            level="M"
                                                            bgColor="#ffffff"
                                                            fgColor="#0f172a"
                                                        />
                                                    </div>
                                                )}

                                                <div className="min-w-0 flex-1 space-y-2.5">
                                                    <div>
                                                        <div className="text-[11px] font-medium text-[var(--text-2)]">
                                                            Tidak bisa memindai kamera? Pilih <em>&ldquo;Masukkan kunci penyiapan&rdquo;</em> di aplikasi, lalu salin kunci manual ini:
                                                        </div>
                                                        <div className="mt-1.5 flex flex-wrap items-center gap-2">
                                                            <code className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 font-mono text-xs font-bold tracking-widest text-[var(--accent-fg)] select-all">
                                                                {String(twoFactor.pending_secret ?? '')
                                                                    .replace(/(.{4})/g, '$1 ')
                                                                    .trim()}
                                                            </code>
                                                            {twoFactor.pending_secret && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleCopy('totp', String(twoFactor.pending_secret))}
                                                                    className="inline-flex h-7.5 items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11px] font-medium hover:border-[var(--accent)]"
                                                                >
                                                                    {copiedKey === 'totp' ? (
                                                                        <Check className="h-3 w-3 text-[var(--success)]" />
                                                                    ) : (
                                                                        <Copy className="h-3 w-3" />
                                                                    )}
                                                                    {copiedKey === 'totp' ? 'Tersalin' : 'Salin Kunci'}
                                                                </button>
                                                            )}
                                                        </div>
                                                    </div>

                                                    {twoFactor.pending_uri && (
                                                        <details className="text-[10.5px] text-[var(--text-3)]">
                                                            <summary className="cursor-pointer hover:text-[var(--text-2)]">
                                                                Tampilkan tautan URI teknis (untuk password manager desktop)
                                                            </summary>
                                                            <div className="mt-1 break-all rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2 font-mono text-[10px]">
                                                                {twoFactor.pending_uri}
                                                            </div>
                                                        </details>
                                                    )}
                                                </div>
                                            </div>
                                        </div>

                                        {/* Langkah 2: Input Kode dari Aplikasi Autentikator */}
                                        <div className="rounded-xl border border-[var(--accent)]/35 bg-[var(--accent-soft)]/15 p-4">
                                            <label className="block font-semibold text-[var(--text)]">
                                                2. Masukkan Kode 6 Digit dari Aplikasi Autentikator
                                            </label>
                                            <p className="mt-0.5 text-[11px] text-[var(--text-2)]">
                                                Setelah QR berhasil dipindai, aplikasi autentikator di HP akan menampilkan <strong>6 digit angka</strong> yang berganti setiap 30 detik (<em>bukan kode OTP email</em>). Ketik angka tersebut di sini untuk menyelesaikan aktivasi:
                                            </p>
                                            <div className="mt-3 flex flex-wrap items-center gap-2">
                                                <input
                                                    type="text"
                                                    inputMode="numeric"
                                                    maxLength={6}
                                                    required
                                                    value={totpConfirmForm.data.code}
                                                    onChange={(e) => totpConfirmForm.setData('code', e.target.value.replace(/\D/g, ''))}
                                                    placeholder="Contoh: 482910"
                                                    className="h-9.5 min-w-[170px] flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 font-mono text-sm font-bold tracking-[0.35em] focus:border-[var(--accent)] focus:outline-none"
                                                />
                                                <button
                                                    type="submit"
                                                    disabled={totpConfirmForm.processing || totpConfirmForm.data.code.length < 6}
                                                    className="inline-flex h-9.5 items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-55"
                                                >
                                                    <ShieldCheck className="h-3.5 w-3.5" />
                                                    {totpConfirmForm.processing ? 'Memverifikasi...' : 'Konfirmasi & Aktifkan'}
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        totpConfirmForm.reset();
                                                        router.post('/profile/two-factor/disable', {}, { preserveScroll: true });
                                                    }}
                                                    className="inline-flex h-9.5 items-center rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text-2)] hover:text-[var(--danger)]"
                                                >
                                                    Batalkan
                                                </button>
                                            </div>
                                            {((totpConfirmForm.errors as Record<string, string>).totp_code || totpConfirmForm.errors.code) && (
                                                <p className="mt-2 text-xs font-medium text-[var(--danger)]">
                                                    {(totpConfirmForm.errors as Record<string, string>).totp_code || totpConfirmForm.errors.code}
                                                </p>
                                            )}
                                        </div>
                                    </form>
                                ) : (
                                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5 text-xs">
                                        <div>
                                            <div className="font-semibold text-[var(--text)]">2FA Belum Aktif</div>
                                            <div className="mt-0.5 text-[11px] text-[var(--text-2)]">
                                                Tambahkan perlindungan kode 6 digit sekali pakai menggunakan Google Authenticator, Microsoft Authenticator, atau Authy.
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={handleEnableTwoFactor}
                                            className="inline-flex h-8.5 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
                                        >
                                            <ShieldCheck className="h-3.5 w-3.5" />
                                            Aktifkan 2FA
                                        </button>
                                    </div>
                                )}
                            </SectionCard>
                        </div>

                        {/* Right Column: Security Posture & Active Sessions */}
                        <div className="space-y-5 lg:sticky lg:top-20 lg:col-span-5">
                            <SectionCard title="Ringkasan Postur Keamanan" subtitle="Evaluasi cepat kondisi proteksi akun Anda">
                                <ul className="space-y-2.5 text-xs">
                                    <li className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2">
                                        <span className="font-medium text-[var(--text)]">Email Pribadi (Informasi &amp; OTP)</span>
                                        <StatusBadge
                                            status={personalEmailVerified ? 'disetujui' : 'pantau'}
                                            labelOverride={personalEmailVerified ? 'Terverifikasi' : 'Belum Terhubung'}
                                        />
                                    </li>
                                    <li className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2">
                                        <span className="font-medium text-[var(--text)]">Kepatuhan UU PDP 2022</span>
                                        <StatusBadge status="disetujui" labelOverride="Disetujui" />
                                    </li>
                                    <li className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2">
                                        <span className="font-medium text-[var(--text)]">Autentikasi 2FA (TOTP)</span>
                                        <StatusBadge
                                            status={twoFactor?.enabled ? 'disetujui' : 'pantau'}
                                            labelOverride={twoFactor?.enabled ? 'Aktif' : 'Disarankan'}
                                        />
                                    </li>
                                    <li className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2">
                                        <span className="font-medium text-[var(--text)]">Verifikasi OTP Email</span>
                                        <StatusBadge status={hasActiveOtp ? 'siap_dikerjakan' : 'aktif'} labelOverride={hasActiveOtp ? 'OTP Aktif' : 'Siap Pakai'} />
                                    </li>
                                </ul>
                            </SectionCard>

                            <SectionCard
                                title={`Perangkat & Sesi Aktif (${activeSessions.length})`}
                                subtitle="Pantau perangkat yang masuk ke akun SSO Anda"
                                action={
                                    otherSessionsCount > 0 ? (
                                        <button
                                            type="button"
                                            onClick={() => setConfirmLogoutOthers(true)}
                                            className="inline-flex h-7 items-center gap-1 rounded-lg border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-2.5 text-[11px] font-medium text-[var(--danger)] hover:opacity-90"
                                        >
                                            <LogOut className="h-3 w-3" />
                                            Keluar Semua Lainnya ({otherSessionsCount})
                                        </button>
                                    ) : null
                                }
                            >
                                <div className="max-h-[360px] space-y-2 overflow-y-auto pr-0.5">
                                    {activeSessions.map((sess) => {
                                        const isMobile = sess.device_type === 'mobile';
                                        const DeviceIcon = isMobile ? Smartphone : Monitor;
                                        return (
                                            <div
                                                key={sess.id}
                                                className={cn(
                                                    'rounded-xl border p-3 text-xs transition-colors',
                                                    sess.is_current
                                                        ? 'border-[var(--accent)]/40 bg-[var(--accent-soft)]/25'
                                                        : 'border-[var(--border)] bg-[var(--bg)]',
                                                )}
                                            >
                                                <div className="flex items-start justify-between gap-2.5">
                                                    <div className="flex min-w-0 items-start gap-2.5">
                                                        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text-2)]">
                                                            <DeviceIcon className="h-3.5 w-3.5" />
                                                        </span>
                                                        <div className="min-w-0">
                                                            <div className="truncate font-semibold text-[var(--text)]">
                                                                {sess.device_label || 'Browser Web'}
                                                            </div>
                                                            <div className="mt-0.5 font-mono text-[10.5px] text-[var(--text-3)]">
                                                                IP {sess.ip_address} · {formatDateTimeId(sess.last_active_at)}
                                                            </div>
                                                        </div>
                                                    </div>

                                                    {sess.is_current ? (
                                                        <span className="shrink-0 rounded-md bg-[var(--success-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--success)]">
                                                            Perangkat Ini
                                                        </span>
                                                    ) : (
                                                        <button
                                                            type="button"
                                                            onClick={() => setRevokeSessionTarget(sess)}
                                                            title="Hentikan sesi perangkat ini"
                                                            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 text-[10.5px] font-medium text-[var(--danger)] hover:border-[var(--danger)] hover:bg-[var(--danger-soft)]"
                                                        >
                                                            <LogOut className="h-3 w-3" />
                                                            Putuskan
                                                        </button>
                                                    )}
                                                </div>

                                                <details className="mt-2 border-t border-[var(--border)]/60 pt-1.5 text-[10px] text-[var(--text-3)]">
                                                    <summary className="cursor-pointer hover:text-[var(--text-2)]">User-Agent teknis</summary>
                                                    <div className="mt-1 break-all font-mono">{sess.user_agent}</div>
                                                </details>
                                            </div>
                                        );
                                    })}
                                </div>
                            </SectionCard>
                        </div>
                    </div>
                )}

                {/* TAB 3: PREFERENSI NOTIFIKASI */}
                {activeTab === 'preferences' && (
                    <SectionCard
                        title="Preferensi Kanal Notifikasi"
                        subtitle="Atur jenis pengingat akademik yang masuk ke panel notifikasi in-app dan email pribadi terverifikasi Anda"
                    >
                        <div
                            className={cn(
                                'mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5 text-xs',
                                personalEmailVerified
                                    ? 'border-[var(--success)]/35 bg-[var(--success-soft)]/35'
                                    : 'border-amber-500/35 bg-amber-500/10',
                            )}
                        >
                            <div className="min-w-0">
                                {personalEmailVerified ? (
                                    <>
                                        <div className="font-semibold text-[var(--text)]">
                                            Email Notifikasi Aktif: <span className="font-mono">{user.personal_email}</span>
                                        </div>
                                        <div className="mt-0.5 text-[11px] text-[var(--text-2)]">
                                            Setiap kategori yang diaktifkan di bawah akan dikirim otomatis ke email pribadi ini, bukan ke email login .ac.id.
                                        </div>
                                    </>
                                ) : (
                                    <>
                                        <div className="font-semibold text-amber-800 dark:text-amber-200">
                                            Email Pribadi Belum Terverifikasi
                                        </div>
                                        <div className="mt-0.5 text-[11px] text-[var(--text-2)]">
                                            Email kampus (.ac.id) hanya untuk login. Verifikasi email pribadi terlebih dahulu agar notifikasi email benar-benar terkirim ke inbox Anda.
                                        </div>
                                    </>
                                )}
                            </div>
                            <button
                                type="button"
                                onClick={jumpToPersonalEmail}
                                className="inline-flex h-8 shrink-0 items-center rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-[11px] font-semibold text-[var(--accent-fg)] hover:border-[var(--accent)]"
                            >
                                {personalEmailVerified ? 'Kelola Email Pribadi' : 'Verifikasi Email Pribadi →'}
                            </button>
                        </div>

                        <form onSubmit={handleSaveNotifPrefs} className="space-y-4 text-xs">
                            <div className="grid gap-3 md:grid-cols-2">
                                {(
                                    [
                                        ['in_app', 'Notifikasi In-App LMS', 'Tampilkan pengingat langsung di lonceng navigasi atas'],
                                        ['email_assignments', 'Tenggat & Umpan Balik Tugas', 'Kirim ke email pribadi saat tugas terbit, mendekati tenggat, atau dinilai'],
                                        ['email_grades', 'Publikasi Nilai & IPS', 'Pemberitahuan resmi ke email pribadi saat nilai akhir dipublikasikan'],
                                        ['email_attendance', 'Peringatan Sesi Presensi', 'Pengingat ke email pribadi saat dosen membuka token presensi kelas'],
                                        ['digest_daily', 'Ringkasan Harian Agenda', 'Rekap jadwal kuliah dan tenggat harian ke email pribadi terverifikasi'],
                                    ] as const
                                ).map(([key, label, desc]) => {
                                    const checked = Boolean(notifPrefForm.data[key]);
                                    return (
                                        <div
                                            key={key}
                                            className={cn(
                                                'flex items-center justify-between gap-4 rounded-xl border p-3.5 transition-colors',
                                                checked
                                                    ? 'border-[var(--accent)]/40 bg-[var(--accent-soft)]/20'
                                                    : 'border-[var(--border)] bg-[var(--bg)]',
                                            )}
                                        >
                                            <div className="min-w-0">
                                                <div className="font-semibold text-[var(--text)]">{label}</div>
                                                <div className="mt-0.5 text-[11px] leading-snug text-[var(--text-3)]">{desc}</div>
                                            </div>
                                            <button
                                                type="button"
                                                role="switch"
                                                aria-checked={checked}
                                                aria-label={label}
                                                onClick={() => notifPrefForm.setData(key, !checked)}
                                                className={cn(
                                                    'relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors',
                                                    checked
                                                        ? 'border-[var(--accent)] bg-[var(--accent)]'
                                                        : 'border-[var(--border-strong)] bg-[var(--surface-3)]',
                                                )}
                                            >
                                                <span
                                                    className={cn(
                                                        'inline-block h-4.5 w-4.5 rounded-full bg-white shadow-xs transition-transform',
                                                        checked ? 'translate-x-5' : 'translate-x-0.5',
                                                    )}
                                                />
                                            </button>
                                        </div>
                                    );
                                })}
                            </div>

                            <div className="flex justify-end border-t border-[var(--border)] pt-3">
                                <button
                                    type="submit"
                                    disabled={notifPrefForm.processing}
                                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
                                >
                                    <Save className="h-3.5 w-3.5" />
                                    {notifPrefForm.processing ? 'Menyimpan...' : 'Simpan Preferensi Notifikasi'}
                                </button>
                            </div>
                        </form>
                    </SectionCard>
                )}

                {/* TAB 4: RIWAYAT AKTIVITAS & AUDIT */}
                {activeTab === 'activity' && (
                    <SectionCard
                        title={`Riwayat Keamanan & Aktivitas Akun (${filteredActivity.length})`}
                        subtitle={`${stats.audit_events} total catatan tersimpan otomatis pada log audit sistem`}
                        action={
                            <div className="flex flex-wrap items-center gap-2">
                                <div className="relative">
                                    <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-[var(--text-3)]" />
                                    <input
                                        type="search"
                                        value={activitySearch}
                                        onChange={(e) => {
                                            setActivitySearch(e.target.value);
                                            setActPage(1);
                                        }}
                                        placeholder="Cari aksi / ringkasan..."
                                        className="h-8 w-44 rounded-lg border border-[var(--border)] bg-[var(--bg)] pr-2.5 pl-8 text-xs focus:border-[var(--accent)] focus:outline-none sm:w-52"
                                    />
                                </div>
                                <Select
                                    value={activityCategory}
                                    onChange={(e) => {
                                        setActivityCategory(e.target.value as typeof activityCategory);
                                        setActPage(1);
                                    }}
                                    className="h-8 min-w-[160px]"
                                >
                                    <option value="all">Semua Kategori</option>
                                    <option value="auth">Autentikasi &amp; Sesi</option>
                                    <option value="security">Keamanan &amp; Sandi</option>
                                    <option value="profile">Profil &amp; Data PDP</option>
                                    <option value="other">Aktivitas Lainnya</option>
                                </Select>
                            </div>
                        }
                    >
                        {pagedActivity.length === 0 ? (
                            <p className="py-8 text-center text-xs text-[var(--text-3)]">
                                Tidak ada catatan aktivitas yang sesuai filter saat ini.
                            </p>
                        ) : (
                            <>
                                <div className="divide-y divide-[var(--border)]">
                                    {pagedActivity.map((log) => (
                                        <div
                                            key={log.id}
                                            className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                                        >
                                            <div className="min-w-0">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <span className="inline-flex items-center gap-1 rounded-md bg-[var(--accent-soft)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--accent-fg)]">
                                                        <ShieldCheck className="h-3 w-3" />
                                                        {log.action}
                                                    </span>
                                                    {log.ip_address && (
                                                        <span className="font-mono text-[10.5px] text-[var(--text-3)]">
                                                            IP {log.ip_address}
                                                        </span>
                                                    )}
                                                </div>
                                                <p className="mt-1 text-xs text-[var(--text)]">{log.summary}</p>
                                            </div>
                                            <span className="shrink-0 font-mono text-[11px] text-[var(--text-3)]">
                                                {formatDateTimeId(log.created_at)}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                                <Pagination
                                    page={actPage}
                                    totalPages={actTotalPages}
                                    totalItems={actTotalItems}
                                    pageSize={actPageSize}
                                    onPageChange={setActPage}
                                    onPageSizeChange={setActPageSize}
                                    pageSizeOptions={[8, 16, 25]}
                                    itemLabel="aktivitas"
                                />
                            </>
                        )}
                    </SectionCard>
                )}

                {/* TAB 5: SURVEI KEGUNAAN SISTEM (SUS) */}
                {activeTab === 'sus' && (
                    <SectionCard
                        title="Survei Kegunaan Sistem (System Usability Scale)"
                        subtitle="Bantu kampus mengukur kemudahan penggunaan LMS terhadap target mutu SRS (SUS ≥ 75)"
                        action={
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1 font-mono text-xs font-semibold text-[var(--text)] tabular-nums">
                                    Pratinjau Skor: {liveSusScore}/100
                                </span>
                                {mySusSurvey && (
                                    <StatusBadge
                                        status={mySusSurvey.sus_score >= 75 ? 'disetujui' : 'pantau'}
                                        labelOverride={`Tersimpan: ${mySusSurvey.sus_score}/100`}
                                    />
                                )}
                            </div>
                        }
                    >
                        <form
                            onSubmit={(e) => {
                                e.preventDefault();
                                susForm.post('/profile/sus-survey', { preserveScroll: true });
                            }}
                            className="space-y-4"
                        >
                            <div className="grid gap-3 md:grid-cols-2">
                                {SUS_ITEMS.map((question, idx) => {
                                    const current = susForm.data.responses[idx] ?? 3;
                                    return (
                                        <div key={idx} className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5">
                                            <div className="text-xs font-medium leading-snug text-[var(--text)]">
                                                <span className="mr-1.5 font-mono font-bold text-[var(--accent-fg)]">Q{idx + 1}.</span>
                                                {question}
                                            </div>
                                            <div className="mt-2.5 flex items-center gap-1.5">
                                                {[1, 2, 3, 4, 5].map((val) => (
                                                    <button
                                                        key={val}
                                                        type="button"
                                                        onClick={() => {
                                                            const next = [...susForm.data.responses];
                                                            next[idx] = val;
                                                            susForm.setData('responses', next);
                                                        }}
                                                        className={cn(
                                                            'h-8 flex-1 rounded-lg border font-mono text-xs font-semibold transition-colors',
                                                            current === val
                                                                ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                                                                : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-2)] hover:border-[var(--accent)]',
                                                        )}
                                                    >
                                                        {val}
                                                    </button>
                                                ))}
                                            </div>
                                            <div className="mt-1 flex justify-between text-[10px] text-[var(--text-3)]">
                                                <span>1 = Sangat Tidak Setuju</span>
                                                <span>5 = Sangat Setuju</span>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>

                            <div>
                                <label className="block text-xs font-medium text-[var(--text-2)]">
                                    Catatan / Usulan Perbaikan UI/UX (Opsional)
                                </label>
                                <textarea
                                    rows={2}
                                    value={susForm.data.feedback}
                                    onChange={(e) => susForm.setData('feedback', e.target.value)}
                                    placeholder="Tuliskan bagian yang paling membantu atau masih membingungkan..."
                                    className="mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 text-xs focus:border-[var(--accent)] focus:outline-none"
                                />
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3">
                                <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-3)]">
                                    <ShieldAlert className="h-3.5 w-3.5 text-[var(--accent-fg)]" />
                                    Kategori saat ini:{' '}
                                    <strong className="text-[var(--text)]">
                                        {liveSusScore >= 80.3
                                            ? 'Sangat Baik (Grade A)'
                                            : liveSusScore >= 68
                                              ? 'Baik (Grade B)'
                                              : liveSusScore >= 51
                                                ? 'Cukup (Grade C)'
                                                : 'Perlu Perbaikan (Grade D)'}
                                    </strong>
                                </span>
                                <button
                                    type="submit"
                                    disabled={susForm.processing}
                                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
                                >
                                    <Star className="h-3.5 w-3.5" />
                                    {mySusSurvey ? 'Perbarui Survei SUS' : 'Kirim Survei SUS'}
                                </button>
                            </div>
                        </form>
                    </SectionCard>
                )}

                {confirmDisable2fa && (
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-label="Konfirmasi nonaktifkan autentikasi dua faktor"
                        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-[2px] dark:bg-black/70"
                    >
                        <form
                            onSubmit={(e) => {
                                e.preventDefault();
                                disable2faForm.post('/profile/two-factor/disable', {
                                    preserveScroll: true,
                                    onSuccess: () => {
                                        setConfirmDisable2fa(false);
                                        disable2faForm.reset();
                                    },
                                });
                            }}
                            className="popover-surface w-full max-w-md rounded-xl border p-5"
                        >
                            <h3 className="text-sm font-bold text-[var(--text)]">Nonaktifkan Autentikasi Dua Faktor?</h3>
                            <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-2)]">
                                Akun SSO Anda hanya akan dilindungi kata sandi dan OTP email jika 2FA TOTP dinonaktifkan. Seluruh kode pemulihan cadangan akan dihapus.
                            </p>
                            <div className="mt-4">
                                <label className="mb-1 block text-[11px] font-semibold text-[var(--text-2)]">
                                    Konfirmasi Kata Sandi Saat Ini
                                </label>
                                <input
                                    type="password"
                                    required
                                    autoFocus
                                    value={disable2faForm.data.current_password}
                                    onChange={(e) => disable2faForm.setData('current_password', e.target.value)}
                                    placeholder="Masukkan kata sandi akun Anda"
                                    className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs"
                                />
                                {disable2faForm.errors.current_password && (
                                    <p className="mt-1 text-[11px] text-[var(--danger)]">
                                        {disable2faForm.errors.current_password}
                                    </p>
                                )}
                            </div>
                            <div className="mt-4 flex justify-end gap-2">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setConfirmDisable2fa(false);
                                        disable2faForm.reset();
                                        disable2faForm.clearErrors();
                                    }}
                                    className="h-9 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 text-xs font-medium text-[var(--text-2)] hover:text-[var(--text)]"
                                >
                                    Batal
                                </button>
                                <button
                                    type="submit"
                                    disabled={disable2faForm.processing || !disable2faForm.data.current_password}
                                    className="h-9 rounded-lg bg-[var(--danger)] px-4 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
                                >
                                    {disable2faForm.processing ? 'Memproses...' : 'Ya, Nonaktifkan 2FA'}
                                </button>
                            </div>
                        </form>
                    </div>
                )}

                <ConfirmDialog
                    open={Boolean(revokeSessionTarget)}
                    danger
                    title="Putuskan Sesi Perangkat Ini?"
                    description={`Perangkat "${revokeSessionTarget?.device_label || 'Browser Web'}" (IP ${revokeSessionTarget?.ip_address ?? '-'}) akan langsung dikeluarkan dari LMS.`}
                    confirmLabel="Ya, Putuskan Sesi"
                    onCancel={() => setRevokeSessionTarget(null)}
                    onConfirm={() => {
                        if (!revokeSessionTarget) return;
                        const id = revokeSessionTarget.id;
                        setRevokeSessionTarget(null);
                        router.delete(`/profile/sessions/${encodeURIComponent(id)}`, { preserveScroll: true });
                    }}
                />

                <ConfirmDialog
                    open={confirmLogoutOthers}
                    danger
                    title="Keluar dari Semua Perangkat Lain?"
                    description={`Sebanyak ${otherSessionsCount} sesi aktif pada perangkat atau browser lain akan langsung diakhiri. Perangkat ini tetap login.`}
                    confirmLabel="Ya, Keluar Semua Lainnya"
                    onCancel={() => setConfirmLogoutOthers(false)}
                    onConfirm={() => {
                        setConfirmLogoutOthers(false);
                        router.post('/profile/sessions/logout-others', {}, { preserveScroll: true });
                    }}
                />

                <ConfirmDialog
                    open={confirmRemoveAvatar}
                    danger
                    title="Hapus Foto Profil?"
                    description="Foto profil Anda akan dihapus dan diganti dengan inisial nama default."
                    confirmLabel="Ya, Hapus Foto"
                    onCancel={() => setConfirmRemoveAvatar(false)}
                    onConfirm={() => {
                        setConfirmRemoveAvatar(false);
                        setAvatarPreview(null);
                        router.delete('/profile/avatar', { preserveScroll: true });
                    }}
                />

                <ConfirmDialog
                    open={confirmRemovePersonalEmail}
                    danger
                    title="Putuskan Tautan Email Pribadi?"
                    description={`Alamat ${user.personal_email ?? ''} tidak akan menerima informasi LMS maupun OTP pemulihan sandi lagi sampai Anda memverifikasi email baru.`}
                    confirmLabel="Ya, Putuskan Email"
                    onCancel={() => setConfirmRemovePersonalEmail(false)}
                    onConfirm={() => {
                        setConfirmRemovePersonalEmail(false);
                        setEditingPersonalEmail(false);
                        router.delete('/profile/personal-email', { preserveScroll: true });
                    }}
                />
            </div>
        </AppShell>
    );
}
