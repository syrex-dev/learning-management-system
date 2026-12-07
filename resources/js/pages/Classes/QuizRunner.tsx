import React, { useEffect, useRef, useState } from 'react';
import { Head, Link, router, useForm } from '@inertiajs/react';
import {
    ArrowLeft,
    Award,
    CheckCircle2,
    ChevronLeft,
    ChevronRight,
    Clock,
    CloudCheck,
    Download,
    Flag,
    MessageSquare,
    Pencil,
    Play,
    Plus,
    Send,
    Trash2,
    XCircle,
} from 'lucide-react';
import AppShell from '@/layouts/AppShell';
import { ConfirmDialog, PageHeader, SectionCard, Select, StatusBadge, cn, formatDateTimeId, getXsrfToken } from '@/components/ui';

interface Props {
    courseClass: any;
    quiz: any;
    myAttempt: any;
    myAttemptsHistory?: any[];
    canRetry?: boolean;
    attempts: any[];
    itemAnalysis?: Array<{
        question_id: number;
        order_number: number;
        type: string;
        prompt: string;
        points: number;
        responses_count: number;
        difficulty_index: number | null;
        difficulty_label: string;
        discrimination_index: number | null;
        discrimination_label: string;
    }>;
    courseBankQuestions?: any[];
    remainingSeconds: number | null;
    canManage?: boolean;
    canManageQuiz?: boolean;
    canGradeQuiz?: boolean;
    canTakeQuiz?: boolean;
}

const QUESTION_TYPE_LABELS: Record<string, string> = {
    pg: 'Pilihan Ganda',
    bs: 'Benar / Salah',
    isian: 'Isian Singkat',
    esai: 'Esai Uraian',
    matching: 'Menjodohkan',
};

function isObjectiveCorrect(q: any, studentAns: any): boolean {
    if (q.type === 'esai') return false;
    if (q.type === 'matching') {
        try {
            const expected = typeof q.correct_answer === 'string' ? JSON.parse(q.correct_answer) : q.correct_answer;
            const given = typeof studentAns === 'string' ? JSON.parse(studentAns) : studentAns;
            if (!expected || typeof expected !== 'object' || !given || typeof given !== 'object') return false;
            const keys = Object.keys(expected);
            return keys.length > 0 && keys.every((k) => String(given[k] ?? '').trim().toLowerCase() === String(expected[k] ?? '').trim().toLowerCase());
        } catch {
            return false;
        }
    }
    const accepted =
        q.type === 'isian'
            ? String(q.correct_answer ?? '')
                  .split('|')
                  .map((v: string) => v.trim().toLowerCase())
                  .filter(Boolean)
            : [String(q.correct_answer ?? '').trim().toLowerCase()];
    return accepted.includes(String(studentAns ?? '').trim().toLowerCase());
}

