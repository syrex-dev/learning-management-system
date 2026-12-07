import React, { useState } from 'react';
import { Link, useForm } from '@inertiajs/react';
import { ClipboardList, Plus } from 'lucide-react';
import { EmptyState, SectionCard, StatusBadge } from '@/components/ui';

export default function QuizzesTab({
    courseClassId,
    quizzes,
    defaultSessionId,
    canCreateQuiz,
    isStudentRole,
    isSupervisorView = false,
}: {
    courseClassId: number;
    quizzes: any[];
    defaultSessionId: number | string;
    canCreateQuiz: boolean;
    isStudentRole: boolean;
    isSupervisorView?: boolean;
}) {
    const [showQuizForm, setShowQuizForm] = useState(false);

    const quizForm = useForm({
        title: '',
        duration_minutes: 25,
        instructions: '',
        course_session_id: defaultSessionId,
        shuffle_questions: false,
        shuffle_options: false,
        opens_at: '',
        max_attempts: 1,
        show_answers_after_submit: true,
        access_code: '',
    });

    return (
        <div className="space-y-4">
            {canCreateQuiz && (
                <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[var(--text-2)]">
                        Daftar Kuis ({quizzes?.length ?? 0})
                    </span>
                    <button
                        type="button"
                        onClick={() => setShowQuizForm((v) => !v)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                    >
                        <Plus className="h-3.5 w-3.5" />
                        {showQuizForm ? 'Tutup Form Kuis' : 'Buat Kuis'}
                    </button>
                </div>
            )}

            {canCreateQuiz && showQuizForm && (
                <SectionCard title="Buat Kuis Daring Baru">
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            quizForm.post(`/classes/${courseClassId}/quizzes`, {
                                onSuccess: () => {
                                    quizForm.reset();
                                    setShowQuizForm(false);
                                },
                            });
                        }}
                        className="grid gap-3 sm:grid-cols-4"
                    >
                        <div className="sm:col-span-2">
                            <label className="mb-1 block text-[11px] font-semibold text-[var(--text-2)]">
                                Judul Kuis <span className="text-[var(--danger)]">*</span>
                            </label>
                            <input
                                type="text"
                                required
                                placeholder="Contoh: Kuis Pemahaman Analisis Kebutuhan"
                                value={quizForm.data.title}
                                onChange={(e) => quizForm.setData('title', e.target.value)}
                                className="h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 text-xs"
                            />
                        </div>
                        <div>
                            <label className="mb-1 block text-[11px] font-semibold text-[var(--text-2)]">
                                Durasi (Menit)
                            </label>
                            <input
                                type="number"
                                min={5}
                                max={180}
                                value={quizForm.data.duration_minutes}
                                onChange={(e) => quizForm.setData('duration_minutes', Number(e.target.value))}
                                placeholder="25"
                                className="h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-xs"
                            />
                        </div>
                        <div className="flex items-end">
                            <button
                                type="submit"
                                disabled={quizForm.processing}
                                className="h-9 w-full rounded-md bg-[var(--accent)] px-4 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                            >
                                Buat &amp; Isi Soal
                            </button>
                        </div>
                        <div>
                            <label className="mb-1 block text-[11px] font-medium text-[var(--text-3)]">
                                Jadwal Buka (Opsional)
                            </label>
                            <input
                                type="datetime-local"
                                value={quizForm.data.opens_at}
                                onChange={(e) => quizForm.setData('opens_at', e.target.value)}
                                className="h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs"
                            />
                        </div>
                        <div>
                            <label className="mb-1 block text-[11px] font-medium text-[var(--text-3)]">
                                Maks. Percobaan
                            </label>
                            <input
                                type="number"
                                min={1}
                                max={10}
                                value={quizForm.data.max_attempts}
                                onChange={(e) => quizForm.setData('max_attempts', Number(e.target.value))}
                                className="h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 font-mono text-xs"
                            />
                        </div>
                        <div className="sm:col-span-2">
                            <label className="mb-1 block text-[11px] font-medium text-[var(--text-3)]">
                                PIN Akses Kuis (Opsional)
                            </label>
                            <input
                                type="text"
                                maxLength={12}
                                placeholder="Kosongkan jika tanpa PIN"
                                value={quizForm.data.access_code}
                                onChange={(e) => quizForm.setData('access_code', e.target.value.toUpperCase())}
                                className="h-9 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 font-mono text-xs uppercase"
                            />
                        </div>
                        <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--text-2)] sm:col-span-4">
                            <label className="flex cursor-pointer items-center gap-2">
                                <input
                                    type="checkbox"
                                    checked={quizForm.data.shuffle_questions}
                                    onChange={(e) => quizForm.setData('shuffle_questions', e.target.checked)}
                                    className="h-4 w-4 accent-[var(--accent)]"
                                />
                                <span>Acak urutan soal per mahasiswa</span>
                            </label>
                            <label className="flex cursor-pointer items-center gap-2">
                                <input
                                    type="checkbox"
                                    checked={quizForm.data.shuffle_options}
                                    onChange={(e) => quizForm.setData('shuffle_options', e.target.checked)}
                                    className="h-4 w-4 accent-[var(--accent)]"
                                />
                                <span>Acak pilihan jawaban (PG)</span>
                            </label>
                            <label className="flex cursor-pointer items-center gap-2">
                                <input
                                    type="checkbox"
                                    checked={quizForm.data.show_answers_after_submit}
                                    onChange={(e) => quizForm.setData('show_answers_after_submit', e.target.checked)}
                                    className="h-4 w-4 accent-[var(--accent)]"
                                />
                                <span>Tampilkan kunci jawaban setelah submit</span>
                            </label>
                        </div>
                    </form>
                </SectionCard>
            )}

            {quizzes.length === 0 ? (
                <EmptyState
                    icon={ClipboardList}
                    title="Belum ada kuis daring pada kelas ini"
                    description={
                        canCreateQuiz
                            ? 'Klik tombol "Buat Kuis" di atas untuk menyusun soal pilihan ganda, benar/salah, isian, menjodohkan, atau esai.'
                            : 'Dosen pengampu belum menerbitkan kuis daring untuk kelas ini.'
                    }
                />
            ) : (
            <div className="grid gap-3 sm:grid-cols-2">
                {quizzes.map((q: any) => {
                    const attempt = q.attempts?.[0];
                    const attemptsAll: any[] = q.attempts ?? [];
                    const pendingEssays = attemptsAll.filter((a) => a.status === 'perlu_koreksi_esai').length;
                    const completedAttempts = attemptsAll.filter((a) => Boolean(a.submitted_at)).length;
                    return (
                        <Link
                            key={q.id}
                            href={`/classes/${courseClassId}/quizzes/${q.id}`}
                            className="interactive-card group flex flex-col justify-between rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4"
                        >
                            <div>
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-[11px] text-[var(--text-2)] tabular-nums">
                                        Durasi {q.duration_minutes} Menit · {q.questions?.length ?? 0} Soal
                                    </span>
                                    <div className="flex items-center gap-1.5">
                                        {q.access_code && (
                                            <span className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--text-2)]">
                                                PIN
                                            </span>
                                        )}
                                        {isStudentRole ? (
                                            attempt && <StatusBadge status={attempt.status} />
                                        ) : pendingEssays > 0 ? (
                                            <span className="rounded bg-[var(--warning-soft)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--warning)] tabular-nums">
                                                {pendingEssays} esai menunggu
                                            </span>
                                        ) : q.is_published === false ? (
                                            <StatusBadge status="draf" />
                                        ) : null}
                                    </div>
                                </div>
                                <h3 className="mt-2 text-sm font-semibold text-[var(--text)] transition-colors group-hover:text-[var(--accent-fg)]">
                                    {q.title}
                                </h3>
                                <p className="mt-1 line-clamp-2 text-xs text-[var(--text-2)]">{q.instructions}</p>
                            </div>
                            <div className="mt-3">
                                {!isStudentRole && (
                                    <div className="mb-2 flex items-center justify-between border-t border-[var(--border)] pt-2 font-mono text-[11px] text-[var(--text-3)] tabular-nums">
                                        <span>{completedAttempts} pengumpulan</span>
                                        <span>Maks. {q.max_attempts ?? 1}x percobaan</span>
                                    </div>
                                )}
                                <div className="text-xs font-medium text-[var(--accent-fg)] transition-transform group-hover:translate-x-0.5">
                                    {isStudentRole
                                        ? attempt?.submitted_at
                                            ? `Lihat Hasil (Skor ${attempt.total_score}) →`
                                            : 'Kerjakan Kuis →'
                                        : isSupervisorView
                                          ? 'Tinjau Soal & Rekap Skor →'
                                          : 'Kelola Bank Soal & Koreksi Esai →'}
                                </div>
                            </div>
                        </Link>
                    );
                })}
            </div>
            )}
        </div>
    );
}
