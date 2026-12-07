<?php

namespace App\Services;

use App\Models\Submission;
use Illuminate\Support\Collection;

class TextSimilarityService
{
    /**
     * Compute pairwise 3-gram word shingle Jaccard similarity across text submissions.
     *
     * @param  Collection<int, Submission>  $submissions
     * @return array<int, array{max_similarity: int, matched_student: string|null, matched_identifier: string|null}>
     */
    public static function analyzeSubmissions(Collection $submissions): array
    {
        $shinglesById = [];
        $metaById = [];

        foreach ($submissions as $sub) {
            $raw = trim((string) ($sub->text_answer ?? ''));
            if ($raw === '') {
                continue;
            }

            $shingles = self::buildShingles($raw, 3);
            if ($shingles === []) {
                continue;
            }

            $shinglesById[$sub->id] = $shingles;
            $metaById[$sub->id] = [
                'student_id' => $sub->student_id,
                'name' => $sub->student?->name ?? 'Mahasiswa',
                'identifier' => $sub->student?->identifier ?? '-',
            ];
        }

        $results = [];
        $ids = array_keys($shinglesById);

        foreach ($ids as $idA) {
            $bestRatio = 0.0;
            $bestMatch = null;
            $setA = $shinglesById[$idA];

            foreach ($ids as $idB) {
                if ($idA === $idB) {
                    continue;
                }
                if (($metaById[$idA]['student_id'] ?? null) === ($metaById[$idB]['student_id'] ?? null)) {
                    continue;
                }

                $setB = $shinglesById[$idB];
                $intersection = count(array_intersect_key($setA, $setB));
                if ($intersection === 0) {
                    continue;
                }
                $union = count($setA) + count($setB) - $intersection;
                $ratio = $union > 0 ? ($intersection / $union) : 0.0;

                if ($ratio > $bestRatio) {
                    $bestRatio = $ratio;
                    $bestMatch = $metaById[$idB];
                }
            }

            $results[$idA] = [
                'max_similarity' => (int) round($bestRatio * 100),
                'matched_student' => $bestMatch ? $bestMatch['name'] : null,
                'matched_identifier' => $bestMatch ? $bestMatch['identifier'] : null,
            ];
        }

        return $results;
    }

    /**
     * @return array<string, true>
     */
    private static function buildShingles(string $text, int $n = 3): array
    {
        $clean = mb_strtolower(strip_tags($text));
        $clean = preg_replace('/[^\p{L}\p{N}\s]+/u', ' ', $clean) ?? '';
        $words = array_values(array_filter(preg_split('/\s+/u', trim($clean)) ?: [], fn (string $w) => $w !== ''));

        $count = count($words);
        if ($count === 0) {
            return [];
        }

        if ($count < $n) {
            return [implode(' ', $words) => true];
        }

        $shingles = [];
        for ($i = 0; $i <= $count - $n; $i++) {
            $shingle = implode(' ', array_slice($words, $i, $n));
            $shingles[$shingle] = true;
        }

        return $shingles;
    }
}
