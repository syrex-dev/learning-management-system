import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
    ChevronLeft,
    ChevronRight,
    ExternalLink,
    FileText,
    LayoutGrid,
    Loader2,
    Moon,
    Presentation,
    StickyNote,
    Sun,
    Type,
    ZoomIn,
    ZoomOut,
} from 'lucide-react';
import { cn, extractYouTubeEmbedUrl } from '@/components/ui';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface DocxRun {
    text: string;
    bold?: boolean;
    italic?: boolean;
    underline?: boolean;
}

export interface DocxBlock {
    type: 'heading' | 'paragraph' | 'list_item' | 'table' | 'image';
    level?: number;
    text?: string;
    runs?: DocxRun[];
    rows?: string[][];
    data_uri?: string;
}

export interface PptxSlide {
    number: number;
    title: string;
    items: Array<{ text: string; level: number }>;
    tables: string[][][];
    images: string[];
    notes: string;
}

export interface DocumentPreviewData {
    format: string;
    supports_iframe?: boolean;
    is_legacy_binary?: boolean;
    summary?: Record<string, any>;
    blocks?: DocxBlock[];
    slides?: PptxSlide[];
}

export interface RenderedPdfPage {
    pageNum: number;
    dataUrl: string;
    width: number;
    height: number;
}

interface DocumentViewerProps {
    title: string;
    type: string;
    fileName?: string | null;
    fileSizeKb?: number;
    description?: string | null;
    previewContent?: string | null;
    externalUrl?: string | null;
    inlineFileUrl?: string | null;
    pdfBytes?: Uint8Array | null;
    downloadUrl?: string | null;
    documentPreview?: DocumentPreviewData | null;
    compactHeight?: boolean;
    onPdfPagesRendered?: (pages: RenderedPdfPage[]) => void;
}

