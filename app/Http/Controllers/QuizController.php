<?php

namespace App\Http\Controllers;

use App\Models\CourseClass;
use App\Models\CourseQuestionBank;
use App\Models\Quiz;
use App\Models\QuizAttempt;
use App\Models\QuizQuestion;
use App\Models\UserNotification;
use App\Services\AuditLogger;
use App\Services\CsvExportHelper;
use App\Services\GradeCalculator;
use App\Services\QuizImportAndAnalyticsService;
use App\Services\SimpleXlsxWriter;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response as HttpResponse;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

class QuizController extends Controller
{
    public function show(Request $request, CourseClass $courseClass, Quiz $quiz): Response
    {
        abort_unless((int) $quiz->class_id === (int) $courseClass->id, 404);

        $user = $request->user();
        $this->authorizeClassAccess($user, $courseClass);

        $canManageClass = $this->canManageCourseClass($user, $courseClass);
        if (! $canManageClass && ! $user->hasPermission('academic.view') && ! $quiz->is_published) {
            abort(404);
        }

        $canManageQuiz = $user->hasPermission('quizzes.create') && $canManageClass;
        $canGradeQuiz = $user->hasPermission('quizzes.grade') && ($canManageClass || $user->hasPermission('academic.view'));
        $canTakeQuiz = $user->hasPermission('quizzes.take') && ! $canManageClass;

        $quiz->load('questions');

        $myAttempt = null;
        $attempts = [];

        if (! $canGradeQuiz && ! $canManageQuiz) {
            $myAttempts = QuizAttempt::query()
                ->where('quiz_id', $quiz->id)
                ->where('student_id', $user->id)
                ->orderByDesc('attempt_number')
                ->get();
            $myAttempt = $myAttempts->first();

            // Auto-submit if active attempt has passed server deadline
            if ($myAttempt && ! $myAttempt->submitted_at && $myAttempt->expires_at->isPast()) {
                $this->finalizeAttempt($myAttempt);
                $myAttempt->refresh();
            }

            $questions = $quiz->questions->map(function (QuizQuestion $q) use ($myAttempt, $quiz, $user) {
                $clone = clone $q;
                if (! $myAttempt) {
                    $clone->prompt = '';
                    $clone->options = null;
                    $clone->correct_answer = null;

                    return $clone;
                }
                if (! $myAttempt->submitted_at || ! $quiz->show_answers_after_submit) {
                    $clone->correct_answer = null;
                }
                if ($q->type === 'matching' && is_array($clone->options) && isset($clone->options['right'])) {
                    $rightShuffled = $this->deterministicShuffle(
                        array_values($clone->options['right']),
                        "match-{$q->id}-{$user->id}-{$myAttempt->attempt_number}"
                    );
                    $clone->options = [
                        'left' => array_values($clone->options['left'] ?? []),
                        'right' => $rightShuffled,
                    ];
                }
                if ($quiz->shuffle_options && $q->type === 'pg' && is_array($clone->options)) {
                    $clone->options = $this->deterministicShuffle($clone->options, "opt-{$q->id}-{$user->id}-{$myAttempt->attempt_number}");
                }

                return $clone;
            });

            if ($myAttempt && $quiz->shuffle_questions) {
                $questions = collect($this->deterministicShuffle($questions->all(), "quiz-{$quiz->id}-{$user->id}-{$myAttempt->attempt_number}"));
            }

            $quiz->setRelation('questions', $questions->values());
        } else {
            if ($canGradeQuiz) {
                $attempts = QuizAttempt::query()
                    ->with('student:id,name,identifier')
                    ->where('quiz_id', $quiz->id)
                    ->orderByDesc('updated_at')
                    ->get();
            }
        }

        $itemAnalysis = ($canManageQuiz || $canGradeQuiz)
            ? QuizImportAndAnalyticsService::computeItemAnalysis(
                $quiz,
                collect($attempts)->whereNotNull('submitted_at')
            )
            : [];

        $courseBankQuestions = $canManageQuiz
            ? CourseQuestionBank::query()
                ->where('course_id', $courseClass->course_id)
                ->orderByDesc('id')
                ->get()
            : [];

        $remainingSeconds = ($myAttempt && ! $myAttempt->submitted_at)
            ? (int) max(0, floor(now()->diffInSeconds($myAttempt->expires_at, false)))
            : null;

        $completedAttemptsCount = isset($myAttempts) ? $myAttempts->whereNotNull('submitted_at')->count() : 0;
        $canRetry = $canTakeQuiz
            && $myAttempt
            && $myAttempt->submitted_at
            && $completedAttemptsCount < max(1, (int) ($quiz->max_attempts ?? 1));

        // Mask access_code for students
        $quizPayload = clone $quiz;
        if (! $canManageQuiz && ! $canGradeQuiz) {
            $quizPayload->setAttribute('requires_access_code', ! empty($quiz->access_code));
            $quizPayload->access_code = null;
        }

        return Inertia::render('Classes/QuizRunner', [
            'courseClass' => $courseClass->load('course'),
            'quiz' => $quizPayload,
            'myAttempt' => $myAttempt,
            'myAttemptsHistory' => $myAttempts ?? [],
            'canRetry' => $canRetry,
            'attempts' => $attempts,
            'itemAnalysis' => $itemAnalysis,
            'courseBankQuestions' => $courseBankQuestions,
            'remainingSeconds' => $remainingSeconds,
            'canManage' => $canManageQuiz || $canGradeQuiz,
            'canManageQuiz' => $canManageQuiz,
            'canGradeQuiz' => $canGradeQuiz,
            'canTakeQuiz' => $canTakeQuiz,
        ]);
    }

