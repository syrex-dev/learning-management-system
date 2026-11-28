<?php

namespace App\Http\Controllers;

use App\Models\CourseClass;
use App\Models\Quiz;
use App\Models\QuizAttempt;
use App\Models\QuizQuestion;
use App\Models\UserNotification;
use App\Services\AuditLogger;
use App\Services\GradeCalculator;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response as HttpResponse;
use Inertia\Inertia;
use Inertia\Response;

class QuizController extends Controller
{
    public function show(Request $request, CourseClass $courseClass, Quiz $quiz): Response
    {
        $user = $request->user();
        $quiz->load('questions');

        $myAttempt = null;
        $attempts = [];

        if (! $user->hasPermission('quizzes.grade')) {
            $myAttempt = QuizAttempt::query()
                ->where('quiz_id', $quiz->id)
                ->where('student_id', $user->id)
                ->first();

            // Auto-submit if active attempt has passed server deadline
            if ($myAttempt && ! $myAttempt->submitted_at && $myAttempt->expires_at->isPast()) {
                $this->finalizeAttempt($myAttempt);
                $myAttempt->refresh();
            }

            $questions = $quiz->questions->map(function (QuizQuestion $q) use ($myAttempt, $quiz, $user) {
                $clone = clone $q;
                if (! $myAttempt?->submitted_at) {
                    $clone->correct_answer = null;
                }
                if ($quiz->shuffle_options && $q->type === 'pg' && is_array($clone->options)) {
                    $clone->options = $this->deterministicShuffle($clone->options, "opt-{$q->id}-{$user->id}");
                }

                return $clone;
            });

            if ($quiz->shuffle_questions) {
                $questions = collect($this->deterministicShuffle($questions->all(), "quiz-{$quiz->id}-{$user->id}"));
            }

            $quiz->setRelation('questions', $questions->values());
        } else {
            $attempts = QuizAttempt::query()
                ->with('student:id,name,identifier')
                ->where('quiz_id', $quiz->id)
                ->orderByDesc('updated_at')
                ->get();
        }

        $remainingSeconds = ($myAttempt && ! $myAttempt->submitted_at)
            ? max(0, now()->diffInSeconds($myAttempt->expires_at, false))
            : null;

        return Inertia::render('Classes/QuizRunner', [
            'courseClass' => $courseClass->load('course'),
            'quiz' => $quiz,
            'myAttempt' => $myAttempt,
            'attempts' => $attempts,
            'remainingSeconds' => $remainingSeconds,
            'canManage' => $user->hasPermission('quizzes.grade') || $user->hasPermission('quizzes.create'),
        ]);
    }

    public function store(Request $request, CourseClass $courseClass): RedirectResponse
    {
        $validated = $request->validate([
            'title' => ['required', 'string', 'max:200'],
            'instructions' => ['nullable', 'string'],
            'duration_minutes' => ['required', 'integer', 'min:5', 'max:180'],
            'course_session_id' => ['nullable', 'integer', 'exists:course_sessions,id'],
            'closes_at' => ['nullable', 'date'],
            'shuffle_questions' => ['boolean'],
            'shuffle_options' => ['boolean'],
        ]);

        $quiz = Quiz::query()->create([
            'class_id' => $courseClass->id,
            'course_session_id' => $validated['course_session_id'] ?? null,
            'title' => $validated['title'],
            'instructions' => ($validated['instructions'] ?? null) ?: 'Jawab seluruh butir soal sesuai batas waktu server. Jawaban otomatis tersimpan setiap 5 detik.',
            'duration_minutes' => $validated['duration_minutes'],
            'opens_at' => now(),
            'closes_at' => $validated['closes_at'] ?? now()->addDays(7),
            'is_published' => true,
            'shuffle_questions' => (bool) ($validated['shuffle_questions'] ?? false),
            'shuffle_options' => (bool) ($validated['shuffle_options'] ?? false),
        ]);

        return redirect()->route('quizzes.show', [$courseClass->id, $quiz->id])
            ->with('success', 'Kuis baru dibuat. Tambahkan butir soal PG, Benar/Salah, Isian Singkat, atau Esai di bawah ini.');
    }

