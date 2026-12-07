<?php

namespace App\Services;

use App\Models\Quiz;
use App\Models\QuizAttempt;
use App\Models\QuizQuestion;
use Illuminate\Support\Collection;

class QuizImportAndAnalyticsService
{
    /**
     * Evaluate an objective quiz question (pg, bs, isian, matching) and return points earned.
     *
     * @return array{earned: float, is_full_correct: bool, answered: bool}
     */
    public static function scoreObjectiveQuestion(QuizQuestion $question, mixed $rawGiven): array
    {
        if ($question->type === 'esai') {
            $answered = is_string($rawGiven) && trim($rawGiven) !== '';

            return ['earned' => 0.0, 'is_full_correct' => false, 'answered' => $answered];
        }

        $expectedRaw = trim((string) ($question->correct_answer ?? ''));
        if ($expectedRaw === '') {
            return ['earned' => 0.0, 'is_full_correct' => false, 'answered' => false];
        }

        if ($question->type === 'matching') {
            $expectedMap = json_decode($expectedRaw, true);
            $givenMap = is_array($rawGiven)
                ? $rawGiven
                : (is_string($rawGiven) && $rawGiven !== '' ? json_decode($rawGiven, true) : null);

            if (! is_array($expectedMap) || $expectedMap === []) {
                return ['earned' => 0.0, 'is_full_correct' => false, 'answered' => false];
            }

            if (! is_array($givenMap) || $givenMap === []) {
                return ['earned' => 0.0, 'is_full_correct' => false, 'answered' => false];
            }

            $matched = 0;
            $hasAnySelection = false;
            foreach ($expectedMap as $left => $right) {
                $givenVal = trim((string) ($givenMap[$left] ?? ''));
                if ($givenVal !== '') {
                    $hasAnySelection = true;
                }
                if ($givenVal !== '' && strcasecmp($givenVal, trim((string) $right)) === 0) {
                    $matched++;
                }
            }

            $totalPairs = count($expectedMap);
            $ratio = $totalPairs > 0 ? $matched / $totalPairs : 0.0;

            return [
                'earned' => round((float) $question->points * $ratio, 2),
                'is_full_correct' => $matched === $totalPairs,
                'answered' => $hasAnySelection,
            ];
        }

        $given = is_string($rawGiven) || is_numeric($rawGiven) ? trim((string) $rawGiven) : '';
        if ($given === '') {
            return ['earned' => 0.0, 'is_full_correct' => false, 'answered' => false];
        }

        $acceptedList = $question->type === 'isian'
            ? array_filter(array_map('trim', explode('|', $expectedRaw)), fn (string $v) => $v !== '')
            : [$expectedRaw];

        foreach ($acceptedList as $accepted) {
            if (strcasecmp($given, $accepted) === 0) {
                return [
                    'earned' => (float) $question->points,
                    'is_full_correct' => true,
                    'answered' => true,
                ];
            }
        }

        return ['earned' => 0.0, 'is_full_correct' => false, 'answered' => true];
    }

    /**
     * Parse Aiken or CSV quiz question text into normalized question payload arrays.
     *
     * @return array<int, array{type: string, prompt: string, options: array<mixed>|null, correct_answer: string|null, points: float}>
     */
    public static function parseQuestionText(string $rawText, float $defaultPoints = 20.0): array
    {
        $normalized = str_replace(["\r\n", "\r"], "\n", trim($rawText));
        if ($normalized === '') {
            return [];
        }

        // Auto-detect Aiken format via "ANSWER:" directive lines
        if (preg_match('/^ANSWER\s*:/im', $normalized) === 1) {
            return self::parseAiken($normalized, $defaultPoints);
        }

        return self::parseCsv($normalized, $defaultPoints);
    }

