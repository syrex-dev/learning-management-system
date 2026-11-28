<?php

namespace App\Http\Controllers;

use App\Models\Announcement;
use App\Models\AttendanceRecord;
use App\Models\AttendanceSession;
use App\Models\CourseClass;
use App\Models\CourseSession;
use App\Models\ForumReply;
use App\Models\ForumThread;
use App\Models\Grade;
use App\Models\Material;
use App\Models\SessionNote;
use App\Models\SessionPoll;
use App\Models\SessionPollVote;
use App\Models\SessionProgress;
use App\Models\UserNotification;
use App\Services\AuditLogger;
use App\Services\GradeCalculator;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

class ClassroomController extends Controller
{
    public function index(Request $request): Response
    {
        $user = $request->user();
        $query = CourseClass::query()
            ->with(['course.program', 'dosen:id,name,identifier', 'rps:id,class_id,status'])
            ->withCount(['enrollments' => fn ($q) => $q->where('status', 'aktif'), 'sessions'])
            ->where('is_active', true);

        if ($user->role === 'mahasiswa') {
            $query->whereIn('id', $user->enrollments()->where('status', 'aktif')->pluck('class_id'));
        } elseif ($user->role === 'dosen') {
            $query->where('dosen_id', $user->id);
        }

        $classes = $query->get()->map(function (CourseClass $cls) use ($user) {
            $completed = $user->role === 'mahasiswa'
                ? SessionProgress::query()
                    ->where('student_id', $user->id)
                    ->whereIn('course_session_id', $cls->sessions()->pluck('id'))
                    ->count()
                : 0;

            return [
                'id' => $cls->id,
                'code' => $cls->code,
                'section_name' => $cls->section_name,
                'course_code' => $cls->course->code,
                'course_name' => $cls->course->name,
                'sks' => $cls->course->sks,
                'prodi' => $cls->course->program->name,
                'dosen_name' => $cls->dosen->name,
                'schedule' => "{$cls->schedule_day}, {$cls->schedule_time}",
                'room' => $cls->room,
                'students_count' => $cls->enrollments_count,
                'rps_status' => $cls->rps?->status ?? 'draf',
                'completed_sessions' => $completed,
                'total_sessions' => max(1, $cls->sessions_count ?: 16),
            ];
        });

        return Inertia::render('Classes/Index', [
            'classes' => $classes,
        ]);
    }