    public function store(Request $request, CourseClass $courseClass): RedirectResponse
    {
        $this->authorizeClassManagement($request->user(), $courseClass);

        $validated = $request->validate([
            'title' => ['required', 'string', 'max:200'],
            'instructions' => ['nullable', 'string'],
            'duration_minutes' => ['required', 'integer', 'min:5', 'max:180'],
            'course_session_id' => [
                'nullable',
                'integer',
                Rule::exists('course_sessions', 'id')->where('class_id', $courseClass->id),
            ],
            'opens_at' => ['nullable', 'date'],
            'closes_at' => ['nullable', 'date', 'after:opens_at'],
            'shuffle_questions' => ['boolean'],
            'shuffle_options' => ['boolean'],
            'max_attempts' => ['nullable', 'integer', 'min:1', 'max:5'],
            'show_answers_after_submit' => ['boolean'],
            'access_code' => ['nullable', 'string', 'max:16'],
        ]);

        $quiz = Quiz::query()->create([
            'class_id' => $courseClass->id,
            'course_session_id' => $validated['course_session_id'] ?? null,
            'title' => $validated['title'],
            'instructions' => ($validated['instructions'] ?? null) ?: 'Jawab seluruh butir soal sesuai batas waktu server. Jawaban otomatis tersimpan setiap 5 detik.',
            'duration_minutes' => $validated['duration_minutes'],
            'opens_at' => $validated['opens_at'] ?? now(),
            'closes_at' => $validated['closes_at'] ?? now()->addDays(7),
            'is_published' => true,
            'shuffle_questions' => (bool) ($validated['shuffle_questions'] ?? false),
            'shuffle_options' => (bool) ($validated['shuffle_options'] ?? false),
            'max_attempts' => (int) ($validated['max_attempts'] ?? 1),
            'show_answers_after_submit' => array_key_exists('show_answers_after_submit', $validated) ? (bool) $validated['show_answers_after_submit'] : true,
            'access_code' => ! empty($validated['access_code']) ? strtoupper(trim($validated['access_code'])) : null,
        ]);

        $enrolledIds = $courseClass->enrollments()
            ->where('status', 'aktif')
            ->pluck('student_id');
        foreach ($enrolledIds as $studentId) {
            UserNotification::query()->create([
                'user_id' => $studentId,
                'title' => "Kuis Baru ({$courseClass->code}): {$quiz->title}",
                'body' => "Durasi {$quiz->duration_minutes} menit · ditutup ".($quiz->closes_at ? $quiz->closes_at->timezone('Asia/Jakarta')->format('d M Y H:i').' WIB.' : 'sesuai jadwal.'),
                'category' => 'kuis',
                'action_url' => "/classes/{$courseClass->id}/quizzes/{$quiz->id}",
            ]);
        }

        return redirect()->route('quizzes.show', [$courseClass->id, $quiz->id])
            ->with('success', 'Kuis baru dibuat. Tambahkan butir soal PG, Benar/Salah, Isian Singkat, atau Esai di bawah ini.');
    }

