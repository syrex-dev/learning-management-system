<?php

namespace App\Http\Controllers;

use App\Models\CourseClass;
use App\Models\CourseEvaluation;
use App\Models\Program;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\CsvExportHelper;
use App\Services\SimpleXlsxWriter;
use Illuminate\Http\Request;
use Illuminate\Http\Response as HttpResponse;
use Inertia\Inertia;
use Inertia\Response;

class EvaluationController extends Controller
{
    public function index(Request $request): Response
    {
        $user = $request->user();
        $isStudentView = $this->isStudentScoped($user);
        $canViewSummary = $this->canViewRecapSummary($user, $isStudentView);

        $classes = $this->scopeClassQueryForUser(
            CourseClass::query()
                ->with([
                    'course.program:id,code,name,degree',
                    'period:id,code,name,is_active',
                    'dosen:id,name,identifier',
                ])
                ->withCount(['enrollments as enrolled_count' => fn ($q) => $q->where('status', 'aktif')])
                ->where('is_active', true)
                ->orderBy('code'),
            $user
        )->get();

        $classIds = $classes->pluck('id');

        if ($isStudentView) {
            $myEvals = $classIds->isNotEmpty()
                ? CourseEvaluation::query()
                    ->where('student_id', $user->id)
                    ->whereIn('class_id', $classIds)
                    ->get()
                    ->keyBy('class_id')
                : collect();

            $studentClasses = $classes->map(function (CourseClass $cls) use ($myEvals) {
                $ev = $myEvals->get($cls->id);

                return [
                    'class_id' => $cls->id,
                    'class_code' => $cls->code,
                    'section_name' => $cls->section_name,
                    'course_code' => $cls->course?->code ?? '-',
                    'course_name' => $cls->course?->name ?? '-',
                    'sks' => (int) ($cls->course?->sks ?? 0),
                    'program_name' => $cls->course?->program ? "{$cls->course->program->degree} {$cls->course->program->name}" : '-',
                    'period_name' => $cls->period?->name ?? '-',
                    'dosen_name' => $cls->dosen?->name ?? '-',
                    'is_completed' => $ev !== null,
                    'my_evaluation' => $ev ? [
                        'clarity_score' => $ev->clarity_score,
                        'discipline_score' => $ev->discipline_score,
                        'interaction_score' => $ev->interaction_score,
                        'fairness_score' => $ev->fairness_score,
                        'average_score' => (float) $ev->average_score,
                        'comment' => $ev->comment,
                        'updated_at' => $ev->updated_at?->toIso8601String(),
                    ] : null,
                ];
            })->values();

            $totalClasses = $studentClasses->count();
            $completedCount = $studentClasses->where('is_completed', true)->count();
            $avgGiven = $myEvals->count() > 0 ? round((float) $myEvals->avg('average_score'), 2) : 0;

            return Inertia::render('Evaluations/Index', [
                'isStudentView' => true,
                'canViewSummary' => false,
                'canExport' => false,
                'studentClasses' => $studentClasses,
                'studentStats' => [
                    'total_classes' => $totalClasses,
                    'completed_count' => $completedCount,
                    'pending_count' => max(0, $totalClasses - $completedCount),
                    'completion_percent' => $totalClasses > 0 ? (int) round(($completedCount / $totalClasses) * 100) : 100,
                    'avg_given_score' => $avgGiven,
                ],
                'overviewStats' => null,
                'classRecaps' => [],
                'comments' => [],
                'programs' => [],
            ]);
        }

        $evals = $classIds->isNotEmpty()
            ? CourseEvaluation::query()
                ->whereIn('class_id', $classIds)
                ->latest()
                ->get()
            : collect();

        $evalsByClass = $evals->groupBy('class_id');
        $classesById = $classes->keyBy('id');

        $classRecaps = $classes->map(function (CourseClass $cls) use ($evalsByClass) {
            $rows = $evalsByClass->get($cls->id, collect());
            $count = $rows->count();
            $enrolled = (int) ($cls->enrolled_count ?? 0);
            $overall = $count > 0 ? round((float) $rows->avg('average_score'), 2) : 0.0;

            $band = 'belum_ada';
            if ($count > 0) {
                $band = $overall >= 4.25 ? 'sangat_baik' : ($overall >= 3.5 ? 'baik' : 'perlu_perhatian');
            }

            return [
                'class_id' => $cls->id,
                'class_code' => $cls->code,
                'course_code' => $cls->course?->code ?? '-',
                'course_name' => $cls->course?->name ?? '-',
                'program_id' => $cls->course?->program_id,
                'program_code' => $cls->course?->program?->code ?? '-',
                'program_name' => $cls->course?->program ? "{$cls->course->program->degree} {$cls->course->program->name}" : '-',
                'period_name' => $cls->period?->name ?? '-',
                'dosen_name' => $cls->dosen?->name ?? '-',
                'enrolled_count' => $enrolled,
                'respondents_count' => $count,
                'response_rate' => $enrolled > 0 ? min(100, (int) round(($count / $enrolled) * 100)) : 0,
                'overall_avg' => $overall,
                'clarity_avg' => $count > 0 ? round((float) $rows->avg('clarity_score'), 2) : 0.0,
                'discipline_avg' => $count > 0 ? round((float) $rows->avg('discipline_score'), 2) : 0.0,
                'interaction_avg' => $count > 0 ? round((float) $rows->avg('interaction_score'), 2) : 0.0,
                'fairness_avg' => $count > 0 ? round((float) $rows->avg('fairness_score'), 2) : 0.0,
                'comments_count' => $rows->filter(fn (CourseEvaluation $e) => trim((string) $e->comment) !== '')->count(),
                'quality_band' => $band,
            ];
        })->values();

        $totalEnrolled = (int) $classRecaps->sum('enrolled_count');
        $totalResponses = $evals->count();
        $distribution = [5 => 0, 4 => 0, 3 => 0, 2 => 0, 1 => 0];
        foreach ($evals as $ev) {
            $bucket = (int) min(5, max(1, round((float) $ev->average_score)));
            $distribution[$bucket]++;
        }

        $overviewStats = [
            'total_classes' => $classRecaps->count(),
            'evaluated_classes' => $classRecaps->where('respondents_count', '>', 0)->count(),
            'attention_classes_count' => $classRecaps->where('quality_band', 'perlu_perhatian')->count(),
            'total_responses' => $totalResponses,
            'total_enrolled' => $totalEnrolled,
            'response_rate' => $totalEnrolled > 0 ? min(100, (int) round(($totalResponses / $totalEnrolled) * 100)) : 0,
            'overall_avg' => $totalResponses > 0 ? round((float) $evals->avg('average_score'), 2) : 0.0,
            'clarity_avg' => $totalResponses > 0 ? round((float) $evals->avg('clarity_score'), 2) : 0.0,
            'discipline_avg' => $totalResponses > 0 ? round((float) $evals->avg('discipline_score'), 2) : 0.0,
            'interaction_avg' => $totalResponses > 0 ? round((float) $evals->avg('interaction_score'), 2) : 0.0,
            'fairness_avg' => $totalResponses > 0 ? round((float) $evals->avg('fairness_score'), 2) : 0.0,
            'distribution' => $distribution,
        ];

        $comments = $canViewSummary
            ? $evals
                ->filter(fn (CourseEvaluation $ev) => trim((string) $ev->comment) !== '')
                ->map(function (CourseEvaluation $ev) use ($classesById) {
                    $cls = $classesById->get($ev->class_id);

                    return [
                        'id' => $ev->id,
                        'class_id' => $ev->class_id,
                        'class_code' => $cls?->code ?? '-',
                        'course_name' => $cls?->course?->name ?? '-',
                        'dosen_name' => $cls?->dosen?->name ?? '-',
                        'average_score' => (float) $ev->average_score,
                        'clarity_score' => $ev->clarity_score,
                        'discipline_score' => $ev->discipline_score,
                        'interaction_score' => $ev->interaction_score,
                        'fairness_score' => $ev->fairness_score,
                        'comment' => $ev->comment,
                        'created_at' => $ev->created_at?->toIso8601String(),
                    ];
                })
                ->values()
            : collect();

        $programs = Program::query()
            ->whereIn('id', $classes->pluck('course.program_id')->filter()->unique())
            ->orderBy('name')
            ->get(['id', 'code', 'name', 'degree']);

        return Inertia::render('Evaluations/Index', [
            'isStudentView' => false,
            'canViewSummary' => $canViewSummary,
            'canExport' => $canViewSummary,
            'studentClasses' => [],
            'studentStats' => null,
            'overviewStats' => $overviewStats,
            'classRecaps' => $classRecaps,
            'comments' => $comments,
            'programs' => $programs,
        ]);
    }