    public function show(Request $request, CourseClass $courseClass): Response
    {
        $user = $request->user();
        $courseClass->load([
            'course.program',
            'dosen:id,name,identifier,email,avatar_path,updated_at',
            'period',
            'rps.reviewer:id,name',
            'sessions.materials',
            'sessions.polls.votes',
            'assignments.submissions' => fn ($q) => $q->when($user->role === 'mahasiswa', fn ($sq) => $sq->where('student_id', $user->id)),
            'quizzes.questions',
            'quizzes.attempts' => fn ($q) => $q->when($user->role === 'mahasiswa', fn ($sq) => $sq->where('student_id', $user->id)),
            'announcements.author:id,name,role,avatar_path,updated_at',
            'forumThreads' => fn ($q) => $q->orderByDesc('is_pinned')->latest(),
            'forumThreads.author:id,name,role,avatar_path,updated_at',
            'forumThreads.replies.author:id,name,role,avatar_path,updated_at',
        ]);

        if ($user->role === 'mahasiswa') {
            $courseClass->sessions->each(function (CourseSession $session) {
                $session->setRelation(
                    'materials',
                    $session->materials->filter(fn (Material $m) => $m->isVisibleToStudent())->values()
                );
            });
        }

        $completedSessionIds = $user->role === 'mahasiswa'
            ? SessionProgress::query()
                ->where('student_id', $user->id)
                ->whereIn('course_session_id', $courseClass->sessions->pluck('id'))
                ->pluck('course_session_id')
                ->all()
            : [];

        $openAttendance = AttendanceSession::query()
            ->with('session:id,session_number,title')
            ->where('class_id', $courseClass->id)
            ->where('is_open', true)
            ->first();

        $studentCheckedIn = false;
        if ($openAttendance && $user->role === 'mahasiswa') {
            $studentCheckedIn = AttendanceRecord::query()
                ->where('attendance_session_id', $openAttendance->id)
                ->where('student_id', $user->id)
                ->exists();
        }

        $grades = Grade::query()->where('class_id', $courseClass->id)->get();
        $distribution = ['A' => 0, 'AB' => 0, 'B' => 0, 'BC' => 0, 'C' => 0, 'D' => 0, 'E' => 0];
        foreach ($grades as $g) {
            if (isset($distribution[$g->letter_grade])) {
                $distribution[$g->letter_grade]++;
            }
        }

        $rosterAnalytics = [];
        if ($user->role !== 'mahasiswa') {
            $sessionIds = $courseClass->sessions->pluck('id');
            $assignmentIds = $courseClass->assignments->pluck('id');
            $totalSessionsCount = max(1, $sessionIds->count());
            $totalAssignmentsCount = $assignmentIds->count();

            $enrollments = $courseClass->enrollments()
                ->with('student:id,name,identifier,email,avatar_path,updated_at')
                ->where('status', 'aktif')
                ->get();

            $progressCounts = SessionProgress::query()
                ->whereIn('course_session_id', $sessionIds)
                ->selectRaw('student_id, COUNT(*) as cnt')
                ->groupBy('student_id')
                ->pluck('cnt', 'student_id');

            $submissionCounts = $assignmentIds->isNotEmpty()
                ? \App\Models\Submission::query()
                    ->whereIn('assignment_id', $assignmentIds)
                    ->selectRaw('student_id, COUNT(DISTINCT assignment_id) as cnt')
                    ->groupBy('student_id')
                    ->pluck('cnt', 'student_id')
                : collect();

            $gradeByStudent = $grades->keyBy('student_id');

            $rosterAnalytics = $enrollments
                ->map(function ($enr) use ($progressCounts, $submissionCounts, $gradeByStudent, $totalSessionsCount, $totalAssignmentsCount) {
                    $st = $enr->student;
                    if (! $st) {
                        return null;
                    }
                    $done = (int) ($progressCounts[$st->id] ?? 0);
                    $pct = (int) round(($done / $totalSessionsCount) * 100);
                    $subDone = (int) ($submissionCounts[$st->id] ?? 0);
                    $g = $gradeByStudent->get($st->id);
                    $attPct = $g ? (int) round((float) $g->presensi_score) : 100;

                    return [
                        'id' => $st->id,
                        'identifier' => $st->identifier,
                        'name' => $st->name,
                        'email' => $st->email,
                        'avatar_url' => $st->avatar_url,
                        'sessions_done' => $done,
                        'total_sessions' => $totalSessionsCount,
                        'progress_percent' => $pct,
                        'submissions_count' => $subDone,
                        'total_assignments' => $totalAssignmentsCount,
                        'attendance_percent' => $attPct,
                        'final_score' => $g ? (float) $g->final_score : 0,
                        'letter_grade' => $g?->letter_grade ?? '-',
                        'needs_attention' => $pct < 50 || $attPct < 75,
                    ];
                })
                ->filter()
                ->sortBy('identifier')
                ->values()
                ->all();
        }

        $sessionIdsAll = $courseClass->sessions->pluck('id');

        $myNotes = SessionNote::query()
            ->whereIn('course_session_id', $sessionIdsAll)
            ->where('user_id', $user->id)
            ->get()
            ->keyBy('course_session_id')
            ->map(fn (SessionNote $n) => [
                'reaction' => $n->reaction,
                'note' => $n->note,
                'updated_at' => $n->updated_at?->toIso8601String(),
            ]);

        $sessionPolls = [];
        foreach ($courseClass->sessions as $sess) {
            $sessionPolls[$sess->id] = $sess->polls->map(function (SessionPoll $poll) use ($user) {
                $opts = is_array($poll->options) ? $poll->options : [];
                $counts = array_fill(0, count($opts), 0);
                $myVote = null;

                foreach ($poll->votes as $v) {
                    if (isset($counts[$v->option_index])) {
                        $counts[$v->option_index]++;
                    }
                    if ($v->user_id === $user->id) {
                        $myVote = $v->option_index;
                    }
                }

                return [
                    'id' => $poll->id,
                    'question' => $poll->question,
                    'options' => $opts,
                    'is_active' => $poll->is_active,
                    'total_votes' => $poll->votes->count(),
                    'counts' => $counts,
                    'my_vote' => $myVote,
                ];
            })->values()->all();
        }

        return Inertia::render('Classes/Show', [
            'courseClass' => $courseClass,
            'completedSessionIds' => $completedSessionIds,
            'sessionPolls' => $sessionPolls,
            'mySessionNotes' => $myNotes,
            'openAttendance' => $openAttendance ? [
                'id' => $openAttendance->id,
                'session_number' => $openAttendance->session->session_number,
                'session_title' => $openAttendance->session->title,
                'token_code' => $openAttendance->token_code,
                'checked_in' => $studentCheckedIn,
            ] : null,
            'classAnalytics' => [
                'enrolled_count' => $courseClass->enrollments()->where('status', 'aktif')->count(),
                'avg_score' => $grades->count() > 0 ? round((float) $grades->avg('final_score'), 1) : 0,
                'avg_attendance' => $grades->count() > 0 ? round((float) $grades->avg('presensi_score'), 0) : 100,
                'distribution' => $distribution,
            ],
            'rosterAnalytics' => $rosterAnalytics,
            'canEditClass' => $user->hasPermission('classes.update')
                && ($courseClass->dosen_id === $user->id || $user->roleLevel() <= 3),
            'canReviewRps' => $user->hasPermission('rps.approve'),
            'initialTab' => $request->query('tab', 'sesi'),
        ]);
    }

