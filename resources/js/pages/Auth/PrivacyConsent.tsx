import React from 'react';
import { Head, useForm, usePage } from '@inertiajs/react';
import { CheckCircle2, Lock, ShieldCheck } from 'lucide-react';
import type { SharedProps } from '@/types/lms';

export default function PrivacyConsent() {
    const { props } = usePage<SharedProps>();
    const user = props.auth.user;

    const form = useForm({
        agree_pdp: false,
    });

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        form.post('/privacy-consent');
    };

    return (
        <div className="min-h-screen bg-[var(--bg)] px-4 py-10 text-[var(--text)]">
            <Head title="Persetujuan Privasi UU PDP 2022" />

            <div className="mx-auto max-w-2xl rounded-lg border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8">
                <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-md bg-[var(--accent-soft)] text-[var(--accent)]">
                        <ShieldCheck className="h-5 w-5" />
                    </div>
                    <div>
                        <div className="font-mono text-[11px] font-medium text-[var(--accent)] uppercase">
                            Kepatuhan UU No. 27 Tahun 2022 (UU PDP)
                        </div>
                        <h1 className="text-lg font-semibold text-[var(--text)]">
                            Pemberitahuan Privasi Pemrosesan Data Akademik
                        </h1>
                    </div>
                </div>

                <div className="mt-4 rounded-md border border-[var(--border)] bg-[var(--surface-2)] p-3.5 text-xs text-[var(--text-2)]">
                    Masuk sebagai <strong className="text-[var(--text)]">{user?.name}</strong> (
                    <span className="font-mono">{user?.identifier}</span>). Karena ini adalah login perdana Anda di portal LMS
                    Politeknik Mardira Indonesia, mohon tinjau dan setujui ketentuan pemrosesan data pribadi berikut.
                </div>

                <div className="mt-5 space-y-3 text-xs leading-relaxed text-[var(--text-2)]">
                    <div className="rounded-md border border-[var(--border)] p-3.5">
                        <div className="font-semibold text-[var(--text)]">1. Ruang Lingkup Data yang Diproses</div>
                        <p className="mt-1">
                            Identitas SSO (NIM/NIDN/ID Staf, nama resmi, email institusi), riwayat keterlibatan kelas 16 sesi,
                            unggahan tugas, rekaman kuis daring, presensi, dan komponen nilai akhir.
                        </p>
                    </div>
                    <div className="rounded-md border border-[var(--border)] p-3.5">
                        <div className="font-semibold text-[var(--text)]">2. Keamanan Penyimpanan & Akses Terbatas</div>
                        <p className="mt-1">
                            Berkas pembelajaran disimpan terenkripsi dengan akses unduhan Signed URL sementara (5 menit), kontrol akses
                            berbasis 6 peran (RBAC), serta catatan Audit Log append-only.
                        </p>
                    </div>
                    <div className="rounded-md border border-[var(--border)] p-3.5">
                        <div className="font-semibold text-[var(--text)]">3. Hak Subjek Data Mahasiswa & Dosen</div>
                        <p className="mt-1">
                            Anda berhak mengajukan pengunduhan salinan data pribadi terstruktur (JSON) maupun permintaan anonimisasi
                            PII setelah masa retensi akademik melalui Admin Sistem.
                        </p>
                    </div>
                </div>

                <form onSubmit={handleSubmit} className="mt-6 border-t border-[var(--border)] pt-5">
                    <label className="flex cursor-pointer items-start gap-3">
                        <input
                            type="checkbox"
                            checked={form.data.agree_pdp}
                            onChange={(e) => form.setData('agree_pdp', e.target.checked)}
                            className="mt-0.5 h-4 w-4 rounded border-[var(--border)] accent-[var(--accent)]"
                        />
                        <span className="text-xs leading-relaxed text-[var(--text)]">
                            Saya telah membaca, memahami, dan menyetujui pemrosesan data pribadi akademik saya pada LMS Politeknik
                            Mardira Indonesia sesuai ketentuan UU No. 27 Tahun 2022.
                        </span>
                    </label>
                    {form.errors.agree_pdp && (
                        <p className="mt-2 text-xs text-[var(--danger)]">{form.errors.agree_pdp}</p>
                    )}

                    <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-3)]">
                            <Lock className="h-3.5 w-3.5" />
                            <span>Tercatat permanen di Audit Log</span>
                        </div>
                        <button
                            type="submit"
                            disabled={form.processing}
                            className="inline-flex h-10 items-center gap-2 rounded-md bg-[var(--accent)] px-5 text-sm font-medium text-white transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-60"
                        >
                            <CheckCircle2 className="h-4 w-4" />
                            Setujui & Masuk ke Dashboard LMS
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
