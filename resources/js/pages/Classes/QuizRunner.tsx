import React, { useEffect, useRef, useState } from 'react';
import { Head, Link, router, useForm } from '@inertiajs/react';
import { ArrowLeft, CheckCircle2, Clock, CloudCheck, Download, Pencil, Play, Plus, Send, Trash2, XCircle } from 'lucide-react';
import AppShell from '@/layouts/AppShell';
import { ConfirmDialog, PageHeader, SectionCard, Select, StatusBadge, cn, formatDateTimeId, getXsrfToken } from '@/components/ui';

interface Props {
    courseClass: any;
    quiz: any;
    myAttempt: any;
    attempts: any[];
    remainingSeconds: number | null;
    canManage: boolean;
}

export default function QuizRunner({
    courseClass,
    quiz,
    myAttempt,
    attempts,
    remainingSeconds: initialRemaining,
    canManage,
}: Props) {
    const [answers, setAnswers] = useState<Record<string, string>>(myAttempt?.answers ?? {});
    const [remaining, setRemaining] = useState<number>(initialRemaining ?? quiz.duration_minutes * 60);
    const [saveState, setSaveState] = useState<string>(
        myAttempt?.last_autosaved_at ? 'Tersimpan otomatis' : 'Siap',
    );
    const [essayScores, setEssayScores] = useState<Record<number, number>>({});
    const [essayFeedback, setEssayFeedback] = useState<Record<number, string>>({});
    const [confirmOpen, setConfirmOpen] = useState(false);
    const [editingQId, setEditingQId] = useState<number | null>(null);
    const [editPrompt, setEditPrompt] = useState('');
    const [editPoints, setEditPoints] = useState<number>(20);
    const [editAnswer, setEditAnswer] = useState('');
    const [editingQuiz, setEditingQuiz] = useState(false);
    const [confirmDeleteQuiz, setConfirmDeleteQuiz] = useState(false);

    const editQuizForm = useForm({
        title: quiz.title ?? '',
        instructions: quiz.instructions ?? '',
        duration_minutes: Number(quiz.duration_minutes ?? 25),
        closes_at: quiz.closes_at ? String(quiz.closes_at).slice(0, 16) : '',
        is_published: Boolean(quiz.is_published ?? true),
        shuffle_questions: Boolean(quiz.shuffle_questions ?? false),
        shuffle_options: Boolean(quiz.shuffle_options ?? false),
    });

    const qForm = useForm({
        type: 'pg' as 'pg' | 'bs' | 'isian' | 'esai',
        prompt: '',
        options: ['', '', '', ''],
        correct_answer: '',
        points: 20,
    });

    const answersRef = useRef(answers);
    answersRef.current = answers;

    const isRunning = Boolean(myAttempt && !myAttempt.submitted_at);

    // Server-synced countdown & 5-second autosave loop
    useEffect(() => {
        if (!isRunning || !myAttempt) return;

        const tick = setInterval(() => {
            setRemaining((prev) => (prev > 0 ? prev - 1 : 0));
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
                    body: JSON.stringify({ answers: answersRef.current }),
                });
                if (!res.ok) {
                    setSaveState(`Gagal sinkron (${res.status})`);
                    return;
                }
                const data = await res.json();
                if (typeof data.remaining_seconds === 'number') {
                    setRemaining(data.remaining_seconds);
                }
                setSaveState('Tersimpan ke server');
            } catch {
                setSaveState('Gagal sinkron (mencoba ulang)');
            }
        }, 5000);

        return () => {
            clearInterval(tick);
            clearInterval(autosave);
        };
    }, [isRunning, myAttempt?.id]);

    const handleAnswerChange = (qId: number, val: string) => {
        const next = { ...answers, [String(qId)]: val };
        setAnswers(next);
        setSaveState('Perubahan lokal (menunggu autosave 5 dtk)');
    };

    const handleStart = () => {
        router.post(`/classes/${courseClass.id}/quizzes/${quiz.id}/start`);
    };

    const handleSubmit = () => {
        if (!myAttempt) return;
        router.post(`/quiz-attempts/${myAttempt.id}/submit`, { answers });
    };

    const mins = Math.floor(remaining / 60);
    const secs = String(remaining % 60).padStart(2, '0');

    return (
        <AppShell>
            <Head title={quiz.title} />

            <div className="space-y-5 py-2">
                <Link
                    href={`/classes/${courseClass.id}?tab=kuis`}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-2)] hover:text-[var(--accent)]"
                >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Kembali ke {courseClass.code}
                </Link>

                <PageHeader
                    eyebrow={`${courseClass.code} · Mode Fokus Kuis Daring`}
                    title={quiz.title}
                    description={quiz.instructions}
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
                                            : 'bg-[var(--accent-soft)] text-[var(--accent)]',
                                    )}
                                >
                                    <Clock className="h-4 w-4" />
                                    {mins}:{secs}
                                </span>
                            </div>
                        ) : canManage ? (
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

                {canManage && editingQuiz && (
                    <SectionCard title="Pengaturan Kuis Daring" subtitle="Atur judul, durasi waktu server, batas tutup, atau publikasi">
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
                                    <label className="block text-xs font-medium text-[var(--text)]">Batas Tutup Kuis</label>
                                    <input
                                        type="datetime-local"
                                        value={editQuizForm.data.closes_at}
                                        onChange={(e) => editQuizForm.setData('closes_at', e.target.value)}
                                        className="mt-1 h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs"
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
                {canManage ? (
                    <div className="space-y-6">
                        <SectionCard
                            title={`Bank Soal Kuis (${quiz.questions.length} Butir)`}
                            subtitle="Tambahkan soal Pilihan Ganda, Benar/Salah, Isian Singkat, atau Esai baru ke kuis ini"
                        >
                            <form
                                onSubmit={(e) => {
                                    e.preventDefault();
                                    qForm.post(`/quizzes/${quiz.id}/questions`, {
                                        preserveScroll: true,
                                        onSuccess: () => qForm.reset(),
                                    });
                                }}
                                className="space-y-3 rounded-md border border-[var(--border)] bg-[var(--bg)] p-4"
                            >
                                <div className="grid gap-3 sm:grid-cols-3">
                                    <Select
                                        value={qForm.data.type}
                                        onChange={(e) => qForm.setData('type', e.target.value as 'pg' | 'bs' | 'isian' | 'esai')}
                                        className="h-9 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-xs"
                                    >
                                        <option value="pg">Pilihan Ganda (Nilai Otomatis)</option>
                                        <option value="bs">Benar / Salah (Nilai Otomatis)</option>
                                        <option value="isian">Isian Singkat (Nilai Otomatis)</option>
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

                                <button
                                    type="submit"
                                    disabled={qForm.processing}
                                    className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[var(--accent)] px-4 text-xs font-medium text-white"
                                >
                                    <Plus className="h-3.5 w-3.5" />
                                    Tambah Butir Soal
                                </button>
                            </form>

                            <div className="mt-4 space-y-2">
                                {quiz.questions.map((q: any, idx: number) => (
                                    <div key={q.id} className="rounded border border-[var(--border)] bg-[var(--bg)] p-3 text-xs">
                                        {editingQId === q.id ? (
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
                                                    <span className="font-mono font-semibold text-[var(--accent)]">
                                                        #{idx + 1} ({q.type.toUpperCase()})
                                                    </span>{' '}
                                                    <span className="text-[var(--text)]">{q.prompt}</span>
                                                </div>
                                                <div className="flex shrink-0 items-center gap-1.5">
                                                    <span className="font-mono text-[11px] text-[var(--text-3)]">{q.points} Poin</span>
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setEditingQId(q.id);
                                                            setEditPrompt(q.prompt ?? '');
                                                            setEditPoints(Number(q.points ?? 20));
                                                            setEditAnswer(q.correct_answer ?? '');
                                                        }}
                                                        className="rounded border border-[var(--border)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-2)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                                                    >
                                                        Edit
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            router.delete(`/quizzes/questions/${q.id}`, { preserveScroll: true })
                                                        }
                                                        className="rounded border border-[var(--border)] px-2 py-0.5 text-[10px] font-medium text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                                                    >
                                                        Hapus
                                                    </button>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                ))}
                            </div>
                        </SectionCard>

                        <SectionCard
                            title={`Hasil & Koreksi Esai Mahasiswa (${attempts.length})`}
                            subtitle="PG & Benar/Salah dinilai otomatis; beri nilai manual untuk butir Esai"
                            action={
                                attempts.length > 0 ? (
                                    <a
                                        href={`/quizzes/${quiz.id}/export`}
                                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)]"
                                    >
                                        <Download className="h-3.5 w-3.5 text-[var(--success)]" />
                                        Ekspor Hasil CSV
                                    </a>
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
                                                <div className="mt-0.5 font-mono text-[11px] text-[var(--text-2)]">
                                                    Skor Otomatis PG/BS: {att.auto_score} · Esai: {att.manual_score} · Total:{' '}
                                                    <strong>{att.total_score}</strong>
                                                </div>
                                            </div>
                                            <StatusBadge status={att.status} />
                                        </div>

                                        {quiz.questions
                                            .filter((q: any) => q.type === 'esai')
                                            .map((q: any) => (
                                                <div key={q.id} className="mt-3 rounded border border-[var(--border)] bg-[var(--surface)] p-3 text-xs">
                                                    <div className="font-medium text-[var(--text)]">{q.prompt}</div>
                                                    <p className="mt-1.5 text-[var(--text-2)]">
                                                        Jawaban: {att.answers?.[String(q.id)] ?? '(Kosong)'}
                                                    </p>
                                                    <div className="mt-3 flex flex-wrap items-center gap-2">
                                                        <input
                                                            type="number"
                                                            min={0}
                                                            max={q.points}
                                                            placeholder={`Skor Esai (maks ${q.points})`}
                                                            value={essayScores[att.id] ?? att.manual_score}
                                                            onChange={(e) =>
                                                                setEssayScores({ ...essayScores, [att.id]: Number(e.target.value) })
                                                            }
                                                            className="h-8 w-36 rounded border border-[var(--border)] bg-[var(--bg)] px-2 font-mono text-xs"
                                                        />
                                                        <input
                                                            type="text"
                                                            placeholder="Catatan koreksi esai..."
                                                            value={essayFeedback[att.id] ?? att.grader_feedback ?? ''}
                                                            onChange={(e) =>
                                                                setEssayFeedback({ ...essayFeedback, [att.id]: e.target.value })
                                                            }
                                                            className="h-8 flex-1 rounded border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs"
                                                        />
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                router.post(`/quiz-attempts/${att.id}/grade-essay`, {
                                                                    manual_score: essayScores[att.id] ?? att.manual_score,
                                                                    grader_feedback: essayFeedback[att.id] ?? '',
                                                                })
                                                            }
                                                            className="h-8 rounded bg-[var(--accent)] px-3 text-xs font-medium text-white"
                                                        >
                                                            Simpan Skor Esai
                                                        </button>
                                                    </div>
                                                </div>
                                            ))}
                                    </div>
                                ))
                            )}
                        </div>
                    </SectionCard>
                    </div>
                ) : !myAttempt ? (
                    <SectionCard title="Siap Memulai Kuis">
                        <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
                            <div className="space-y-1 text-xs text-[var(--text-2)]">
                                <div>
                                    Durasi waktu server: <strong className="text-[var(--text)]">{quiz.duration_minutes} menit</strong>
                                </div>
                                <div>Jumlah butir soal: {quiz.questions.length} soal (tersimpan otomatis tiap 5 detik)</div>
                            </div>
                            <button
                                type="button"
                                onClick={handleStart}
                                className="inline-flex h-10 items-center gap-2 rounded-md bg-[var(--accent)] px-5 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                            >
                                <Play className="h-4 w-4" />
                                Mulai Kuis Sekarang
                            </button>
                        </div>
                    </SectionCard>
                ) : myAttempt.submitted_at ? (
                    <div className="space-y-6">
                        <SectionCard
                            title="Ringkasan Hasil Kuis"
                            action={<StatusBadge status={myAttempt.status} />}
                        >
                            <div className="grid gap-3 sm:grid-cols-3">
                                <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3.5">
                                    <div className="text-[11px] text-[var(--text-3)]">Skor Otomatis (PG/BS)</div>
                                    <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-[var(--text)]">
                                        {myAttempt.auto_score}
                                    </div>
                                </div>
                                <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3.5">
                                    <div className="text-[11px] text-[var(--text-3)]">Skor Manual (Esai)</div>
                                    <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-[var(--text)]">
                                        {myAttempt.manual_score}
                                    </div>
                                </div>
                                <div className="rounded-lg border border-[color-mix(in_srgb,var(--success)_35%,transparent)] bg-[var(--success-soft)] p-3.5">
                                    <div className="text-[11px] text-[var(--success)]">Nilai Total Kuis</div>
                                    <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-[var(--success)]">
                                        {myAttempt.total_score}/100
                                    </div>
                                </div>
                            </div>
                            <div className="mt-4 text-xs text-[var(--text-3)]">
                                Dikumpulkan pada {formatDateTimeId(myAttempt.submitted_at)}.
                            </div>
                        </SectionCard>

                        <SectionCard title="Pembahasan & Umpan Balik Butir Soal">
                            <div className="space-y-3">
                                {quiz.questions.map((q: any, idx: number) => {
                                    const studentAns = myAttempt.answers?.[String(q.id)] ?? '';
                                    const accepted =
                                        q.type === 'isian'
                                            ? String(q.correct_answer ?? '')
                                                  .split('|')
                                                  .map((v: string) => v.trim().toLowerCase())
                                                  .filter(Boolean)
                                            : [String(q.correct_answer ?? '').trim().toLowerCase()];
                                    const isCorrect =
                                        q.type !== 'esai' && accepted.includes(studentAns.trim().toLowerCase());
                                    return (
                                        <div key={q.id} className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-4 text-xs">
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="font-mono font-semibold text-[var(--accent)]">
                                                    SOAL {idx + 1} · {q.type.toUpperCase()}
                                                </span>
                                                {q.type === 'esai' ? (
                                                    <StatusBadge status={myAttempt.status} />
                                                ) : isCorrect ? (
                                                    <span className="inline-flex items-center gap-1 font-medium text-[var(--success)]">
                                                        <CheckCircle2 className="h-3.5 w-3.5" /> Benar (+{q.points})
                                                    </span>
                                                ) : (
                                                    <span className="inline-flex items-center gap-1 font-medium text-[var(--danger)]">
                                                        <XCircle className="h-3.5 w-3.5" /> Kurang Tepat
                                                    </span>
                                                )}
                                            </div>
                                            <p className="mt-1.5 font-medium text-[var(--text)]">{q.prompt}</p>
                                            <div className="mt-2 text-[var(--text-2)]">
                                                Jawaban Anda: <strong>{studentAns || '(Tidak dijawab)'}</strong>
                                            </div>
                                            {q.type !== 'esai' && q.correct_answer && (
                                                <div className="mt-1 text-[var(--success)]">
                                                    Kunci Jawaban: <strong>{q.correct_answer}</strong>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </SectionCard>
                    </div>
                ) : (
                    /* ACTIVE FOCUS MODE RUNNER WITH NAVIGATOR MAP */
                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
                        <div className="min-w-0 space-y-4 lg:col-span-8">
                            {quiz.questions.map((q: any, idx: number) => (
                                <div
                                    key={q.id}
                                    id={`q-item-${q.id}`}
                                    className="card-surface rounded-xl p-5"
                                >
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="font-mono text-[11px] font-semibold text-[var(--accent)]">
                                            SOAL {idx + 1} · {q.type.toUpperCase()}
                                        </span>
                                        <span className="font-mono text-[11px] text-[var(--text-3)]">{q.points} Poin</span>
                                    </div>
                                    <p className="mt-2 text-sm font-medium leading-relaxed text-[var(--text)]">{q.prompt}</p>

                                    {q.type === 'esai' ? (
                                        <textarea
                                            rows={4}
                                            value={answers[String(q.id)] ?? ''}
                                            onChange={(e) => handleAnswerChange(q.id, e.target.value)}
                                            placeholder="Ketik jawaban uraian Anda di sini (tersimpan otomatis tiap 5 detik)..."
                                            className="mt-3 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 text-xs text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
                                        />
                                    ) : q.type === 'isian' ? (
                                        <input
                                            type="text"
                                            value={answers[String(q.id)] ?? ''}
                                            onChange={(e) => handleAnswerChange(q.id, e.target.value)}
                                            placeholder="Ketik jawaban singkat Anda (tersimpan otomatis tiap 5 detik)..."
                                            className="mt-3 h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-xs text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
                                        />
                                    ) : (
                                        <div className="mt-3 space-y-2">
                                            {(q.options ?? []).map((opt: string) => {
                                                const selected = answers[String(q.id)] === opt;
                                                return (
                                                    <label
                                                        key={opt}
                                                        className={cn(
                                                            'flex min-h-[44px] cursor-pointer items-center gap-3 rounded-lg border px-3.5 py-2.5 text-xs transition-colors',
                                                            selected
                                                                ? 'border-[var(--accent)] bg-[var(--accent-soft)] font-medium text-[var(--text)]'
                                                                : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text-2)] hover:border-[var(--border-strong)]',
                                                        )}
                                                    >
                                                        <input
                                                            type="radio"
                                                            name={`q-${q.id}`}
                                                            checked={selected}
                                                            onChange={() => handleAnswerChange(q.id, opt)}
                                                            className="h-4 w-4 accent-[var(--accent)]"
                                                        />
                                                        <span>{opt}</span>
                                                    </label>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>
                            ))}
                        </div>

                        {/* Sticky Question Map & Submit Panel */}
                        <div className="min-w-0 lg:sticky lg:top-20 lg:col-span-4">
                            <SectionCard
                                title="Peta Navigasi Soal"
                                subtitle={`Terjawab ${Object.keys(answers).filter((k) => answers[k]?.trim()).length} / ${quiz.questions.length} butir`}
                            >
                                <div className="grid grid-cols-5 gap-2">
                                    {quiz.questions.map((q: any, idx: number) => {
                                        const filled = Boolean(answers[String(q.id)]?.trim());
                                        return (
                                            <button
                                                key={q.id}
                                                type="button"
                                                onClick={() =>
                                                    document.getElementById(`q-item-${q.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                                                }
                                                className={cn(
                                                    'flex h-9 items-center justify-center rounded-lg border font-mono text-xs font-semibold transition-colors',
                                                    filled
                                                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                                                        : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text-3)] hover:border-[var(--border-strong)]',
                                                )}
                                            >
                                                {idx + 1}
                                            </button>
                                        );
                                    })}
                                </div>

                                <button
                                    type="button"
                                    onClick={() => setConfirmOpen(true)}
                                    className="mt-5 inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                                >
                                    <Send className="h-3.5 w-3.5" />
                                    Kumpulkan Jawaban Kuis
                                </button>
                            </SectionCard>
                        </div>

                        {/* Sticky Mobile Quick Progress & Submit Strip */}
                        <div className="fixed inset-x-3 bottom-16 z-20 flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)]/95 px-3.5 py-2.5 shadow-lg backdrop-blur lg:hidden">
                            <div className="text-xs">
                                <div className="font-mono font-bold text-[var(--accent)] tabular-nums">
                                    Sisa {mins}:{secs}
                                </div>
                                <div className="text-[10.5px] text-[var(--text-2)]">
                                    Terjawab {Object.keys(answers).filter((k) => answers[k]?.trim()).length}/{quiz.questions.length}
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setConfirmOpen(true)}
                                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 text-xs font-medium text-white"
                            >
                                <Send className="h-3.5 w-3.5" />
                                Kumpulkan
                            </button>
                        </div>

                        <ConfirmDialog
                            open={confirmOpen}
                            title="Kumpulkan Jawaban Kuis?"
                            description={`Anda telah menjawab ${Object.keys(answers).filter((k) => answers[k]?.trim()).length} dari ${quiz.questions.length} butir soal. Setelah dikumpulkan, soal Pilihan Ganda dan Benar/Salah langsung dinilai dan jawaban tidak dapat diubah lagi.`}
                            confirmLabel="Ya, Kumpulkan Sekarang"
                            onConfirm={() => {
                                setConfirmOpen(false);
                                handleSubmit();
                            }}
                            onCancel={() => setConfirmOpen(false)}
                        />
                    </div>
                )}
            </div>
        </AppShell>
    );
}