    /**
     * @return array<int, array{type: string, prompt: string, options: array<mixed>|null, correct_answer: string|null, points: float}>
     */
    private static function parseAiken(string $text, float $defaultPoints): array
    {
        $lines = explode("\n", $text);
        $parsed = [];
        $promptLines = [];
        $optionsMap = [];

        foreach ($lines as $rawLine) {
            $line = trim($rawLine);
            if ($line === '') {
                continue;
            }

            if (preg_match('/^ANSWER\s*:\s*([A-Z])$/i', $line, $m) === 1) {
                $letter = strtoupper($m[1]);
                $prompt = trim(implode(' ', $promptLines));
                $options = array_values($optionsMap);
                $correct = $optionsMap[$letter] ?? ($options[0] ?? null);

                if ($prompt !== '' && count($options) >= 2 && $correct !== null) {
                    $parsed[] = [
                        'type' => 'pg',
                        'prompt' => $prompt,
                        'options' => $options,
                        'correct_answer' => $correct,
                        'points' => $defaultPoints,
                    ];
                }

                $promptLines = [];
                $optionsMap = [];

                continue;
            }

            if (preg_match('/^([A-Z])[.)]\s+(.+)$/', $line, $m) === 1) {
                $optionsMap[strtoupper($m[1])] = trim($m[2]);

                continue;
            }

            $promptLines[] = $line;
        }

        return $parsed;
    }

    /**
     * @return array<int, array{type: string, prompt: string, options: array<mixed>|null, correct_answer: string|null, points: float}>
     */
    private static function parseCsv(string $text, float $defaultPoints): array
    {
        $rows = array_values(array_filter(explode("\n", $text), fn (string $l) => trim($l) !== ''));
        $parsed = [];

        foreach ($rows as $idx => $rowLine) {
            $cols = array_map('trim', str_getcsv($rowLine));
            if ($idx === 0 && isset($cols[0]) && in_array(strtolower($cols[0]), ['type', 'tipe'], true)) {
                continue;
            }

            $type = strtolower((string) ($cols[0] ?? 'pg'));
            $prompt = (string) ($cols[1] ?? '');
            $optRaw = (string) ($cols[2] ?? '');
            $answerRaw = (string) ($cols[3] ?? '');
            $points = isset($cols[4]) && is_numeric($cols[4]) && (float) $cols[4] > 0
                ? (float) $cols[4]
                : $defaultPoints;

            if ($prompt === '' || ! in_array($type, ['pg', 'bs', 'isian', 'esai', 'matching'], true)) {
                continue;
            }

            $options = null;
            $correct = $answerRaw !== '' ? $answerRaw : null;

            if ($type === 'bs') {
                $options = ['Benar', 'Salah'];
                $correct = strcasecmp($answerRaw, 'Salah') === 0 ? 'Salah' : 'Benar';
            } elseif ($type === 'pg') {
                $options = array_values(array_filter(array_map('trim', explode('|', $optRaw)), fn ($v) => $v !== ''));
                if (count($options) < 2) {
                    continue;
                }
                if ($correct === null) {
                    $correct = $options[0];
                }
            } elseif ($type === 'matching') {
                $pairMap = self::parseMatchingPairs($answerRaw !== '' ? $answerRaw : $optRaw);
                if (count($pairMap) < 2) {
                    continue;
                }
                $options = [
                    'left' => array_keys($pairMap),
                    'right' => array_values($pairMap),
                ];
                $correct = json_encode($pairMap, JSON_UNESCAPED_UNICODE);
            } elseif ($type === 'esai') {
                $correct = null;
            }

            $parsed[] = [
                'type' => $type,
                'prompt' => $prompt,
                'options' => $options,
                'correct_answer' => $correct,
                'points' => $points,
            ];
        }

        return $parsed;
    }

    /**
     * Parse either JSON object or "Left=Right|Left2=Right2" string into associative pairs.
     *
     * @return array<string, string>
     */
    private static function parseMatchingPairs(string $raw): array
    {
        $trimmed = trim($raw);
        if (str_starts_with($trimmed, '{')) {
            $decoded = json_decode($trimmed, true);
            if (is_array($decoded)) {
                $clean = [];
                foreach ($decoded as $k => $v) {
                    if (trim((string) $k) !== '' && trim((string) $v) !== '') {
                        $clean[trim((string) $k)] = trim((string) $v);
                    }
                }

                return $clean;
            }
        }

        $pairs = [];
        foreach (explode('|', $trimmed) as $chunk) {
            $parts = preg_split('/\s*(?:=>|=|:)\s*/', trim($chunk), 2);
            if (is_array($parts) && count($parts) === 2 && trim($parts[0]) !== '' && trim($parts[1]) !== '') {
                $pairs[trim($parts[0])] = trim($parts[1]);
            }
        }

        return $pairs;
    }