    public function toggleSessionProgress(Request $request, CourseSession $session): RedirectResponse
    {
        $user = $request->user();
        $existing = SessionProgress::query()
            ->where('course_session_id', $session->id)
            ->where('student_id', $user->id)
            ->first();

        if ($existing) {
            $existing->delete();
            $msg = "Pertemuan {$session->session_number} ditandai belum selesai.";
        } else {
            if ($session->requires_previous && $session->session_number > 1) {
                $prevSession = CourseSession::query()
                    ->where('class_id', $session->class_id)
                    ->where('session_number', $session->session_number - 1)
                    ->first();

                $prevDone = $prevSession && SessionProgress::query()
                    ->where('course_session_id', $prevSession->id)
                    ->where('student_id', $user->id)
                    ->exists();

                if (! $prevDone) {
                    return back()->with('error', 'Prasyarat aktif: Selesaikan Pertemuan '.($session->session_number - 1).' terlebih dahulu.');
                }
            }

            SessionProgress::query()->create([
                'course_session_id' => $session->id,
                'student_id' => $user->id,
                'completed_at' => now(),
            ]);
            $msg = "Pertemuan {$session->session_number} ditandai selesai.";
        }

        return back()->with('success', $msg);
    }

    public function updateRps(Request $request, CourseClass $courseClass): RedirectResponse
    {
        $validated = $request->validate([
            'overview' => ['required', 'string', 'min:10'],
            'cpmk' => ['required', 'array', 'min:1'],
            'cpmk.*.code' => ['required', 'string', 'max:20'],
            'cpmk.*.description' => ['required', 'string'],
            'weights' => ['required', 'array'],
            'weights.presensi' => ['required', 'integer', 'min:0', 'max:100'],
            'weights.tugas' => ['required', 'integer', 'min:0', 'max:100'],
            'weights.kuis' => ['required', 'integer', 'min:0', 'max:100'],
            'weights.uts' => ['required', 'integer', 'min:0', 'max:100'],
            'weights.uas' => ['required', 'integer', 'min:0', 'max:100'],
            'submit_for_review' => ['boolean'],
        ]);

        if (! GradeCalculator::validateWeights($validated['weights'])) {
            return back()->withErrors([
                'weights' => 'Total kumulatif bobot (Presensi + Tugas + Kuis + UTS + UAS) wajib tepat 100%.',
            ]);
        }

        $rps = $courseClass->rps;
        $submit = (bool) ($validated['submit_for_review'] ?? false);

        $rps->update([
            'overview' => $validated['overview'],
            'cpmk' => $validated['cpmk'],
            'weights' => $validated['weights'],
            'status' => $submit ? 'diajukan' : ($rps->status === 'disetujui' ? 'disetujui' : 'draf'),
            'submitted_at' => $submit ? now() : $rps->submitted_at,
        ]);

        GradeCalculator::recalculateClass($courseClass);

        if ($submit) {
            AuditLogger::log(
                'RPS_SUBMITTED',
                "Dosen mengajukan RPS kelas {$courseClass->code} ke Kaprodi untuk validasi.",
                $request->user(),
                'Rps',
                $rps->id,
                ['weights' => $validated['weights']],
                $request
            );
        }

        return back()->with('success', $submit ? 'RPS diajukan ke Kaprodi untuk validasi.' : 'Perubahan RPS & bobot 100% tersimpan.');
    }