    public function storeQuestion(Request $request, Quiz $quiz): RedirectResponse
    {
        $validated = $request->validate([
            'type' => ['required', 'in:pg,bs,isian,esai'],
            'prompt' => ['required', 'string', 'min:5'],
            'options' => ['nullable', 'array'],
            'correct_answer' => ['nullable', 'string'],
            'points' => ['required', 'numeric', 'min:1', 'max:100'],
        ]);

        $options = null;
        if ($validated['type'] === 'bs') {
            $options = ['Benar', 'Salah'];
        } elseif ($validated['type'] === 'pg') {
            $options = array_values(array_filter(array_map('trim', $validated['options'] ?? []), fn ($v) => $v !== ''));
            if (count($options) < 2) {
                return back()->withErrors(['options' => 'Soal Pilihan Ganda minimal memiliki 2 opsi jawaban.']);
            }
        } elseif ($validated['type'] === 'isian' && trim((string) ($validated['correct_answer'] ?? '')) === '') {
            return back()->withErrors(['correct_answer' => 'Kunci jawaban singkat wajib diisi (pisahkan variasi dengan tanda | bila perlu).']);
        }

        QuizQuestion::query()->create([
            'quiz_id' => $quiz->id,
            'order_number' => ($quiz->questions()->max('order_number') ?? 0) + 1,
            'type' => $validated['type'],
            'prompt' => $validated['prompt'],
            'options' => $options,
            'correct_answer' => $validated['type'] === 'esai' ? null : ($validated['correct_answer'] ?: ($options[0] ?? null)),
            'points' => $validated['points'],
        ]);

        return back()->with('success', 'Butir soal baru berhasil ditambahkan ke bank kuis.');
    }

    public function start(Request $request, CourseClass $courseClass, Quiz $quiz): RedirectResponse
    {
        $user = $request->user();
        $existing = QuizAttempt::query()
            ->where('quiz_id', $quiz->id)
            ->where('student_id', $user->id)
            ->first();

        if (! $existing) {
            QuizAttempt::query()->create([
                'quiz_id' => $quiz->id,
                'student_id' => $user->id,
                'started_at' => now(),
                'expires_at' => now()->addMinutes($quiz->duration_minutes),
                'last_autosaved_at' => now(),
                'answers' => [],
                'status' => 'sedang_mengerjakan',
            ]);
        }

        return back()->with('success', 'Sesi kuis dimulai. Jawaban otomatis tersimpan setiap 5 detik.');
    }

    public function autosave(Request $request, QuizAttempt $attempt): JsonResponse
    {
        if ($attempt->student_id !== $request->user()->id) {
            abort(403);
        }

        if ($attempt->submitted_at) {
            return response()->json([
                'already_submitted' => true,
                'saved_at' => $attempt->submitted_at->toIso8601String(),
                'remaining_seconds' => 0,
            ]);
        }

        $validated = $request->validate([
            'answers' => ['nullable', 'array'],
        ]);

        $attempt->update([
            'answers' => $validated['answers'] ?? [],
            'last_autosaved_at' => now(),
        ]);

        return response()->json([
            'already_submitted' => false,
            'saved_at' => now()->toIso8601String(),
            'remaining_seconds' => max(0, now()->diffInSeconds($attempt->expires_at, false)),
        ]);
    }

    public function submit(Request $request, QuizAttempt $attempt): RedirectResponse
    {
        if ($attempt->student_id !== $request->user()->id) {
            abort(403);
        }

        if ($request->has('answers')) {
            $attempt->answers = $request->input('answers', []);
        }

        $this->finalizeAttempt($attempt);

        AuditLogger::log(
            'QUIZ_SUBMITTED',
            "{$request->user()->name} mengumpulkan kuis {$attempt->quiz->title} (skor otomatis: {$attempt->auto_score}).",
            $request->user(),
            'QuizAttempt',
            $attempt->id,
            ['status' => $attempt->status, 'total_score' => $attempt->total_score],
            $request
        );

        return back()->with('success', 'Kuis berhasil dikumpulkan. Penilaian otomatis PG & Benar/Salah selesai.');
    }

