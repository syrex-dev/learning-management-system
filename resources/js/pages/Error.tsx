import React from 'react';
import { Head, Link } from '@inertiajs/react';
import { AlertTriangle, ArrowLeft, Home, Lock, RefreshCw, ShieldAlert } from 'lucide-react';

interface Props {
    status: number;
    message?: string | null;
}

const ERROR_COPY: Record<
    number,
    {
        title: string;
        description: string;
        actionHint: string;
        Icon: typeof AlertTriangle;
    }
> = {
    403: {
        title: 'Akses Ditolak',
        description: 'Akun atau peran Anda saat ini tidak memiliki izin untuk membuka halaman atau melakukan tindakan ini.',
        actionHint: 'Kembali ke Beranda atau hubungi Admin Sistem jika Anda memerlukan hak akses tambahan.',
        Icon: Lock,
    },
    404: {
        title: 'Halaman Tidak Ditemukan',
        description: 'Tautan yang Anda buka mungkin sudah dipindahkan, dihapus, atau alamat URL keliru.',
        actionHint: 'Periksa kembali alamat tautan atau kembali ke Beranda PANDU.',
        Icon: AlertTriangle,
    },
    419: {
        title: 'Sesi Keamanan Kedaluwarsa',
        description: 'Halaman telah terbuka terlalu lama tanpa aktivitas sehingga token keamanan perlu diperbarui.',
        actionHint: 'Muat ulang halaman lalu ulangi tindakan Anda.',
        Icon: RefreshCw,
    },
    429: {
        title: 'Terlalu Banyak Permintaan',
        description: 'Sistem membatasi laju permintaan sementara untuk menjaga stabilitas layanan.',
        actionHint: 'Tunggu beberapa saat (sekitar 1 menit), lalu coba kembali.',
        Icon: ShieldAlert,
    },
    500: {
        title: 'Terjadi Gangguan Server',
        description: 'Sistem mengalami kendala internal saat memproses permintaan Anda.',
        actionHint: 'Muat ulang halaman beberapa saat lagi atau laporkan ke UPT TI jika kendala berlanjut.',
        Icon: ShieldAlert,
    },
    503: {
        title: 'Layanan Sedang Pemeliharaan',
        description: 'Portal PANDU sedang menjalani pemeliharaan terjadwal.',
        actionHint: 'Silakan akses kembali dalam beberapa menit.',
        Icon: RefreshCw,
    },
};

export default function ErrorPage({ status, message }: Props) {
    const meta = ERROR_COPY[status] ?? {
        title: 'Terjadi Kesalahan',
        description: 'Permintaan tidak dapat diselesaikan saat ini.',
        actionHint: 'Silakan kembali ke Beranda atau muat ulang halaman.',
        Icon: AlertTriangle,
    };
    const Icon = meta.Icon;

    return (
        <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] px-4 py-12 text-[var(--text)]">
            <Head title={`${status} - ${meta.title}`} />

            <div className="card-surface w-full max-w-md rounded-2xl border p-6 text-center sm:p-8">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--danger-soft)] text-[var(--danger)]">
                    <Icon className="h-6 w-6" />
                </div>

                <div className="mt-4 font-mono text-xs font-semibold tracking-wider text-[var(--text-3)] uppercase">
                    Kode Status {status}
                </div>
                <h1 className="mt-1 text-xl font-bold tracking-tight text-[var(--text)]">{meta.title}</h1>
                <p className="mt-2 text-xs leading-relaxed text-[var(--text-2)]">{message || meta.description}</p>
                <p className="mt-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[11px] leading-relaxed text-[var(--text-3)]">
                    {meta.actionHint}
                </p>

                <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
                    <button
                        type="button"
                        onClick={() => window.history.back()}
                        className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                    >
                        <ArrowLeft className="h-3.5 w-3.5" />
                        Halaman Sebelumnya
                    </button>
                    <Link
                        href="/dashboard"
                        className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
                    >
                        <Home className="h-3.5 w-3.5" />
                        Kembali ke Beranda
                    </Link>
                </div>
            </div>
        </div>
    );
}