    public function reviewRps(Request $request, CourseClass $courseClass): RedirectResponse
    {
        $validated = $request->validate([
            'decision' => ['required', 'in:disetujui,perlu_revisi'],
            'reviewer_notes' => ['nullable', 'string'],
        ]);

        if ($validated['decision'] === 'perlu_revisi' && trim((string) ($validated['reviewer_notes'] ?? '')) === '') {
            return back()->withErrors([
                'reviewer_notes' => 'Catatan revisi wajib diisi saat mengembalikan RPS ke dosen pengampu.',
            ]);
        }

        $rps = $courseClass->rps;
        $rps->update([
            'status' => $validated['decision'],
            'reviewer_notes' => $validated['reviewer_notes'] ?: 'Disetujui oleh Kaprodi — lengkap 16 sesi dan bobot 100%.',
            'reviewed_by' => $request->user()->id,
            'approved_at' => $validated['decision'] === 'disetujui' ? now() : null,
        ]);

        UserNotification::query()->create([
            'user_id' => $courseClass->dosen_id,
            'title' => $validated['decision'] === 'disetujui'
                ? "RPS {$courseClass->code} Disetujui"
                : "RPS {$courseClass->code} Perlu Revisi",
            'body' => $rps->reviewer_notes,
            'category' => 'rps',
            'action_url' => "/classes/{$courseClass->id}?tab=rps",
        ]);

        AuditLogger::log(
            $validated['decision'] === 'disetujui' ? 'RPS_APPROVED' : 'RPS_REJECTED',
            "Kaprodi menetapkan status RPS {$courseClass->code}: {$validated['decision']}.",
            $request->user(),
            'Rps',
            $rps->id,
            ['notes' => $rps->reviewer_notes],
            $request
        );

        return back()->with('success', $validated['decision'] === 'disetujui' ? 'RPS kelas berhasil disetujui.' : 'RPS dikembalikan ke dosen dengan catatan revisi.');
    }

    public function updateSession(Request $request, CourseSession $session): RedirectResponse
    {
        $validated = $request->validate([
            'title' => ['required', 'string', 'max:200'],
            'sub_cpmk' => ['nullable', 'string', 'max:255'],
            'learning_method' => ['required', 'string', 'max:80'],
            'virtual_meet_url' => ['nullable', 'url', 'max:255'],
            'is_published' => ['boolean'],
            'requires_previous' => ['boolean'],
        ]);

        $session->update($validated);

        return back()->with('success', "Pertemuan {$session->session_number} diperbarui.");
    }

    public function storeMaterial(Request $request, CourseSession $session): RedirectResponse
    {
        $validated = $request->validate([
            'title' => ['required', 'string', 'max:200'],
            'type' => ['required', 'in:pdf,slide,video,link'],
            'description' => ['nullable', 'string'],
            'external_url' => ['nullable', 'string', 'max:500'],
            'file' => ['nullable', 'file', 'max:15360'],
            'status' => ['nullable', 'in:draf,terjadwal,terbit'],
            'published_at' => ['nullable', 'date'],
        ]);

        $status = $validated['status'] ?? 'terbit';
        $publishedAt = match ($status) {
            'terbit' => now(),
            'terjadwal' => $validated['published_at'] ?? now()->addDay(),
            default => null,
        };

        $uploaded = $request->file('file');
        $storedPath = null;
        $fileName = null;
        $fileSizeKb = rand(450, 2400);

        if ($uploaded) {
            $storedPath = $uploaded->store('materials', 'local');
            $fileName = $uploaded->getClientOriginalName();
            $fileSizeKb = max(1, (int) round($uploaded->getSize() / 1024));
        } elseif (! empty($validated['external_url'])) {
            $fileName = $validated['type'] === 'video' ? 'YouTube / Video Stream' : 'Tautan Referensi';
            $fileSizeKb = 0;
        } elseif ($validated['type'] === 'pdf' || $validated['type'] === 'slide') {
            $fileName = str()->slug($validated['title']).'.'.$validated['type'];
        }

        Material::query()->create([
            'course_session_id' => $session->id,
            'title' => $validated['title'],
            'type' => $validated['type'],
            'description' => ($validated['description'] ?? null) ?: 'Materi pembelajaran resmi pertemuan '.$session->session_number,
            'file_name' => $fileName,
            'file_size_kb' => $fileSizeKb,
            'external_url' => $storedPath ?: (($validated['external_url'] ?? null) ?: null),
            'preview_content' => ($validated['description'] ?? null) ?: "Materi {$validated['title']} (Pertemuan {$session->session_number}). Disajikan melalui tautan Signed URL sementara 5 menit.",
            'status' => $status,
            'published_at' => $publishedAt,
        ]);

        $statusLabel = $status === 'terbit' ? 'diterbitkan' : ($status === 'terjadwal' ? 'dijadwalkan rilis' : 'disimpan sebagai draf');

        return back()->with('success', "Materi baru {$statusLabel} pada pertemuan {$session->session_number}.");
    }