    public function gradeEssay(Request $request, QuizAttempt $attempt): RedirectResponse
    {
        $validated = $request->validate([
            'manual_score' => ['required', 'numeric', 'min:0', 'max:100'],
            'grader_feedback' => ['nullable', 'string'],
        ]);

        $attempt->load('quiz.courseClass');
        $manualScore = round((float) $validated['manual_score'], 2);
        $totalScore = min(100, round($attempt->auto_score + $manualScore, 2));

        $attempt->update([
            'manual_score' => $manualScore,
            'total_score' => $totalScore,
            'grader_feedback' => $validated['grader_feedback'],
            'status' => 'dinilai',
        ]);

        GradeCalculator::recalculateClass($attempt->quiz->courseClass);

        UserNotification::query()->create([
            'user_id' => $attempt->student_id,
            'title' => "Nilai Esai Kuis {$attempt->quiz->title} Selesai",
            'body' => "Nilai total Anda menjadi {$totalScore}/100.",
            'category' => 'grade',
            'action_url' => "/classes/{$attempt->quiz->class_id}/quizzes/{$attempt->quiz_id}",
        ]);

        return back()->with('success', "Nilai esai disimpan. Total nilai kuis: {$totalScore}.");
    }

    private function finalizeAttempt(QuizAttempt $attempt): void
    {
        if ($attempt->submitted_at) {
            return;
        }

        $attempt->load('quiz.questions', 'quiz.courseClass');
        $answers = $attempt->answers ?? [];
        $autoScore = 0.0;
        $hasEssay = false;

        foreach ($attempt->quiz->questions as $question) {
            if ($question->type === 'esai') {
                $hasEssay = true;
                continue;
            }

            $given = trim((string) ($answers[(string) $question->id] ?? ''));
            $expectedRaw = trim((string) ($question->correct_answer ?? ''));
            if ($given !== '' && $expectedRaw !== '') {
                $acceptedList = $question->type === 'isian'
                    ? array_filter(array_map('trim', explode('|', $expectedRaw)), fn ($v) => $v !== '')
                    : [$expectedRaw];
                foreach ($acceptedList as $acc) {
                    if (strcasecmp($given, $acc) === 0) {
                        $autoScore += (float) $question->points;
                        break;
                    }
                }
            }
        }

        $attempt->update([
            'submitted_at' => now(),
            'last_autosaved_at' => now(),
            'auto_score' => round($autoScore, 2),
            'total_score' => round($autoScore + (float) $attempt->manual_score, 2),
            'status' => $hasEssay ? 'perlu_koreksi_esai' : 'selesai_otomatis',
        ]);

        GradeCalculator::recalculateClass($attempt->quiz->courseClass);
    }

    public function destroyQuestion(QuizQuestion $question): RedirectResponse
    {
        $question->delete();

        return back()->with('success', 'Butir soal dihapus dari bank soal kuis.');
    }

    public function updateQuestion(Request $request, QuizQuestion $question): RedirectResponse
    {
        $validated = $request->validate([
            'prompt' => ['required', 'string', 'min:5'],
            'points' => ['required', 'numeric', 'min:1', 'max:100'],
            'correct_answer' => ['nullable', 'string'],
        ]);

        $question->update([
            'prompt' => $validated['prompt'],
            'points' => $validated['points'],
            'correct_answer' => $question->type === 'esai' ? null : ($validated['correct_answer'] ?? $question->correct_answer),
        ]);

        return back()->with('success', 'Butir soal kuis diperbarui.');
    }

