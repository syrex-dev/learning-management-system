<?php

namespace App\Http\Controllers;

use App\Models\Assignment;
use App\Models\AssignmentGroup;
use App\Models\AssignmentOverride;
use App\Models\CourseClass;
use App\Models\RubricTemplate;
use App\Models\Submission;
use App\Models\SubmissionVersion;
use App\Models\User;
use App\Models\UserNotification;
use App\Services\AuditLogger;
use App\Services\DocumentPreviewService;
use App\Services\FileSecurityScanner;
use App\Services\GradeCalculator;
use App\Services\LmsStorage;
use App\Services\TextSimilarityService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response as HttpResponse;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\HttpFoundation\StreamedResponse;

class AssignmentController extends Controller
{
    public function show(Request $request, CourseClass $courseClass, Assignment $assignment): Response
    {
        abort_unless((int) $assignment->class_id === (int) $courseClass->id, 404);

        $user = $request->user();
        $this->authorizeClassAccess($user, $courseClass);

        $canManageClass = $this->canManageCourseClass($user, $courseClass);
        if (! $canManageClass && ! $user->hasPermission('academic.view') && ! $assignment->is_published) {
            abort(404);
        }

        $canGrade = $user->hasPermission('assignments.grade') && ($canManageClass || $user->hasPermission('academic.view'));
        $canEditAssignment = $user->hasPermission('assignments.create') && $canManageClass;
        $canSubmit = $user->hasPermission('assignments.submit') && ! $canManageClass;

        $assignment->load('session:id,session_number,title');

        $assignmentGroups = $assignment->is_group_assignment
            ? AssignmentGroup::query()
                ->where('assignment_id', $assignment->id)
                ->with('members:id,name,identifier')
                ->orderBy('name')
                ->get()
            : collect();

        $myGroup = $assignment->is_group_assignment
            ? $assignmentGroups->first(fn (AssignmentGroup $g) => $g->members->contains('id', $user->id))
            : null;

        $mySubmission = null;
        $submissions = [];

        $overrides = ($canGrade || $canEditAssignment)
            ? AssignmentOverride::query()
                ->with('student:id,name,identifier')
                ->where('assignment_id', $assignment->id)
                ->orderBy('due_at')
                ->get()
            : collect();

        $myOverride = AssignmentOverride::query()
            ->where('assignment_id', $assignment->id)
            ->where('student_id', $user->id)
            ->first();
        $effectiveDueAt = $myOverride?->due_at ?? $assignment->due_at;

        if (! $canGrade) {
            $mySubmission = Submission::query()
                ->with(['grader:id,name', 'versions' => fn ($q) => $q->orderByDesc('attempt_number')])
                ->where('assignment_id', $assignment->id)
                ->where('student_id', $user->id)
                ->first();

            if (! $mySubmission && $myGroup) {
                $mySubmission = Submission::query()
                    ->with(['grader:id,name', 'versions' => fn ($q) => $q->orderByDesc('attempt_number')])
                    ->where('assignment_id', $assignment->id)
                    ->whereIn('student_id', $myGroup->members->pluck('id'))
                    ->latest('submitted_at')
                    ->first();
            }

            if ($mySubmission && $mySubmission->status === 'dinilai' && ! $mySubmission->is_grade_published) {
                $mySubmission->score = null;
                $mySubmission->rubric_scores = null;
                $mySubmission->feedback = null;
                $mySubmission->graded_at = null;
                $mySubmission->status = 'menunggu_rilis';
            }
        } else {
            $submissions = Submission::query()
                ->with(['student:id,name,identifier,email', 'grader:id,name', 'versions' => fn ($q) => $q->orderByDesc('attempt_number')])
                ->where('assignment_id', $assignment->id)
                ->orderByDesc('submitted_at')
                ->get();
        }

        $unpublishedGradedCount = $canGrade
            ? $submissions->filter(fn (Submission $s) => $s->status === 'dinilai' && ! $s->is_grade_published)->count()
            : 0;

        $similarityMap = [];
        if ($canGrade && $submissions->isNotEmpty()) {
            $similarityMap = TextSimilarityService::analyzeSubmissions($submissions);
        }

        $enrolledStudents = ($canGrade || $canEditAssignment)
            ? User::query()
                ->whereHas('enrollments', fn ($q) => $q->where('class_id', $courseClass->id)->where('status', 'aktif'))
                ->orderBy('identifier')
                ->get(['id', 'name', 'identifier'])
            : collect();

        return Inertia::render('Classes/AssignmentDetail', [
            'courseClass' => $courseClass->load('course'),
            'assignment' => $assignment,
            'mySubmission' => $mySubmission,
            'submissions' => $submissions,
            'similarityMap' => $similarityMap,
            'assignmentGroups' => $assignmentGroups,
            'myGroup' => $myGroup,
            'enrolledStudents' => $enrolledStudents,
            'overrides' => $overrides,
            'myOverride' => $myOverride,
            'effectiveDueAt' => $effectiveDueAt->toIso8601String(),
            'isPastDue' => $effectiveDueAt->isPast(),
            'canGrade' => $canGrade,
            'canEditAssignment' => $canEditAssignment,
            'canSubmit' => $canSubmit,
            'unpublishedGradedCount' => $unpublishedGradedCount,
        ]);
    }