    public function export(Request $request): HttpResponse
    {
        $user = $request->user();
        $isStudentView = $this->isStudentScoped($user);
        abort_unless($this->canViewRecapSummary($user, $isStudentView), 403, 'Hanya dosen pengampu, Kaprodi, atau Admin Akademik yang dapat mengekspor rekap EDOM.');

        $format = strtolower((string) $request->query('format', 'xlsx')) === 'csv' ? 'csv' : 'xlsx';
        $classes = $this->scopeClassQueryForUser(
            CourseClass::query()
                ->with(['course.program:id,code,name,degree', 'period:id,code,name', 'dosen:id,name'])
                ->withCount(['enrollments as enrolled_count' => fn ($q) => $q->where('status', 'aktif')])
                ->where('is_active', true)
                ->orderBy('code'),
            $user
        )->get();

        $evalsByClass = $classes->isNotEmpty()
            ? CourseEvaluation::query()->whereIn('class_id', $classes->pluck('id'))->get()->groupBy('class_id')
            : collect();

        $headers = [
            'Kode Kelas',
            'Mata Kuliah',
            'Program Studi',
            'Dosen Pengampu',
            'Mahasiswa Terdaftar',
            'Responden EDOM',
            'Partisipasi (%)',
            'Indeks EDOM',
            'Kejelasan Materi',
            'Kedisiplinan',
            'Interaktivitas',
            'Keadilan Nilai',
        ];

        $rows = [];
        foreach ($classes as $cls) {
            $list = $evalsByClass->get($cls->id, collect());
            $count = $list->count();
            $enrolled = (int) ($cls->enrolled_count ?? 0);
            $rate = $enrolled > 0 ? min(100, (int) round(($count / $enrolled) * 100)) : 0;

            $rows[] = [
                $cls->code,
                $cls->course?->name ?? '-',
                $cls->course?->program ? "{$cls->course->program->degree} {$cls->course->program->name}" : '-',
                $cls->dosen?->name ?? '-',
                $enrolled,
                $count,
                $rate,
                $count > 0 ? round((float) $list->avg('average_score'), 2) : 0,
                $count > 0 ? round((float) $list->avg('clarity_score'), 2) : 0,
                $count > 0 ? round((float) $list->avg('discipline_score'), 2) : 0,
                $count > 0 ? round((float) $list->avg('interaction_score'), 2) : 0,
                $count > 0 ? round((float) $list->avg('fairness_score'), 2) : 0,
            ];
        }

        AuditLogger::log(
            'EDOM_RECAP_EXPORTED',
            "{$user->name} mengekspor rekap anonim EDOM (".count($rows).' kelas, format '.strtoupper($format).').',
            $user,
            'CourseEvaluation',
            null,
            ['format' => $format, 'classes_count' => count($rows)],
            $request
        );

        $stamp = now()->format('Ymd');
        if ($format === 'csv') {
            $csv = CsvExportHelper::build($headers, $rows);

            return response($csv, 200, [
                'Content-Type' => 'text/csv; charset=UTF-8',
                'Content-Disposition' => "attachment; filename=\"rekap_edom_poltekmi_{$stamp}.csv\"",
            ]);
        }

        $xlsx = SimpleXlsxWriter::build('Rekap EDOM', array_merge([$headers], $rows));

        return response($xlsx, 200, [
            'Content-Type' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'Content-Disposition' => "attachment; filename=\"rekap_edom_poltekmi_{$stamp}.xlsx\"",
        ]);
    }

