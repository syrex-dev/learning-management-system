import React from 'react';
import { Head, useForm } from '@inertiajs/react';
import { Download, UploadCloud } from 'lucide-react';
import AppShell from '@/layouts/AppShell';
import { PageHeader, SectionCard, StatusBadge } from '@/components/ui';

interface Props {
    classes: Array<{ id: number; code: string; section_name: string; course: { name: string } }>;
    students: Array<{ id: number; identifier: string; name: string }>;
    lastReport?: {
        total: number;
        imported: number;
        skipped: number;
        failed: number;
        rows: Array<{
            line: number;
            nim: string;
            class_code: string;
            status: string;
            message: string;
        }>;
    } | null;
}

export default function EnrollmentImport({ classes, students, lastReport }: Props) {
    const form = useForm<{
        csv_text: string;
        csv_file: File | null;
    }>({
        csv_text: "nim,kode_kelas\n2401010099,MI304-B\n2301010011,TRPL401-A\n9999999999,TRPL401-A",
        csv_file: null,
    });

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        form.post('/admin/enrollment-import', {
            forceFormData: true,
            preserveScroll: true,
        });
    };

    return (
        <AppShell>
            <Head title="Impor CSV Enrollment" />

            <div className="w-full min-w-0 space-y-4 py-1 sm:space-y-6 sm:py-2">
                <PageHeader
                    eyebrow="Modul Impor Enrollment CSV (UC-AKD-02)"
                    title="Impor Massal Peserta Kelas via CSV"
                    description="Mendaftarkan mahasiswa ke kelas perkuliahan menggunakan format CSV (nim,kode_kelas) lengkap dengan laporan validasi per baris."
                    actions={
                        <a
                            href="/admin/enrollment-import/template"
                            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3.5 text-xs font-medium hover:border-[var(--accent)]"
                        >
                            <Download className="h-3.5 w-3.5" />
                            Unduh Contoh Template CSV
                        </a>
                    }
                />

                <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                    <div className="min-w-0 space-y-5 lg:col-span-7">
                        <SectionCard title="Unggah Berkas atau Tempel Isi CSV">
                            <form onSubmit={handleSubmit} className="space-y-4">
                                <div>
                                    <label className="block text-xs font-medium text-[var(--text)]">
                                        Isi Data CSV (kolom: nim,kode_kelas)
                                    </label>
                                    <textarea
                                        rows={6}
                                        value={form.data.csv_text}
                                        onChange={(e) => form.setData('csv_text', e.target.value)}
                                        className="mt-1.5 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] p-3 font-mono text-xs text-[var(--text)]"
                                    />
                                </div>

                                <div>
                                    <label className="block text-xs font-medium text-[var(--text)]">
                                        Atau Unggah File .CSV Lokal (Opsional)
                                    </label>
                                    <input
                                        type="file"
                                        accept=".csv,text/csv"
                                        onChange={(e) => form.setData('csv_file', e.target.files?.[0] ?? null)}
                                        className="mt-1.5 text-xs text-[var(--text-2)]"
                                    />
                                </div>

                                <button
                                    type="submit"
                                    disabled={form.processing}
                                    className="inline-flex h-10 items-center gap-2 rounded-md bg-[var(--accent)] px-5 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                                >
                                    <UploadCloud className="h-4 w-4" />
                                    Jalankan Validasi & Impor CSV
                                </button>
                            </form>
                        </SectionCard>

                        {lastReport && (
                            <SectionCard
                                title="Laporan Validasi Baris CSV"
                                subtitle={`Total ${lastReport.total} baris · ${lastReport.imported} berhasil · ${lastReport.skipped} duplikat · ${lastReport.failed} gagal`}
                            >
                                <div className="overflow-x-auto">
                                    <table className="w-full text-left text-xs">
                                        <thead>
                                            <tr className="border-b border-[var(--border)] text-[11px] text-[var(--text-3)]">
                                                <th className="py-2 pr-3">Baris</th>
                                                <th className="py-2 pr-3">NIM</th>
                                                <th className="py-2 pr-3">Kelas</th>
                                                <th className="py-2 pr-3">Status</th>
                                                <th className="py-2">Keterangan</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-[var(--border)]">
                                            {lastReport.rows.map((r, i) => (
                                                <tr key={i}>
                                                    <td className="py-2.5 pr-3 font-mono">#{r.line}</td>
                                                    <td className="py-2.5 pr-3 font-mono">{r.nim}</td>
                                                    <td className="py-2.5 pr-3 font-mono">{r.class_code}</td>
                                                    <td className="py-2.5 pr-3">
                                                        <StatusBadge status={r.status} />
                                                    </td>
                                                    <td className="py-2.5 text-[var(--text-2)]">{r.message}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </SectionCard>
                        )}
                    </div>

                    <div className="min-w-0 space-y-4 lg:sticky lg:top-20 lg:col-span-5 lg:self-start">
                        <SectionCard title="Referensi Kode Kelas Aktif">
                            <div className="space-y-2 text-xs">
                                {classes.map((c) => (
                                    <div key={c.id} className="flex items-center justify-between rounded border border-[var(--border)] bg-[var(--bg)] px-3 py-2">
                                        <span className="font-mono font-semibold text-[var(--accent)]">{c.code}</span>
                                        <span className="truncate text-[var(--text-2)] max-w-[180px]">{c.course.name}</span>
                                    </div>
                                ))}
                            </div>
                        </SectionCard>

                        <SectionCard title="Referensi NIM Mahasiswa Aktif">
                            <div className="space-y-2 text-xs">
                                {students.map((s) => (
                                    <div key={s.id} className="flex items-center justify-between rounded border border-[var(--border)] bg-[var(--bg)] px-3 py-2">
                                        <span className="font-mono font-semibold">{s.identifier}</span>
                                        <span className="text-[var(--text-2)]">{s.name}</span>
                                    </div>
                                ))}
                            </div>
                        </SectionCard>
                    </div>
                </div>
            </div>
        </AppShell>
    );
}