    public function store(Request $request, CourseClass $courseClass): RedirectResponse
    {
        $this->authorizeClassManagement($request->user(), $courseClass);

        $validated = $request->validate([
            'title' => ['required', 'string', 'max:200'],
            'description' => ['required', 'string'],
            'due_at' => ['required', 'date'],
            'max_score' => ['nullable', 'integer', 'min:10', 'max:1000'],
            'attachment' => ['nullable', 'file', 'max:25600'],
            'course_session_id' => [
                'nullable',
                'integer',
                Rule::exists('course_sessions', 'id')->where('class_id', $courseClass->id),
            ],
            'allow_reupload' => ['boolean'],
            'allow_late' => ['boolean'],
            'is_group_assignment' => ['boolean'],
            'rubric' => ['nullable', 'array', 'min:1'],
            'rubric.*.criteria' => ['required_with:rubric', 'string', 'max:180'],
            'rubric.*.weight' => ['required_with:rubric', 'integer', 'min:1', 'max:100'],
        ]);

        $rubric = [
            ['criteria' => 'Ketepatan Konsep & Analisis', 'weight' => 50, 'max_points' => 100],
            ['criteria' => 'Kelengkapan Implementasi / Bukti', 'weight' => 50, 'max_points' => 100],
        ];

        if (! empty($validated['rubric'])) {
            $weightSum = collect($validated['rubric'])->sum(fn (array $item) => (int) $item['weight']);
            if ($weightSum !== 100) {
                return back()->withErrors([
                    'rubric' => "Total bobot kriteria rubrik harus tepat 100% (saat ini {$weightSum}%).",
                ]);
            }

            $rubric = collect($validated['rubric'])->map(fn (array $item) => [
                'criteria' => trim((string) $item['criteria']),
                'weight' => (int) $item['weight'],
                'max_points' => 100,
            ])->values()->all();
        }

        $attachmentPath = null;
        $attachmentName = null;
        if ($file = $request->file('attachment')) {
            $scanError = FileSecurityScanner::scan(
                $file,
                ['pdf', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx', 'zip', 'png', 'jpg', 'jpeg', 'webp', 'txt'],
                $request->user(),
                $request
            );
            if ($scanError !== null) {
                return back()->withErrors(['attachment' => $scanError]);
            }
            $attachmentName = FileSecurityScanner::sanitizeFilename($file->getClientOriginalName(), 'lampiran-tugas');
            $attachmentPath = $file->storeAs("assignments/{$courseClass->id}", now()->format('YmdHis').'_'.str()->random(6).'_'.$attachmentName, LmsStorage::diskName());
        }

        $asg = Assignment::query()->create([
            'class_id' => $courseClass->id,
            'course_session_id' => $validated['course_session_id'] ?? null,
            'title' => $validated['title'],
            'description' => $validated['description'],
            'attachment_path' => $attachmentPath,
            'attachment_name' => $attachmentName,
            'due_at' => $validated['due_at'],
            'max_score' => (int) ($validated['max_score'] ?? 100),
            'rubric' => $rubric,
            'allow_reupload' => (bool) ($validated['allow_reupload'] ?? true),
            'allow_late' => array_key_exists('allow_late', $validated) ? (bool) $validated['allow_late'] : true,
            'is_group_assignment' => (bool) ($validated['is_group_assignment'] ?? false),
            'is_published' => true,
        ]);

        $enrolledIds = $courseClass->enrollments()
            ->where('status', 'aktif')
            ->pluck('student_id');
        foreach ($enrolledIds as $studentId) {
            UserNotification::query()->create([
                'user_id' => $studentId,
                'title' => "Tugas Baru ({$courseClass->code}): {$asg->title}",
                'body' => 'Tenggat pengumpulan: '.$asg->due_at->timezone('Asia/Jakarta')->format('d M Y H:i').' WIB.',
                'category' => 'tugas',
                'action_url' => "/classes/{$courseClass->id}/assignments/{$asg->id}",
            ]);
        }

        return redirect()->route('assignments.show', [$courseClass->id, $asg->id])
            ->with('success', 'Tugas baru beserta rubrik berhasil diterbitkan.');
    }

    public function submit(Request $request, CourseClass $courseClass, Assignment $assignment): RedirectResponse
    {
        abort_unless((int) $assignment->class_id === (int) $courseClass->id, 404);

        $user = $request->user();
        abort_unless($assignment->is_published, 403, 'Tugas belum dipublikasikan.');
        if (! $this->canManageCourseClass($user, $courseClass)) {
            abort_unless(
                $courseClass->enrollments()->where('student_id', $user->id)->where('status', 'aktif')->exists(),
                403,
                'Anda tidak terdaftar aktif pada kelas ini.'
            );
        }

        $validated = $request->validate([
            'text_answer' => ['required_without:file', 'nullable', 'string', 'min:10'],
            'file' => ['nullable', 'file', 'max:25600'],
            'file_name_fallback' => ['nullable', 'string', 'max:180'],
        ], [
            'text_answer.required_without' => 'Isi ringkasan jawaban teks (minimal 10 karakter) atau unggah berkas tugas.',
            'file.max' => 'Ukuran berkas tugas maksimal 25 MB.',
        ]);

        $existing = Submission::query()
            ->where('assignment_id', $assignment->id)
            ->where('student_id', $user->id)
            ->first();

        $myOverride = AssignmentOverride::query()
            ->where('assignment_id', $assignment->id)
            ->where('student_id', $user->id)
            ->first();
        $effectiveDueAt = $myOverride?->due_at ?? $assignment->due_at;
        $isPastDue = $effectiveDueAt->isPast();
        if ($isPastDue && ! $assignment->allow_late) {
            return back()->withErrors([
                'text_answer' => 'Batas waktu telah berakhir dan tugas ini menerapkan kebijakan tenggat ketat (Hard Deadline).',
            ]);
        }

        if ($existing && $existing->status === 'dinilai') {
            return back()->withErrors([
                'text_answer' => 'Pengumpulan ini sudah dinilai oleh dosen dan tidak dapat ditimpa.',
            ]);
        }

        if ($existing && $isPastDue) {
            return back()->withErrors([
                'text_answer' => 'Batas waktu telah lewat; re-upload tidak diizinkan setelah tenggat.',
            ]);
        }

        if ($existing && ! $assignment->allow_reupload) {
            return back()->withErrors([
                'text_answer' => 'Tugas ini tidak mengizinkan unggah ulang.',
            ]);
        }

        $uploadedFile = $request->file('file');
        if ($uploadedFile) {
            $scanError = FileSecurityScanner::scan($uploadedFile, null, $user, $request);
            if ($scanError !== null) {
                return back()->withErrors(['file' => $scanError]);
            }
        }

        $nextAttempt = ($existing?->attempt_count ?? 0) + 1;
        $rawFallback = ! empty($validated['file_name_fallback'])
            ? FileSecurityScanner::sanitizeFilename((string) $validated['file_name_fallback'], 'jawaban-'.$user->identifier)
            : null;
        $fileName = $uploadedFile
            ? FileSecurityScanner::sanitizeFilename($uploadedFile->getClientOriginalName(), 'jawaban-'.$user->identifier)
            : ($rawFallback ?: $existing?->file_name);
        $fileSizeKb = $uploadedFile
            ? max(1, (int) round($uploadedFile->getSize() / 1024))
            : ($existing?->file_size_kb ?? 0);

        if ($uploadedFile && $fileName) {
            // Simpan salinan arsip per versi agar riwayat berkas versi sebelumnya tetap terjaga (FR-TGS-04)
            $uploadedFile->storeAs("submissions/{$assignment->id}/versions", "{$user->id}_v{$nextAttempt}_{$fileName}", LmsStorage::diskName());
            $uploadedFile->storeAs("submissions/{$assignment->id}", "{$user->id}_{$fileName}", LmsStorage::diskName());
        }

        $textAnswer = trim((string) ($validated['text_answer'] ?? ''));
        if ($textAnswer === '' && $fileName) {
            $textAnswer = "Pengumpulan berkas: {$fileName}";
        }

        $submission = Submission::query()->updateOrCreate(
            ['assignment_id' => $assignment->id, 'student_id' => $user->id],
            [
                'text_answer' => $textAnswer,
                'file_name' => $fileName,
                'file_size_kb' => $fileSizeKb,
                'attempt_count' => $nextAttempt,
                'submitted_at' => now(),
                'status' => $isPastDue ? 'terlambat' : 'tepat_waktu',
            ]
        );

        SubmissionVersion::query()->create([
            'submission_id' => $submission->id,
            'attempt_number' => $submission->attempt_count,
            'text_answer' => $submission->text_answer,
            'file_name' => $submission->file_name,
            'file_size_kb' => $submission->file_size_kb,
            'submitted_at' => $submission->submitted_at,
        ]);

        if ($assignment->is_group_assignment) {
            $group = AssignmentGroup::query()
                ->where('assignment_id', $assignment->id)
                ->whereHas('members', fn ($q) => $q->where('users.id', $user->id))
                ->with('members:id')
                ->first();

            if ($group) {
                $sourcePath = "submissions/{$assignment->id}/{$user->id}_{$fileName}";
                foreach ($group->members as $member) {
                    if ($member->id === $user->id) {
                        continue;
                    }
                    if ($uploadedFile && LmsStorage::disk()->exists($sourcePath)) {
                        $targetPath = "submissions/{$assignment->id}/{$member->id}_{$fileName}";
                        if ($targetPath !== $sourcePath && LmsStorage::disk()->exists($targetPath)) {
                            LmsStorage::disk()->delete($targetPath);
                        }
                        LmsStorage::disk()->copy($sourcePath, $targetPath);
                    }
                    $memberExisting = Submission::query()
                        ->where('assignment_id', $assignment->id)
                        ->where('student_id', $member->id)
                        ->first();
                    $memberSub = Submission::query()->updateOrCreate(
                        ['assignment_id' => $assignment->id, 'student_id' => $member->id],
                        [
                            'text_answer' => $textAnswer,
                            'file_name' => $fileName,
                            'file_size_kb' => $fileSizeKb,
                            'attempt_count' => ($memberExisting?->attempt_count ?? 0) + 1,
                            'submitted_at' => $submission->submitted_at,
                            'status' => $submission->status,
                        ]
                    );
                    SubmissionVersion::query()->create([
                        'submission_id' => $memberSub->id,
                        'attempt_number' => $memberSub->attempt_count,
                        'text_answer' => $memberSub->text_answer,
                        'file_name' => $memberSub->file_name,
                        'file_size_kb' => $memberSub->file_size_kb,
                        'submitted_at' => $memberSub->submitted_at,
                    ]);
                }
            }
        }

        AuditLogger::log(
            'ASSIGNMENT_SUBMITTED',
            "{$user->name} mengunggah pengumpulan ke-{$submission->attempt_count} untuk {$assignment->title}.",
            $user,
            'Submission',
            $submission->id,
            ['status' => $submission->status],
            $request
        );

        return back()->with('success', $existing ? 'Re-upload tugas berhasil disimpan.' : 'Tugas berhasil dikumpulkan.');
    }

    public function grade(Request $request, Submission $submission): RedirectResponse
    {
        $submission->load('assignment.courseClass');
        if ($submission->assignment?->courseClass) {
            $this->authorizeClassManagement($request->user(), $submission->assignment->courseClass, 'Anda tidak berwenang menilai tugas pada kelas ini.');
        }
        $rubric = $submission->assignment->rubric ?? [];
        $expectedCount = count($rubric);

        $validated = $request->validate([
            'rubric_scores' => $expectedCount > 0 ? ['required', 'array', "size:{$expectedCount}"] : ['required', 'array', 'min:1'],
            'rubric_scores.*' => ['required', 'numeric', 'min:0', 'max:100'],
            'feedback' => ['nullable', 'string'],
            'publish_grade' => ['nullable', 'boolean'],
        ]);

        $publishGrade = array_key_exists('publish_grade', $validated)
            ? (bool) $validated['publish_grade']
            : true;

        $scores = $validated['rubric_scores'];
        $totalWeighted = 0.0;
        $totalWeight = 0.0;

        foreach ($rubric as $idx => $item) {
            $w = (float) ($item['weight'] ?? 0);
            $s = (float) ($scores[$idx] ?? 0);
            $totalWeighted += $s * $w;
            $totalWeight += $w;
        }

        $percentageScore = $totalWeight > 0 ? ($totalWeighted / $totalWeight) : (float) ($scores[0] ?? 0);
        $maxScore = max(1, (int) ($submission->assignment->max_score ?: 100));
        $finalScore = round(($percentageScore / 100) * $maxScore, 2);

        $submission->update([
            'rubric_scores' => $scores,
            'score' => $finalScore,
            'feedback' => $validated['feedback'] ?? null,
            'status' => 'dinilai',
            'graded_by' => $request->user()->id,
            'graded_at' => now(),
            'is_grade_published' => $publishGrade,
        ]);

        if ($submission->assignment->is_group_assignment) {
            $group = AssignmentGroup::query()
                ->where('assignment_id', $submission->assignment_id)
                ->whereHas('members', fn ($q) => $q->where('users.id', $submission->student_id))
                ->with('members:id')
                ->first();

            if ($group) {
                foreach ($group->members as $member) {
                    if ($member->id === $submission->student_id) {
                        continue;
                    }
                    $memberSub = Submission::query()
                        ->where('assignment_id', $submission->assignment_id)
                        ->where('student_id', $member->id)
                        ->first();
                    if ($memberSub) {
                        $memberSub->update([
                            'rubric_scores' => $scores,
                            'score' => $finalScore,
                            'feedback' => $validated['feedback'] ?? null,
                            'status' => 'dinilai',
                            'graded_by' => $request->user()->id,
                            'graded_at' => now(),
                            'is_grade_published' => $publishGrade,
                        ]);
                        if ($publishGrade) {
                            UserNotification::query()->create([
                                'user_id' => $member->id,
                                'title' => "Tugas Kelompok {$submission->assignment->title} Dinilai",
                                'body' => "Skor kelompok {$group->name}: {$finalScore}/{$maxScore}.",
                                'category' => 'grade',
                                'action_url' => "/classes/{$submission->assignment->class_id}/assignments/{$submission->assignment_id}",
                            ]);
                        }
                    }
                }
            }
        }

        GradeCalculator::recalculateClass($submission->assignment->courseClass);

        if ($publishGrade) {
            UserNotification::query()->create([
                'user_id' => $submission->student_id,
                'title' => "Tugas {$submission->assignment->title} Dinilai",
                'body' => "Skor Anda: {$finalScore}/{$maxScore}. Lihat rincian rubrik dan umpan balik dosen.",
                'category' => 'grade',
                'action_url' => "/classes/{$submission->assignment->class_id}/assignments/{$submission->assignment_id}",
            ]);
        }

        AuditLogger::log(
            'ASSIGNMENT_GRADED',
            "Dosen memberi nilai {$finalScore}/{$maxScore} pada tugas {$submission->assignment->title}".($publishGrade ? '.' : ' (draf).'),
            $request->user(),
            'Submission',
            $submission->id,
            ['score' => $finalScore, 'max_score' => $maxScore, 'is_grade_published' => $publishGrade],
            $request
        );

        return back()->with(
            'success',
            $publishGrade
                ? "Nilai {$finalScore}/{$maxScore} tersimpan dan Buku Nilai otomatis diperbarui."
                : "Draf nilai {$finalScore}/{$maxScore} tersimpan (belum dirilis ke mahasiswa)."
        );
    }

    public function releaseGrades(Request $request, CourseClass $courseClass, Assignment $assignment): RedirectResponse
    {
        abort_unless((int) $assignment->class_id === (int) $courseClass->id, 404);
        $this->authorizeClassManagement($request->user(), $courseClass, 'Anda tidak berwenang merilis nilai tugas pada kelas ini.');

        $maxScore = max(1, (int) ($assignment->max_score ?: 100));
        $releasedCount = DB::transaction(function () use ($assignment, $courseClass, $maxScore): int {
            $drafts = Submission::query()
                ->where('assignment_id', $assignment->id)
                ->where('status', 'dinilai')
                ->where('is_grade_published', false)
                ->lockForUpdate()
                ->get();

            foreach ($drafts as $sub) {
                $sub->update(['is_grade_published' => true]);
                UserNotification::query()->create([
                    'user_id' => $sub->student_id,
                    'title' => "Nilai Tugas Dirilis: {$assignment->title}",
                    'body' => "Skor Anda: {$sub->score}/{$maxScore}. Lihat rincian rubrik dan umpan balik dosen.",
                    'category' => 'grade',
                    'action_url' => "/classes/{$courseClass->id}/assignments/{$assignment->id}",
                ]);
            }

            return $drafts->count();
        });

        GradeCalculator::recalculateClass($courseClass);

        AuditLogger::log(
            'ASSIGNMENT_GRADES_RELEASED',
            "Dosen merilis {$releasedCount} nilai draf untuk tugas \"{$assignment->title}\".",
            $request->user(),
            'Assignment',
            $assignment->id,
            ['released_count' => $releasedCount],
            $request
        );

        return back()->with(
            'success',
            $releasedCount > 0
                ? "{$releasedCount} nilai tugas berhasil dirilis ke mahasiswa dan disinkronkan ke Buku Nilai."
                : 'Semua nilai tugas yang dinilai sudah berstatus terbit.'
        );
    }

    public function downloadAssignmentAttachment(Request $request, Assignment $assignment): StreamedResponse|BinaryFileResponse
    {
        $assignment->loadMissing('courseClass');
        if ($assignment->courseClass) {
            $this->authorizeClassAccess($request->user(), $assignment->courseClass);
            if (! $this->canManageCourseClass($request->user(), $assignment->courseClass) && ! $assignment->is_published) {
                abort(404);
            }
        }

        abort_unless(
            $assignment->attachment_path && LmsStorage::disk()->exists($assignment->attachment_path),
            404,
            'Lampiran soal tugas tidak ditemukan.'
        );

        return LmsStorage::streamDownload(
            $assignment->attachment_path,
            $assignment->attachment_name ?: basename($assignment->attachment_path)
        );
    }

    public function downloadAllSubmissionsZip(Request $request, CourseClass $courseClass, Assignment $assignment): BinaryFileResponse|RedirectResponse
    {
        abort_unless((int) $assignment->class_id === (int) $courseClass->id, 404);
        $this->authorizeClassManagement($request->user(), $courseClass, 'Anda tidak berwenang mengunduh berkas pengumpulan kelas ini.');

        $submissions = Submission::query()
            ->with('student:id,identifier,name')
            ->where('assignment_id', $assignment->id)
            ->whereNotNull('file_name')
            ->get();

        $disk = LmsStorage::disk();
        $tmpPath = tempnam(sys_get_temp_dir(), 'lms_sub_zip_');
        if ($tmpPath === false) {
            return back()->with('error', 'Gagal menyiapkan arsip ZIP sementara pada server.');
        }

        $zip = new \ZipArchive;
        if ($zip->open($tmpPath, \ZipArchive::CREATE | \ZipArchive::OVERWRITE) !== true) {
            @unlink($tmpPath);

            return back()->with('error', 'Gagal membuka arsip ZIP untuk pengumpulan tugas.');
        }

        $added = 0;
        $usedNames = [];
        foreach ($submissions as $sub) {
            $storagePath = $this->submissionStoragePath($sub);
            if (! $sub->file_name || ! $disk->exists($storagePath)) {
                continue;
            }
            $content = $disk->get($storagePath);
            if ($content === null) {
                continue;
            }
            $ident = preg_replace('/[^A-Za-z0-9_-]/', '', (string) ($sub->student?->identifier ?? $sub->student_id));
            $safeName = FileSecurityScanner::sanitizeFilename($sub->file_name, 'berkas');
            $entryName = "{$ident}_{$safeName}";
            if (isset($usedNames[$entryName])) {
                $usedNames[$entryName]++;
                $entryName = "{$ident}_v{$usedNames[$entryName]}_{$safeName}";
            } else {
                $usedNames[$entryName] = 1;
            }
            $zip->addFromString($entryName, $content);
            $added++;
        }

        $zip->close();

        if ($added === 0) {
            @unlink($tmpPath);

            return back()->with('error', 'Belum ada berkas fisik pengumpulan mahasiswa yang tersedia untuk diunduh.');
        }

        $zipFilename = str()->slug($courseClass->code.'-'.$assignment->title).'-submissions.zip';

        AuditLogger::log(
            'ASSIGNMENT_SUBMISSIONS_ZIP_EXPORTED',
            "Dosen mengunduh arsip ZIP ({$added} berkas) untuk tugas \"{$assignment->title}\".",
            $request->user(),
            'Assignment',
            $assignment->id,
            ['files_count' => $added],
            $request
        );

        return response()->download($tmpPath, $zipFilename, [
            'Content-Type' => 'application/zip',
        ])->deleteFileAfterSend(true);
    }

    public function downloadSubmission(Request $request, Submission $submission): StreamedResponse|BinaryFileResponse
    {
        $submission->loadMissing('assignment.courseClass');
        if ($submission->assignment?->courseClass) {
            $this->authorizeClassManagement($request->user(), $submission->assignment->courseClass, 'Anda tidak berwenang mengunduh pengumpulan kelas ini.');
        }

        $path = "submissions/{$submission->assignment_id}/{$submission->student_id}_{$submission->file_name}";
        if (! LmsStorage::disk()->exists($path)) {
            abort(404, 'Berkas unggahan fisik tidak ditemukan (data simulasi).');
        }

        return LmsStorage::streamDownload($path, $submission->file_name);
    }

    public function viewerSubmission(
        Request $request,
        Submission $submission,
        DocumentPreviewService $previewService
    ): JsonResponse {
        return response()->json($this->buildSubmissionViewerPayload($request, $submission, $previewService));
    }

    public function openSubmissionTab(
        Request $request,
        Submission $submission,
        DocumentPreviewService $previewService
    ): Response {
        $payload = $this->buildSubmissionViewerPayload($request, $submission, $previewService);
        $submission->loadMissing('assignment.courseClass');

        return Inertia::render('Classes/SubmissionPreview', [
            ...$payload,
            'assignmentId' => $submission->assignment_id,
            'classId' => $submission->assignment?->class_id,
            'classCode' => $submission->assignment?->courseClass?->code ?? 'KELAS',
        ]);
    }

    /**
     * Bangun muatan data pratinjau pengumpulan tugas setelah memverifikasi hak akses.
     */
    private function buildSubmissionViewerPayload(
        Request $request,
        Submission $submission,
        DocumentPreviewService $previewService
    ): array {
        $this->authorizeSubmissionAccess($request, $submission);
        $submission->loadMissing('student:id,name,identifier', 'assignment:id,title');

        $path = $this->submissionStoragePath($submission);
        $hasStoredFile = $submission->file_name && LmsStorage::disk()->exists($path);
        $extension = strtolower(pathinfo((string) $submission->file_name, PATHINFO_EXTENSION)) ?: 'pdf';

        $documentPreview = LmsStorage::inspectWithPreview(
            $previewService,
            $hasStoredFile ? $path : null,
            $extension,
            $submission->text_answer ?: 'Belum ada catatan pengumpulan.'
        );
        $canStream = $hasStoredFile || $extension === 'pdf';

        return [
            'submission' => $submission,
            'documentPreview' => $documentPreview,
            'inlineFileUrl' => $canStream ? route('submissions.inline', $submission->id) : null,
            'downloadUrl' => $canStream ? route('submissions.download-mine', $submission->id) : null,
        ];
    }

    public function inlineSubmission(
        Request $request,
        Submission $submission,
        DocumentPreviewService $previewService
    ): StreamedResponse|BinaryFileResponse|HttpResponse {
        $this->authorizeSubmissionAccess($request, $submission);
        $submission->loadMissing('student:id,name,identifier', 'assignment:id,title');

        $path = $this->submissionStoragePath($submission);
        $hasStoredFile = $submission->file_name && LmsStorage::disk()->exists($path);
        $ext = strtolower(pathinfo((string) $submission->file_name, PATHINFO_EXTENSION)) ?: 'pdf';
        $safeName = addslashes($submission->file_name ?: "tugas-{$submission->id}.{$ext}");

        if ($hasStoredFile) {
            $headers = [];
            if ($ext === 'pdf') {
                $headers['Content-Type'] = 'application/pdf';
            }

            return LmsStorage::streamInline(
                $path,
                $submission->file_name ?: "tugas-{$submission->id}.{$ext}",
                $headers
            );
        }

        if ($ext === 'pdf') {
            return response($previewService->buildSubmissionPdf($submission), 200, [
                'Content-Type' => 'application/pdf',
                'Content-Disposition' => "inline; filename=\"{$safeName}\"",
            ]);
        }

        abort(404, 'Berkas pengumpulan tidak ditemukan.');
    }

    public function downloadOwnSubmission(
        Request $request,
        Submission $submission,
        DocumentPreviewService $previewService
    ): StreamedResponse|BinaryFileResponse|HttpResponse {
        $this->authorizeSubmissionAccess($request, $submission);
        $submission->loadMissing('student:id,name,identifier', 'assignment:id,title');

        $path = $this->submissionStoragePath($submission);
        if ($submission->file_name && LmsStorage::disk()->exists($path)) {
            return LmsStorage::streamDownload($path, $submission->file_name);
        }

        $ext = strtolower(pathinfo((string) $submission->file_name, PATHINFO_EXTENSION)) ?: 'pdf';
        if ($ext === 'pdf') {
            $safeName = addslashes($submission->file_name ?: "tugas-{$submission->id}.pdf");

            return response($previewService->buildSubmissionPdf($submission), 200, [
                'Content-Type' => 'application/pdf',
                'Content-Disposition' => "attachment; filename=\"{$safeName}\"",
            ]);
        }

        abort(404, 'Berkas unggahan fisik tidak ditemukan.');
    }

    public function previewDraft(Request $request, DocumentPreviewService $previewService): JsonResponse
    {
        $request->validate([
            'file' => ['required', 'file', 'max:20480'],
        ]);

        $uploadedFile = $request->file('file');
        $scanError = FileSecurityScanner::scan($uploadedFile, null, $request->user(), $request);
        if ($scanError !== null) {
            return response()->json(['message' => $scanError], 422);
        }

        $fileName = FileSecurityScanner::sanitizeFilename($uploadedFile->getClientOriginalName(), 'pratinjau-tugas');
        $ext = strtolower(pathinfo($fileName, PATHINFO_EXTENSION)) ?: 'pdf';
        $documentPreview = $previewService->inspect(
            $uploadedFile->getRealPath(),
            $ext,
            null
        );

        return response()->json([
            'fileName' => $fileName,
            'fileSizeKb' => max(1, (int) round($uploadedFile->getSize() / 1024)),
            'documentPreview' => $documentPreview,
        ]);
    }

    private function submissionStoragePath(Submission $submission): string
    {
        return "submissions/{$submission->assignment_id}/{$submission->student_id}_{$submission->file_name}";
    }

    private function authorizeSubmissionAccess(Request $request, Submission $submission): void
    {
        $user = $request->user();
        if (! $user) {
            abort(403);
        }

        if ($user->id === $submission->student_id) {
            return;
        }

        $submission->loadMissing('assignment.courseClass');
        if ($submission->assignment?->is_group_assignment) {
            $sharesGroup = AssignmentGroup::query()
                ->where('assignment_id', $submission->assignment_id)
                ->whereHas('members', fn ($q) => $q->where('users.id', $user->id))
                ->whereHas('members', fn ($q) => $q->where('users.id', $submission->student_id))
                ->exists();
            if ($sharesGroup) {
                return;
            }
        }

        $courseClass = $submission->assignment?->courseClass;
        if (! $user->hasPermission('assignments.grade') || ($courseClass && ! $this->canManageCourseClass($user, $courseClass) && ! $user->hasPermission('academic.view'))) {
            abort(403, 'Anda tidak berwenang melihat pengumpulan tugas ini.');
        }
    }

    public function previewSubmission(Request $request, Submission $submission): StreamedResponse|BinaryFileResponse|HttpResponse
    {
        $submission->load('student:id,name,identifier', 'assignment.courseClass');
        if ($submission->assignment?->courseClass) {
            $this->authorizeClassManagement($request->user(), $submission->assignment->courseClass, 'Anda tidak berwenang mempratinjau pengumpulan kelas ini.');
        }
        $path = "submissions/{$submission->assignment_id}/{$submission->student_id}_{$submission->file_name}";

        if ($submission->file_name && LmsStorage::disk()->exists($path)) {
            return LmsStorage::streamInline($path, $submission->file_name);
        }

        $safeStudent = e($submission->student?->name ?? 'Mahasiswa');
        $safeIdent = e($submission->student?->identifier ?? '-');
        $safeTitle = e($submission->assignment?->title ?? 'Tugas');
        $safeFile = e($submission->file_name ?? 'dokumen.pdf');
        $safeAnswer = nl2br(e((string) $submission->text_answer));

        $html = <<<HTML
<!doctype html>
<html lang="id">
<head><meta charset="utf-8"><style>body{font-family:system-ui,sans-serif;padding:20px;margin:0;color:#0f172a;background:#f8fafc;font-size:13px;line-height:1.6}.card{background:#fff;border:1px solid #e2e8f0;border-radius:10px;padding:18px}.meta{color:#64748b;font-size:12px;margin-bottom:12px}.badge{display:inline-block;background:#eff6ff;color:#1d4ed8;padding:2px 8px;border-radius:6px;font-size:11px;font-weight:600;margin-bottom:8px}</style></head>
<body><div class="card"><span class="badge">Pratinjau Dokumen SpeedGrader</span><h3 style="margin:4px 0">{$safeTitle}</h3><div class="meta">{$safeStudent} ({$safeIdent}) &middot; Berkas: <code>{$safeFile}</code> ({$submission->file_size_kb} KB)</div><div>{$safeAnswer}</div></div></body>
</html>
HTML;

        return response($html, 200, ['Content-Type' => 'text/html; charset=UTF-8']);
    }

    public function update(Request $request, Assignment $assignment): RedirectResponse
    {
        $assignment->loadMissing('courseClass');
        if ($assignment->courseClass) {
            $this->authorizeClassManagement($request->user(), $assignment->courseClass, 'Anda tidak berwenang mengubah tugas pada kelas ini.');
        }

        $validated = $request->validate([
            'title' => ['required', 'string', 'max:200'],
            'description' => ['required', 'string'],
            'due_at' => ['required', 'date'],
            'max_score' => ['nullable', 'integer', 'min:10', 'max:1000'],
            'attachment' => ['nullable', 'file', 'max:25600'],
            'remove_attachment' => ['nullable', 'boolean'],
            'allow_reupload' => ['boolean'],
            'allow_late' => ['boolean'],
            'is_published' => ['boolean'],
        ]);

        $attachmentPath = $assignment->attachment_path;
        $attachmentName = $assignment->attachment_name;
        if ($file = $request->file('attachment')) {
            $scanError = FileSecurityScanner::scan(
                $file,
                ['pdf', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx', 'zip', 'png', 'jpg', 'jpeg', 'webp', 'txt'],
                $request->user(),
                $request
            );
            if ($scanError !== null) {
                return back()->withErrors(['attachment' => $scanError]);
            }
            if ($attachmentPath && LmsStorage::disk()->exists($attachmentPath)) {
                LmsStorage::disk()->delete($attachmentPath);
            }
            $attachmentName = FileSecurityScanner::sanitizeFilename($file->getClientOriginalName(), 'lampiran-tugas');
            $attachmentPath = $file->storeAs("assignments/{$assignment->class_id}", now()->format('YmdHis').'_'.str()->random(6).'_'.$attachmentName, LmsStorage::diskName());
        } elseif (! empty($validated['remove_attachment'])) {
            if ($attachmentPath && LmsStorage::disk()->exists($attachmentPath)) {
                LmsStorage::disk()->delete($attachmentPath);
            }
            $attachmentPath = null;
            $attachmentName = null;
        }

        $assignment->update([
            'title' => $validated['title'],
            'description' => $validated['description'],
            'due_at' => $validated['due_at'],
            'max_score' => isset($validated['max_score']) ? (int) $validated['max_score'] : $assignment->max_score,
            'attachment_path' => $attachmentPath,
            'attachment_name' => $attachmentName,
            'allow_reupload' => (bool) ($validated['allow_reupload'] ?? $assignment->allow_reupload),
            'allow_late' => (bool) ($validated['allow_late'] ?? $assignment->allow_late),
            'is_published' => (bool) ($validated['is_published'] ?? $assignment->is_published),
        ]);

        if ($assignment->courseClass) {
            GradeCalculator::recalculateClass($assignment->courseClass);
        }

        AuditLogger::log(
            'ASSIGNMENT_UPDATED',
            "Pengajar memperbarui pengaturan/tenggat tugas \"{$assignment->title}\".",
            $request->user(),
            'Assignment',
            $assignment->id,
            ['due_at' => $assignment->due_at->toIso8601String(), 'is_published' => $assignment->is_published],
            $request
        );

        return back()->with('success', "Tugas \"{$assignment->title}\" berhasil diperbarui.");
    }

    public function destroy(Request $request, Assignment $assignment): RedirectResponse
    {
        $assignment->loadMissing('courseClass');
        $courseClass = $assignment->courseClass;
        if ($courseClass) {
            $this->authorizeClassManagement($request->user(), $courseClass, 'Anda tidak berwenang menghapus tugas pada kelas ini.');
        }

        $assignmentId = $assignment->id;
        $classId = $assignment->class_id;
        $title = $assignment->title;
        if ($assignment->attachment_path && LmsStorage::disk()->exists($assignment->attachment_path)) {
            LmsStorage::disk()->delete($assignment->attachment_path);
        }
        $assignment->delete();

        LmsStorage::disk()->deleteDirectory("submissions/{$assignmentId}");
        if ($courseClass) {
            GradeCalculator::recalculateClass($courseClass);
        }

        AuditLogger::log(
            'ASSIGNMENT_DELETED',
            "{$request->user()->name} menghapus tugas \"{$title}\".",
            $request->user(),
            'Assignment',
            null,
            ['title' => $title, 'class_id' => $classId],
            $request
        );

        return redirect()->route('classes.show', ['courseClass' => $classId, 'tab' => 'tugas'])
            ->with('success', "Tugas \"{$title}\" telah dihapus.");
    }

    public function storeGroup(Request $request, CourseClass $courseClass, Assignment $assignment): RedirectResponse
    {
        abort_unless((int) $assignment->class_id === (int) $courseClass->id, 404);
        $this->authorizeClassManagement($request->user(), $courseClass);

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:80'],
            'member_ids' => ['required', 'array', 'min:1'],
            'member_ids.*' => ['integer'],
        ]);

        $validMemberIds = $courseClass->enrollments()
            ->where('status', 'aktif')
            ->whereIn('student_id', $validated['member_ids'])
            ->pluck('student_id')
            ->all();

        if ($validMemberIds === []) {
            return back()->withErrors(['member_ids' => 'Pilih minimal 1 mahasiswa aktif pada kelas ini.']);
        }

        // Remove selected members from existing groups in the same assignment so membership stays disjoint
        $existingGroups = AssignmentGroup::query()->where('assignment_id', $assignment->id)->get();
        foreach ($existingGroups as $eg) {
            $eg->members()->detach($validMemberIds);
        }

        $group = AssignmentGroup::query()->create([
            'class_id' => $courseClass->id,
            'assignment_id' => $assignment->id,
            'name' => trim($validated['name']),
        ]);
        $group->members()->sync($validMemberIds);

        return back()->with('success', "Kelompok \"{$group->name}\" (".count($validMemberIds).' anggota) berhasil dibentuk.');
    }

    public function destroyGroup(Request $request, AssignmentGroup $group): RedirectResponse
    {
        $group->loadMissing('assignment.courseClass');
        if ($group->assignment?->courseClass) {
            $this->authorizeClassManagement($request->user(), $group->assignment->courseClass);
        }

        $groupName = $group->name;
        $group->delete();

        return back()->with('success', "Kelompok \"{$groupName}\" dihapus.");
    }

    public function storeOverride(Request $request, CourseClass $courseClass, Assignment $assignment): RedirectResponse
    {
        abort_unless((int) $assignment->class_id === (int) $courseClass->id, 404);
        $this->authorizeClassManagement($request->user(), $courseClass);

        $validated = $request->validate([
            'student_id' => ['required', 'integer', 'exists:users,id'],
            'due_at' => ['required', 'date'],
            'reason' => ['nullable', 'string', 'max:250'],
        ]);

        abort_unless(
            $courseClass->enrollments()->where('student_id', $validated['student_id'])->where('status', 'aktif')->exists(),
            422,
            'Mahasiswa tidak terdaftar aktif pada kelas ini.'
        );

        AssignmentOverride::query()->updateOrCreate(
            ['assignment_id' => $assignment->id, 'student_id' => $validated['student_id']],
            [
                'due_at' => $validated['due_at'],
                'reason' => ($validated['reason'] ?? '') ?: 'Perpanjangan tenggat individual oleh dosen pengampu',
            ]
        );

        GradeCalculator::recalculateClass($courseClass);

        return back()->with('success', 'Perpanjangan tenggat individual mahasiswa disimpan.');
    }

    public function destroyOverride(Request $request, AssignmentOverride $override): RedirectResponse
    {
        $override->loadMissing('assignment.courseClass');
        $courseClass = $override->assignment?->courseClass;
        if ($courseClass) {
            $this->authorizeClassManagement($request->user(), $courseClass);
        }

        $override->delete();

        if ($courseClass) {
            GradeCalculator::recalculateClass($courseClass);
        }

        return back()->with('success', 'Perpanjangan tenggat individual dicabut.');
    }

    public function storeRubricTemplate(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'criteria' => ['required', 'array', 'min:1'],
            'criteria.*.criteria' => ['required', 'string', 'max:120'],
            'criteria.*.weight' => ['required', 'integer', 'min:1', 'max:100'],
            'is_shared' => ['nullable', 'boolean'],
        ]);

        $totalWeight = collect($validated['criteria'])->sum('weight');
        if ($totalWeight !== 100) {
            return back()->withErrors(['rubric' => "Total bobot template rubrik harus tepat 100% (saat ini {$totalWeight}%)."]);
        }

        RubricTemplate::query()->create([
            'user_id' => $request->user()->id,
            'name' => trim($validated['name']),
            'criteria' => array_values($validated['criteria']),
            'is_shared' => (bool) ($validated['is_shared'] ?? false),
        ]);

        return back()->with('success', 'Template rubrik berhasil disimpan dan dapat digunakan ulang.');
    }

    public function destroyRubricTemplate(Request $request, RubricTemplate $rubricTemplate): RedirectResponse
    {
        $user = $request->user();
        abort_unless(
            (int) $rubricTemplate->user_id === (int) $user->id || $this->isClassAdminActor($user),
            403,
            'Anda hanya dapat menghapus template rubrik milik sendiri.'
        );

        $rubricTemplate->delete();

        return back()->with('success', 'Template rubrik dihapus.');
    }
}
