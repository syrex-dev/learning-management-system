<?php

namespace App\Http\Controllers;

use App\Models\Assignment;
use App\Models\CourseClass;
use App\Models\Submission;
use App\Models\UserNotification;
use App\Services\AuditLogger;
use App\Services\GradeCalculator;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response as HttpResponse;
use Illuminate\Support\Facades\Storage;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

class AssignmentController extends Controller
{
    public function show(Request $request, CourseClass $courseClass, Assignment $assignment): Response
    {
        $user = $request->user();
        $assignment->load('session:id,session_number,title');

        $mySubmission = null;
        $submissions = [];

        if (! $user->hasPermission('assignments.grade')) {
            $mySubmission = Submission::query()
                ->with('grader:id,name')
                ->where('assignment_id', $assignment->id)
                ->where('student_id', $user->id)
                ->first();
        } else {
            $submissions = Submission::query()
                ->with(['student:id,name,identifier,email', 'grader:id,name'])
                ->where('assignment_id', $assignment->id)
                ->orderByDesc('submitted_at')
                ->get();
        }

        return Inertia::render('Classes/AssignmentDetail', [
            'courseClass' => $courseClass->load('course'),
            'assignment' => $assignment,
            'mySubmission' => $mySubmission,
            'submissions' => $submissions,
            'isPastDue' => $assignment->due_at->isPast(),
            'canGrade' => $user->hasPermission('assignments.grade'),
        ]);
    }