export default function QuizRunner({
    courseClass,
    quiz,
    myAttempt,
    myAttemptsHistory = [],
    canRetry = false,
    attempts,
    itemAnalysis = [],
    courseBankQuestions = [],
    remainingSeconds: initialRemaining,
    canManageQuiz = false,
    canGradeQuiz = false,
    canTakeQuiz = false,
}: Props) {
    const draftStorageKey = myAttempt ? `pandu_quiz_draft_${myAttempt.id}` : null;
    const [answers, setAnswers] = useState<Record<string, string>>(() => {
        const base = myAttempt?.answers ?? {};
        if (typeof window !== 'undefined' && draftStorageKey && !myAttempt?.submitted_at) {
            try {
                const cached = window.localStorage.getItem(draftStorageKey);
                if (cached) {
                    const parsed = JSON.parse(cached);
                    if (parsed && typeof parsed === 'object') {
                        return { ...base, ...parsed };
                    }
                }
            } catch {
                // ignore malformed storage
            }
        }
        return base;
    });
    const [tabSwitchCount, setTabSwitchCount] = useState<number>(Number(myAttempt?.tab_switch_count ?? 0));
    const [accessPin, setAccessPin] = useState('');
    const [remaining, setRemaining] = useState<number>(() =>
        Math.max(0, Math.floor(Number(initialRemaining ?? quiz.duration_minutes * 60))),
    );
    const [activeIdx, setActiveIdx] = useState<number>(0);
    const [flaggedIds, setFlaggedIds] = useState<number[]>([]);
    const [reviewIdx, setReviewIdx] = useState<number>(0);
    const [saveState, setSaveState] = useState<string>(
        myAttempt?.last_autosaved_at ? 'Tersimpan' : 'Siap',
    );
    const [essayScores, setEssayScores] = useState<Record<number, number>>({});
    const [essayFeedback, setEssayFeedback] = useState<Record<number, string>>({});
    const [startingQuiz, setStartingQuiz] = useState(false);
    const [submittingQuiz, setSubmittingQuiz] = useState(false);
    const [deleteQuestionTarget, setDeleteQuestionTarget] = useState<any | null>(null);
    const [deleteBankTarget, setDeleteBankTarget] = useState<any | null>(null);
    const [confirmOpen, setConfirmOpen] = useState(false);
    const [editingQId, setEditingQId] = useState<number | null>(null);
    const [editPrompt, setEditPrompt] = useState('');
    const [editPoints, setEditPoints] = useState<number>(20);
    const [editAnswer, setEditAnswer] = useState('');
    const [editingQuiz, setEditingQuiz] = useState(false);
    const [confirmDeleteQuiz, setConfirmDeleteQuiz] = useState(false);
    const [showQuestionForm, setShowQuestionForm] = useState(false);
    const [showBankModal, setShowBankModal] = useState(false);
    const [showImportPanel, setShowImportPanel] = useState(false);
    const [selectedBankIds, setSelectedBankIds] = useState<number[]>([]);

    const importForm = useForm({
        raw_text: '',
        default_points: 20,
        save_to_bank: true,
        import_file: null as File | null,
    });

    const editQuizForm = useForm({
        title: quiz.title ?? '',
        instructions: quiz.instructions ?? '',
        duration_minutes: Number(quiz.duration_minutes ?? 25),
        opens_at: quiz.opens_at ? String(quiz.opens_at).slice(0, 16) : '',
        closes_at: quiz.closes_at ? String(quiz.closes_at).slice(0, 16) : '',
        is_published: Boolean(quiz.is_published ?? true),
        shuffle_questions: Boolean(quiz.shuffle_questions ?? false),
        shuffle_options: Boolean(quiz.shuffle_options ?? false),
        max_attempts: Number(quiz.max_attempts ?? 1),
        show_answers_after_submit: Boolean(quiz.show_answers_after_submit ?? true),
        access_code: String(quiz.access_code ?? ''),
    });

    const qForm = useForm({
        type: 'pg' as 'pg' | 'bs' | 'isian' | 'esai' | 'matching',
        prompt: '',
        options: ['', '', '', ''],
        matching_pairs: [
            { left: '', right: '' },
            { left: '', right: '' },
        ],
        correct_answer: '',
        points: 20,
        save_to_bank: false,
    });

    const answersRef = useRef(answers);
    answersRef.current = answers;
    const tabSwitchRef = useRef(tabSwitchCount);
    tabSwitchRef.current = tabSwitchCount;

    const questions: any[] = quiz.questions ?? [];
    const isRunning = Boolean(myAttempt && !myAttempt.submitted_at);

    // Track tab switches silently during active quiz attempt
    useEffect(() => {
        if (!isRunning) return;
        const onVisibility = () => {
            if (document.hidden) {
                setTabSwitchCount((c) => c + 1);
            }
        };
        document.addEventListener('visibilitychange', onVisibility);
        return () => document.removeEventListener('visibilitychange', onVisibility);
    }, [isRunning]);

    // Server-synced countdown & 5-second autosave loop (with localStorage offline buffer)
    useEffect(() => {
        if (!isRunning || !myAttempt) return;

        const tick = setInterval(() => {
            setRemaining((prev) => (prev > 1 ? Math.floor(prev) - 1 : 0));
        }, 1000);

        const autosave = setInterval(async () => {
            try {
                setSaveState('Menyimpan...');
                const xsrf = getXsrfToken();
                const res = await fetch(`/quiz-attempts/${myAttempt.id}/autosave`, {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: {
                        'Content-Type': 'application/json',
                        'X-XSRF-TOKEN': xsrf,
                        'X-Requested-With': 'XMLHttpRequest',
                        Accept: 'application/json',
                    },
                    body: JSON.stringify({
                        answers: answersRef.current,
                        tab_switch_count: tabSwitchRef.current,
                    }),
                });
                if (!res.ok) {
                    setSaveState(`Luring (buffer lokal · ${res.status})`);
                    return;
                }
                const data = await res.json();
                if (typeof data.remaining_seconds === 'number') {
                    setRemaining(Math.max(0, Math.floor(data.remaining_seconds)));
                }
                if (draftStorageKey) {
                    try {
                        window.localStorage.removeItem(draftStorageKey);
                    } catch {
                        // ignore
                    }
                }
                setSaveState('Tersimpan');
            } catch {
                setSaveState('Luring, tersimpan di browser');
            }
        }, 5000);

        return () => {
            clearInterval(tick);
            clearInterval(autosave);
        };
    }, [isRunning, myAttempt?.id, draftStorageKey]);

    // Keyboard Left/Right navigation for CBT single-question mode
    useEffect(() => {
        if (!isRunning || questions.length <= 1) return;
        const onKey = (e: KeyboardEvent) => {
            const tag = (e.target as HTMLElement | null)?.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
            if (e.key === 'ArrowRight') {
                setActiveIdx((prev) => Math.min(questions.length - 1, prev + 1));
            } else if (e.key === 'ArrowLeft') {
                setActiveIdx((prev) => Math.max(0, prev - 1));
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [isRunning, questions.length]);

    const handleAnswerChange = (qId: number, val: string) => {
        const next = { ...answers, [String(qId)]: val };
        setAnswers(next);
        if (draftStorageKey && typeof window !== 'undefined') {
            try {
                window.localStorage.setItem(draftStorageKey, JSON.stringify(next));
            } catch {
                // ignore storage quota
            }
        }
        setSaveState('Belum tersimpan');
    };

    const toggleFlagQuestion = (qId: number) => {
        setFlaggedIds((prev) => (prev.includes(qId) ? prev.filter((id) => id !== qId) : [...prev, qId]));
    };

    const handleStart = () => {
        if (startingQuiz) return;
        router.post(
            `/classes/${courseClass.id}/quizzes/${quiz.id}/start`,
            { access_code: accessPin },
            {
                onStart: () => setStartingQuiz(true),
                onFinish: () => setStartingQuiz(false),
            },
        );
    };

    const handleSubmit = () => {
        if (!myAttempt || submittingQuiz) return;
        if (draftStorageKey && typeof window !== 'undefined') {
            try {
                window.localStorage.removeItem(draftStorageKey);
            } catch {
                // ignore
            }
        }
        router.post(
            `/quiz-attempts/${myAttempt.id}/submit`,
            { answers },
            {
                onStart: () => setSubmittingQuiz(true),
                onFinish: () => setSubmittingQuiz(false),
            },
        );
    };

    const safeRemaining = Math.max(0, Math.floor(Number(remaining) || 0));
    const mins = String(Math.floor(safeRemaining / 60)).padStart(2, '0');
    const secs = String(safeRemaining % 60).padStart(2, '0');
    const answeredCount = questions.filter((q) => Boolean(answers[String(q.id)]?.trim())).length;

    return (
        <AppShell>
            <Head title={quiz.title} />

            <div className="space-y-5 py-2" data-quiz-running={isRunning ? 'true' : 'false'}>
                <Link
                    href={`/classes/${courseClass.id}?tab=kuis`}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-2)] hover:text-[var(--accent-fg)]"
                >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Kembali ke {courseClass.code}
                </Link>

                <PageHeader
                    title={quiz.title}
                    description={quiz.instructions}
                    showDescription
                    actions={
                        isRunning ? (
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs text-[var(--text-2)]">
                                    <CloudCheck className="h-4 w-4 text-[var(--success)]" />
                                    {saveState}
                                </span>
                                <span
                                    className={cn(
                                        'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-mono text-sm font-semibold tabular-nums',
                                        remaining < 180
                                            ? 'bg-[var(--danger-soft)] text-[var(--danger)]'
                                            : 'bg-[var(--accent-soft)] text-[var(--accent-fg)]',
                                    )}
                                >
                                    <Clock className="h-4 w-4" />
                                    {mins}:{secs}
                                </span>
                            </div>
                        ) : canManageQuiz ? (
                            <div className="flex flex-wrap items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => setEditingQuiz(!editingQuiz)}
                                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)]"
                                >
                                    <Pencil className="h-3.5 w-3.5" />
                                    Pengaturan Kuis
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setConfirmDeleteQuiz(true)}
                                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-xs font-medium text-[var(--danger)] hover:border-[var(--danger)]"
                                    title="Hapus kuis"
                                >
                                    <Trash2 className="h-3.5 w-3.5" />
                                </button>
                            </div>
                        ) : null
                    }
                />

                {canManageQuiz && editingQuiz && (
                    <SectionCard title="Pengaturan Kuis Daring" subtitle="Atur judul, durasi pengerjaan, batas tutup, atau publikasi">
                        <form
                            onSubmit={(e) => {
                                e.preventDefault();
                                editQuizForm.post(`/quizzes/${quiz.id}/update`, {
                                    preserveScroll: true,
                                    onSuccess: () => setEditingQuiz(false),
                                });
                            }}
                            className="space-y-3"
                        >
                            <div className="grid gap-3 sm:grid-cols-3">
                                <div>
                                    <label className="block text-xs font-medium text-[var(--text)]">Judul Kuis</label>
                                    <input
                                        type="text"
                                        required
                                        value={editQuizForm.data.title}
                                        onChange={(e) => editQuizForm.setData('title', e.target.value)}
                                        className="mt-1 h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-medium text-[var(--text)]">Durasi (Menit)</label>
                                    <input
                                        type="number"
                                        min={5}
                                        max={180}
                                        required
                                        value={editQuizForm.data.duration_minutes}
                                        onChange={(e) => editQuizForm.setData('duration_minutes', Number(e.target.value))}
                                        className="mt-1 h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-medium text-[var(--text)]">Maks. Percobaan (1-5)</label>
                                    <input
                                        type="number"
                                        min={1}
                                        max={5}
                                        value={editQuizForm.data.max_attempts}
                                        onChange={(e) => editQuizForm.setData('max_attempts', Number(e.target.value))}
                                        className="mt-1 h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs"
                                    />
                                </div>
                            </div>
                            <div className="grid gap-3 sm:grid-cols-3">
                                <div>
                                    <label className="block text-xs font-medium text-[var(--text)]">Waktu Buka Kuis</label>
                                    <input
                                        type="datetime-local"
                                        value={editQuizForm.data.opens_at}
                                        onChange={(e) => editQuizForm.setData('opens_at', e.target.value)}
                                        className="mt-1 h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-medium text-[var(--text)]">Batas Tutup Kuis</label>
                                    <input
                                        type="datetime-local"
                                        value={editQuizForm.data.closes_at}
                                        onChange={(e) => editQuizForm.setData('closes_at', e.target.value)}
                                        className="mt-1 h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-medium text-[var(--text)]">PIN Akses Lab (Opsional)</label>
                                    <input
                                        type="text"
                                        maxLength={16}
                                        placeholder="Kosongkan jika tanpa PIN"
                                        value={editQuizForm.data.access_code}
                                        onChange={(e) => editQuizForm.setData('access_code', e.target.value.toUpperCase())}
                                        className="mt-1 h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs uppercase"
                                    />
                                </div>
                            </div>
                            <div>
                                <label className="block text-xs font-medium text-[var(--text)]">Instruksi Pengerjaan</label>
                                <textarea
                                    rows={2}
                                    value={editQuizForm.data.instructions}
                                    onChange={(e) => editQuizForm.setData('instructions', e.target.value)}
                                    className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2.5 text-xs"
                                />
                            </div>
                            <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--text-2)]">
                                <label className="flex items-center gap-2">
                                    <input
                                        type="checkbox"
                                        checked={editQuizForm.data.is_published}
                                        onChange={(e) => editQuizForm.setData('is_published', e.target.checked)}
                                        className="h-4 w-4 accent-[var(--accent)]"
                                    />
                                    Dipublikasikan ke mahasiswa
                                </label>
                                <label className="flex items-center gap-2">
                                    <input
                                        type="checkbox"
                                        checked={editQuizForm.data.shuffle_questions}
                                        onChange={(e) => editQuizForm.setData('shuffle_questions', e.target.checked)}
                                        className="h-4 w-4 accent-[var(--accent)]"
                                    />
                                    Acak urutan soal
                                </label>
                                <label className="flex items-center gap-2">
                                    <input
                                        type="checkbox"
                                        checked={editQuizForm.data.shuffle_options}
                                        onChange={(e) => editQuizForm.setData('shuffle_options', e.target.checked)}
                                        className="h-4 w-4 accent-[var(--accent)]"
                                    />
                                    Acak opsi pilihan ganda
                                </label>
                                <label className="flex items-center gap-2">
                                    <input
                                        type="checkbox"
                                        checked={editQuizForm.data.show_answers_after_submit}
                                        onChange={(e) => editQuizForm.setData('show_answers_after_submit', e.target.checked)}
                                        className="h-4 w-4 accent-[var(--accent)]"
                                    />
                                    Tampilkan kunci pembahasan setelah selesai
                                </label>
                            </div>
                            <div className="flex justify-end gap-2">
                                <button
                                    type="button"
                                    onClick={() => setEditingQuiz(false)}
                                    className="h-8.5 rounded-lg border border-[var(--border)] px-3 text-xs"
                                >
                                    Batal
                                </button>
                                <button
                                    type="submit"
                                    disabled={editQuizForm.processing}
                                    className="h-8.5 rounded-lg bg-[var(--accent)] px-4 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                                >
                                    Simpan Pengaturan
                                </button>
                            </div>
                        </form>
                    </SectionCard>
                )}

                <ConfirmDialog
                    open={confirmDeleteQuiz}
                    danger
                    title="Hapus Kuis Ini?"
                    description={`Kuis "${quiz.title}" beserta seluruh bank soal dan percobaan mahasiswa akan dihapus permanen.`}
                    confirmLabel="Ya, Hapus Kuis"
                    onCancel={() => setConfirmDeleteQuiz(false)}
                    onConfirm={() => router.delete(`/quizzes/${quiz.id}`)}
                />

                {/* DOSEN: QUESTION BUILDER + ATTEMPTS & ESSAY GRADING */}
                {canManageQuiz || canGradeQuiz ? (
                    <div className="space-y-6">
                        <SectionCard
                            title={`Bank Soal Kuis (${quiz.questions.length} Butir)`}
                            subtitle={
                                canManageQuiz
                                    ? 'Kelola PG, Benar/Salah, Isian, Menjodohkan, Esai, Impor Aiken/CSV, & Bank Soal MK'
                                    : 'Daftar butir soal pada kuis ini (mode baca saja)'
                            }
                            action={
                                canManageQuiz ? (
                                    <div className="flex flex-wrap items-center gap-2">
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setShowImportPanel((v) => !v);
                                                setShowBankModal(false);
                                                setShowQuestionForm(false);
                                            }}
                                            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)]"
                                        >
                                            Impor Aiken / CSV
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setShowBankModal((v) => !v);
                                                setShowImportPanel(false);
                                                setShowQuestionForm(false);
                                            }}
                                            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)]"
                                        >
                                            Bank Soal MK ({courseBankQuestions.length})
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setShowQuestionForm((v) => !v);
                                                setShowImportPanel(false);
                                                setShowBankModal(false);
                                            }}
                                            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                                        >
                                            <Plus className="h-3.5 w-3.5" />
                                            {showQuestionForm ? 'Tutup Form' : 'Tambah Soal'}
                                        </button>
                                    </div>
                                ) : null
                            }
                        >
                            {canManageQuiz && showImportPanel && (
                                <form
                                    onSubmit={(e) => {
                                        e.preventDefault();
                                        importForm.post(`/quizzes/${quiz.id}/import-questions`, {
                                            forceFormData: true,
                                            preserveScroll: true,
                                            onSuccess: () => {
                                                importForm.reset();
                                                setShowImportPanel(false);
                                            },
                                        });
                                    }}
                                    className="mb-4 space-y-3 rounded-md border border-[var(--border)] bg-[var(--bg)] p-4 text-xs"
                                >
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div>
                                            <div className="font-semibold text-[var(--text)]">Impor Massal Soal (Format Aiken atau CSV)</div>
                                            <p className="text-[11px] text-[var(--text-3)]">
                                                Aiken: Pertanyaan di baris pertama, opsi A./B./C./D., lalu ANSWER: B. CSV: type,prompt,opt1|opt2,correct_answer,points.
                                            </p>
                                        </div>
                                        <input
                                            type="file"
                                            accept=".txt,.csv"
                                            onChange={(e) => importForm.setData('import_file', e.target.files?.[0] ?? null)}
                                            className="text-[11px] text-[var(--text-2)]"
                                        />
                                    </div>
                                    <textarea
                                        rows={5}
                                        placeholder={"Contoh Aiken:\nApa kepanjangan SQL?\nA. Structured Query Language\nB. Simple Query Logic\nANSWER: A"}
                                        value={importForm.data.raw_text}
                                        onChange={(e) => importForm.setData('raw_text', e.target.value)}
                                        className="w-full rounded border border-[var(--border)] bg-[var(--surface)] p-2.5 font-mono text-xs"
                                    />
                                    <div className="flex flex-wrap items-center justify-between gap-3">
                                        <div className="flex flex-wrap items-center gap-4">
                                            <label className="flex items-center gap-1.5">
                                                <span className="text-[11px] text-[var(--text-3)]">Poin Default:</span>
                                                <input
                                                    type="number"
                                                    min={1}
                                                    max={100}
                                                    value={importForm.data.default_points}
                                                    onChange={(e) => importForm.setData('default_points', Number(e.target.value))}
                                                    className="h-7 w-16 rounded border border-[var(--border)] bg-[var(--surface)] px-2 font-mono text-xs"
                                                />
                                            </label>
                                            <label className="flex cursor-pointer items-center gap-2 text-[11px] text-[var(--text-2)]">
                                                <input
                                                    type="checkbox"
                                                    checked={importForm.data.save_to_bank}
                                                    onChange={(e) => importForm.setData('save_to_bank', e.target.checked)}
                                                    className="h-3.5 w-3.5 accent-[var(--accent)]"
                                                />
                                                <span>Simpan juga ke Bank Soal Mata Kuliah</span>
                                            </label>
                                        </div>
                                        <button
                                            type="submit"
                                            disabled={importForm.processing}
                                            className="h-8 rounded-md bg-[var(--accent)] px-4 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                                        >
                                            Impor Soal Sekarang
                                        </button>
                                    </div>
                                </form>
                            )}

                            {canManageQuiz && showBankModal && (
                                <div className="mb-4 space-y-3 rounded-md border border-[var(--border)] bg-[var(--bg)] p-4 text-xs">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div>
                                            <div className="font-semibold text-[var(--text)]">
                                                Bank Soal Mata Kuliah ({courseBankQuestions.length} Butir)
                                            </div>
                                            <p className="text-[11px] text-[var(--text-3)]">
                                                Centang butir soal lintas kelas/semester yang ingin disalin ke kuis ini.
                                            </p>
                                        </div>
                                        {selectedBankIds.length > 0 && (
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    router.post(
                                                        `/quizzes/${quiz.id}/import-bank`,
                                                        { bank_ids: selectedBankIds },
                                                        {
                                                            preserveScroll: true,
                                                            onSuccess: () => {
                                                                setSelectedBankIds([]);
                                                                setShowBankModal(false);
                                                            },
                                                        },
                                                    );
                                                }}
                                                className="h-8 rounded-md bg-[var(--accent)] px-3 text-xs font-medium text-white"
                                            >
                                                Salin {selectedBankIds.length} Soal ke Kuis
                                            </button>
                                        )}
                                    </div>
                                    {courseBankQuestions.length === 0 ? (
                                        <p className="text-xs text-[var(--text-3)]">
                                            Belum ada soal di Bank Soal mata kuliah ini. Gunakan tombol &quot;Simpan ke Bank&quot; pada butir soal kuis.
                                        </p>
                                    ) : (
                                        <div className="max-h-60 space-y-1.5 overflow-y-auto pr-1">
                                            {courseBankQuestions.map((bq: any) => {
                                                const checked = selectedBankIds.includes(bq.id);
                                                return (
                                                    <div key={bq.id} className="flex items-start justify-between gap-2 rounded border border-[var(--border)] bg-[var(--surface)] p-2">
                                                        <label className="flex flex-1 cursor-pointer items-start gap-2">
                                                            <input
                                                                type="checkbox"
                                                                checked={checked}
                                                                onChange={(e) =>
                                                                    setSelectedBankIds((prev) =>
                                                                        e.target.checked ? [...prev, bq.id] : prev.filter((x) => x !== bq.id),
                                                                    )
                                                                }
                                                                className="mt-0.5 h-3.5 w-3.5 accent-[var(--accent)]"
                                                            />
                                                            <div>
                                                                <span className="font-mono font-semibold text-[var(--accent-fg)]">
                                                                    {QUESTION_TYPE_LABELS[bq.type] ?? bq.type.toUpperCase()} · {bq.points}p
                                                                </span>{' '}
                                                                <span className="text-[var(--text)]">{bq.prompt}</span>
                                                            </div>
                                                        </label>
                                                        <button
                                                            type="button"
                                                            onClick={() => setDeleteBankTarget(bq)}
                                                            className="text-[10px] text-[var(--danger)] hover:underline"
                                                        >
                                                            Hapus
                                                        </button>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>
                            )}

                            {canManageQuiz && showQuestionForm && (
                            <form
                                onSubmit={(e) => {
                                    e.preventDefault();
                                    qForm.post(`/quizzes/${quiz.id}/questions`, {
                                        preserveScroll: true,
                                        onSuccess: () => {
                                            qForm.reset();
                                            setShowQuestionForm(false);
                                        },
                                    });
                                }}
                                className="mb-4 space-y-3 rounded-md border border-[var(--border)] bg-[var(--bg)] p-4"
                            >
                                <div className="grid gap-3 sm:grid-cols-3">
                                    <Select
                                        value={qForm.data.type}
                                        onChange={(e) => qForm.setData('type', e.target.value as 'pg' | 'bs' | 'isian' | 'esai' | 'matching')}
                                        className="h-9 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-xs"
                                    >
                                        <option value="pg">Pilihan Ganda (Nilai Otomatis)</option>
                                        <option value="bs">Benar / Salah (Nilai Otomatis)</option>
                                        <option value="isian">Isian Singkat (Nilai Otomatis)</option>
                                        <option value="matching">Menjodohkan (Nilai Otomatis)</option>
                                        <option value="esai">Esai (Koreksi Dosen)</option>
                                    </Select>

                                    <input
                                        type="number"
                                        min={1}
                                        max={100}
                                        value={qForm.data.points}
                                        onChange={(e) => qForm.setData('points', Number(e.target.value))}
                                        placeholder="Bobot poin"
                                        className="h-9 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 font-mono text-xs"
                                    />

                                    {qForm.data.type === 'bs' && (
                                        <Select
                                            value={qForm.data.correct_answer || 'Benar'}
                                            onChange={(e) => qForm.setData('correct_answer', e.target.value)}
                                            className="h-9 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-xs"
                                        >
                                            <option value="Benar">Kunci: Benar</option>
                                            <option value="Salah">Kunci: Salah</option>
                                        </Select>
                                    )}

                                    {qForm.data.type === 'isian' && (
                                        <input
                                            type="text"
                                            required
                                            placeholder="Kunci jawaban (pisah variasi dengan |)"
                                            value={qForm.data.correct_answer}
                                            onChange={(e) => qForm.setData('correct_answer', e.target.value)}
                                            className="h-9 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-xs"
                                        />
                                    )}
                                </div>

                                <textarea
                                    required
                                    rows={2}
                                    placeholder="Tuliskan pertanyaan butir soal..."
                                    value={qForm.data.prompt}
                                    onChange={(e) => qForm.setData('prompt', e.target.value)}
                                    className="w-full rounded-md border border-[var(--border)] bg-[var(--surface)] p-2.5 text-xs"
                                />

                                {qForm.data.type === 'pg' && (
                                    <div className="grid gap-2 sm:grid-cols-2">
                                        {qForm.data.options.map((opt, idx) => (
                                            <div key={idx} className="flex items-center gap-2">
                                                <input
                                                    type="radio"
                                                    name="pg-correct"
                                                    checked={qForm.data.correct_answer === opt && opt !== ''}
                                                    onChange={() => qForm.setData('correct_answer', opt)}
                                                    title="Tandai sebagai kunci jawaban"
                                                    className="accent-[var(--accent)]"
                                                />
                                                <input
                                                    type="text"
                                                    placeholder={`Opsi ${idx + 1}${idx === 0 ? ' (centang radio untuk kunci)' : ''}`}
                                                    value={opt}
                                                    onChange={(e) => {
                                                        const next = [...qForm.data.options];
                                                        next[idx] = e.target.value;
                                                        qForm.setData('options', next);
                                                    }}
                                                    className="h-8 flex-1 rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs"
                                                />
                                            </div>
                                        ))}
                                    </div>
                                )}

                                {qForm.data.type === 'matching' && (
                                    <div className="space-y-2">
                                        <div className="flex items-center justify-between text-[11px] font-medium text-[var(--text-2)]">
                                            <span>Pasangan Pernyataan (Kiri) &rarr; Jawaban Benar (Kanan)</span>
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    qForm.setData('matching_pairs', [
                                                        ...qForm.data.matching_pairs,
                                                        { left: '', right: '' },
                                                    ])
                                                }
                                                className="text-[var(--accent-fg)] hover:underline"
                                            >
                                                + Tambah Pasangan
                                            </button>
                                        </div>
                                        {qForm.data.matching_pairs.map((pair, pIdx) => (
                                            <div key={pIdx} className="grid gap-2 sm:grid-cols-2">
                                                <input
                                                    type="text"
                                                    placeholder={`Pernyataan ${pIdx + 1}`}
                                                    value={pair.left}
                                                    onChange={(e) => {
                                                        const next = [...qForm.data.matching_pairs];
                                                        next[pIdx] = { ...pair, left: e.target.value };
                                                        qForm.setData('matching_pairs', next);
                                                    }}
                                                    className="h-8 rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs"
                                                />
                                                <input
                                                    type="text"
                                                    placeholder={`Pasangan Benar ${pIdx + 1}`}
                                                    value={pair.right}
                                                    onChange={(e) => {
                                                        const next = [...qForm.data.matching_pairs];
                                                        next[pIdx] = { ...pair, right: e.target.value };
                                                        qForm.setData('matching_pairs', next);
                                                    }}
                                                    className="h-8 rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs"
                                                />
                                            </div>
                                        ))}
                                    </div>
                                )}

                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--text-2)]">
                                        <input
                                            type="checkbox"
                                            checked={qForm.data.save_to_bank}
                                            onChange={(e) => qForm.setData('save_to_bank', e.target.checked)}
                                            className="h-4 w-4 accent-[var(--accent)]"
                                        />
                                        <span>Simpan juga ke Bank Soal Mata Kuliah</span>
                                    </label>
                                    <button
                                        type="submit"
                                        disabled={qForm.processing}
                                        className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[var(--accent)] px-4 text-xs font-medium text-white"
                                    >
                                        <Plus className="h-3.5 w-3.5" />
                                        Tambah Butir Soal
                                    </button>
                                </div>
                            </form>
                            )}

                            <div className="space-y-2">
                                {quiz.questions.map((q: any, idx: number) => (
                                    <div key={q.id} className="rounded border border-[var(--border)] bg-[var(--bg)] p-3 text-xs">
                                        {canManageQuiz && editingQId === q.id ? (
                                            <form
                                                onSubmit={(e) => {
                                                    e.preventDefault();
                                                    router.post(
                                                        `/quizzes/questions/${q.id}`,
                                                        {
                                                            prompt: editPrompt,
                                                            points: editPoints,
                                                            correct_answer: editAnswer,
                                                        },
                                                        {
                                                            preserveScroll: true,
                                                            onSuccess: () => setEditingQId(null),
                                                        },
                                                    );
                                                }}
                                                className="space-y-2"
                                            >
                                                <textarea
                                                    rows={2}
                                                    required
                                                    value={editPrompt}
                                                    onChange={(e) => setEditPrompt(e.target.value)}
                                                    className="w-full rounded border border-[var(--border)] bg-[var(--surface)] p-2 text-xs"
                                                />
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <input
                                                        type="number"
                                                        min={1}
                                                        max={100}
                                                        required
                                                        value={editPoints}
                                                        onChange={(e) => setEditPoints(Number(e.target.value))}
                                                        className="h-8 w-24 rounded border border-[var(--border)] bg-[var(--surface)] px-2 font-mono text-xs"
                                                    />
                                                    {q.type !== 'esai' && (
                                                        <input
                                                            type="text"
                                                            placeholder="Kunci jawaban..."
                                                            value={editAnswer}
                                                            onChange={(e) => setEditAnswer(e.target.value)}
                                                            className="h-8 flex-1 rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs"
                                                        />
                                                    )}
                                                    <button
                                                        type="button"
                                                        onClick={() => setEditingQId(null)}
                                                        className="h-8 rounded border border-[var(--border)] px-2.5 text-[11px]"
                                                    >
                                                        Batal
                                                    </button>
                                                    <button
                                                        type="submit"
                                                        className="h-8 rounded bg-[var(--accent)] px-3 text-[11px] font-medium text-white"
                                                    >
                                                        Simpan
                                                    </button>
                                                </div>
                                            </form>
                                        ) : (
                                            <div className="flex items-start justify-between gap-3">
                                                <div>
                                                    <span className="font-semibold text-[var(--accent-fg)]">
                                                        #{idx + 1} · {QUESTION_TYPE_LABELS[q.type] ?? q.type.toUpperCase()}
                                                    </span>{' '}
                                                    <span className="text-[var(--text)]">{q.prompt}</span>
                                                </div>
                                                <div className="flex shrink-0 items-center gap-1.5">
                                                    <span className="text-[11px] text-[var(--text-3)] tabular-nums">{q.points} Poin</span>
                                                    {canManageQuiz && (
                                                        <>
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    router.post(`/quizzes/questions/${q.id}/save-to-bank`, {}, { preserveScroll: true })
                                                                }
                                                                className="rounded border border-[var(--border)] px-2 py-0.5 text-[10px] font-medium text-[var(--accent-fg)] hover:border-[var(--accent)]"
                                                            >
                                                                + Bank
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    setEditingQId(q.id);
                                                                    setEditPrompt(q.prompt ?? '');
                                                                    setEditPoints(Number(q.points ?? 20));
                                                                    setEditAnswer(q.correct_answer ?? '');
                                                                }}
                                                                className="rounded border border-[var(--border)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-2)] hover:border-[var(--accent)] hover:text-[var(--accent-fg)]"
                                                            >
                                                                Edit
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => setDeleteQuestionTarget(q)}
                                                                className="rounded border border-[var(--border)] px-2 py-0.5 text-[10px] font-medium text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                                                            >
                                                                Hapus
                                                            </button>
                                                        </>
                                                    )}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                ))}
                            </div>
                        </SectionCard>

                        {canGradeQuiz && (
                        <SectionCard
                            title={`Hasil & Koreksi Esai Mahasiswa (${attempts.length})`}
                            subtitle="PG & Benar/Salah dinilai otomatis; beri nilai manual untuk butir Esai"
                            action={
                                attempts.length > 0 ? (
                                    <div className="flex flex-wrap items-center gap-2">
                                        <a
                                            href={`/quizzes/${quiz.id}/export?format=csv`}
                                            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)]"
                                        >
                                            <Download className="h-3.5 w-3.5 text-[var(--success)]" />
                                            Ekspor CSV
                                        </a>
                                        <a
                                            href={`/quizzes/${quiz.id}/export?format=xlsx`}
                                            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                                        >
                                            <Download className="h-3.5 w-3.5" />
                                            Ekspor XLSX
                                        </a>
                                    </div>
                                ) : null
                            }
                        >
                        <div className="space-y-4">
                            {attempts.length === 0 ? (
                                <p className="text-xs text-[var(--text-3)]">Belum ada mahasiswa yang mengerjakan kuis ini.</p>
                            ) : (
                                attempts.map((att) => (
                                    <div key={att.id} className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-4">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <div>
                                                <div className="text-sm font-semibold text-[var(--text)]">
                                                    {att.student.name}{' '}
                                                    <span className="font-mono text-xs font-normal text-[var(--text-3)]">
                                                        ({att.student.identifier})
                                                    </span>
                                                </div>
                                                <div className="mt-0.5 text-[11px] text-[var(--text-2)] tabular-nums">
                                                    Skor PG/BS: {att.auto_score} · Esai: {att.manual_score} · Total:{' '}
                                                    <strong>{att.total_score}</strong>
                                                </div>
                                            </div>
                                            <StatusBadge status={att.status} />
                                        </div>

                                        {(() => {
                                            const essayQs = quiz.questions.filter((q: any) => q.type === 'esai');
                                            if (essayQs.length === 0) return null;
                                            const totalQuizPts = quiz.questions.reduce((acc: number, q: any) => acc + Number(q.points ?? 0), 0);
                                            const maxEssayPts = essayQs.reduce((acc: number, q: any) => acc + Number(q.points ?? 0), 0);
                                            const defaultRawManual =
                                                totalQuizPts > 0
                                                    ? Math.min(maxEssayPts, Math.round(((Number(att.manual_score ?? 0) * totalQuizPts) / 100) * 100) / 100)
                                                    : Number(att.manual_score ?? 0);
                                            return (
                                                <div className="mt-3 space-y-2.5 rounded border border-[var(--border)] bg-[var(--surface)] p-3 text-xs">
                                                    {essayQs.map((q: any, eIdx: number) => (
                                                        <div key={q.id} className={cn(eIdx > 0 && 'border-t border-[var(--border)] pt-2.5')}>
                                                            <div className="font-medium text-[var(--text)]">
                                                                Esai #{eIdx + 1} ({q.points} Poin): {q.prompt}
                                                            </div>
                                                            <p className="mt-1 whitespace-pre-wrap text-[var(--text-2)]">
                                                                Jawaban: {att.answers?.[String(q.id)] ?? '(Kosong)'}
                                                            </p>
                                                        </div>
                                                    ))}
                                                    <div className="grid grid-cols-1 gap-2 border-t border-[var(--border)] pt-3 sm:flex sm:flex-wrap sm:items-center">
                                                        <input
                                                            type="number"
                                                            min={0}
                                                            max={maxEssayPts}
                                                            step="0.5"
                                                            placeholder={`Total Poin Esai (0–${maxEssayPts})`}
                                                            value={essayScores[att.id] ?? defaultRawManual}
                                                            onChange={(e) =>
                                                                setEssayScores({ ...essayScores, [att.id]: Number(e.target.value) })
                                                            }
                                                            className="h-9 w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 font-mono text-xs sm:h-8 sm:w-44"
                                                        />
                                                        <input
                                                            type="text"
                                                            placeholder="Catatan koreksi esai..."
                                                            value={essayFeedback[att.id] ?? att.grader_feedback ?? ''}
                                                            onChange={(e) =>
                                                                setEssayFeedback({ ...essayFeedback, [att.id]: e.target.value })
                                                            }
                                                            className="h-9 w-full rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs sm:h-8 sm:flex-1"
                                                        />
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                router.post(`/quiz-attempts/${att.id}/grade-essay`, {
                                                                    manual_score: essayScores[att.id] ?? defaultRawManual,
                                                                    grader_feedback: essayFeedback[att.id] ?? '',
                                                                })
                                                            }
                                                            className="h-9 w-full rounded bg-[var(--accent)] px-3 text-xs font-medium text-white sm:h-8 sm:w-auto"
                                                        >
                                                            Simpan Skor Esai (maks {maxEssayPts})
                                                        </button>
                                                    </div>
                                                </div>
                                            );
                                        })()}
                                    </div>
                                ))
                            )}
                        </div>
                    </SectionCard>
                        )}

                        {itemAnalysis.length > 0 && (
                            <SectionCard
                                title="Analisis Butir Soal (Item Analysis)"
                                subtitle="Indeks Kesukaran (p) & Daya Pembeda (D = Upper 27% − Lower 27%) berdasarkan submisi mahasiswa"
                            >
                                <div className="overflow-x-auto">
                                    <table className="w-full text-left text-xs">
                                        <thead>
                                            <tr className="border-b border-[var(--border)] text-[11px] text-[var(--text-3)]">
                                                <th className="py-2 pr-3">#</th>
                                                <th className="py-2 pr-3">Tipe</th>
                                                <th className="py-2 pr-3">Ringkasan Soal</th>
                                                <th className="py-2 pr-3 text-right">Responden</th>
                                                <th className="py-2 pr-3 text-right">Kesukaran (p)</th>
                                                <th className="py-2 text-right">Daya Pembeda (D)</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-[var(--border)]">
                                            {itemAnalysis.map((row) => (
                                                <tr key={row.question_id}>
                                                    <td className="py-2 pr-3 font-mono font-semibold text-[var(--accent-fg)]">
                                                        #{row.order_number}
                                                    </td>
                                                    <td className="py-2 pr-3 font-mono text-[11px] uppercase text-[var(--text-2)]">
                                                        {row.type}
                                                    </td>
                                                    <td className="max-w-xs truncate py-2 pr-3 text-[var(--text)]">
                                                        {row.prompt}
                                                    </td>
                                                    <td className="py-2 pr-3 text-right font-mono tabular-nums">
                                                        {row.responses_count}
                                                    </td>
                                                    <td className="py-2 pr-3 text-right font-mono tabular-nums">
                                                        {row.difficulty_index !== null ? `${row.difficulty_index} (${row.difficulty_label})` : row.difficulty_label}
                                                    </td>
                                                    <td className="py-2 text-right font-mono tabular-nums">
                                                        {row.discrimination_index !== null ? `${row.discrimination_index} (${row.discrimination_label})` : row.discrimination_label}
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </SectionCard>
                        )}
                    </div>
                ) : !myAttempt ? (() => {
                    const objCount = questions.filter((q) => q.type !== 'esai').length;
                    const essayCount = questions.filter((q) => q.type === 'esai').length;
                    const totalPoints = questions.reduce((sum, q) => sum + Number(q.points || 0), 0);

                    return (
                        <SectionCard
                            title="Persiapan Kuis Daring"
                            subtitle="Pastikan koneksi stabil sebelum memulai kuis."
                        >
                            <div className="grid gap-3 sm:grid-cols-3">
                                <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5">
                                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-3)]">
                                        <Clock className="h-3.5 w-3.5 text-[var(--accent-fg)]" />
                                        Durasi Pengerjaan
                                    </div>
                                    <div className="mt-1 font-mono text-lg font-bold text-[var(--text)]">
                                        {quiz.duration_minutes} Menit
                                    </div>
                                    {quiz.closes_at && (
                                        <div className="mt-0.5 text-[11px] text-[var(--text-3)]">
                                            Tutup: {formatDateTimeId(quiz.closes_at)}
                                        </div>
                                    )}
                                </div>

                                <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5">
                                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-3)]">
                                        <Award className="h-3.5 w-3.5 text-[var(--info)]" />
                                        Jumlah &amp; Bobot Soal
                                    </div>
                                    <div className="mt-1 font-mono text-lg font-bold text-[var(--text)]">
                                        {questions.length} Butir ({totalPoints} Poin)
                                    </div>
                                    <div className="mt-0.5 text-[11px] text-[var(--text-3)]">
                                        {objCount > 0 ? `${objCount} Objektif` : ''}
                                        {objCount > 0 && essayCount > 0 ? ' · ' : ''}
                                        {essayCount > 0 ? `${essayCount} Esai` : ''}
                                    </div>
                                </div>

                                <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5">
                                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-3)]">
                                        <CloudCheck className="h-3.5 w-3.5 text-[var(--success)]" />
                                        Format &amp; Penyimpanan
                                    </div>
                                    <div className="mt-1 text-sm font-semibold text-[var(--text)]">
                                        1 Soal Per Halaman
                                    </div>
                                    <div className="mt-0.5 text-[11px] text-[var(--text-3)]">
                                        Jawaban tersimpan otomatis berkala
                                    </div>
                                </div>
                            </div>

                            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-4">
                                <div className="space-y-1">
                                    <p className="text-xs text-[var(--text-2)]">
                                        Hitung mundur waktu dimulai segera setelah Anda menekan tombol mulai. (Maks. {quiz.max_attempts ?? 1} percobaan)
                                    </p>
                                    {quiz.requires_access_code && (
                                        <div className="flex items-center gap-2">
                                            <input
                                                type="text"
                                                placeholder="Masukkan PIN Kuis..."
                                                value={accessPin}
                                                onChange={(e) => setAccessPin(e.target.value.toUpperCase())}
                                                className="h-8 w-44 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 font-mono text-xs uppercase"
                                            />
                                        </div>
                                    )}
                                </div>
                                {canTakeQuiz ? (
                                    <button
                                        type="button"
                                        onClick={handleStart}
                                        className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-5 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] sm:w-auto"
                                    >
                                        <Play className="h-4 w-4" />
                                        Mulai Kuis Sekarang
                                    </button>
                                ) : (
                                    <span className="inline-flex h-9 items-center rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs font-medium text-[var(--text-3)]">
                                        Hanya Lihat (Izin mengerjakan kuis tidak aktif)
                                    </span>
                                )}
                            </div>
                        </SectionCard>
                    );
                })() : myAttempt.submitted_at ? (() => {
                    const showAnswers = quiz.show_answers_after_submit !== false || canManageQuiz;
                    const objQuestions = questions.filter((q) => q.type !== 'esai');
                    const objCorrectCount = showAnswers
                        ? objQuestions.filter((q) =>
                              isObjectiveCorrect(q, myAttempt.answers?.[String(q.id)] ?? ''),
                          ).length
                        : 0;
                    const hasEssay = questions.some((q) => q.type === 'esai');
                    const scorePct = Math.max(0, Math.min(100, Math.round(Number(myAttempt.total_score ?? 0))));
                    const safeReviewIdx = Math.min(reviewIdx, Math.max(0, questions.length - 1));
                    const rq = questions[safeReviewIdx];
                    const rStudentAns = rq ? myAttempt.answers?.[String(rq.id)] ?? '' : '';
                    const rIsCorrect = showAnswers && rq ? isObjectiveCorrect(rq, rStudentAns) : false;

                    return (
                        <div className="space-y-5">
                            <SectionCard
                                title={`Ringkasan Hasil Kuis (Percobaan #${myAttempt.attempt_number ?? 1})`}
                                subtitle={`Dikumpulkan pada ${formatDateTimeId(myAttempt.submitted_at)}${myAttemptsHistory.length > 1 ? ` · Total ${myAttemptsHistory.length} percobaan` : ''}`}
                                action={
                                    <div className="flex flex-wrap items-center gap-2">
                                        {canRetry && (
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                {quiz.requires_access_code && (
                                                    <input
                                                        type="text"
                                                        value={accessPin}
                                                        onChange={(e) => setAccessPin(e.target.value.toUpperCase())}
                                                        placeholder="PIN Kuis"
                                                        className="h-8 w-28 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 font-mono text-xs uppercase"
                                                    />
                                                )}
                                                <button
                                                    type="button"
                                                    disabled={startingQuiz || (quiz.requires_access_code && !accessPin.trim())}
                                                    onClick={handleStart}
                                                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
                                                >
                                                    <Play className="h-3.5 w-3.5" />
                                                    {startingQuiz ? 'Memulai...' : 'Ulangi Kuis'}
                                                </button>
                                            </div>
                                        )}
                                        <StatusBadge status={myAttempt.status} />
                                    </div>
                                }
                            >
                                <div className="grid gap-3 sm:grid-cols-4">
                                    <div className="rounded-xl border border-[color-mix(in_srgb,var(--success)_35%,transparent)] bg-[var(--success-soft)] p-3.5 sm:col-span-2">
                                        <div className="flex items-center justify-between text-[11px] font-medium text-[var(--success)]">
                                            <span>Nilai Total Kuis</span>
                                            <span className="font-mono font-bold">{scorePct}%</span>
                                        </div>
                                        <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-[var(--success)]">
                                            {myAttempt.total_score} <span className="text-sm font-medium">/ 100</span>
                                        </div>
                                        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface)]/80">
                                            <div
                                                className="h-full rounded-full bg-[var(--success)] transition-all"
                                                style={{ width: `${scorePct}%` }}
                                            />
                                        </div>
                                    </div>

                                    <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5">
                                        <div className="text-[11px] text-[var(--text-3)]">Soal Otomatis (PG/BS/Isian)</div>
                                        <div className="mt-1 font-mono text-xl font-bold tabular-nums text-[var(--text)]">
                                            {myAttempt.auto_score} poin
                                        </div>
                                        <div className="mt-0.5 text-[11px] text-[var(--text-2)]">
                                            {showAnswers
                                                ? `${objCorrectCount} dari ${objQuestions.length} butir benar`
                                                : `${objQuestions.length} butir objektif tersimpan`}
                                        </div>
                                    </div>

                                    <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5">
                                        <div className="text-[11px] text-[var(--text-3)]">Skor Esai / Manual</div>
                                        <div className="mt-1 font-mono text-xl font-bold tabular-nums text-[var(--text)]">
                                            {hasEssay ? `${myAttempt.manual_score} poin` : '-'}
                                        </div>
                                        <div className="mt-0.5 text-[11px] text-[var(--text-2)]">
                                            {hasEssay
                                                ? myAttempt.status === 'perlu_koreksi_esai'
                                                    ? 'Menunggu koreksi dosen'
                                                    : 'Sudah dikoreksi dosen'
                                                : 'Tidak ada soal esai'}
                                        </div>
                                    </div>
                                </div>

                                {myAttempt.grader_feedback && (
                                    <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-[color-mix(in_srgb,var(--accent)_30%,var(--border))] bg-[var(--accent-soft)]/35 p-3 text-xs">
                                        <MessageSquare className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-fg)]" />
                                        <div>
                                            <div className="font-semibold text-[var(--accent-fg)]">Catatan Koreksi Dosen</div>
                                            <p className="mt-0.5 text-[var(--text)]">{myAttempt.grader_feedback}</p>
                                        </div>
                                    </div>
                                )}
                            </SectionCard>

                            {rq && (
                                <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
                                    {/* Mobile Review Quick Strip */}
                                    <div className="flex items-center gap-1.5 overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2 lg:hidden">
                                        {questions.map((qItem: any, idx: number) => {
                                            const ans = myAttempt.answers?.[String(qItem.id)] ?? '';
                                            const ok = showAnswers && isObjectiveCorrect(qItem, ans);
                                            const active = safeReviewIdx === idx;
                                            return (
                                                <button
                                                    key={`mr-${qItem.id}`}
                                                    type="button"
                                                    onClick={() => setReviewIdx(idx)}
                                                    className={cn(
                                                        'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border font-mono text-xs font-semibold',
                                                        active && 'ring-2 ring-[var(--accent)] ring-offset-1',
                                                        qItem.type === 'esai'
                                                            ? 'border-[var(--warning)]/40 bg-[var(--warning-soft)] text-[var(--warning)]'
                                                            : !showAnswers
                                                              ? ans
                                                                ? 'border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent-fg)]'
                                                                : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text-3)]'
                                                              : ok
                                                                ? 'border-[var(--success)]/40 bg-[var(--success-soft)] text-[var(--success)]'
                                                                : 'border-[var(--danger)]/40 bg-[var(--danger-soft)] text-[var(--danger)]',
                                                    )}
                                                >
                                                    {idx + 1}
                                                </button>
                                            );
                                        })}
                                    </div>

                                    {/* Main Single-Question Review Card */}
                                    <div className="min-w-0 lg:col-span-8">
                                        <section className="card-surface overflow-hidden rounded-xl">
                                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-5 py-3.5">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <span className="rounded-md bg-[var(--accent-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--accent-fg)] tabular-nums">
                                                        Soal {safeReviewIdx + 1} / {questions.length}
                                                    </span>
                                                    <span className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-2)]">
                                                        {QUESTION_TYPE_LABELS[rq.type] ?? rq.type.toUpperCase()} · {rq.points} Poin
                                                    </span>
                                                </div>

                                                {rq.type === 'esai' ? (
                                                    <StatusBadge status={myAttempt.status} />
                                                ) : !showAnswers ? (
                                                    <span className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1 text-xs font-medium text-[var(--text-2)]">
                                                        Kunci Jawaban Disembunyikan Dosen
                                                    </span>
                                                ) : rIsCorrect ? (
                                                    <span className="inline-flex items-center gap-1 rounded-md bg-[var(--success-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--success)]">
                                                        <CheckCircle2 className="h-3.5 w-3.5" /> Benar (+{rq.points})
                                                    </span>
                                                ) : (
                                                    <span className="inline-flex items-center gap-1 rounded-md bg-[var(--danger-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--danger)]">
                                                        <XCircle className="h-3.5 w-3.5" /> Kurang Tepat (0/{rq.points})
                                                    </span>
                                                )}
                                            </div>

                                            <div className="space-y-4 p-5">
                                                <p className="text-[15px] font-semibold leading-relaxed text-[var(--text)]">
                                                    {rq.prompt}
                                                </p>

                                                {(rq.type === 'pg' || rq.type === 'bs') && Array.isArray(rq.options) && rq.options.length > 0 ? (
                                                    <div className="space-y-2">
                                                        {rq.options.map((opt: string, oIdx: number) => {
                                                            const isUserPick = rStudentAns === opt;
                                                            const isKey =
                                                                showAnswers &&
                                                                String(rq.correct_answer ?? '').trim().toLowerCase() ===
                                                                    String(opt).trim().toLowerCase();
                                                            return (
                                                                <div
                                                                    key={opt}
                                                                    className={cn(
                                                                        'flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs',
                                                                        isKey
                                                                            ? 'border-[var(--success)] bg-[var(--success-soft)]/70 font-medium text-[var(--text)]'
                                                                            : isUserPick
                                                                              ? showAnswers
                                                                                ? 'border-[var(--danger)] bg-[var(--danger-soft)]/70 font-medium text-[var(--text)]'
                                                                                : 'border-[var(--accent)] bg-[var(--accent-soft)]/50 font-medium text-[var(--text)]'
                                                                              : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text-2)]',
                                                                    )}
                                                                >
                                                                    <div className="flex min-w-0 items-center gap-2.5">
                                                                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface)] font-mono text-[11px] font-bold">
                                                                            {String.fromCharCode(65 + oIdx)}
                                                                        </span>
                                                                        <span className="min-w-0 flex-1">{opt}</span>
                                                                    </div>
                                                                    <div className="flex shrink-0 items-center gap-1.5 text-[11px]">
                                                                        {isUserPick && (
                                                                            <span className="rounded bg-[var(--surface)] px-2 py-0.5 font-semibold text-[var(--text)]">
                                                                                Jawaban Anda
                                                                            </span>
                                                                        )}
                                                                        {isKey && (
                                                                            <span className="inline-flex items-center gap-1 rounded bg-[var(--success)] px-2 py-0.5 font-semibold text-white">
                                                                                <CheckCircle2 className="h-3 w-3" /> Kunci
                                                                            </span>
                                                                        )}
                                                                    </div>
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                ) : rq.type === 'matching' ? (
                                                    <div className="space-y-2 text-xs">
                                                        {((rq.options?.left ?? []) as string[]).map((leftItem: string) => {
                                                            const parsedGiven = (() => {
                                                                try {
                                                                    return typeof rStudentAns === 'string' ? JSON.parse(rStudentAns) : (rStudentAns ?? {});
                                                                } catch {
                                                                    return {};
                                                                }
                                                            })();
                                                            const parsedExpected = (() => {
                                                                try {
                                                                    return typeof rq.correct_answer === 'string' ? JSON.parse(rq.correct_answer) : (rq.correct_answer ?? {});
                                                                } catch {
                                                                    return {};
                                                                }
                                                            })();
                                                            const chosen = String(parsedGiven?.[leftItem] ?? '');
                                                            const expectedVal = String(parsedExpected?.[leftItem] ?? '');
                                                            return (
                                                                <div key={leftItem} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2">
                                                                    <span className="font-medium text-[var(--text)]">{leftItem}</span>
                                                                    <div className="flex items-center gap-2">
                                                                        <span className="font-mono text-[var(--text-2)]">
                                                                            &rarr; {chosen || '(Kosong)'}
                                                                        </span>
                                                                        {showAnswers && expectedVal && (
                                                                            <span className="rounded bg-[var(--success-soft)] px-2 py-0.5 font-mono text-[10.5px] font-semibold text-[var(--success)]">
                                                                                Kunci: {expectedVal}
                                                                            </span>
                                                                        )}
                                                                    </div>
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                ) : (
                                                    <div className="space-y-2.5 text-xs">
                                                        <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3.5">
                                                            <div className="text-[11px] font-semibold text-[var(--text-3)]">Jawaban Anda</div>
                                                            <p className="mt-1 whitespace-pre-wrap leading-relaxed text-[var(--text)]">
                                                                {rStudentAns || '(Tidak dijawab)'}
                                                            </p>
                                                        </div>
                                                        {showAnswers && rq.type !== 'esai' && rq.correct_answer && (
                                                            <div className="rounded-xl border border-[var(--success)]/35 bg-[var(--success-soft)] p-3.5">
                                                                <div className="text-[11px] font-semibold text-[var(--success)]">Kunci Jawaban</div>
                                                                <p className="mt-1 font-medium text-[var(--text)]">{rq.correct_answer}</p>
                                                            </div>
                                                        )}
                                                    </div>
                                                )}

                                                <div className="flex items-center justify-between gap-2 border-t border-[var(--border)] pt-4">
                                                    <button
                                                        type="button"
                                                        disabled={safeReviewIdx <= 0}
                                                        onClick={() => setReviewIdx((p) => Math.max(0, p - 1))}
                                                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3.5 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)] disabled:opacity-40"
                                                    >
                                                        <ChevronLeft className="h-3.5 w-3.5" />
                                                        Soal Sebelumnya
                                                    </button>
                                                    <span className="font-mono text-xs text-[var(--text-3)]">
                                                        {safeReviewIdx + 1} / {questions.length}
                                                    </span>
                                                    <button
                                                        type="button"
                                                        disabled={safeReviewIdx >= questions.length - 1}
                                                        onClick={() => setReviewIdx((p) => Math.min(questions.length - 1, p + 1))}
                                                        className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-40"
                                                    >
                                                        Soal Berikutnya
                                                        <ChevronRight className="h-3.5 w-3.5" />
                                                    </button>
                                                </div>
                                            </div>
                                        </section>
                                    </div>

                                    {/* Sticky Review Map */}
                                    <div className="hidden lg:sticky lg:top-20 lg:col-span-4 lg:block">
                                        <SectionCard
                                            title="Pembahasan Per Nomor"
                                            subtitle="Klik nomor untuk melihat kunci & evaluasi"
                                        >
                                            <div className="grid grid-cols-5 gap-2">
                                                {questions.map((qItem: any, idx: number) => {
                                                    const ans = myAttempt.answers?.[String(qItem.id)] ?? '';
                                                    const ok = showAnswers && isObjectiveCorrect(qItem, ans);
                                                    const active = safeReviewIdx === idx;
                                                    return (
                                                        <button
                                                            key={`rev-map-${qItem.id}`}
                                                            type="button"
                                                            onClick={() => setReviewIdx(idx)}
                                                            className={cn(
                                                                'flex h-9 items-center justify-center rounded-lg border font-mono text-xs font-semibold transition-all',
                                                                active && 'ring-2 ring-[var(--accent)] ring-offset-1',
                                                                qItem.type === 'esai'
                                                                    ? 'border-[var(--warning)]/40 bg-[var(--warning-soft)] text-[var(--warning)]'
                                                                    : !showAnswers
                                                                      ? ans
                                                                        ? 'border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent-fg)]'
                                                                        : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text-3)]'
                                                                      : ok
                                                                        ? 'border-[var(--success)]/40 bg-[var(--success-soft)] text-[var(--success)]'
                                                                        : 'border-[var(--danger)]/40 bg-[var(--danger-soft)] text-[var(--danger)]',
                                                            )}
                                                        >
                                                            {idx + 1}
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                            <div className="mt-4 flex flex-wrap gap-3 border-t border-[var(--border)] pt-3 text-[11px] text-[var(--text-3)]">
                                                {showAnswers ? (
                                                    <>
                                                        <span className="inline-flex items-center gap-1.5">
                                                            <span className="h-2.5 w-2.5 rounded-sm bg-[var(--success)]" /> Benar
                                                        </span>
                                                        <span className="inline-flex items-center gap-1.5">
                                                            <span className="h-2.5 w-2.5 rounded-sm bg-[var(--danger)]" /> Kurang Tepat
                                                        </span>
                                                    </>
                                                ) : (
                                                    <span className="inline-flex items-center gap-1.5">
                                                        <span className="h-2.5 w-2.5 rounded-sm bg-[var(--accent)]" /> Terjawab
                                                    </span>
                                                )}
                                                {hasEssay && (
                                                    <span className="inline-flex items-center gap-1.5">
                                                        <span className="h-2.5 w-2.5 rounded-sm bg-[var(--warning)]" /> Esai
                                                    </span>
                                                )}
                                            </div>
                                        </SectionCard>
                                    </div>
                                </div>
                            )}
                        </div>
                    );
                })() : (() => {
                    /* ACTIVE CBT RUNNER: 1 SOAL PER HALAMAN + PETA NAVIGASI */
                    const safeIdx = Math.min(activeIdx, Math.max(0, questions.length - 1));
                    const q = questions[safeIdx];
                    const isFlagged = q ? flaggedIds.includes(q.id) : false;
                    const isLast = safeIdx >= questions.length - 1;

                    return (
                    <div className="grid grid-cols-1 gap-5 pb-24 lg:grid-cols-12 lg:items-start lg:pb-0">
                        {/* Mobile Quick Question Jump Strip */}
                        <div className="flex items-center gap-1.5 overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2 lg:hidden">
                            {questions.map((qItem: any, idx: number) => {
                                const filled = Boolean(answers[String(qItem.id)]?.trim());
                                const flagged = flaggedIds.includes(qItem.id);
                                const active = safeIdx === idx;
                                return (
                                    <button
                                        key={`m-q-${qItem.id}`}
                                        type="button"
                                        onClick={() => setActiveIdx(idx)}
                                        className={cn(
                                            'relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border font-mono text-xs font-semibold',
                                            active
                                                ? 'border-[var(--accent)] bg-[var(--accent)] text-white shadow-2xs'
                                                : flagged
                                                  ? 'border-[var(--warning)]/60 bg-[var(--warning-soft)] text-[var(--warning)]'
                                                  : filled
                                                    ? 'border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent-fg)]'
                                                    : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text-3)]',
                                        )}
                                    >
                                        {idx + 1}
                                    </button>
                                );
                            })}
                        </div>

                        {/* Active Question Workspace (1 Question Per Screen) */}
                        <div className="min-w-0 lg:col-span-8">
                            {q && (
                                <section className="card-surface overflow-hidden rounded-xl">
                                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-5 py-3.5">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="rounded-md bg-[var(--accent-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--accent-fg)] tabular-nums">
                                                Soal {safeIdx + 1} dari {questions.length}
                                            </span>
                                            <span className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-2)]">
                                                {QUESTION_TYPE_LABELS[q.type] ?? q.type.toUpperCase()}
                                            </span>
                                            <span className="text-[11px] text-[var(--text-3)] tabular-nums">
                                                {q.points} Poin
                                            </span>
                                        </div>

                                        <button
                                            type="button"
                                            onClick={() => toggleFlagQuestion(q.id)}
                                            className={cn(
                                                'inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors',
                                                isFlagged
                                                    ? 'border-[var(--warning)] bg-[var(--warning-soft)] text-[var(--warning)]'
                                                    : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-2)] hover:border-[var(--warning)]/60',
                                            )}
                                        >
                                            <Flag className="h-3.5 w-3.5" />
                                            {isFlagged ? 'Ditandai Ragu' : 'Ragu-ragu'}
                                        </button>
                                    </div>

                                    <div className="p-5 sm:p-6">
                                        <p className="text-[15px] font-semibold leading-relaxed text-[var(--text)]">
                                            {q.prompt}
                                        </p>

                                        {q.type === 'esai' ? (
                                            <textarea
                                                rows={6}
                                                value={answers[String(q.id)] ?? ''}
                                                onChange={(e) => handleAnswerChange(q.id, e.target.value)}
                                                placeholder="Tuliskan jawaban uraian Anda..."
                                                className="mt-4 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3.5 text-sm leading-relaxed text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
                                            />
                                        ) : q.type === 'isian' ? (
                                            <input
                                                type="text"
                                                value={answers[String(q.id)] ?? ''}
                                                onChange={(e) => handleAnswerChange(q.id, e.target.value)}
                                                placeholder="Ketik jawaban singkat Anda..."
                                                className="mt-4 h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3.5 text-sm text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
                                            />
                                        ) : q.type === 'matching' ? (
                                            <div className="mt-4 space-y-2.5">
                                                {((q.options?.left ?? []) as string[]).map((leftItem: string) => {
                                                    const currentMap: Record<string, string> = (() => {
                                                        try {
                                                            const raw = answers[String(q.id)];
                                                            if (raw && typeof raw === 'object') return raw as Record<string, string>;
                                                            if (typeof raw === 'string' && raw.startsWith('{')) return JSON.parse(raw);
                                                        } catch {
                                                            // ignore
                                                        }
                                                        return {};
                                                    })();
                                                    const rightOptions: string[] = Array.isArray(q.options?.right) ? q.options.right : [];
                                                    return (
                                                        <div key={leftItem} className="flex flex-col gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 sm:flex-row sm:items-center sm:justify-between">
                                                            <span className="text-xs font-medium text-[var(--text)]">{leftItem}</span>
                                                            <Select
                                                                value={currentMap[leftItem] ?? ''}
                                                                onChange={(e) => {
                                                                    const nextMap = { ...currentMap, [leftItem]: e.target.value };
                                                                    handleAnswerChange(q.id, JSON.stringify(nextMap));
                                                                }}
                                                                className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs sm:w-auto sm:min-w-[200px]"
                                                            >
                                                                <option value="">-- Pilih Pasangan --</option>
                                                                {rightOptions.map((rOpt) => (
                                                                    <option key={rOpt} value={rOpt}>
                                                                        {rOpt}
                                                                    </option>
                                                                ))}
                                                            </Select>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        ) : (
                                            <div className="mt-4 space-y-2.5">
                                                {(q.options ?? []).map((opt: string, oIdx: number) => {
                                                    const selected = answers[String(q.id)] === opt;
                                                    return (
                                                        <label
                                                            key={opt}
                                                            className={cn(
                                                                'flex min-h-[48px] cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-2.5 text-xs transition-all sm:text-[13px]',
                                                                selected
                                                                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] font-semibold text-[var(--text)] shadow-2xs'
                                                                    : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text-2)] hover:border-[var(--accent)]/50 hover:bg-[var(--surface-2)]/40',
                                                            )}
                                                        >
                                                            <input
                                                                type="radio"
                                                                name={`q-${q.id}`}
                                                                checked={selected}
                                                                onChange={() => handleAnswerChange(q.id, opt)}
                                                                className="sr-only"
                                                            />
                                                            <span
                                                                className={cn(
                                                                    'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border font-mono text-xs font-bold transition-colors',
                                                                    selected
                                                                        ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                                                                        : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-2)]',
                                                                )}
                                                            >
                                                                {String.fromCharCode(65 + oIdx)}
                                                            </span>
                                                            <span className="min-w-0 flex-1 leading-snug">{opt}</span>
                                                            {selected && <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--accent-fg)]" />}
                                                        </label>
                                                    );
                                                })}
                                            </div>
                                        )}

                                        <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-4">
                                            <button
                                                type="button"
                                                disabled={safeIdx <= 0}
                                                onClick={() => setActiveIdx((p) => Math.max(0, p - 1))}
                                                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3.5 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)] disabled:opacity-40"
                                            >
                                                <ChevronLeft className="h-3.5 w-3.5" />
                                                Sebelumnya
                                            </button>

                                            <span className="hidden font-mono text-xs text-[var(--text-3)] sm:inline">
                                                {safeIdx + 1} / {questions.length}
                                            </span>

                                            {isLast ? (
                                                <button
                                                    type="button"
                                                    onClick={() => setConfirmOpen(true)}
                                                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
                                                >
                                                    <Send className="h-3.5 w-3.5" />
                                                    Kumpulkan Kuis
                                                </button>
                                            ) : (
                                                <button
                                                    type="button"
                                                    onClick={() => setActiveIdx((p) => Math.min(questions.length - 1, p + 1))}
                                                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
                                                >
                                                    Soal Berikutnya
                                                    <ChevronRight className="h-3.5 w-3.5" />
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                </section>
                            )}
                        </div>

                        {/* Sticky Question Map & Submit Panel */}
                        <div className="min-w-0 lg:sticky lg:top-20 lg:col-span-4">
                            <SectionCard
                                title="Peta Navigasi Soal"
                                subtitle={`Terjawab ${answeredCount} / ${questions.length} butir`}
                            >
                                <div className="mb-3 h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-2)]">
                                    <div
                                        className="h-full rounded-full bg-[var(--accent)] transition-all"
                                        style={{ width: `${questions.length > 0 ? Math.round((answeredCount / questions.length) * 100) : 0}%` }}
                                    />
                                </div>

                                <div className="grid grid-cols-5 gap-2">
                                    {questions.map((qItem: any, idx: number) => {
                                        const filled = Boolean(answers[String(qItem.id)]?.trim());
                                        const flagged = flaggedIds.includes(qItem.id);
                                        const active = safeIdx === idx;
                                        return (
                                            <button
                                                key={qItem.id}
                                                type="button"
                                                onClick={() => setActiveIdx(idx)}
                                                className={cn(
                                                    'flex h-9 items-center justify-center rounded-lg border font-mono text-xs font-semibold transition-all',
                                                    active && 'ring-2 ring-[var(--accent)] ring-offset-1',
                                                    flagged
                                                        ? 'border-[var(--warning)]/60 bg-[var(--warning-soft)] text-[var(--warning)]'
                                                        : filled
                                                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-fg)]'
                                                          : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text-3)] hover:border-[var(--border-strong)]',
                                                )}
                                            >
                                                {idx + 1}
                                            </button>
                                        );
                                    })}
                                </div>

                                <div className="mt-4 flex flex-wrap gap-3 border-t border-[var(--border)] pt-3 text-[11px] text-[var(--text-3)]">
                                    <span className="inline-flex items-center gap-1.5">
                                        <span className="h-2.5 w-2.5 rounded-sm bg-[var(--accent)]" /> Terjawab
                                    </span>
                                    <span className="inline-flex items-center gap-1.5">
                                        <span className="h-2.5 w-2.5 rounded-sm bg-[var(--warning)]" /> Ragu
                                    </span>
                                    <span className="inline-flex items-center gap-1.5">
                                        <span className="h-2.5 w-2.5 rounded-sm border border-[var(--border)] bg-[var(--bg)]" /> Kosong
                                    </span>
                                </div>

                                <button
                                    type="button"
                                    onClick={() => setConfirmOpen(true)}
                                    className="mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
                                >
                                    <Send className="h-3.5 w-3.5" />
                                    Kumpulkan Jawaban Kuis
                                </button>
                            </SectionCard>
                        </div>

                        {/* Sticky Mobile Quick Progress & Submit Strip */}
                        <div className="fixed inset-x-3 bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-20 flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)]/95 px-3.5 py-2.5 shadow-lg backdrop-blur lg:hidden">
                            <div className="text-xs">
                                <div className="font-mono font-bold text-[var(--accent-fg)] tabular-nums">
                                    Sisa {mins}:{secs}
                                </div>
                                <div className="text-[10.5px] text-[var(--text-2)]">
                                    Terjawab {answeredCount}/{questions.length}
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setConfirmOpen(true)}
                                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 text-xs font-semibold text-white"
                            >
                                <Send className="h-3.5 w-3.5" />
                                Kumpulkan
                            </button>
                        </div>

                        <ConfirmDialog
                            open={confirmOpen}
                            title="Kumpulkan Jawaban Kuis?"
                            description={`Anda telah menjawab ${answeredCount} dari ${questions.length} butir soal${flaggedIds.length > 0 ? ` (${flaggedIds.length} soal masih ditandai ragu-ragu)` : ''}. Setelah dikumpulkan, soal otomatis langsung dinilai dan jawaban tidak dapat diubah lagi.`}
                            confirmLabel="Ya, Kumpulkan Sekarang"
                            onConfirm={() => {
                                setConfirmOpen(false);
                                handleSubmit();
                            }}
                            onCancel={() => setConfirmOpen(false)}
                        />
                    </div>
                    );
                })()}
                <ConfirmDialog
                    open={Boolean(deleteQuestionTarget)}
                    danger
                    title="Hapus Butir Soal Kuis?"
                    description={`Butir soal "${String(deleteQuestionTarget?.prompt ?? '').slice(0, 80)}" akan dihapus permanen dari kuis ini.`}
                    confirmLabel="Ya, Hapus Soal"
                    onCancel={() => setDeleteQuestionTarget(null)}
                    onConfirm={() => {
                        if (!deleteQuestionTarget) return;
                        const id = deleteQuestionTarget.id;
                        setDeleteQuestionTarget(null);
                        router.delete(`/quizzes/questions/${id}`, { preserveScroll: true });
                    }}
                />
                <ConfirmDialog
                    open={Boolean(deleteBankTarget)}
                    danger
                    title="Hapus Soal dari Bank Soal?"
                    description={`Butir "${String(deleteBankTarget?.prompt ?? '').slice(0, 80)}" akan dihapus permanen dari Bank Soal kelas ini.`}
                    confirmLabel="Ya, Hapus dari Bank"
                    onCancel={() => setDeleteBankTarget(null)}
                    onConfirm={() => {
                        if (!deleteBankTarget) return;
                        const id = deleteBankTarget.id;
                        setDeleteBankTarget(null);
                        router.delete(`/question-bank/${id}`, { preserveScroll: true });
                    }}
                />
            </div>
        </AppShell>
    );
}