    public function storeQuestion(Request $request, Quiz $quiz): RedirectResponse
    {
        $quiz->loadMissing('courseClass');
        if ($quiz->courseClass) {
            $this->authorizeClassManagement($request->user(), $quiz->courseClass);
        }

        $validated = $request->validate([
            'type' => ['required', 'in:pg,bs,isian,esai,matching'],
            'prompt' => ['required', 'string', 'min:5'],
            'options' => ['nullable', 'array'],
            'matching_pairs' => ['nullable', 'array'],
            'correct_answer' => ['nullable', 'string'],
            'points' => ['required', 'numeric', 'min:1', 'max:100'],
            'save_to_bank' => ['boolean'],
        ]);

        $options = null;
        $correctAnswer = null;

        if ($validated['type'] === 'bs') {
            $options = ['Benar', 'Salah'];
            $correctAnswer = $validated['correct_answer'] ?: 'Benar';
        } elseif ($validated['type'] === 'pg') {
            $options = array_values(array_filter(array_map('trim', $validated['options'] ?? []), fn ($v) => $v !== ''));
            if (count($options) < 2) {
                return back()->withErrors(['options' => 'Soal Pilihan Ganda minimal memiliki 2 opsi jawaban.']);
            }
            $correctAnswer = $validated['correct_answer'] ?: $options[0];
        } elseif ($validated['type'] === 'isian') {
            if (trim((string) ($validated['correct_answer'] ?? '')) === '') {
                return back()->withErrors(['correct_answer' => 'Kunci jawaban singkat wajib diisi (pisahkan variasi dengan tanda | bila perlu).']);
            }
            $correctAnswer = trim((string) $validated['correct_answer']);
        } elseif ($validated['type'] === 'matching') {
            $pairs = collect($validated['matching_pairs'] ?? [])
                ->map(fn ($p) => [
                    'left' => trim((string) ($p['left'] ?? '')),
                    'right' => trim((string) ($p['right'] ?? '')),
                ])
                ->filter(fn ($p) => $p['left'] !== '' && $p['right'] !== '')
                ->values();

            if ($pairs->count() < 2) {
                return back()->withErrors(['matching_pairs' => 'Soal Menjodohkan minimal memiliki 2 pasangan pernyataan-jawaban.']);
            }

            $pairMap = [];
            foreach ($pairs as $pair) {
                $pairMap[$pair['left']] = $pair['right'];
            }
            $options = [
                'left' => array_keys($pairMap),
                'right' => array_values($pairMap),
            ];
            $correctAnswer = json_encode($pairMap, JSON_UNESCAPED_UNICODE);
        }

        $question = QuizQuestion::query()->create([
            'quiz_id' => $quiz->id,
            'order_number' => ($quiz->questions()->max('order_number') ?? 0) + 1,
            'type' => $validated['type'],
            'prompt' => $validated['prompt'],
            'options' => $options,
            'correct_answer' => $correctAnswer,
            'points' => $validated['points'],
        ]);

        if ($request->boolean('save_to_bank') && $quiz->courseClass) {
            CourseQuestionBank::query()->create([
                'course_id' => $quiz->courseClass->course_id,
                'created_by' => $request->user()->id,
                'type' => $question->type,
                'prompt' => $question->prompt,
                'options' => $question->options,
                'correct_answer' => $question->correct_answer,
                'points' => $question->points,
                'difficulty' => 'sedang',
            ]);
        }

        return back()->with('success', 'Butir soal baru berhasil ditambahkan ke bank kuis.');
    }