    public function store(Request $request, CourseClass $courseClass): RedirectResponse
    {
        $validated = $request->validate([
            'title' => ['required', 'string', 'max:200'],
            'description' => ['required', 'string'],
            'due_at' => ['required', 'date'],
            'course_session_id' => ['nullable', 'integer', 'exists:course_sessions,id'],
            'allow_reupload' => ['boolean'],
            'allow_late' => ['boolean'],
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

        $asg = Assignment::query()->create([
            'class_id' => $courseClass->id,
            'course_session_id' => $validated['course_session_id'] ?? null,
            'title' => $validated['title'],
            'description' => $validated['description'],
            'due_at' => $validated['due_at'],
            'max_score' => 100,
            'rubric' => $rubric,
            'allow_reupload' => (bool) ($validated['allow_reupload'] ?? true),
            'allow_late' => array_key_exists('allow_late', $validated) ? (bool) $validated['allow_late'] : true,
            'is_published' => true,
        ]);

        return redirect()->route('assignments.show', [$courseClass->id, $asg->id])
            ->with('success', 'Tugas baru beserta rubrik berhasil diterbitkan.');
    }

    public function submit(Request $request, CourseClass $courseClass, Assignment $assignment): RedirectResponse
    {
        $user = $request->user();
        $validated = $request->validate([
            'text_answer' => ['required', 'string', 'min:10'],
            'file' => ['nullable', 'file', 'max:10240'],
            'file_name_fallback' => ['nullable', 'string', 'max:180'],
        ]);

        $existing = Submission::query()
            ->where('assignment_id', $assignment->id)
            ->where('student_id', $user->id)
            ->first();

        $isPastDue = $assignment->due_at->isPast();
        if ($isPastDue && ! $assignment->allow_late) {
            return back()->withErrors([
                'text_answer' => 'Batas waktu telah berakhir dan tugas ini menerapkan kebijakan tenggat ketat (Hard Deadline).',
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
        $fileName = $uploadedFile?->getClientOriginalName()
            ?? ($validated['file_name_fallback'] ?: ($existing?->file_name ?? 'jawaban-'.$user->identifier.'.pdf'));
        $fileSizeKb = $uploadedFile ? max(1, (int) round($uploadedFile->getSize() / 1024)) : 820;

        if ($uploadedFile) {
            $uploadedFile->storeAs("submissions/{$assignment->id}", "{$user->id}_{$fileName}", 'local');
        }

        $submission = Submission::query()->updateOrCreate(
            ['assignment_id' => $assignment->id, 'student_id' => $user->id],
            [
                'text_answer' => $validated['text_answer'],
                'file_name' => $fileName,
                'file_size_kb' => $fileSizeKb,
                'attempt_count' => ($existing?->attempt_count ?? 0) + 1,
                'submitted_at' => now(),
                'status' => $isPastDue ? 'terlambat' : 'tepat_waktu',
            ]
        );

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
        $rubric = $submission->assignment->rubric ?? [];

        $validated = $request->validate([
            'rubric_scores' => ['required', 'array'],
            'rubric_scores.*' => ['required', 'numeric', 'min:0', 'max:100'],
            'feedback' => ['nullable', 'string'],
        ]);

        $scores = $validated['rubric_scores'];
        $totalWeighted = 0.0;
        $totalWeight = 0.0;

        foreach ($rubric as $idx => $item) {
            $w = (float) ($item['weight'] ?? 0);
            $s = (float) ($scores[$idx] ?? 0);
            $totalWeighted += $s * $w;
            $totalWeight += $w;
        }

        $finalScore = $totalWeight > 0 ? round($totalWeighted / $totalWeight, 2) : round((float) ($scores[0] ?? 0), 2);

        $submission->update([
            'rubric_scores' => $scores,
            'score' => $finalScore,
            'feedback' => $validated['feedback'] ?? null,
            'status' => 'dinilai',
            'graded_by' => $request->user()->id,
            'graded_at' => now(),
        ]);

        GradeCalculator::recalculateClass($submission->assignment->courseClass);

        UserNotification::query()->create([
            'user_id' => $submission->student_id,
            'title' => "Tugas {$submission->assignment->title} Dinilai",
            'body' => "Skor Anda: {$finalScore}/100. Lihat rincian rubrik dan umpan balik dosen.",
            'category' => 'grade',
            'action_url' => "/classes/{$submission->assignment->class_id}/assignments/{$submission->assignment_id}",
        ]);

        AuditLogger::log(
            'ASSIGNMENT_GRADED',
            "Dosen memberi nilai {$finalScore} pada tugas {$submission->assignment->title}.",
            $request->user(),
            'Submission',
            $submission->id,
            ['score' => $finalScore],
            $request
        );

        return back()->with('success', "Nilai {$finalScore} tersimpan dan Buku Nilai otomatis diperbarui.");
    }

    public function downloadSubmission(Submission $submission): BinaryFileResponse
    {
        $path = "submissions/{$submission->assignment_id}/{$submission->student_id}_{$submission->file_name}";
        if (! Storage::disk('local')->exists($path)) {
            abort(404, 'Berkas unggahan fisik tidak ditemukan (data simulasi).');
        }

        return response()->download(Storage::disk('local')->path($path), $submission->file_name);
    }

    public function previewSubmission(Submission $submission): BinaryFileResponse|HttpResponse
    {
        $submission->load('student:id,name,identifier', 'assignment:id,title');
        $path = "submissions/{$submission->assignment_id}/{$submission->student_id}_{$submission->file_name}";

        if (Storage::disk('local')->exists($path)) {
            return response()->file(Storage::disk('local')->path($path));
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
        $validated = $request->validate([
            'title' => ['required', 'string', 'max:200'],
            'description' => ['required', 'string'],
            'due_at' => ['required', 'date'],
            'allow_reupload' => ['boolean'],
            'allow_late' => ['boolean'],
            'is_published' => ['boolean'],
        ]);

        $assignment->update([
            'title' => $validated['title'],
            'description' => $validated['description'],
            'due_at' => $validated['due_at'],
            'allow_reupload' => (bool) ($validated['allow_reupload'] ?? $assignment->allow_reupload),
            'allow_late' => (bool) ($validated['allow_late'] ?? $assignment->allow_late),
            'is_published' => (bool) ($validated['is_published'] ?? $assignment->is_published),
        ]);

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
        $classId = $assignment->class_id;
        $title = $assignment->title;
        $assignment->delete();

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
}