    public function exportAttempts(Quiz $quiz): HttpResponse
    {
        $quiz->load('courseClass');
        $attempts = QuizAttempt::query()
            ->with('student:id,name,identifier')
            ->where('quiz_id', $quiz->id)
            ->orderBy('student_id')
            ->get();

        $stream = fopen('php://temp', 'r+');
        fwrite($stream, "\xEF\xBB\xBF");
        fputcsv($stream, ['NIM', 'Nama Mahasiswa', 'Status', 'Skor PG/BS', 'Skor Esai', 'Total Skor', 'Waktu Selesai']);

        foreach ($attempts as $att) {
            fputcsv($stream, [
                $att->student?->identifier ?? '-',
                $att->student?->name ?? '-',
                $att->status,
                $att->auto_score,
                $att->manual_score,
                $att->total_score,
                $att->submitted_at?->toIso8601String() ?? 'Belum Selesai',
            ]);
        }

        rewind($stream);
        $csv = stream_get_contents($stream) ?: '';
        fclose($stream);

        $fileName = 'Hasil_Kuis_'.str()->slug($quiz->title).'_'.now()->format('Ymd').'.csv';

        return response($csv, 200, [
            'Content-Type' => 'text/csv; charset=UTF-8',
            'Content-Disposition' => "attachment; filename=\"{$fileName}\"",
        ]);
    }

    public function updateQuiz(Request $request, Quiz $quiz): RedirectResponse
    {
        $validated = $request->validate([
            'title' => ['required', 'string', 'max:200'],
            'instructions' => ['nullable', 'string'],
            'duration_minutes' => ['required', 'integer', 'min:5', 'max:180'],
            'closes_at' => ['nullable', 'date'],
            'is_published' => ['boolean'],
            'shuffle_questions' => ['boolean'],
            'shuffle_options' => ['boolean'],
        ]);

        $quiz->update([
            'title' => $validated['title'],
            'instructions' => ($validated['instructions'] ?? null) ?: $quiz->instructions,
            'duration_minutes' => $validated['duration_minutes'],
            'closes_at' => $validated['closes_at'] ?? $quiz->closes_at,
            'is_published' => (bool) ($validated['is_published'] ?? $quiz->is_published),
            'shuffle_questions' => (bool) ($validated['shuffle_questions'] ?? $quiz->shuffle_questions),
            'shuffle_options' => (bool) ($validated['shuffle_options'] ?? $quiz->shuffle_options),
        ]);

        AuditLogger::log(
            'QUIZ_UPDATED',
            "Pengajar memperbarui pengaturan kuis \"{$quiz->title}\" ({$quiz->duration_minutes} menit).",
            $request->user(),
            'Quiz',
            $quiz->id,
            ['is_published' => $quiz->is_published],
            $request
        );

        return back()->with('success', "Pengaturan kuis \"{$quiz->title}\" berhasil diperbarui.");
    }

    public function destroyQuiz(Request $request, Quiz $quiz): RedirectResponse
    {
        $classId = $quiz->class_id;
        $title = $quiz->title;
        $quiz->delete();

        AuditLogger::log(
            'QUIZ_DELETED',
            "{$request->user()->name} menghapus kuis \"{$title}\".",
            $request->user(),
            'Quiz',
            null,
            ['title' => $title, 'class_id' => $classId],
            $request
        );

        return redirect()->route('classes.show', ['courseClass' => $classId, 'tab' => 'kuis'])
            ->with('success', "Kuis \"{$title}\" telah dihapus.");
    }

    /**
     * Deterministically shuffle items per student using CRC32 hash keys without mutating global RNG.
     *
     * @template T
     * @param array<int, T> $items
     * @return array<int, T>
     */
    private function deterministicShuffle(array $items, string $seedKey): array
    {
        $indexed = [];
        foreach ($items as $idx => $item) {
            $indexed[] = [
                'hash' => sprintf('%u', crc32("{$seedKey}-{$idx}")),
                'item' => $item,
            ];
        }
        usort($indexed, fn (array $a, array $b) => strcmp($a['hash'], $b['hash']));

        return array_column($indexed, 'item');
    }
}