    public function exportAccreditation(Request $request): HttpResponse
    {
        $user = $request->user();
        if (! $this->canViewRecapSummary($user, $this->isStudentScoped($user))) {
            abort(403, 'Anda tidak memiliki izin mengunduh laporan konsolidasi akreditasi.');
        }

        $classes = $this->scopeClassQueryForUser(
            CourseClass::query()
                ->with([
                    'course.program:id,code,name,degree',
                    'period:id,code,name,min_attendance_percent',
                    'dosen:id,name,identifier',
                    'rps:id,class_id,status',
                    'grades:id,class_id,student_id,presensi_score,final_score,letter_grade,is_published',
                    'evaluations:id,class_id,average_score',
                ])
                ->withCount(['enrollments as enrolled_count' => fn ($q) => $q->where('status', 'aktif')])
                ->where('is_active', true)
                ->orderBy('code'),
            $user
        )->get();

        $headers = [
            'Program Studi',
            'Periode',
            'Kode Kelas',
            'Mata Kuliah',
            'SKS',
            'Dosen Pengampu',
            'Status RPS',
            'Peserta Aktif',
            'Responden EDOM',
            'Indeks EDOM',
            'Layak UAS >=75% (%)',
            'Kelulusan Nilai >=55 (%)',
            'Rata-rata Nilai Akhir',
        ];

        $rows = [];
        foreach ($classes as $cls) {
            $evals = $cls->evaluations;
            $grades = $cls->grades;
            $gradeCount = $grades->count();
            $threshold = (int) ($cls->period?->min_attendance_percent ?? 75);

            $uasEligibleCount = $grades->filter(fn ($g) => (float) $g->presensi_score >= $threshold)->count();
            $passCount = $grades->filter(fn ($g) => $g->final_score !== null && (float) $g->final_score >= 55)->count();
            $gradedScores = $grades->pluck('final_score')->filter(fn ($v) => $v !== null);

            $rows[] = [
                $cls->course?->program ? "{$cls->course->program->degree} {$cls->course->program->name}" : '-',
                $cls->period?->code ?? '-',
                $cls->code,
                $cls->course?->name ?? '-',
                (int) ($cls->course?->sks ?? 0),
                $cls->dosen?->name ?? '-',
                $cls->rps?->status ?? 'draft',
                (int) ($cls->enrolled_count ?? 0),
                $evals->count(),
                $evals->isNotEmpty() ? round((float) $evals->avg('average_score'), 2) : 0,
                $gradeCount > 0 ? round(($uasEligibleCount / $gradeCount) * 100, 1) : 0,
                $gradeCount > 0 ? round(($passCount / $gradeCount) * 100, 1) : 0,
                $gradedScores->isNotEmpty() ? round((float) $gradedScores->avg(), 2) : 0,
            ];
        }

        AuditLogger::log(
            'ACCREDITATION_REPORT_EXPORTED',
            "{$user->name} mengekspor konsolidasi borang akreditasi prodi (".count($rows).' kelas).',
            $user,
            'CourseClass',
            null,
            ['classes_count' => count($rows)],
            $request
        );

        $stamp = now()->format('Ymd');
        $xlsx = SimpleXlsxWriter::build('Konsolidasi Akreditasi', array_merge([$headers], $rows));

        return response($xlsx, 200, [
            'Content-Type' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'Content-Disposition' => "attachment; filename=\"konsolidasi_akreditasi_poltekmi_{$stamp}.xlsx\"",
        ]);
    }

    private function canViewRecapSummary(User $user, bool $isStudentView): bool
    {
        if ($isStudentView) {
            return false;
        }

        return $user->hasPermission('classes.update')
            || $user->hasPermission('academic.view')
            || $user->hasPermission('rps.approve');
    }
}
