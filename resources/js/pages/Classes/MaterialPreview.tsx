import React, { useEffect, useState } from 'react';
import { Head, Link } from '@inertiajs/react';
import { ArrowLeft, Clock, Download, FileText, Printer, ShieldCheck } from 'lucide-react';
import DocumentViewer, { type DocumentPreviewData } from '@/components/DocumentViewer';

interface Props {
    material: {
        id: number;
        title: string;
        type: string;
        description: string | null;
        file_name: string | null;
        file_size_kb: number;
        preview_content: string | null;
        external_url: string | null;
        session: {
            session_number: number;
            title: string;
            course_class: {
                id: number;
                code: string;
                course: { name: string };
            };
        };
    };
    expiresTimestamp: number;
    downloadUrl?: string | null;
    inlineFileUrl?: string | null;
    documentPreview?: DocumentPreviewData | null;
}

export default function MaterialPreview({
    material,
    expiresTimestamp,
    downloadUrl,
    inlineFileUrl,
    documentPreview,
}: Props) {
    const [remaining, setRemaining] = useState<number>(() =>
        Math.max(0, expiresTimestamp - Math.floor(Date.now() / 1000)),
    );

    useEffect(() => {
        const timer = setInterval(() => {
            setRemaining(Math.max(0, expiresTimestamp - Math.floor(Date.now() / 1000)));
        }, 1000);
        return () => clearInterval(timer);
    }, [expiresTimestamp]);

    const mins = Math.floor(remaining / 60);
    const secs = String(remaining % 60).padStart(2, '0');
    const isExpired = remaining <= 0;

    return (
        <div className="min-h-screen bg-[var(--bg)] px-4 py-6 text-[var(--text)] sm:px-6">
            <Head title={`Pratinjau - ${material.title}`} />

            <div className="mx-auto max-w-5xl space-y-4">
                <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
                    <div className="flex min-w-0 items-center gap-3">
                        <Link
                            href={`/classes/${material.session.course_class.id}`}
                            className="inline-flex h-8.5 shrink-0 items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 text-xs font-medium text-[var(--text-2)] hover:border-[var(--accent)] hover:text-[var(--text)]"
                        >
                            <ArrowLeft className="h-3.5 w-3.5" />
                            Kembali ke Kelas
                        </Link>
                        <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="truncate text-xs font-semibold text-[var(--text)]">{material.title}</span>
                                <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--accent-fg)]">
                                    {material.type.toUpperCase()}
                                </span>
                            </div>
                            <div className="truncate text-[11px] text-[var(--text-3)]">
                                {material.session.course_class.code} · {material.session.course_class.course.name} · Pertemuan {material.session.session_number} ({material.session.title})
                            </div>
                        </div>
                    </div>

                    <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                        <span
                            className={
                                isExpired
                                    ? 'inline-flex items-center gap-1.5 rounded-lg bg-[var(--danger-soft)] px-2.5 py-1 font-mono text-[11px] font-semibold text-[var(--danger)] tabular-nums'
                                    : remaining <= 60
                                      ? 'inline-flex items-center gap-1.5 rounded-lg bg-[var(--warning-soft)] px-2.5 py-1 font-mono text-[11px] font-semibold text-[var(--warning)] tabular-nums'
                                      : 'inline-flex items-center gap-1.5 rounded-lg bg-[var(--success-soft)] px-2.5 py-1 font-mono text-[11px] font-semibold text-[var(--success)] tabular-nums'
                            }
                        >
                            <Clock className="h-3.5 w-3.5" />
                            {isExpired ? 'Tautan Kedaluwarsa' : `Tautan Aktif ${mins}:${secs}`}
                        </span>
                        {downloadUrl && !isExpired ? (
                            <a
                                href={downloadUrl}
                                className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)] sm:h-8.5 sm:flex-none"
                            >
                                <Download className="h-3.5 w-3.5" />
                                Unduh Berkas Asli
                            </a>
                        ) : isExpired ? (
                            <Link
                                href={`/classes/${material.session.course_class.id}`}
                                className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-3 text-xs font-semibold text-[var(--danger)] sm:h-8.5 sm:flex-none"
                            >
                                Perbarui Tautan di Kelas
                            </Link>
                        ) : null}
                        <button
                            type="button"
                            onClick={() => window.print()}
                            className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-hover)] sm:h-8.5 sm:flex-none"
                        >
                            <Printer className="h-3.5 w-3.5" />
                            Cetak / PDF
                        </button>
                    </div>
                </div>

                <article className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-8">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--accent-fg)]">
                        <ShieldCheck className="h-4 w-4 shrink-0" />
                        <span>Terverifikasi · Penyimpanan Dokumen Akademik</span>
                    </div>
                    <h1 className="mt-2 text-xl font-semibold text-[var(--text)]">{material.title}</h1>
                    <div className="mt-1 flex flex-wrap items-center gap-3 font-mono text-xs text-[var(--text-3)]">
                        <span className="inline-flex items-center gap-1">
                            <FileText className="h-3.5 w-3.5" />
                            {material.file_name ?? material.type.toUpperCase()}
                        </span>
                        {material.file_size_kb > 0 && <span>· {material.file_size_kb} KB</span>}
                    </div>

                    <div className="mt-5">
                        <DocumentViewer
                            title={material.title}
                            type={material.type}
                            fileName={material.file_name}
                            fileSizeKb={material.file_size_kb}
                            description={material.description}
                            previewContent={material.preview_content}
                            externalUrl={material.external_url}
                            inlineFileUrl={inlineFileUrl}
                            downloadUrl={downloadUrl}
                            documentPreview={documentPreview}
                        />
                    </div>
                </article>
            </div>
        </div>
    );
}
