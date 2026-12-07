<?php

namespace App\Services;

use App\Models\CourseClass;
use App\Models\Grade;
use App\Models\Program;
use App\Models\ProgramLo;
use Illuminate\Support\Collection;

class ObeCplService
{
    /**
     * Build a Kaprodi/Admin matrix mapping each Program LO (CPL) to active classes/courses.
     *
     * @return array<int, array<string, mixed>>
     */
    public static function buildProgramMatrix(?int $programId = null): array
    {
        $programs = Program::query()
            ->when($programId, fn ($q) => $q->where('id', $programId))
            ->with(['los' => fn ($q) => $q->orderBy('code'), 'kaprodi:id,name'])
            ->orderBy('code')
            ->get();

        $activeClasses = CourseClass::query()
            ->with(['course:id,program_id,code,name', 'rps:id,class_id,status,cpmk', 'dosen:id,name'])
            ->where('is_active', true)
            ->when($programId, fn ($q) => $q->whereHas('course', fn ($cq) => $cq->where('program_id', $programId)))
            ->get();

        $classesByProgram = $activeClasses->groupBy(fn (CourseClass $c) => $c->course?->program_id);

        return $programs->map(function (Program $program) use ($classesByProgram) {
            /** @var Collection<int, CourseClass> $progClasses */
            $progClasses = $classesByProgram->get($program->id, collect());

            $loRows = $program->los->map(function (ProgramLo $lo) use ($progClasses) {
                $mappedClasses = [];
                foreach ($progClasses as $cls) {
                    $cpmkItems = is_array($cls->rps?->cpmk) ? $cls->rps->cpmk : [];
                    $matchedCpmks = [];
                    foreach ($cpmkItems as $item) {
                        $cplCodes = is_array($item['cpl_codes'] ?? null) ? $item['cpl_codes'] : [];
                        if (in_array($lo->code, $cplCodes, true)) {
                            $matchedCpmks[] = (string) ($item['code'] ?? 'CPMK');
                        }
                    }
                    if ($matchedCpmks !== []) {
                        $mappedClasses[] = [
                            'class_id' => $cls->id,
                            'class_code' => $cls->code,
                            'course_code' => $cls->course?->code ?? '-',
                            'course_name' => $cls->course?->name ?? '-',
                            'rps_status' => $cls->rps?->status ?? 'draf',
                            'cpmk_codes' => array_values(array_unique($matchedCpmks)),
                        ];
                    }
                }

                return [
                    'id' => $lo->id,
                    'code' => $lo->code,
                    'description' => $lo->description,
                    'mapped_count' => count($mappedClasses),
                    'mapped_classes' => $mappedClasses,
                    'is_covered' => count($mappedClasses) > 0,
                ];
            })->values()->all();

            $covered = collect($loRows)->where('is_covered', true)->count();

            return [
                'program_id' => $program->id,
                'program_code' => $program->code,
                'program_name' => "{$program->degree} {$program->name}",
                'kaprodi_name' => $program->kaprodi?->name ?? '-',
                'total_los' => count($loRows),
                'covered_los' => $covered,
                'coverage_percent' => count($loRows) > 0 ? (int) round(($covered / count($loRows)) * 100) : 0,
                'los' => $loRows,
            ];
        })->values()->all();
    }

    /**
     * Aggregate a student's published grades into per-CPL OBE attainment scores.
     *
     * @param  Collection<int, Grade>  $grades
     * @return array<int, array<string, mixed>>
     */
    public static function buildStudentCplAttainment(Collection $grades, ?string $prodi = null): array
    {
        $losByCode = ProgramLo::query()
            ->with('program:id,code,name,degree')
            ->orderBy('code')
            ->get()
            ->keyBy('code');

        $buckets = [];
        foreach ($grades as $g) {
            if (! $g->is_published) {
                continue;
            }
            $cpmkList = is_array($g->courseClass?->rps?->cpmk) ? $g->courseClass->rps->cpmk : [];
            $codesInClass = collect($cpmkList)
                ->flatMap(fn ($item) => is_array($item['cpl_codes'] ?? null) ? $item['cpl_codes'] : [])
                ->filter()
                ->unique()
                ->values();

            foreach ($codesInClass as $code) {
                if (! isset($buckets[$code])) {
                    $lo = $losByCode->get($code);
                    $buckets[$code] = [
                        'code' => $code,
                        'description' => $lo?->description ?? 'Capaian Pembelajaran Lulusan',
                        'program_code' => $lo?->program?->code ?? '-',
                        'scores' => [],
                        'courses' => [],
                    ];
                }
                $buckets[$code]['scores'][] = (float) $g->final_score;
                $buckets[$code]['courses'][] = $g->courseClass?->course?->code ?? $g->courseClass?->code ?? '-';
            }
        }

        return collect($buckets)->map(function (array $bucket) {
            $avg = count($bucket['scores']) > 0
                ? round(array_sum($bucket['scores']) / count($bucket['scores']), 1)
                : 0.0;

            return [
                'code' => $bucket['code'],
                'description' => $bucket['description'],
                'program_code' => $bucket['program_code'],
                'avg_score' => $avg,
                'courses_count' => count(array_unique($bucket['courses'])),
                'courses' => array_values(array_unique($bucket['courses'])),
                'status' => $avg >= 70 ? 'tercapai' : ($avg >= 55 ? 'cukup' : 'perlu_perbaikan'),
            ];
        })->sortBy('code')->values()->all();
    }
}