    public function start(Request $request, CourseClass $courseClass, Quiz $quiz): RedirectResponse
    {
        abort_unless((int) $quiz->class_id === (int) $courseClass->id, 404);

        $user = $request->user();
        abort_unless($quiz->is_published, 403, 'Kuis belum dipublikasikan.');
        if (! $this->canManageCourseClass($user, $courseClass)) {
            abort_unless(
                $courseClass->enrollments()->where('student_id', $user->id)->where('status', 'aktif')->exists(),
                403,
                'Anda tidak terdaftar aktif pada kelas ini.'
            );
        }

        if ($quiz->opens_at && $quiz->opens_at->isFuture()) {
            return back()->withErrors(['quiz' => 'Kuis belum dibuka.']);
        }
        if ($quiz->closes_at && $quiz->closes_at->isPast()) {
            return back()->withErrors(['quiz' => 'Batas waktu pelaksanaan kuis telah berakhir.']);
        }

        if (! empty($quiz->access_code)) {
            $givenPin = strtoupper(trim((string) $request->input('access_code', '')));
            if (! hash_equals(strtoupper($quiz->access_code), $givenPin)) {
                return back()->withErrors(['access_code' => 'Kode akses (PIN) kuis tidak sesuai.']);
            }
        }

        try {
            $limitReached = DB::transaction(function () use ($quiz, $user) {
                $activeAttempt = QuizAttempt::query()
                    ->where('quiz_id', $quiz->id)
                    ->where('student_id', $user->id)
                    ->whereNull('submitted_at')
                    ->lockForUpdate()
                    ->first();

                if ($activeAttempt) {
                    return null;
                }

                $attemptCount = QuizAttempt::query()
                    ->where('quiz_id', $quiz->id)
                    ->where('student_id', $user->id)
                    ->lockForUpdate()
                    ->count();
                $maxAttempts = max(1, (int) ($quiz->max_attempts ?? 1));

                if ($attemptCount >= $maxAttempts) {
                    return $maxAttempts;
                }

                $expiresAt = now()->addMinutes($quiz->duration_minutes);
                if ($quiz->closes_at && $quiz->closes_at->lt($expiresAt)) {
                    $expiresAt = $quiz->closes_at->copy();
                }

                QuizAttempt::query()->create([
                    'quiz_id' => $quiz->id,
                    'student_id' => $user->id,
                    'attempt_number' => $attemptCount + 1,
                    'started_at' => now(),
                    'expires_at' => $expiresAt,
                    'last_autosaved_at' => now(),
                    'answers' => [],
                    'status' => 'sedang_mengerjakan',
                ]);

                return null;
            });
        } catch (UniqueConstraintViolationException) {
            $limitReached = null;
        }

        if ($limitReached !== null) {
            return back()->withErrors(['quiz' => "Batas maksimal percobaan kuis ({$limitReached}x) telah tercapai."]);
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

        if ($attempt->expires_at->isPast()) {
            $this->finalizeAttempt($attempt);
            $attempt->refresh();

            return response()->json([
                'already_submitted' => true,
                'saved_at' => ($attempt->submitted_at ?? now())->toIso8601String(),
                'remaining_seconds' => 0,
            ]);
        }

        $validated = $request->validate([
            'answers' => ['nullable', 'array'],
            'tab_switch_count' => ['nullable', 'integer', 'min:0', 'max:999'],
        ]);

        $attempt->update([
            'answers' => $validated['answers'] ?? [],
            'tab_switch_count' => max((int) $attempt->tab_switch_count, (int) ($validated['tab_switch_count'] ?? 0)),
            'last_autosaved_at' => now(),
        ]);

        return response()->json([
            'already_submitted' => false,
            'saved_at' => now()->toIso8601String(),
            'remaining_seconds' => (int) max(0, floor(now()->diffInSeconds($attempt->expires_at, false))),
        ]);
    }

    public function submit(Request $request, QuizAttempt $attempt): RedirectResponse
    {
        if ($attempt->student_id !== $request->user()->id) {
            abort(403);
        }

        if ($attempt->submitted_at) {
            return back()->with('success', 'Kuis ini sudah dikumpulkan sebelumnya.');
        }

        if ($request->has('answers') && is_array($request->input('answers')) && ! $attempt->expires_at->copy()->addSeconds(5)->isPast()) {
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
        $attempt->load('quiz.questions', 'quiz.courseClass');
        if ($attempt->quiz?->courseClass) {
            $this->authorizeClassManagement($request->user(), $attempt->quiz->courseClass, 'Anda tidak berwenang mengoreksi kuis pada kelas ini.');
        }

        $totalQuizPoints = (float) ($attempt->quiz?->questions?->sum('points') ?? 0);
        $essayMaxPoints = (float) ($attempt->quiz?->questions?->where('type', 'esai')->sum('points') ?? 0);
        if ($essayMaxPoints <= 0) {
            return back()->withErrors([
                'manual_score' => 'Kuis ini tidak memiliki soal esai untuk dinilai secara manual.',
            ]);
        }

        $validated = $request->validate([
            'manual_score' => ['required', 'numeric', 'min:0', "max:{$essayMaxPoints}"],
            'grader_feedback' => ['nullable', 'string'],
        ]);

        $rawManual = round((float) $validated['manual_score'], 2);
        $normalizedManual = $totalQuizPoints > 0
            ? round(($rawManual / $totalQuizPoints) * 100, 2)
            : $rawManual;
        $totalScore = min(100, round((float) $attempt->auto_score + $normalizedManual, 2));

        $attempt->update([
            'manual_score' => $normalizedManual,
            'total_score' => $totalScore,
            'grader_feedback' => $validated['grader_feedback'] ?? null,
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
        $earnedAuto = 0.0;
        $hasEssay = false;
        $totalQuizPoints = (float) $attempt->quiz->questions->sum('points');

        foreach ($attempt->quiz->questions as $question) {
            if ($question->type === 'esai') {
                $hasEssay = true;

                continue;
            }

            $eval = QuizImportAndAnalyticsService::scoreObjectiveQuestion(
                $question,
                $answers[(string) $question->id] ?? null
            );
            $earnedAuto += $eval['earned'];
        }

        $normalizedAuto = $totalQuizPoints > 0
            ? round(($earnedAuto / $totalQuizPoints) * 100, 2)
            : round($earnedAuto, 2);

        $attempt->update([
            'submitted_at' => now(),
            'last_autosaved_at' => now(),
            'auto_score' => $normalizedAuto,
            'total_score' => min(100, round($normalizedAuto + (float) $attempt->manual_score, 2)),
            'status' => $hasEssay ? 'perlu_koreksi_esai' : 'selesai_otomatis',
        ]);

        GradeCalculator::recalculateClass($attempt->quiz->courseClass);
    }

    public function destroyQuestion(Request $request, QuizQuestion $question): RedirectResponse
    {
        $question->loadMissing('quiz.courseClass');
        if ($question->quiz?->courseClass) {
            $this->authorizeClassManagement($request->user(), $question->quiz->courseClass);
        }

        $question->delete();

        return back()->with('success', 'Butir soal dihapus dari bank soal kuis.');
    }

    public function updateQuestion(Request $request, QuizQuestion $question): RedirectResponse
    {
        $question->loadMissing('quiz.courseClass');
        if ($question->quiz?->courseClass) {
            $this->authorizeClassManagement($request->user(), $question->quiz->courseClass);
        }

        $validated = $request->validate([
            'prompt' => ['required', 'string', 'min:5'],
            'points' => ['required', 'numeric', 'min:1', 'max:100'],
            'correct_answer' => ['nullable', 'string'],
            'options' => ['nullable', 'array'],
            'matching_pairs' => ['nullable', 'array'],
        ]);

        $nextOptions = $question->options;
        $nextCorrect = $question->type === 'esai' ? null : ($validated['correct_answer'] ?? $question->correct_answer);

        if ($question->type === 'pg' && ! empty($validated['options'])) {
            $cleanOpts = array_values(array_filter(array_map('trim', $validated['options']), fn ($v) => $v !== ''));
            if (count($cleanOpts) >= 2) {
                $nextOptions = $cleanOpts;
                if (! in_array($nextCorrect, $cleanOpts, true)) {
                    $nextCorrect = $cleanOpts[0];
                }
            }
        } elseif ($question->type === 'matching' && ! empty($validated['matching_pairs'])) {
            $pairs = collect($validated['matching_pairs'])
                ->map(fn ($p) => [
                    'left' => trim((string) ($p['left'] ?? '')),
                    'right' => trim((string) ($p['right'] ?? '')),
                ])
                ->filter(fn ($p) => $p['left'] !== '' && $p['right'] !== '')
                ->values();
            if ($pairs->count() >= 2) {
                $pairMap = [];
                foreach ($pairs as $pair) {
                    $pairMap[$pair['left']] = $pair['right'];
                }
                $nextOptions = ['left' => array_keys($pairMap), 'right' => array_values($pairMap)];
                $nextCorrect = json_encode($pairMap, JSON_UNESCAPED_UNICODE);
            }
        }

        $question->update([
            'prompt' => $validated['prompt'],
            'points' => $validated['points'],
            'options' => $nextOptions,
            'correct_answer' => $nextCorrect,
        ]);

        return back()->with('success', 'Butir soal kuis diperbarui.');
    }

    public function exportAttempts(Request $request, Quiz $quiz): HttpResponse
    {
        $quiz->load('courseClass');
        if ($quiz->courseClass) {
            $this->authorizeClassManagement($request->user(), $quiz->courseClass, 'Anda tidak berwenang mengekspor hasil kuis kelas ini.');
        }
        $format = strtolower((string) $request->query('format', 'csv'));
        $attempts = QuizAttempt::query()
            ->with('student:id,name,identifier')
            ->where('quiz_id', $quiz->id)
            ->orderBy('student_id')
            ->get();

        $headersRow = ['NIM', 'Nama Mahasiswa', 'Status', 'Skor PG/BS', 'Skor Esai', 'Total Skor', 'Waktu Selesai'];
        $rows = [];
        foreach ($attempts as $att) {
            $rows[] = [
                $att->student?->identifier ?? '-',
                $att->student?->name ?? '-',
                $att->status,
                (float) $att->auto_score,
                (float) $att->manual_score,
                (float) $att->total_score,
                $att->submitted_at?->toIso8601String() ?? 'Belum Selesai',
            ];
        }

        $baseName = 'Hasil_Kuis_'.str()->slug($quiz->title).'_'.now()->format('Ymd');
        if ($format === 'xlsx') {
            $xlsx = SimpleXlsxWriter::build('Hasil Kuis', array_merge([$headersRow], $rows));

            return response($xlsx, 200, [
                'Content-Type' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                'Content-Disposition' => "attachment; filename=\"{$baseName}.xlsx\"",
            ]);
        }

        $csv = CsvExportHelper::build($headersRow, $rows);

        return response($csv, 200, [
            'Content-Type' => 'text/csv; charset=UTF-8',
            'Content-Disposition' => "attachment; filename=\"{$baseName}.csv\"",
        ]);
    }

    public function updateQuiz(Request $request, Quiz $quiz): RedirectResponse
    {
        $quiz->loadMissing('courseClass');
        if ($quiz->courseClass) {
            $this->authorizeClassManagement($request->user(), $quiz->courseClass);
        }

        $validated = $request->validate([
            'title' => ['required', 'string', 'max:200'],
            'instructions' => ['nullable', 'string'],
            'duration_minutes' => ['required', 'integer', 'min:5', 'max:180'],
            'opens_at' => ['nullable', 'date'],
            'closes_at' => ['nullable', 'date', 'after:opens_at'],
            'is_published' => ['boolean'],
            'shuffle_questions' => ['boolean'],
            'shuffle_options' => ['boolean'],
            'max_attempts' => ['nullable', 'integer', 'min:1', 'max:5'],
            'show_answers_after_submit' => ['boolean'],
            'access_code' => ['nullable', 'string', 'max:16'],
        ]);

        $quiz->update([
            'title' => $validated['title'],
            'instructions' => ($validated['instructions'] ?? null) ?: $quiz->instructions,
            'duration_minutes' => $validated['duration_minutes'],
            'opens_at' => $validated['opens_at'] ?? $quiz->opens_at,
            'closes_at' => $validated['closes_at'] ?? $quiz->closes_at,
            'is_published' => (bool) ($validated['is_published'] ?? $quiz->is_published),
            'shuffle_questions' => (bool) ($validated['shuffle_questions'] ?? $quiz->shuffle_questions),
            'shuffle_options' => (bool) ($validated['shuffle_options'] ?? $quiz->shuffle_options),
            'max_attempts' => (int) ($validated['max_attempts'] ?? $quiz->max_attempts ?? 1),
            'show_answers_after_submit' => array_key_exists('show_answers_after_submit', $validated)
                ? (bool) $validated['show_answers_after_submit']
                : (bool) $quiz->show_answers_after_submit,
            'access_code' => array_key_exists('access_code', $validated)
                ? (! empty($validated['access_code']) ? strtoupper(trim($validated['access_code'])) : null)
                : $quiz->access_code,
        ]);

        if ($quiz->courseClass) {
            GradeCalculator::recalculateClass($quiz->courseClass);
        }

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
        $quiz->loadMissing('courseClass');
        $courseClass = $quiz->courseClass;
        if ($courseClass) {
            $this->authorizeClassManagement($request->user(), $courseClass);
        }

        $classId = $quiz->class_id;
        $title = $quiz->title;
        $quiz->delete();

        if ($courseClass) {
            GradeCalculator::recalculateClass($courseClass);
        }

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

    public function importQuestions(Request $request, Quiz $quiz): RedirectResponse
    {
        $quiz->loadMissing('courseClass');
        if ($quiz->courseClass) {
            $this->authorizeClassManagement($request->user(), $quiz->courseClass);
        }

        $rawText = '';
        if ($request->hasFile('import_file')) {
            $request->validate(['import_file' => ['file', 'max:2048', 'mimes:csv,txt']]);
            $rawText = (string) file_get_contents($request->file('import_file')->getRealPath());
        } else {
            $validated = $request->validate([
                'raw_text' => ['required', 'string', 'min:10'],
                'default_points' => ['nullable', 'numeric', 'min:1', 'max:100'],
                'save_to_bank' => ['boolean'],
            ]);
            $rawText = $validated['raw_text'];
        }

        $defaultPoints = (float) $request->input('default_points', 20);
        $parsed = QuizImportAndAnalyticsService::parseQuestionText($rawText, $defaultPoints);

        if ($parsed === []) {
            return back()->withErrors([
                'raw_text' => 'Tidak ada butir soal valid yang berhasil dikenali. Gunakan format Aiken atau CSV.',
            ]);
        }

        $nextOrder = ($quiz->questions()->max('order_number') ?? 0) + 1;
        $saveToBank = $request->boolean('save_to_bank');

        foreach ($parsed as $item) {
            QuizQuestion::query()->create([
                'quiz_id' => $quiz->id,
                'order_number' => $nextOrder++,
                'type' => $item['type'],
                'prompt' => $item['prompt'],
                'options' => $item['options'],
                'correct_answer' => $item['correct_answer'],
                'points' => $item['points'],
            ]);

            if ($saveToBank && $quiz->courseClass) {
                CourseQuestionBank::query()->create([
                    'course_id' => $quiz->courseClass->course_id,
                    'created_by' => $request->user()->id,
                    'type' => $item['type'],
                    'prompt' => $item['prompt'],
                    'options' => $item['options'],
                    'correct_answer' => $item['correct_answer'],
                    'points' => $item['points'],
                    'difficulty' => 'sedang',
                ]);
            }
        }

        AuditLogger::log(
            'QUIZ_QUESTIONS_IMPORTED',
            'Mengimpor '.count($parsed)." butir soal ke kuis \"{$quiz->title}\".",
            $request->user(),
            'Quiz',
            $quiz->id,
            ['count' => count($parsed), 'saved_to_bank' => $saveToBank],
            $request
        );

        return back()->with('success', count($parsed).' butir soal berhasil diimpor ke kuis.');
    }

    public function importFromBank(Request $request, Quiz $quiz): RedirectResponse
    {
        $quiz->loadMissing('courseClass');
        if ($quiz->courseClass) {
            $this->authorizeClassManagement($request->user(), $quiz->courseClass);
        }

        $validated = $request->validate([
            'bank_ids' => ['required', 'array', 'min:1'],
            'bank_ids.*' => ['integer'],
        ]);

        $items = CourseQuestionBank::query()
            ->where('course_id', $quiz->courseClass?->course_id)
            ->whereIn('id', $validated['bank_ids'])
            ->get();

        if ($items->isEmpty()) {
            return back()->with('error', 'Butir Bank Soal yang dipilih tidak ditemukan untuk mata kuliah ini.');
        }

        $nextOrder = ($quiz->questions()->max('order_number') ?? 0) + 1;
        foreach ($items as $bankItem) {
            QuizQuestion::query()->create([
                'quiz_id' => $quiz->id,
                'order_number' => $nextOrder++,
                'type' => $bankItem->type,
                'prompt' => $bankItem->prompt,
                'options' => $bankItem->options,
                'correct_answer' => $bankItem->correct_answer,
                'points' => $bankItem->points,
            ]);
        }

        return back()->with('success', $items->count().' butir soal disalin dari Bank Soal mata kuliah.');
    }

    public function pushQuestionToBank(Request $request, QuizQuestion $question): RedirectResponse
    {
        $question->loadMissing('quiz.courseClass');
        if ($question->quiz?->courseClass) {
            $this->authorizeClassManagement($request->user(), $question->quiz->courseClass);
        }

        CourseQuestionBank::query()->create([
            'course_id' => $question->quiz->courseClass->course_id,
            'created_by' => $request->user()->id,
            'type' => $question->type,
            'prompt' => $question->prompt,
            'options' => $question->options,
            'correct_answer' => $question->correct_answer,
            'points' => $question->points,
            'difficulty' => 'sedang',
        ]);

        return back()->with('success', 'Butir soal disimpan ke Bank Soal mata kuliah untuk digunakan lintas semester.');
    }

    public function storeBankQuestion(Request $request, CourseClass $courseClass): RedirectResponse
    {
        $this->authorizeClassManagement($request->user(), $courseClass);

        $validated = $request->validate([
            'type' => ['required', 'in:pg,bs,isian,esai,matching'],
            'prompt' => ['required', 'string', 'min:5'],
            'options' => ['nullable', 'array'],
            'correct_answer' => ['nullable', 'string'],
            'points' => ['required', 'numeric', 'min:1', 'max:100'],
            'difficulty' => ['nullable', 'in:mudah,sedang,sulit'],
        ]);

        CourseQuestionBank::query()->create([
            'course_id' => $courseClass->course_id,
            'created_by' => $request->user()->id,
            'type' => $validated['type'],
            'prompt' => $validated['prompt'],
            'options' => $validated['options'] ?? null,
            'correct_answer' => $validated['type'] === 'esai' ? null : ($validated['correct_answer'] ?? null),
            'points' => $validated['points'],
            'difficulty' => $validated['difficulty'] ?? 'sedang',
        ]);

        return back()->with('success', 'Butir soal ditambahkan ke Bank Soal mata kuliah.');
    }

    public function destroyBankQuestion(Request $request, CourseQuestionBank $bankQuestion): RedirectResponse
    {
        $user = $request->user();
        $canManageCourse = $user->hasPermission('academic.manage')
            || $bankQuestion->created_by === $user->id
            || CourseClass::query()->where('course_id', $bankQuestion->course_id)->where('dosen_id', $user->id)->exists();

        abort_unless($canManageCourse, 403, 'Anda tidak berwenang menghapus item Bank Soal ini.');

        $bankQuestion->delete();

        return back()->with('success', 'Butir soal dihapus dari Bank Soal mata kuliah.');
    }

    /**
     * Deterministically shuffle items per student using CRC32 hash keys without mutating global RNG.
     *
     * @template T
     *
     * @param  array<int, T>  $items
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