    public function updateMaterialStatus(Request $request, Material $material): RedirectResponse
    {
        $validated = $request->validate([
            'status' => ['required', 'in:draf,terjadwal,terbit'],
            'published_at' => ['nullable', 'date'],
        ]);

        $status = $validated['status'];
        $publishedAt = match ($status) {
            'terbit' => now(),
            'terjadwal' => $validated['published_at'] ?? ($material->published_at ?? now()->addDay()),
            default => null,
        };

        $material->update([
            'status' => $status,
            'published_at' => $publishedAt,
        ]);

        return back()->with('success', "Status rilis materi \"{$material->title}\" diubah menjadi {$status}.");
    }

    public function destroyMaterial(Request $request, Material $material): RedirectResponse
    {
        $user = $request->user();
        $session = $material->session;
        $courseClass = $session?->courseClass;

        if ($courseClass && $courseClass->dosen_id !== $user->id && $user->roleLevel() > 3) {
            abort(403, 'Anda tidak berwenang menghapus materi pada kelas ini.');
        }

        $title = $material->title;
        if ($material->external_url && str_starts_with($material->external_url, 'materials/')) {
            Storage::disk('local')->delete($material->external_url);
        }

        $material->delete();

        AuditLogger::log(
            'MATERIAL_DELETED',
            "{$user->name} menghapus materi \"{$title}\" dari pertemuan {$session?->session_number}.",
            $user,
            'Material',
            null,
            ['title' => $title],
            $request
        );

        return back()->with('success', "Materi \"{$title}\" berhasil dihapus.");
    }

    public function issueSignedLink(Request $request, Material $material): JsonResponse
    {
        $expiresAt = now()->addMinutes(5);
        $signedUrl = URL::temporarySignedRoute('materials.preview', $expiresAt, [
            'material' => $material->id,
        ]);
        $downloadUrl = ($material->external_url && Storage::disk('local')->exists($material->external_url))
            ? URL::temporarySignedRoute('materials.download', $expiresAt, ['material' => $material->id])
            : null;

        AuditLogger::log(
            'SIGNED_URL_ISSUED',
            "Signed URL 5 menit diterbitkan untuk materi {$material->title}.",
            $request->user(),
            'Material',
            $material->id,
            ['expires_at' => $expiresAt->toIso8601String()],
            $request
        );

        return response()->json([
            'url' => $signedUrl,
            'download_url' => $downloadUrl,
            'expires_at' => $expiresAt->toIso8601String(),
            'ttl_seconds' => 300,
            'label' => $material->title,
        ]);
    }

    public function previewMaterial(Request $request, Material $material): Response
    {
        $material->increment('download_count');
        $material->load('session.courseClass.course');
        $hasStoredFile = $material->external_url && Storage::disk('local')->exists($material->external_url);

        return Inertia::render('Classes/MaterialPreview', [
            'material' => $material,
            'verifiedSignature' => true,
            'expiresTimestamp' => (int) $request->query('expires'),
            'downloadUrl' => $hasStoredFile
                ? URL::temporarySignedRoute('materials.download', now()->addMinutes(5), ['material' => $material->id])
                : null,
            'inlineFileUrl' => $hasStoredFile
                ? URL::temporarySignedRoute('materials.inline', now()->addMinutes(5), ['material' => $material->id])
                : null,
        ]);
    }

    public function inlineMaterial(Material $material): BinaryFileResponse
    {
        if (! $material->external_url || ! Storage::disk('local')->exists($material->external_url)) {
            abort(404, 'Berkas fisik tidak ditemukan.');
        }

        return response()->file(Storage::disk('local')->path($material->external_url));
    }

    public function downloadMaterial(Material $material): BinaryFileResponse
    {
        if (! $material->external_url || ! Storage::disk('local')->exists($material->external_url)) {
            abort(404, 'Berkas fisik tidak ditemukan di object storage.');
        }

        return response()->download(
            Storage::disk('local')->path($material->external_url),
            $material->file_name ?: basename($material->external_url)
        );
    }

