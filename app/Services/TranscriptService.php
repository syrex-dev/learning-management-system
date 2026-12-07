<?php

namespace App\Services;

use App\Models\Grade;
use App\Models\GradeScale;
use App\Models\User;
use Illuminate\Support\Collection;

class TranscriptService
{
    /**
     * Build student semester & cumulative transcript portfolio with verified HMAC checksum.
     *
     * @param  Collection<int, GradeScale>  $scales
     * @return array<string, mixed>
     */
    public static function buildStudentPortfolio(User $user, Collection $scales): array
    {
        $grades = Grade::query()
            ->with([
                'courseClass.course',
                'courseClass.period:id,code,name,is_active,min_attendance_percent',
                'courseClass.dosen:id,name',
                'courseClass.rps:id,class_id,weights,cpmk',
            ])
            ->where('student_id', $user->id)
            ->get();

        $scaleMap = $scales->keyBy('letter');
        $totalSks = 0;
        $publishedSks = 0;
        $weightedPoints = 0.0;
        $publishedCount = 0;
        $passedSks = 0;

        foreach ($grades as $g) {
            $sks = (int) ($g->courseClass?->course?->sks ?? 0);
            $totalSks += $sks;
            if ($g->is_published) {
                $gp = (float) ($scaleMap->get($g->letter_grade)?->grade_point ?? 0);
                $publishedSks += $sks;
                $weightedPoints += $gp * $sks;
                $publishedCount++;
                if ($gp >= 1.0) {
                    $passedSks += $sks;
                }
            }
        }

        $publishedGrades = $grades->where('is_published', true);
        $ips = $publishedSks > 0 ? round($weightedPoints / $publishedSks, 2) : 0.00;
        $obeSummary = [
            'avg_presensi' => $grades->count() > 0 ? round((float) $grades->avg('presensi_score'), 1) : 0,
            'avg_tugas' => $grades->count() > 0 ? round((float) $grades->avg('tugas_score'), 1) : 0,
            'avg_kuis' => $grades->count() > 0 ? round((float) $grades->avg('kuis_score'), 1) : 0,
            'avg_uts' => $publishedGrades->count() > 0 ? round((float) $publishedGrades->avg('uts_score'), 1) : 0,
            'avg_uas' => $publishedGrades->count() > 0 ? round((float) $publishedGrades->avg('uas_score'), 1) : 0,
        ];

        $sanitizedGrades = $grades->map(function (Grade $g) {
            $row = $g->toArray();
            $threshold = (int) ($g->courseClass?->period?->min_attendance_percent ?? 75);
            $row['min_attendance_percent'] = $threshold;
            $row['eligible_uas'] = (float) $g->presensi_score >= $threshold;
            if (! $g->is_published) {
                $row['uts_score'] = null;
                $row['uas_score'] = null;
                $row['final_score'] = null;
                $row['letter_grade'] = '-';
            }

            return $row;
        })->values();

        $periodTranscripts = $grades
            ->groupBy(fn (Grade $g) => $g->courseClass?->period?->code ?? 'PERIODE-AKTIF')
            ->sortKeysDesc()
            ->map(function ($periodGrades, string $periodCode) use ($scaleMap) {
                $firstPeriod = $periodGrades->first()?->courseClass?->period;
                $pSks = 0;
                $pPubSks = 0;
                $pWeighted = 0.0;

                $items = $periodGrades->map(function (Grade $g) use (&$pSks, &$pPubSks, &$pWeighted, $scaleMap) {
                    $sks = (int) ($g->courseClass?->course?->sks ?? 0);
                    $pSks += $sks;
                    $gp = $g->is_published ? (float) ($scaleMap->get($g->letter_grade)?->grade_point ?? 0) : null;
                    if ($g->is_published) {
                        $pPubSks += $sks;
                        $pWeighted += ($gp ?? 0) * $sks;
                    }

                    return [
                        'id' => $g->id,
                        'course_code' => $g->courseClass?->course?->code ?? $g->courseClass?->code ?? '-',
                        'course_name' => $g->courseClass?->course?->name ?? '-',
                        'sks' => $sks,
                        'final_score' => $g->is_published ? (float) $g->final_score : null,
                        'letter_grade' => $g->is_published ? $g->letter_grade : '-',
                        'grade_point' => $gp,
                        'is_published' => (bool) $g->is_published,
                    ];
                })->values();

                return [
                    'period_code' => $periodCode,
                    'period_name' => $firstPeriod?->name ?? $periodCode,
                    'is_active' => (bool) ($firstPeriod?->is_active ?? false),
                    'total_sks' => $pSks,
                    'published_sks' => $pPubSks,
                    'ips' => $pPubSks > 0 ? round($pWeighted / $pPubSks, 2) : 0.00,
                    'courses' => $items,
                ];
            })
            ->values();

        $documentChecksum = self::computeChecksum($user, $ips, $totalSks, $grades->count());

        return [
            'studentGrades' => $sanitizedGrades,
            'documentChecksum' => $documentChecksum,
            'ipsSummary' => [
                'ips' => $ips,
                'total_sks' => $totalSks,
                'published_sks' => $publishedSks,
                'published_count' => $publishedCount,
                'total_courses' => $grades->count(),
            ],
            'cumulativeSummary' => [
                'ipk' => $ips,
                'total_sks' => $totalSks,
                'published_sks' => $publishedSks,
                'passed_sks' => $passedSks,
                'total_courses' => $grades->count(),
            ],
            'periodTranscripts' => $periodTranscripts,
            'obeSummary' => $obeSummary,
            'cplAttainment' => ObeCplService::buildStudentCplAttainment($grades, $user->prodi),
        ];
    }

    public static function computeChecksum(User $user, float $ipk, int $totalSks, int $coursesCount): string
    {
        return strtoupper(substr(hash_hmac(
            'sha256',
            "TRANSKRIP|{$user->id}|{$user->identifier}|{$ipk}|{$totalSks}|{$coursesCount}",
            (string) config('app.key', 'poltekmi-lms-key')
        ), 0, 12));
    }
}
