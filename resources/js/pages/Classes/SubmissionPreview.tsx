import React from 'react';
import { Head, Link } from '@inertiajs/react';
import { ArrowLeft, Download, FileText, Printer } from 'lucide-react';
import DocumentViewer, { type DocumentPreviewData } from '@/components/DocumentViewer';
import { formatDateTimeId } from '@/components/ui';

interface Props {
    submission: {
        id: number;
        file_name: string | null;
        file_size_kb: number;
        text_answer: string | null;
        submitted_at: string | null;
        student?: { name: string; identifier: string } | null;
        assignment?: { title: string } | null;
    };
    assignmentId: number;
    classId: number | null;
    classCode: string;
    inlineFileUrl?: string | null;
    downloadUrl?: string | null;
    documentPreview?: DocumentPreviewData | null;
}

export default function SubmissionPreview({
    submission,
    assignmentId,
    classId,
    classCode,
    inlineFileUrl,
    downloadUrl,
    documentPreview,
}: Props) {
    const fileName = submission.file_name || 'dokumen-tugas.pdf';
    const ext = (fileName.split('.').pop() || 'pdf').toLowerCase();
    const backHref = classId ? `/classes/${classId}/assignments/${assignmentId}` : '/classes';

    return (
        <div className="min-h-screen bg-[var(--bg)] px-4 py-6 text-[var(--text)] sm:px-6">
            <Head title={`Pratinjau - ${fileName}`} />

            <div className="mx-auto max-w-5xl space-y-4">
                <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
                    <div className="flex min-w-0 items-center gap-3">
                        <Link
                            href={backHref}
                            className="inline-flex h-8.5 shrink-0 items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 text-xs font-medium text-[var(--text-2)] hover:border-[var(--accent)] hover:text-[var(--text)]"
                        >
                            <ArrowLeft className="h-3.5 w-3.5" />
                            Kembali ke Tugas
                        </Link>
                        <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="truncate text-xs font-semibold text-[var(--text)]">{fileName}</span>
                                <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--accent-fg)]">
                                    {ext.toUpperCase()}
                                </span>
                            </div>
                            <div className="truncate text-[11px] text-[var(--text-3)]">
                                {classCode} · {submission.assignment?.title ?? 'Tugas Kuliah'}
                                {submission.student ? ` · ${submission.student.name} (${submission.student.identifier})` : ''}
                            </div>
                        </div>
                    </div>

                    <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                        {downloadUrl && (
                            <a
                                href={downloadUrl}
                                className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)] sm:h-8.5 sm:flex-none"
                            >
                                <Download className="h-3.5 w-3.5" />
                                Unduh Berkas
                            </a>
                        )}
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
                    <h1 className="text-lg font-semibold text-[var(--text)]">{fileName}</h1>
                    <div className="mt-1 flex flex-wrap items-center gap-2.5 text-xs text-[var(--text-3)]">
                        <span className="inline-flex items-center gap-1 font-mono">
                            <FileText className="h-3.5 w-3.5" />
                            {ext.toUpperCase()}
                        </span>
                        {submission.file_size_kb > 0 && <span>· {submission.file_size_kb} KB</span>}
                        {submission.submitted_at && <span>· Dikumpulkan {formatDateTimeId(submission.submitted_at)}</span>}
                    </div>

                    <div className="mt-5">
                        <DocumentViewer
                            title={fileName}
                            type={ext}
                            fileName={fileName}
                            fileSizeKb={submission.file_size_kb}
                            previewContent={submission.text_answer}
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