    public function storeAnnouncement(Request $request, CourseClass $courseClass): RedirectResponse
    {
        $validated = $request->validate([
            'title' => ['required', 'string', 'max:180'],
            'body' => ['required', 'string'],
        ]);

        Announcement::query()->create([
            'class_id' => $courseClass->id,
            'author_id' => $request->user()->id,
            'title' => $validated['title'],
            'body' => $validated['body'],
            'is_pinned' => false,
        ]);

        return back()->with('success', 'Pengumuman kelas berhasil dipublikasikan.');
    }

    public function storeThread(Request $request, CourseClass $courseClass): RedirectResponse
    {
        $validated = $request->validate([
            'title' => ['required', 'string', 'max:180'],
            'body' => ['required', 'string'],
        ]);

        ForumThread::query()->create([
            'class_id' => $courseClass->id,
            'author_id' => $request->user()->id,
            'title' => $validated['title'],
            'body' => $validated['body'],
        ]);

        return back()->with('success', 'Topik diskusi baru dibuka.');
    }

    public function replyThread(Request $request, ForumThread $thread): RedirectResponse
    {
        $validated = $request->validate([
            'body' => ['required', 'string'],
        ]);

        ForumReply::query()->create([
            'forum_thread_id' => $thread->id,
            'author_id' => $request->user()->id,
            'body' => $validated['body'],
        ]);

        return back()->with('success', 'Balasan diskusi dikirim.');
    }

    public function togglePinThread(ForumThread $thread): RedirectResponse
    {
        $thread->update(['is_pinned' => ! $thread->is_pinned]);

        return back()->with('success', $thread->is_pinned ? 'Topik diskusi disematkan di urutan teratas.' : 'Semat topik diskusi dilepas.');
    }

    public function toggleVerifyReply(ForumReply $reply): RedirectResponse
    {
        $reply->update(['is_verified_answer' => ! $reply->is_verified_answer]);

        return back()->with('success', $reply->is_verified_answer ? 'Balasan ditandai sebagai Jawaban Terverifikasi Dosen.' : 'Tanda verifikasi balasan dilepas.');
    }

    public function storePoll(Request $request, CourseSession $session): RedirectResponse
    {
        $validated = $request->validate([
            'question' => ['required', 'string', 'min:5', 'max:255'],
            'options' => ['required', 'array', 'min:2', 'max:5'],
            'options.*' => ['required', 'string', 'max:140'],
        ]);

        SessionPoll::query()->create([
            'course_session_id' => $session->id,
            'created_by' => $request->user()->id,
            'question' => trim($validated['question']),
            'options' => collect($validated['options'])->map(fn ($o) => trim((string) $o))->values()->all(),
            'is_active' => true,
        ]);

        return back()->with('success', "Polling interaktif ditambahkan ke Pertemuan {$session->session_number}.");
    }

    public function destroyPoll(SessionPoll $poll): RedirectResponse
    {
        $poll->delete();

        return back()->with('success', 'Polling interaktif dihapus.');
    }

    public function votePoll(Request $request, SessionPoll $poll): RedirectResponse
    {
        $options = is_array($poll->options) ? $poll->options : [];
        $maxIdx = max(0, count($options) - 1);

        $validated = $request->validate([
            'option_index' => ['required', 'integer', 'min:0', "max:{$maxIdx}"],
        ]);

        SessionPollVote::query()->updateOrCreate(
            ['session_poll_id' => $poll->id, 'user_id' => $request->user()->id],
            ['option_index' => $validated['option_index']]
        );

        return back()->with('success', 'Suara polling Anda tercatat!');
    }

    public function saveSessionNote(Request $request, CourseSession $session): RedirectResponse
    {
        $validated = $request->validate([
            'reaction' => ['nullable', 'in:paham,seru,butuh_penjelasan'],
            'note' => ['nullable', 'string', 'max:1500'],
        ]);

        SessionNote::query()->updateOrCreate(
            ['course_session_id' => $session->id, 'user_id' => $request->user()->id],
            [
                'reaction' => $validated['reaction'] ?? null,
                'note' => $validated['note'] ?? null,
            ]
        );

        return back()->with('success', "Catatan & refleksi belajar Pertemuan {$session->session_number} tersimpan.");
    }
}