    /**
     * Compute Classical Test Theory item difficulty (p) and upper/lower 27% discrimination (D).
     *
     * @param  Collection<int, QuizAttempt>  $submittedAttempts
     * @return array<int, array{
     *     question_id: int,
     *     order_number: int,
     *     type: string,
     *     prompt: string,
     *     points: float,
     *     responses_count: int,
     *     blank_count: int,
     *     difficulty_index: float|null,
     *     difficulty_label: string,
     *     discrimination_index: float|null,
     *     discrimination_label: string
     * }>
     */
    public static function computeItemAnalysis(Quiz $quiz, Collection $submittedAttempts): array
    {
        $sorted = $submittedAttempts->sortByDesc(fn (QuizAttempt $a) => (float) $a->total_score)->values();
        $totalCount = $sorted->count();
        $cohortSize = $totalCount >= 4 ? max(1, (int) round($totalCount * 0.27)) : 0;
        $upper = $cohortSize > 0 ? $sorted->take($cohortSize) : collect();
        $lower = $cohortSize > 0 ? $sorted->slice(max(0, $totalCount - $cohortSize), $cohortSize) : collect();

        $results = [];

        foreach ($quiz->questions as $question) {
            if ($question->type === 'esai') {
                $blank = $sorted->filter(function (QuizAttempt $att) use ($question) {
                    $ans = $att->answers[(string) $question->id] ?? '';

                    return trim((string) $ans) === '';
                })->count();

                $results[] = [
                    'question_id' => $question->id,
                    'order_number' => $question->order_number,
                    'type' => $question->type,
                    'prompt' => $question->prompt,
                    'points' => (float) $question->points,
                    'responses_count' => $totalCount,
                    'blank_count' => $blank,
                    'difficulty_index' => null,
                    'difficulty_label' => 'Koreksi Manual',
                    'discrimination_index' => null,
                    'discrimination_label' => 'Koreksi Manual',
                ];

                continue;
            }

            $sumRatio = 0.0;
            $blankCount = 0;
            $qPoints = max(0.01, (float) $question->points);

            foreach ($sorted as $att) {
                $eval = self::scoreObjectiveQuestion($question, $att->answers[(string) $question->id] ?? null);
                if (! $eval['answered']) {
                    $blankCount++;
                }
                $sumRatio += min(1.0, $eval['earned'] / $qPoints);
            }

            $p = $totalCount > 0 ? round($sumRatio / $totalCount, 2) : null;
            $diffLabel = match (true) {
                $p === null => 'Belum Ada Data',
                $p >= 0.70 => 'Mudah',
                $p >= 0.30 => 'Sedang',
                default => 'Sulit',
            };

            $disc = null;
            $discLabel = 'Min. 4 Peserta';
            if ($cohortSize > 0) {
                $upperMean = $upper->avg(function (QuizAttempt $att) use ($question, $qPoints) {
                    $eval = self::scoreObjectiveQuestion($question, $att->answers[(string) $question->id] ?? null);

                    return min(1.0, $eval['earned'] / $qPoints);
                });
                $lowerMean = $lower->avg(function (QuizAttempt $att) use ($question, $qPoints) {
                    $eval = self::scoreObjectiveQuestion($question, $att->answers[(string) $question->id] ?? null);

                    return min(1.0, $eval['earned'] / $qPoints);
                });
                $disc = round((float) $upperMean - (float) $lowerMean, 2);
                $discLabel = match (true) {
                    $disc >= 0.40 => 'Sangat Baik',
                    $disc >= 0.30 => 'Baik',
                    $disc >= 0.20 => 'Cukup',
                    default => 'Perlu Revisi',
                };
            }

            $results[] = [
                'question_id' => $question->id,
                'order_number' => $question->order_number,
                'type' => $question->type,
                'prompt' => $question->prompt,
                'points' => (float) $question->points,
                'responses_count' => $totalCount,
                'blank_count' => $blankCount,
                'difficulty_index' => $p,
                'difficulty_label' => $diffLabel,
                'discrimination_index' => $disc,
                'discrimination_label' => $discLabel,
            ];
        }

        return $results;
    }
}
