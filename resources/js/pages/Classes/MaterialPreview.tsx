import React, { useEffect, useState } from 'react';
import { Head, Link } from '@inertiajs/react';
import { ArrowLeft, Clock, Download, ExternalLink, FileText, PlayCircle, Printer, ShieldCheck } from 'lucide-react';
import { extractYouTubeEmbedUrl } from '@/components/ui';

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
}

export default function MaterialPreview({ material, expiresTimestamp, downloadUrl, inlineFileUrl }: Props) {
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
    const youtubeEmbed = extractYouTubeEmbedUrl(material.external_url);
    const ext = (material.file_name ?? material.external_url ?? '').toLowerCase();
    const isPdf = inlineFileUrl && (ext.endsWith('.pdf') || material.type === 'pdf');
    const isImg = inlineFileUrl && /\.(png|jpe?g|webp|gif)$/i.test(ext);
    const isLocalVideo = inlineFileUrl && /\.(mp4|webm|ogg)$/i.test(ext);
    const isExternalWebUrl =
        !youtubeEmbed &&
        material.external_url &&
        /^https?:\/\//i.test(material.external_url);

    return (
        <div className="min-h-screen bg-[var(--bg)] px-4 py-6 text-[var(--text)] sm:px-6">
            <Head title={`Pratinjau — ${material.title}`} />

            <div className="mx-auto max-w-5xl space-y-4">
                <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
                    <div className="flex items-center gap-3">
                        <Link
                            href={`/classes/${material.session.course_class.id}`}
                            className="inline-flex h-8.5 items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 text-xs font-medium text-[var(--text-2)] hover:border-[var(--accent)] hover:text-[var(--text)]"
                        >
                            <ArrowLeft className="h-3.5 w-3.5" />
                            Kembali ke Kelas
                        </Link>
                        <div>
                            <div className="text-xs font-semibold text-[var(--text)]">{material.title}</div>
                            <div className="text-[11px] text-[var(--text-3)]">
                                {material.session.course_class.code} · Pertemuan {material.session.session_number} ({material.session.title})
                            </div>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--success-soft)] px-2.5 py-1 font-mono text-[11px] font-semibold text-[var(--success)] tabular-nums">
                            <Clock className="h-3.5 w-3.5" />
                            Signed URL Aktif {mins}:{secs}
                        </span>
                        {downloadUrl && (
                            <a
                                href={downloadUrl}
                                className="inline-flex h-8.5 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)]"
                            >
                                <Download className="h-3.5 w-3.5" />
                                Unduh Berkas Asli
                            </a>
                        )}
                        <button
                            type="button"
                            onClick={() => window.print()}
                            className="inline-flex h-8.5 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                        >
                            <Printer className="h-3.5 w-3.5" />
                            Cetak / PDF
                        </button>
                    </div>
                </div>

                <article className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-8">
                    <div className="flex items-center gap-2 font-mono text-[11px] text-[var(--accent)]">
                        <ShieldCheck className="h-4 w-4" />
                        <span>SIGNATURE VERIFIED · POLITEKNIK MARDIRA INDONESIA OBJECT STORAGE</span>
                    </div>
                    <h1 className="mt-2 text-xl font-semibold text-[var(--text)]">{material.title}</h1>
                    <div className="mt-1 flex flex-wrap items-center gap-3 font-mono text-xs text-[var(--text-3)]">
                        <span className="inline-flex items-center gap-1">
                            <FileText className="h-3.5 w-3.5" />
                            {material.file_name ?? material.type.toUpperCase()}
                        </span>
                        {material.file_size_kb > 0 && <span>· {material.file_size_kb} KB</span>}
                    </div>

                    {youtubeEmbed && (
                        <div className="mt-5 overflow-hidden rounded-xl border border-[var(--border)] bg-black shadow-sm">
                            <div className="flex items-center justify-between bg-[var(--surface-2)] px-4 py-2 text-[11px] font-medium text-[var(--text-2)]">
                                <span className="inline-flex items-center gap-1.5 text-[var(--accent)]">
                                    <PlayCircle className="h-3.5 w-3.5" />
                                    Pemutar Video Pembelajaran YouTube (Tersemat di LMS)
                                </span>
                                <a
                                    href={material.external_url ?? '#'}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1 hover:text-[var(--accent)]"
                                >
                                    Buka di YouTube <ExternalLink className="h-3 w-3" />
                                </a>
                            </div>
                            <div className="aspect-video w-full">
                                <iframe
                                    src={youtubeEmbed}
                                    title={material.title}
                                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                                    allowFullScreen
                                    className="h-full w-full border-0"
                                />
                            </div>
                        </div>
                    )}

                    {isLocalVideo && (
                        <div className="mt-5 overflow-hidden rounded-xl border border-[var(--border)] bg-black">
                            <video src={inlineFileUrl ?? ''} controls className="aspect-video w-full" />
                        </div>
                    )}

                    {isImg && (
                        <div className="mt-5 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 text-center">
                            <img src={inlineFileUrl ?? ''} alt={material.title} className="mx-auto max-h-[600px] rounded-lg object-contain" />
                        </div>
                    )}

                    {isPdf && (
                        <div className="mt-5 overflow-hidden rounded-xl border border-[var(--border)] bg-white">
                            <iframe src={inlineFileUrl ?? ''} title={material.title} className="h-[640px] w-full border-0" />
                        </div>
                    )}

                    {isExternalWebUrl && (
                        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--accent-soft)]/35 px-4 py-3 text-xs">
                            <span className="truncate font-mono text-[var(--text-2)]">{material.external_url}</span>
                            <a
                                href={material.external_url ?? '#'}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 font-medium text-white"
                            >
                                <ExternalLink className="h-3.5 w-3.5" />
                                Buka Tautan Eksternal
                            </a>
                        </div>
                    )}

                    {(material.preview_content || material.description) && (
                        <div className="mt-5 whitespace-pre-wrap rounded-xl border border-[var(--border)] bg-[var(--bg)] p-5 text-sm leading-relaxed text-[var(--text-2)]">
                            {material.preview_content || material.description}
                        </div>
                    )}
                </article>
            </div>
        </div>
    );
}