function PdfCanvasViewer({
    title,
    inlineFileUrl,
    pdfBytes,
    compactHeight,
    onPagesRendered,
}: {
    title: string;
    inlineFileUrl?: string | null;
    pdfBytes?: Uint8Array | null;
    compactHeight?: boolean;
    onPagesRendered?: (pages: RenderedPdfPage[]) => void;
}) {
    const scrollWrapRef = useRef<HTMLDivElement | null>(null);
    const [numPages, setNumPages] = useState(0);
    const [renderedPages, setRenderedPages] = useState<RenderedPdfPage[]>([]);
    const [zoom, setZoom] = useState(1);
    const [loading, setLoading] = useState(true);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;
        let activeDoc: any = null;

        async function loadAndRender() {
            setLoading(true);
            setErrorMsg(null);
            setRenderedPages([]);
            onPagesRendered?.([]);

            try {
                let rawBytes: Uint8Array;
                if (pdfBytes && pdfBytes.byteLength > 0) {
                    rawBytes = pdfBytes.slice();
                } else if (inlineFileUrl) {
                    const res = await fetch(inlineFileUrl, { credentials: 'same-origin' });
                    if (!res.ok) {
                        throw new Error(`HTTP ${res.status}`);
                    }
                    const buf = await res.arrayBuffer();
                    rawBytes = new Uint8Array(buf);
                } else {
                    throw new Error('Sumber berkas PDF tidak tersedia.');
                }

                if (cancelled) return;

                const loadingTask = pdfjsLib.getDocument({ data: rawBytes });
                activeDoc = await loadingTask.promise;
                if (cancelled) {
                    await activeDoc.destroy();
                    return;
                }

                const total = activeDoc.numPages || 0;
                setNumPages(total);

                const containerW = Math.max(280, (scrollWrapRef.current?.clientWidth ?? 720) - 32);
                const maxPagesToRender = Math.min(total, 25);
                const dpr = Math.min(window.devicePixelRatio || 1, 2);
                const pagesOut: Array<{ pageNum: number; dataUrl: string; width: number; height: number }> = [];

                for (let p = 1; p <= maxPagesToRender; p++) {
                    if (cancelled) break;
                    const page = await activeDoc.getPage(p);
                    const baseViewport = page.getViewport({ scale: 1 });
                    const fitScale = Math.min(containerW / baseViewport.width, 1.8) * zoom;
                    const viewport = page.getViewport({ scale: fitScale });

                    const canvas = document.createElement('canvas');
                    canvas.width = Math.max(1, Math.floor(viewport.width * dpr));
                    canvas.height = Math.max(1, Math.floor(viewport.height * dpr));
                    const ctx = canvas.getContext('2d');
                    if (ctx) {
                        ctx.scale(dpr, dpr);
                        await page.render({ canvasContext: ctx, viewport }).promise;
                        pagesOut.push({
                            pageNum: p,
                            dataUrl: canvas.toDataURL('image/png'),
                            width: Math.floor(viewport.width),
                            height: Math.floor(viewport.height),
                        });
                    }
                }

                if (!cancelled) {
                    setRenderedPages(pagesOut);
                    onPagesRendered?.(pagesOut);
                }
            } catch (err: any) {
                if (!cancelled) {
                    setErrorMsg(err?.message || 'Gagal merender dokumen PDF.');
                }
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        }

        loadAndRender();

        return () => {
            cancelled = true;
            if (activeDoc && typeof activeDoc.destroy === 'function') {
                activeDoc.destroy().catch(() => { });
            }
        };
    }, [inlineFileUrl, pdfBytes, zoom]);

    return (
        <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface-2)]/80">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-xs">
                <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-rose-600 dark:text-rose-400">
                        <FileText className="h-3.5 w-3.5" />
                        Penampil Dokumen PDF
                    </span>
                    {numPages > 0 && (
                        <span className="rounded bg-[var(--surface-2)] px-2 py-0.5 font-mono text-[10.5px] text-[var(--text-2)]">
                            {numPages} Halaman
                        </span>
                    )}
                </div>

                <div className="flex items-center gap-1">
                    <button
                        type="button"
                        onClick={() => setZoom((z) => Math.max(0.75, Math.round((z - 0.15) * 100) / 100))}
                        aria-label="Perkecil PDF"
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--bg)] text-[var(--text-2)] hover:border-[var(--accent)] hover:text-[var(--text)]"
                    >
                        <ZoomOut className="h-3.5 w-3.5" />
                    </button>
                    <span className="min-w-[44px] text-center font-mono text-[11px] text-[var(--text-2)]">
                        {Math.round(zoom * 100)}%
                    </span>
                    <button
                        type="button"
                        onClick={() => setZoom((z) => Math.min(1.6, Math.round((z + 0.15) * 100) / 100))}
                        aria-label="Perbesar PDF"
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--bg)] text-[var(--text-2)] hover:border-[var(--accent)] hover:text-[var(--text)]"
                    >
                        <ZoomIn className="h-3.5 w-3.5" />
                    </button>
                </div>
            </div>

            <div
                ref={scrollWrapRef}
                className={cn(
                    'overflow-auto p-3 sm:p-5',
                    compactHeight ? 'max-h-[65vh] min-h-[320px]' : 'max-h-[75vh] min-h-[380px]',
                )}
            >
                {loading && (
                    <div className="flex flex-col items-center justify-center gap-2 py-16 text-xs text-[var(--text-3)]">
                        <Loader2 className="h-6 w-6 animate-spin text-[var(--accent-fg)]" />
                        <span>Memuat halaman dokumen PDF...</span>
                    </div>
                )}

                {!loading && errorMsg && (
                    <div className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--surface)] p-6 text-center text-xs text-[var(--text-2)]">
                        <p>Pratinjau PDF tidak dapat dimuat langsung ({errorMsg}).</p>
                        {inlineFileUrl && (
                            <a
                                href={inlineFileUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="mt-3 inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 font-medium text-white"
                            >
                                <ExternalLink className="h-3.5 w-3.5" />
                                Buka PDF di Tab Baru
                            </a>
                        )}
                    </div>
                )}

                {!loading && !errorMsg && renderedPages.length > 0 && (
                    <div className="flex flex-col items-center gap-3">
                        {renderedPages.map((pg) => (
                            <div
                                key={pg.pageNum}
                                className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm"
                            >
                                <img
                                    src={pg.dataUrl}
                                    alt={`${title} - Halaman ${pg.pageNum}`}
                                    style={{ width: pg.width, maxWidth: '100%', height: 'auto' }}
                                    className="block"
                                />
                            </div>
                        ))}
                        {numPages > 25 && (
                            <p className="text-[11px] text-[var(--text-3)]">
                                Menampilkan 25 halaman pertama dari total {numPages} halaman. Gunakan tombol Unduh untuk membaca seluruh berkas.
                            </p>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}

function renderRuns(runs?: DocxRun[], fallbackText?: string, paperMode = false) {
    if (!runs || runs.length === 0) {
        return fallbackText ?? '';
    }
    return runs.map((run, idx) => (
        <span
            key={idx}
            className={cn(
                run.bold && (paperMode ? 'font-semibold text-slate-950' : 'font-semibold text-[var(--text)]'),
                run.italic && 'italic',
                run.underline && 'underline underline-offset-2',
            )}
        >
            {run.text}
        </span>
    ));
}

export default function DocumentViewer({
    title,
    type,
    fileName,
    description,
    previewContent,
    externalUrl,
    inlineFileUrl,
    pdfBytes,
    documentPreview,
    compactHeight = false,
    onPdfPagesRendered,
}: DocumentViewerProps) {
    const youtubeEmbed = extractYouTubeEmbedUrl(externalUrl);
    const ext = ((fileName || externalUrl || type) ?? '').toLowerCase();
    const format = (documentPreview?.format ?? '').toLowerCase();

    const isPdf = format === 'pdf' || Boolean(pdfBytes) || (Boolean(inlineFileUrl) && (ext.endsWith('.pdf') || type === 'pdf'));
    const isDocx = format === 'docx';
    const isPptx = format === 'pptx';
    const isArchive = format === 'archive';
    const isLegacyOffice = Boolean(documentPreview?.is_legacy_binary) || format === 'doc' || format === 'ppt';
    const isImg = format === 'image' || (Boolean(inlineFileUrl) && /\.(png|jpe?g|webp|gif)$/i.test(ext));
    const isLocalAudio = format === 'audio' || (Boolean(inlineFileUrl) && /\.(mp3|wav|m4a)$/i.test(ext));
    const isLocalVideo = !isLocalAudio && (format === 'video' || (Boolean(inlineFileUrl) && /\.(mp4|webm|ogg)$/i.test(ext)));
    const isExternalWebUrl = !youtubeEmbed && externalUrl && /^https?:\/\//i.test(externalUrl);

    const slides = documentPreview?.slides ?? [];
    const blocks = documentPreview?.blocks ?? [];

    const [slideIdx, setSlideIdx] = useState(0);
    const [slideViewMode, setSlideViewMode] = useState<'presenter' | 'grid'>('presenter');
    const [largeDocText, setLargeDocText] = useState(false);
    const [paperMode, setPaperMode] = useState(false);

    useEffect(() => {
        setSlideIdx(0);
        setSlideViewMode('presenter');
    }, [title, slides.length]);

    useEffect(() => {
        if (!isPptx || slides.length <= 1 || slideViewMode !== 'presenter') return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'ArrowRight' || e.key === 'PageDown') {
                setSlideIdx((prev) => Math.min(slides.length - 1, prev + 1));
            } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
                setSlideIdx((prev) => Math.max(0, prev - 1));
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [isPptx, slides.length, slideViewMode]);

    const currentSlide = slides[slideIdx] ?? slides[0];

    return (
        <div className="space-y-4">
            {youtubeEmbed && (
                <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-black shadow-sm">
                    <div className="aspect-video w-full">
                        <iframe
                            src={youtubeEmbed}
                            title={title}
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                            allowFullScreen
                            className="h-full w-full border-0"
                        />
                    </div>
                </div>
            )}

            {isLocalVideo && inlineFileUrl && (
                <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-black">
                    <video src={inlineFileUrl} controls className="aspect-video w-full" />
                </div>
            )}

            {isLocalAudio && inlineFileUrl && (
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
                    <div className="mb-2 text-xs font-semibold text-[var(--text)]">
                        Pemutar Audio Pembelajaran ({fileName || title})
                    </div>
                    <audio src={inlineFileUrl} controls className="w-full" />
                </div>
            )}

            {isArchive && (
                <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
                    <div className="border-b border-[var(--border)] bg-[var(--surface-2)]/60 px-3.5 py-2 text-xs font-semibold text-[var(--text)]">
                        {String(documentPreview?.summary?.label ?? 'Daftar Isi Arsip ZIP')}
                    </div>
                    {blocks.length === 0 ? (
                        <div className="p-4 text-xs text-[var(--text-3)]">Arsip kosong atau tidak dapat dibaca.</div>
                    ) : (
                        <ul className="max-h-72 divide-y divide-[var(--border)] overflow-y-auto px-3.5 py-1 font-mono text-[11px] text-[var(--text-2)]">
                            {blocks.map((blk, i) => (
                                <li key={i} className="py-1.5">
                                    {blk.text}
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            )}

            {isImg && inlineFileUrl && (
                <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 text-center">
                    <img src={inlineFileUrl} alt={title} className="mx-auto max-h-[600px] rounded-lg object-contain" />
                </div>
            )}

            {isPdf && (inlineFileUrl || pdfBytes) && (
                <PdfCanvasViewer
                    title={title}
                    inlineFileUrl={inlineFileUrl}
                    pdfBytes={pdfBytes}
                    compactHeight={compactHeight}
                    onPagesRendered={onPdfPagesRendered}
                />
            )}

            {isDocx && (
                <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface-2)]/70">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1.5 font-semibold text-blue-600 dark:text-blue-400">
                                <FileText className="h-3.5 w-3.5" />
                                Pembaca Dokumen Word (.DOCX)
                            </span>
                            {typeof documentPreview?.summary?.word_count === 'number' && (
                                <span className="rounded bg-[var(--surface-2)] px-2 py-0.5 font-mono text-[10.5px] text-[var(--text-3)]">
                                    ±{documentPreview.summary.word_count} kata
                                </span>
                            )}
                        </div>
                        <div className="flex items-center gap-1.5">
                            <button
                                type="button"
                                onClick={() => setPaperMode((prev) => !prev)}
                                className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 text-[11px] font-medium text-[var(--text-2)] hover:border-[var(--accent)] hover:text-[var(--text)]"
                            >
                                {paperMode ? <Moon className="h-3 w-3" /> : <Sun className="h-3 w-3" />}
                                {paperMode ? 'Adaptif Tema' : 'Kertas Putih'}
                            </button>
                            <button
                                type="button"
                                onClick={() => setLargeDocText((prev) => !prev)}
                                className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 text-[11px] font-medium text-[var(--text-2)] hover:border-[var(--accent)] hover:text-[var(--text)]"
                            >
                                <Type className="h-3 w-3" />
                                {largeDocText ? 'Ukuran Normal' : 'Perbesar Teks'}
                            </button>
                        </div>
                    </div>

                    <div className={cn('overflow-y-auto p-3 sm:p-6', compactHeight && 'max-h-[65vh]')}>
                        {blocks.length === 0 ? (
                            <div className="rounded-lg border border-dashed border-[var(--border)] bg-[var(--surface)] p-6 text-center text-xs text-[var(--text-3)]">
                                Dokumen Word tidak memiliki teks yang dapat diekstrak atau berupa gambar scan. Silakan gunakan tombol{' '}
                                <span className="font-semibold text-[var(--text)]">Unduh</span> untuk membuka di aplikasi Office.
                            </div>
                        ) : (
                            <div
                                className={cn(
                                    'mx-auto max-w-3xl space-y-3 rounded-lg border p-5 shadow-sm sm:p-8',
                                    paperMode
                                        ? 'border-slate-200 bg-white text-slate-800'
                                        : 'border-[var(--border)] bg-[var(--surface-solid)] text-[var(--text-2)]',
                                    largeDocText ? 'text-[15px] leading-relaxed' : 'text-[13.5px] leading-relaxed',
                                )}
                            >
                                {blocks.map((block, idx) => {
                                    if (block.type === 'heading') {
                                        const headingCls = paperMode
                                            ? block.level === 1
                                                ? 'text-xl font-bold text-slate-950 border-b border-slate-200 pb-1.5 pt-2'
                                                : block.level === 2
                                                    ? 'text-base font-bold text-slate-900 pt-2'
                                                    : 'text-sm font-semibold text-slate-900 pt-1'
                                            : block.level === 1
                                                ? 'text-xl font-bold text-[var(--text)] border-b border-[var(--border)] pb-1.5 pt-2'
                                                : block.level === 2
                                                    ? 'text-base font-bold text-[var(--text)] pt-2'
                                                    : 'text-sm font-semibold text-[var(--text)] pt-1';
                                        return (
                                            <div key={idx} className={headingCls}>
                                                {renderRuns(block.runs, block.text, paperMode)}
                                            </div>
                                        );
                                    }

                                    if (block.type === 'list_item') {
                                        return (
                                            <div key={idx} className="flex items-start gap-2.5 pl-2">
                                                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-600" />
                                                <div className="min-w-0 flex-1">{renderRuns(block.runs, block.text)}</div>
                                            </div>
                                        );
                                    }

                                    if (block.type === 'table' && block.rows) {
                                        return (
                                            <div key={idx} className="my-3 overflow-x-auto rounded-lg border border-slate-200">
                                                <table className="w-full border-collapse text-left text-xs">
                                                    <tbody>
                                                        {block.rows.map((row, rIdx) => (
                                                            <tr
                                                                key={rIdx}
                                                                className={cn(
                                                                    'border-b border-slate-200 last:border-b-0',
                                                                    rIdx === 0 && 'bg-slate-50 font-semibold text-slate-900',
                                                                )}
                                                            >
                                                                {row.map((cell, cIdx) => (
                                                                    <td
                                                                        key={cIdx}
                                                                        className="border-r border-slate-200 px-3 py-2 align-top whitespace-pre-wrap last:border-r-0"
                                                                    >
                                                                        {cell}
                                                                    </td>
                                                                ))}
                                                            </tr>
                                                        ))}
                                                    </tbody>
                                                </table>
                                            </div>
                                        );
                                    }

                                    if (block.type === 'image' && block.data_uri) {
                                        return (
                                            <div key={idx} className="my-3 text-center">
                                                <img
                                                    src={block.data_uri}
                                                    alt={`Ilustrasi dokumen ${idx + 1}`}
                                                    className="mx-auto max-h-96 rounded-md border border-slate-200 object-contain"
                                                />
                                            </div>
                                        );
                                    }

                                    return (
                                        <p key={idx} className="whitespace-pre-wrap">
                                            {renderRuns(block.runs, block.text)}
                                        </p>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                </div>
            )}

            {isPptx && (
                <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface-2)]/70">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1.5 font-semibold text-amber-600 dark:text-amber-400">
                                <Presentation className="h-3.5 w-3.5" />
                                Penampil Presentasi (.PPTX)
                            </span>
                            {slides.length > 0 && (
                                <span className="rounded bg-[var(--surface-2)] px-2 py-0.5 font-mono text-[10.5px] font-semibold text-[var(--text-2)]">
                                    Slide {slideIdx + 1} / {slides.length}
                                </span>
                            )}
                        </div>

                        {slides.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                    type="button"
                                    onClick={() => setPaperMode((prev) => !prev)}
                                    className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 text-[11px] font-medium text-[var(--text-2)] hover:border-[var(--accent)] hover:text-[var(--text)]"
                                >
                                    {paperMode ? <Moon className="h-3 w-3" /> : <Sun className="h-3 w-3" />}
                                    {paperMode ? 'Adaptif Tema' : 'Kertas Putih'}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setSlideViewMode(slideViewMode === 'presenter' ? 'grid' : 'presenter')}
                                    className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 text-[11px] font-medium text-[var(--text-2)] hover:border-[var(--accent)] hover:text-[var(--text)]"
                                >
                                    <LayoutGrid className="h-3 w-3" />
                                    {slideViewMode === 'presenter' ? 'Semua Slide' : 'Mode Slide'}
                                </button>
                                {slideViewMode === 'presenter' && (
                                    <>
                                        <button
                                            type="button"
                                            disabled={slideIdx <= 0}
                                            onClick={() => setSlideIdx((p) => Math.max(0, p - 1))}
                                            aria-label="Slide sebelumnya"
                                            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] disabled:opacity-40"
                                        >
                                            <ChevronLeft className="h-3.5 w-3.5" />
                                        </button>
                                        <button
                                            type="button"
                                            disabled={slideIdx >= slides.length - 1}
                                            onClick={() => setSlideIdx((p) => Math.min(slides.length - 1, p + 1))}
                                            aria-label="Slide berikutnya"
                                            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] disabled:opacity-40"
                                        >
                                            <ChevronRight className="h-3.5 w-3.5" />
                                        </button>
                                    </>
                                )}
                            </div>
                        )}
                    </div>

                    {slides.length === 0 ? (
                        <div className="p-6 text-center text-xs text-[var(--text-3)]">
                            Belum ada isi slide yang dapat diekstrak dari berkas presentasi ini. Gunakan tombol Unduh untuk membuka berkas asli.
                        </div>
                    ) : slideViewMode === 'grid' ? (
                        <div className={cn('grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3', compactHeight && 'max-h-[65vh] overflow-y-auto')}>
                            {slides.map((sl, idx) => (
                                <button
                                    key={sl.number}
                                    type="button"
                                    onClick={() => {
                                        setSlideIdx(idx);
                                        setSlideViewMode('presenter');
                                    }}
                                    className={cn(
                                        'flex flex-col justify-between rounded-xl border p-3.5 text-left shadow-2xs transition-all hover:border-[var(--accent)]',
                                        paperMode
                                            ? 'bg-white text-slate-800'
                                            : 'bg-[var(--surface-solid)] text-[var(--text-2)]',
                                        idx === slideIdx
                                            ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/20'
                                            : paperMode
                                              ? 'border-slate-200'
                                              : 'border-[var(--border)]',
                                    )}
                                >
                                    <div>
                                        <div className="flex items-center justify-between gap-2 text-[10px] font-bold text-amber-600 dark:text-amber-400">
                                            <span>SLIDE {String(sl.number).padStart(2, '0')}</span>
                                        </div>
                                        <div className={cn('mt-1 line-clamp-2 text-xs font-bold', paperMode ? 'text-slate-950' : 'text-[var(--text)]')}>
                                            {sl.title}
                                        </div>
                                        <ul className={cn('mt-2 space-y-1 text-[11px]', paperMode ? 'text-slate-600' : 'text-[var(--text-2)]')}>
                                            {sl.items.slice(0, 3).map((it, iIdx) => (
                                                <li key={iIdx} className="truncate">
                                                    • {it.text}
                                                </li>
                                            ))}
                                            {sl.items.length > 3 && (
                                                <li className="text-[10px] text-slate-400">+{sl.items.length - 3} poin lainnya</li>
                                            )}
                                        </ul>
                                    </div>
                                </button>
                            ))}
                        </div>
                    ) : (
                        <div className="space-y-3 p-3 sm:p-5">
                            {currentSlide && (
                                <>
                                    <div
                                        className={cn(
                                            'mx-auto flex min-h-[280px] max-w-4xl flex-col justify-between rounded-xl border p-5 shadow-sm sm:min-h-[380px] sm:p-8',
                                            paperMode
                                                ? 'border-slate-200 bg-white text-slate-800'
                                                : 'border-[var(--border)] bg-[var(--surface-solid)] text-[var(--text-2)]',
                                        )}
                                    >
                                        <div>
                                            <div className={cn('flex items-center justify-between gap-2 border-b pb-3', paperMode ? 'border-slate-100' : 'border-[var(--border)]')}>
                                                <span className="rounded bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-700 dark:text-amber-300">
                                                    SLIDE {currentSlide.number}
                                                </span>
                                                <span className="truncate text-[11px] text-[var(--text-3)]">{title}</span>
                                            </div>
                                            <h3 className={cn('mt-4 text-lg font-bold leading-snug sm:text-xl', paperMode ? 'text-slate-950' : 'text-[var(--text)]')}>
                                                {currentSlide.title}
                                            </h3>

                                            {currentSlide.items.length > 0 && (
                                                <ul className={cn('mt-4 space-y-2 text-xs leading-relaxed sm:text-sm', paperMode ? 'text-slate-700' : 'text-[var(--text-2)]')}>
                                                    {currentSlide.items.map((item, idx) => (
                                                        <li
                                                            key={idx}
                                                            style={{ paddingLeft: `${Math.min(item.level, 3) * 16}px` }}
                                                            className="flex items-start gap-2.5"
                                                        >
                                                            <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
                                                            <span className="min-w-0 flex-1 whitespace-pre-wrap">{item.text}</span>
                                                        </li>
                                                    ))}
                                                </ul>
                                            )}

                                            {currentSlide.tables.map((tbl, tIdx) => (
                                                <div key={tIdx} className="mt-4 overflow-x-auto rounded-lg border border-slate-200">
                                                    <table className="w-full border-collapse text-left text-xs">
                                                        <tbody>
                                                            {tbl.map((row, rIdx) => (
                                                                <tr
                                                                    key={rIdx}
                                                                    className={cn(
                                                                        'border-b border-slate-200 last:border-b-0',
                                                                        rIdx === 0 && 'bg-slate-50 font-semibold text-slate-900',
                                                                    )}
                                                                >
                                                                    {row.map((cell, cIdx) => (
                                                                        <td
                                                                            key={cIdx}
                                                                            className="border-r border-slate-200 px-3 py-1.5 last:border-r-0"
                                                                        >
                                                                            {cell}
                                                                        </td>
                                                                    ))}
                                                                </tr>
                                                            ))}
                                                        </tbody>
                                                    </table>
                                                </div>
                                            ))}

                                            {currentSlide.images.length > 0 && (
                                                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                                                    {currentSlide.images.map((src, iIdx) => (
                                                        <img
                                                            key={iIdx}
                                                            src={src}
                                                            alt={`Gambar slide ${currentSlide.number}`}
                                                            className="max-h-60 w-full rounded-lg border border-slate-200 bg-slate-50 object-contain"
                                                        />
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    {currentSlide.notes && (
                                        <div className="mx-auto max-w-4xl rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-xs text-[var(--text-2)]">
                                            <div className="flex items-center gap-1.5 font-semibold text-[var(--text)]">
                                                <StickyNote className="h-3.5 w-3.5 text-amber-500" />
                                                Catatan Pembicara Slide {currentSlide.number}
                                            </div>
                                            <p className="mt-1 whitespace-pre-wrap leading-relaxed">{currentSlide.notes}</p>
                                        </div>
                                    )}

                                    {slides.length > 1 && (
                                        <div className="mx-auto flex max-w-4xl items-center gap-1.5 overflow-x-auto pb-1">
                                            {slides.map((sl, idx) => (
                                                <button
                                                    key={sl.number}
                                                    type="button"
                                                    onClick={() => setSlideIdx(idx)}
                                                    className={cn(
                                                        'shrink-0 rounded-lg border px-2.5 py-1.5 text-left text-[11px] transition-colors',
                                                        idx === slideIdx
                                                            ? 'border-[var(--accent)] bg-[var(--accent-soft)] font-semibold text-[var(--accent-fg)]'
                                                            : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-2)] hover:border-[var(--accent)]',
                                                    )}
                                                >
                                                    <span className="font-mono font-bold">{sl.number}.</span>{' '}
                                                    <span className="inline-block max-w-[120px] truncate align-bottom">{sl.title}</span>
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                </>
                            )}
                        </div>
                    )}
                </div>
            )}

            {isLegacyOffice && !isDocx && !isPptx && (
                <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface-2)]/60 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-[var(--text)]">
                            Pratinjau Teks Berkas Legacy (.{format.toUpperCase()})
                        </span>
                        <span className="rounded bg-[var(--warning-soft)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--warning)]">
                            Format biner lama; gunakan .DOCX/.PPTX/.PDF untuk tata letak penuh
                        </span>
                    </div>
                    {blocks.length > 0 ? (
                        <div className="max-h-[55vh] space-y-2 overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 text-xs leading-relaxed text-[var(--text-2)]">
                            {blocks.map((b, idx) => (
                                <p key={idx} className="whitespace-pre-wrap">
                                    {b.text}
                                </p>
                            ))}
                        </div>
                    ) : (
                        <p className="text-xs text-[var(--text-3)]">
                            Teks tidak dapat diekstrak dari format biner lama. Silakan unduh berkas untuk membukanya.
                        </p>
                    )}
                </div>
            )}

            {isExternalWebUrl && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--accent-soft)]/35 px-4 py-3 text-xs">
                    <span className="truncate font-mono text-[var(--text-2)]">{externalUrl}</span>
                    <a
                        href={externalUrl ?? '#'}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 font-medium text-white"
                    >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Buka Tautan Eksternal
                    </a>
                </div>
            )}

            {!isPdf && !isDocx && !isPptx && !isLegacyOffice && (previewContent || description) && (
                <div className="whitespace-pre-wrap rounded-xl border border-[var(--border)] bg-[var(--bg)] p-5 text-sm leading-relaxed text-[var(--text-2)]">
                    {previewContent || description}
                </div>
            )}
        </div>
    );
}

