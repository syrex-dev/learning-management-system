<?php

use App\Http\Controllers\AdminController;
use App\Http\Controllers\AssignmentController;
use App\Http\Controllers\ClassroomController;
use App\Http\Controllers\DashboardController;
use App\Http\Controllers\EvaluationController;
use App\Http\Controllers\GradeAndAttendanceController;
use App\Http\Controllers\ProfileController;
use App\Http\Controllers\QuizController;
use App\Http\Controllers\RbacController;
use App\Http\Controllers\SsoAuthController;
use Illuminate\Support\Facades\Route;

Route::get('/', function () {
    return auth()->check()
        ? redirect()->route('dashboard')
        : redirect()->route('sso.authorize');
});

// Tokenized iCal Calendar Subscription Feed
Route::get('/calendar/feed/{token}.ics', [GradeAndAttendanceController::class, 'calendarFeedByToken'])
    ->where('token', '[A-Za-z0-9]{24,64}')
    ->middleware('throttle:60,1')
    ->name('calendar.feed');

// SSO OIDC PKCE Gateway
Route::prefix('sso')->group(function () {
    Route::get('/authorize', [SsoAuthController::class, 'showAuthorize'])->name('sso.authorize');
    Route::get('/redirect', [SsoAuthController::class, 'redirectToOidc'])->name('sso.redirect');
    Route::get('/callback', [SsoAuthController::class, 'handleOidcCallback'])->name('sso.callback');
    Route::post('/backchannel-logout', [SsoAuthController::class, 'backChannelLogout'])->middleware('throttle:30,1')->name('sso.backchannel-logout');
    Route::post('/login', [SsoAuthController::class, 'login'])->middleware('throttle:30,1')->name('sso.login');
    Route::post('/forgot-password/send-otp', [SsoAuthController::class, 'sendForgotOtp'])->middleware('throttle:15,1')->name('sso.forgot.send-otp');
    Route::post('/forgot-password/reset-otp', [SsoAuthController::class, 'resetWithOtp'])->middleware('throttle:15,1')->name('sso.forgot.reset-otp');
    Route::post('/forgot-password/request-admin', [SsoAuthController::class, 'requestAdminReset'])->middleware('throttle:15,1')->name('sso.forgot.request-admin');
    Route::post('/logout', [SsoAuthController::class, 'logout'])->name('sso.logout');
});

// Authenticated routes (First-login UU PDP consent + Force Initial Password + OIDC 8h Session Limit + Dynamic RBAC)
Route::middleware(['auth', 'sso.lifetime'])->group(function () {
    Route::get('/avatars/{user}', [ProfileController::class, 'showAvatar'])->middleware('throttle:120,1')->name('avatars.show');
    Route::get('/privacy-consent', [SsoAuthController::class, 'showPrivacyConsent'])->name('privacy.consent');
    Route::post('/privacy-consent', [SsoAuthController::class, 'acceptPrivacyConsent'])->name('privacy.consent.accept');
    Route::get('/password-required', [SsoAuthController::class, 'showForcePasswordChange'])->name('password.required');
    Route::post('/password-required', [SsoAuthController::class, 'updateRequiredPassword'])->name('password.required.update');

    Route::middleware(['password.changed', 'privacy'])->group(function () {
        Route::post('/sso/keep-alive', [SsoAuthController::class, 'keepAlive'])->name('sso.keep-alive');
        Route::get('/dashboard', [DashboardController::class, 'index'])->name('dashboard');
        Route::post('/announcements', [DashboardController::class, 'storeCampusAnnouncement'])
            ->middleware('permission:announcements.create')
            ->name('announcements.campus.store');
        Route::get('/profile', [ProfileController::class, 'show'])->name('profile.show');
        Route::post('/profile/contact', [ProfileController::class, 'updateContact'])->middleware('throttle:30,1')->name('profile.contact.update');
        Route::post('/profile/personal-email/send-otp', [ProfileController::class, 'sendPersonalEmailOtp'])->middleware('throttle:10,1')->name('profile.personal-email.send-otp');
        Route::post('/profile/personal-email/verify', [ProfileController::class, 'verifyPersonalEmailOtp'])->middleware('throttle:15,1')->name('profile.personal-email.verify');
        Route::delete('/profile/personal-email/pending', [ProfileController::class, 'cancelPendingPersonalEmail'])->name('profile.personal-email.cancel');
        Route::delete('/profile/personal-email', [ProfileController::class, 'destroyPersonalEmail'])->name('profile.personal-email.destroy');
        Route::post('/profile/avatar', [ProfileController::class, 'updateAvatar'])->middleware('throttle:20,1')->name('profile.avatar.update');
        Route::delete('/profile/avatar', [ProfileController::class, 'destroyAvatar'])->name('profile.avatar.destroy');
        Route::post('/profile/password/send-otp', [ProfileController::class, 'sendPasswordOtp'])->middleware('throttle:15,1')->name('profile.password.send-otp');
        Route::post('/profile/sessions/logout-others', [ProfileController::class, 'revokeOtherSessions'])->name('profile.sessions.logout-others');
        Route::delete('/profile/sessions/{sessionId}', [ProfileController::class, 'revokeSingleSession'])->name('profile.sessions.destroy');
        Route::post('/profile/password/request-admin', [ProfileController::class, 'requestAdminPasswordReset'])->middleware('throttle:15,1')->name('profile.password.request-admin');
        Route::post('/profile/password', [ProfileController::class, 'updatePassword'])->middleware('throttle:15,1')->name('profile.password');
        Route::get('/profile/export-my-data', [ProfileController::class, 'exportMyData'])->name('profile.export');
        Route::post('/profile/sus-survey', [ProfileController::class, 'storeUsabilitySurvey'])->name('profile.sus-survey');
        Route::post('/profile/two-factor/enable', [ProfileController::class, 'enableTwoFactor'])->middleware('throttle:15,1')->name('profile.2fa.enable');
        Route::post('/profile/two-factor/confirm', [ProfileController::class, 'confirmTwoFactor'])->middleware('throttle:15,1')->name('profile.2fa.confirm');
        Route::post('/profile/two-factor/disable', [ProfileController::class, 'disableTwoFactor'])->middleware('throttle:15,1')->name('profile.2fa.disable');
        Route::post('/profile/notification-preferences', [ProfileController::class, 'updateNotificationPreferences'])->middleware('throttle:30,1')->name('profile.notification-preferences');
        Route::get('/notifications', [DashboardController::class, 'notificationsIndex'])->name('notifications.index');
        Route::post('/notifications/read-all', [DashboardController::class, 'markNotificationsRead'])->name('notifications.read-all');
        Route::post('/notifications/{notification}/read', [DashboardController::class, 'markSingleNotificationRead'])->name('notifications.read');

        // Ruang Kuliah Digital 16 Sesi & RPS
        Route::get('/classes', [ClassroomController::class, 'index'])->middleware('permission:classes.view')->name('classes.index');
        Route::get('/classes/{courseClass}', [ClassroomController::class, 'show'])->middleware('permission:classes.view')->name('classes.show');
        Route::post('/sessions/{session}/toggle-progress', [ClassroomController::class, 'toggleSessionProgress'])
            ->middleware('permission:classes.view')
            ->name('sessions.toggle-progress');

        Route::post('/classes/{courseClass}/rps', [ClassroomController::class, 'updateRps'])
            ->middleware('permission:rps.update')
            ->name('classes.rps.update');
        Route::post('/sessions/{session}/update', [ClassroomController::class, 'updateSession'])
            ->middleware('permission:classes.update')
            ->name('sessions.update');
        Route::post('/sessions/{session}/materials', [ClassroomController::class, 'storeMaterial'])
            ->middleware(['permission:classes.update', 'throttle:30,1'])
            ->name('materials.store');
        Route::post('/materials/{material}/status', [ClassroomController::class, 'updateMaterialStatus'])
            ->middleware('permission:classes.update')
            ->name('materials.status');
        Route::delete('/materials/{material}', [ClassroomController::class, 'destroyMaterial'])
            ->middleware('permission:classes.update')
            ->name('materials.destroy');
        Route::post('/sessions/{session}/polls', [ClassroomController::class, 'storePoll'])
            ->middleware('permission:classes.update')
            ->name('sessions.polls.store');
        Route::delete('/polls/{poll}', [ClassroomController::class, 'destroyPoll'])
            ->middleware('permission:classes.update')
            ->name('polls.destroy');
        Route::post('/polls/{poll}/vote', [ClassroomController::class, 'votePoll'])
            ->middleware('permission:classes.view')
            ->name('polls.vote');
        Route::post('/sessions/{session}/note', [ClassroomController::class, 'saveSessionNote'])
            ->middleware('permission:classes.view')
            ->name('sessions.note.save');
        Route::post('/classes/{courseClass}/announcements', [ClassroomController::class, 'storeAnnouncement'])
            ->middleware(['permission:announcements.create', 'throttle:30,1'])
            ->name('announcements.store');
        Route::post('/announcements/{announcement}/update', [ClassroomController::class, 'updateAnnouncement'])
            ->middleware(['permission:announcements.create', 'throttle:30,1'])
            ->name('announcements.update');
        Route::post('/announcements/{announcement}/toggle-pin', [ClassroomController::class, 'togglePinAnnouncement'])
            ->middleware('permission:announcements.create')
            ->name('announcements.toggle-pin');
        Route::delete('/announcements/{announcement}', [ClassroomController::class, 'destroyAnnouncement'])
            ->middleware('permission:announcements.create')
            ->name('announcements.destroy');
        Route::get('/announcements/{announcement}/attachment', [ClassroomController::class, 'downloadAnnouncementAttachment'])
            ->middleware('permission:classes.view')
            ->name('announcements.attachment');
        Route::get('/classes/{courseClass}/notes/export', [ClassroomController::class, 'exportSessionNotes'])
            ->middleware('permission:classes.view')
            ->name('classes.notes.export');
        Route::post('/classes/{courseClass}/toggle-gamification', [ClassroomController::class, 'toggleGamification'])
            ->middleware('permission:classes.update')
            ->name('classes.toggle-gamification');
        Route::post('/classes/{courseClass}/evaluations', [ClassroomController::class, 'storeEvaluation'])
            ->middleware(['permission:classes.view', 'throttle:30,1'])
            ->name('classes.evaluations.store');
        Route::get('/evaluations', [EvaluationController::class, 'index'])
            ->middleware('permission:classes.view|academic.view')
            ->name('evaluations.index');
        Route::get('/evaluations/export', [EvaluationController::class, 'export'])
            ->middleware('permission:classes.view|academic.view')
            ->name('evaluations.export');
        Route::get('/evaluations/accreditation-export', [EvaluationController::class, 'exportAccreditation'])
            ->middleware('permission:academic.view|rps.approve')
            ->name('evaluations.accreditation-export');
        Route::post('/classes/{courseClass}/assignments', [AssignmentController::class, 'store'])
            ->middleware('permission:assignments.create')
            ->name('assignments.store');
        Route::post('/rubric-templates', [AssignmentController::class, 'storeRubricTemplate'])
            ->middleware('permission:assignments.create')
            ->name('rubric-templates.store');
        Route::delete('/rubric-templates/{rubricTemplate}', [AssignmentController::class, 'destroyRubricTemplate'])
            ->middleware('permission:assignments.create')
            ->name('rubric-templates.destroy');
        Route::post('/assignments/{assignment}/update', [AssignmentController::class, 'update'])
            ->middleware('permission:assignments.create')
            ->name('assignments.update');
        Route::delete('/assignments/{assignment}', [AssignmentController::class, 'destroy'])
            ->middleware('permission:assignments.create')
            ->name('assignments.destroy');
        Route::post('/classes/{courseClass}/quizzes', [QuizController::class, 'store'])
            ->middleware('permission:quizzes.create')
            ->name('quizzes.store');
        Route::post('/quizzes/{quiz}/update', [QuizController::class, 'updateQuiz'])
            ->middleware('permission:quizzes.create')
            ->name('quizzes.update');
        Route::delete('/quizzes/{quiz}', [QuizController::class, 'destroyQuiz'])
            ->middleware('permission:quizzes.create')
            ->name('quizzes.destroy');
        Route::post('/quizzes/{quiz}/questions', [QuizController::class, 'storeQuestion'])
            ->middleware('permission:quizzes.create')
            ->name('quizzes.questions.store');
        Route::post('/quizzes/questions/{question}', [QuizController::class, 'updateQuestion'])
            ->middleware('permission:quizzes.create')
            ->name('quizzes.questions.update');
        Route::delete('/quizzes/questions/{question}', [QuizController::class, 'destroyQuestion'])
            ->middleware('permission:quizzes.create')
            ->name('quizzes.questions.destroy');
        Route::post('/quizzes/{quiz}/import-questions', [QuizController::class, 'importQuestions'])
            ->middleware('permission:quizzes.create')
            ->name('quizzes.questions.import');
        Route::post('/quizzes/{quiz}/import-bank', [QuizController::class, 'importFromBank'])
            ->middleware('permission:quizzes.create')
            ->name('quizzes.questions.import-bank');
        Route::post('/quizzes/questions/{question}/save-to-bank', [QuizController::class, 'pushQuestionToBank'])
            ->middleware('permission:quizzes.create')
            ->name('quizzes.questions.save-bank');
        Route::post('/classes/{courseClass}/question-bank', [QuizController::class, 'storeBankQuestion'])
            ->middleware('permission:quizzes.create')
            ->name('question-bank.store');
        Route::delete('/question-bank/{bankQuestion}', [QuizController::class, 'destroyBankQuestion'])
            ->middleware('permission:quizzes.create')
            ->name('question-bank.destroy');

        Route::post('/classes/{courseClass}/rps/review', [ClassroomController::class, 'reviewRps'])
            ->middleware('permission:rps.approve')
            ->name('classes.rps.review');

        // Signed URL 5 Menit untuk Materi (FR-KLS-08)
        Route::post('/materials/{material}/signed-link', [ClassroomController::class, 'issueSignedLink'])
            ->middleware(['permission:classes.view', 'throttle:40,1'])
            ->name('materials.signed-link');
        Route::get('/materials/{material}/viewer', [ClassroomController::class, 'viewerMaterial'])
            ->middleware('signed')
            ->name('materials.viewer');
        Route::get('/materials/{material}/preview', [ClassroomController::class, 'previewMaterial'])
            ->middleware('signed')
            ->name('materials.preview');
        Route::get('/materials/{material}/inline', [ClassroomController::class, 'inlineMaterial'])
            ->middleware('signed')
            ->name('materials.inline');
        Route::get('/materials/{material}/download', [ClassroomController::class, 'downloadMaterial'])
            ->middleware('signed')
            ->name('materials.download');

        // Forum Diskusi
        Route::post('/classes/{courseClass}/threads', [ClassroomController::class, 'storeThread'])
            ->middleware('permission:forum.participate')
            ->name('threads.store');
        Route::post('/threads/{thread}/replies', [ClassroomController::class, 'replyThread'])
            ->middleware(['permission:forum.participate', 'throttle:40,1'])
            ->name('threads.reply');
        Route::post('/threads/{thread}/toggle-pin', [ClassroomController::class, 'togglePinThread'])
            ->middleware('permission:classes.update')
            ->name('threads.toggle-pin');
        Route::post('/threads/{thread}/toggle-lock', [ClassroomController::class, 'toggleLockThread'])
            ->middleware('permission:classes.update')
            ->name('threads.toggle-lock');
        Route::post('/replies/{reply}/toggle-verify', [ClassroomController::class, 'toggleVerifyReply'])
            ->middleware('permission:classes.update')
            ->name('replies.toggle-verify');
        Route::get('/replies/{reply}/attachment', [ClassroomController::class, 'downloadReplyAttachment'])
            ->middleware('permission:classes.view')
            ->name('replies.attachment');
        Route::delete('/threads/{thread}', [ClassroomController::class, 'destroyThread'])
            ->middleware('permission:forum.participate')
            ->name('threads.destroy');
        Route::delete('/replies/{reply}', [ClassroomController::class, 'destroyReply'])
            ->middleware('permission:forum.participate')
            ->name('replies.destroy');

        // Tugas & Penilaian Rubrik
        Route::get('/classes/{courseClass}/assignments/{assignment}', [AssignmentController::class, 'show'])
            ->middleware('permission:assignments.view')
            ->name('assignments.show');
        Route::get('/assignments/{assignment}/attachment', [AssignmentController::class, 'downloadAssignmentAttachment'])
            ->middleware('permission:assignments.view')
            ->name('assignments.attachment');
        Route::post('/classes/{courseClass}/assignments/{assignment}/release-grades', [AssignmentController::class, 'releaseGrades'])
            ->middleware('permission:assignments.grade')
            ->name('assignments.release-grades');
        Route::get('/classes/{courseClass}/assignments/{assignment}/submissions-zip', [AssignmentController::class, 'downloadAllSubmissionsZip'])
            ->middleware(['permission:assignments.grade', 'throttle:15,1'])
            ->name('assignments.submissions-zip');
        Route::post('/classes/{courseClass}/assignments/{assignment}/submit', [AssignmentController::class, 'submit'])
            ->middleware(['permission:assignments.submit', 'throttle:30,1'])
            ->name('assignments.submit');
        Route::post('/classes/{courseClass}/assignments/{assignment}/groups', [AssignmentController::class, 'storeGroup'])
            ->middleware('permission:assignments.create')
            ->name('assignments.groups.store');
        Route::delete('/assignment-groups/{group}', [AssignmentController::class, 'destroyGroup'])
            ->middleware('permission:assignments.create')
            ->name('assignments.groups.destroy');
        Route::post('/classes/{courseClass}/assignments/{assignment}/overrides', [AssignmentController::class, 'storeOverride'])
            ->middleware('permission:assignments.create')
            ->name('assignments.overrides.store');
        Route::delete('/assignment-overrides/{override}', [AssignmentController::class, 'destroyOverride'])
            ->middleware('permission:assignments.create')
            ->name('assignments.overrides.destroy');
        Route::post('/submissions/{submission}/grade', [AssignmentController::class, 'grade'])
            ->middleware('permission:assignments.grade')
            ->name('submissions.grade');
        Route::get('/submissions/{submission}/preview', [AssignmentController::class, 'previewSubmission'])
            ->middleware('permission:assignments.grade')
            ->name('submissions.preview');
        Route::get('/submissions/{submission}/download', [AssignmentController::class, 'downloadSubmission'])
            ->middleware('permission:assignments.grade')
            ->name('submissions.download');
        Route::get('/submissions/{submission}/viewer', [AssignmentController::class, 'viewerSubmission'])
            ->middleware('permission:assignments.view')
            ->name('submissions.viewer');
        Route::get('/submissions/{submission}/tab', [AssignmentController::class, 'openSubmissionTab'])
            ->middleware('permission:assignments.view')
            ->name('submissions.tab');
        Route::get('/submissions/{submission}/inline', [AssignmentController::class, 'inlineSubmission'])
            ->middleware('permission:assignments.view')
            ->name('submissions.inline');
        Route::get('/submissions/{submission}/my-download', [AssignmentController::class, 'downloadOwnSubmission'])
            ->middleware('permission:assignments.view')
            ->name('submissions.download-mine');
        Route::post('/submissions/preview-draft', [AssignmentController::class, 'previewDraft'])
            ->middleware(['permission:assignments.submit', 'throttle:30,1'])
            ->name('submissions.preview-draft');

        // Kuis Daring Fokus & Autosave
        Route::get('/classes/{courseClass}/quizzes/{quiz}', [QuizController::class, 'show'])
            ->middleware('permission:quizzes.view')
            ->name('quizzes.show');
        Route::post('/classes/{courseClass}/quizzes/{quiz}/start', [QuizController::class, 'start'])
            ->middleware('permission:quizzes.take')
            ->name('quizzes.start');
        Route::post('/quiz-attempts/{attempt}/autosave', [QuizController::class, 'autosave'])
            ->middleware(['permission:quizzes.take', 'throttle:120,1'])
            ->name('quizzes.autosave');
        Route::post('/quiz-attempts/{attempt}/submit', [QuizController::class, 'submit'])
            ->middleware('permission:quizzes.take')
            ->name('quizzes.submit');
        Route::post('/quiz-attempts/{attempt}/grade-essay', [QuizController::class, 'gradeEssay'])
            ->middleware('permission:quizzes.grade')
            ->name('quizzes.grade-essay');
        Route::get('/quizzes/{quiz}/export', [QuizController::class, 'exportAttempts'])
            ->middleware('permission:quizzes.grade')
            ->name('quizzes.export');

        // Presensi, Kalender & Buku Nilai + Ekspor CSV/XLSX Baku
        Route::get('/calendar', [GradeAndAttendanceController::class, 'calendarIndex'])
            ->middleware('permission:classes.view|academic.view')
            ->name('calendar.index');
        Route::get('/calendar/export.ics', [GradeAndAttendanceController::class, 'exportCalendarIcs'])
            ->middleware('permission:classes.view|academic.view')
            ->name('calendar.export');
        Route::post('/calendar/feed-token', [GradeAndAttendanceController::class, 'regenerateCalendarFeedToken'])
            ->middleware('permission:classes.view|academic.view')
            ->name('calendar.feed-token');
        Route::get('/attendance', [GradeAndAttendanceController::class, 'attendanceIndex'])
            ->middleware('permission:attendance.view')
            ->name('attendance.index');
        Route::post('/attendance/{attendanceSession}/checkin', [GradeAndAttendanceController::class, 'checkIn'])
            ->middleware(['permission:attendance.checkin', 'throttle:40,1'])
            ->name('attendance.checkin');
        Route::post('/attendance/{attendanceSession}/excuse', [GradeAndAttendanceController::class, 'submitExcuse'])
            ->middleware(['permission:attendance.checkin', 'throttle:20,1'])
            ->name('attendance.excuse');
        Route::post('/classes/{courseClass}/attendance', [GradeAndAttendanceController::class, 'openAttendanceSession'])
            ->middleware('permission:attendance.manage')
            ->name('attendance.open');
        Route::post('/attendance/{attendanceSession}/close', [GradeAndAttendanceController::class, 'closeAttendanceSession'])
            ->middleware('permission:attendance.manage')
            ->name('attendance.close');
        Route::post('/attendance/{attendanceSession}/records', [GradeAndAttendanceController::class, 'updateAttendanceRecords'])
            ->middleware('permission:attendance.manage')
            ->name('attendance.records.update');
        Route::get('/classes/{courseClass}/attendance/export', [GradeAndAttendanceController::class, 'exportAttendance'])
            ->middleware('permission:attendance.export')
            ->name('attendance.export');

        Route::get('/grades', [GradeAndAttendanceController::class, 'gradesIndex'])
            ->middleware('permission:grades.view')
            ->name('grades.index');
        Route::get('/grades/transcript/verify/{user}/{checksum}', [GradeAndAttendanceController::class, 'verifyTranscript'])
            ->middleware('permission:grades.view')
            ->name('grades.transcript.verify');
        Route::post('/classes/{courseClass}/grades', [GradeAndAttendanceController::class, 'updateClassGrades'])
            ->middleware('permission:grades.update')
            ->name('grades.update');
        Route::post('/classes/{courseClass}/grades/toggle-lock', [GradeAndAttendanceController::class, 'toggleGradeLock'])
            ->middleware('permission:grades.update')
            ->name('grades.toggle-lock');
        Route::get('/classes/{courseClass}/grades/template', [GradeAndAttendanceController::class, 'downloadGradeTemplate'])
            ->middleware('permission:grades.update')
            ->name('grades.template');
        Route::post('/classes/{courseClass}/grades/import', [GradeAndAttendanceController::class, 'importClassGrades'])
            ->middleware(['permission:grades.update', 'throttle:15,1'])
            ->name('grades.import');
        Route::get('/classes/{courseClass}/grades/export', [GradeAndAttendanceController::class, 'exportGrades'])
            ->middleware('permission:grades.export')
            ->name('grades.export');

        // Perwalian Dosen PA
        Route::get('/advising', [GradeAndAttendanceController::class, 'advisingIndex'])
            ->middleware('permission:advising.view')
            ->name('advising.index');
        Route::get('/advising/export', [GradeAndAttendanceController::class, 'exportAdvisingCsv'])
            ->middleware('permission:advising.view')
            ->name('advising.export');
        Route::post('/advising/{student}/notes', [GradeAndAttendanceController::class, 'storeAdvisingNote'])
            ->middleware('permission:advising.manage')
            ->name('advising.notes.store');
        Route::delete('/advising/notes/{advisingNote}', [GradeAndAttendanceController::class, 'destroyAdvisingNote'])
            ->middleware('permission:advising.manage')
            ->name('advising.notes.destroy');

        // Modul Admin Akademik & Impor CSV Enrollment
        Route::prefix('admin')->group(function () {
            Route::middleware('permission:academic.view')->get('/academic', [AdminController::class, 'academicIndex'])->name('admin.academic');
            Route::middleware('permission:academic.manage')->group(function () {
                Route::post('/periods', [AdminController::class, 'storePeriod'])->name('admin.periods.store');
                Route::post('/periods/{period}/activate', [AdminController::class, 'activatePeriod'])->name('admin.periods.activate');
                Route::post('/periods/{period}/update', [AdminController::class, 'updatePeriod'])->name('admin.periods.update');
                Route::delete('/periods/{period}', [AdminController::class, 'destroyPeriod'])->name('admin.periods.destroy');
                Route::post('/programs', [AdminController::class, 'storeProgram'])->name('admin.programs.store');
                Route::post('/programs/{program}/update', [AdminController::class, 'updateProgram'])->name('admin.programs.update');
                Route::delete('/programs/{program}', [AdminController::class, 'destroyProgram'])->name('admin.programs.destroy');
                Route::post('/programs/{program}/los', [AdminController::class, 'storeProgramLo'])->name('admin.programs.los.store');
                Route::delete('/program-los/{programLo}', [AdminController::class, 'destroyProgramLo'])->name('admin.program-los.destroy');
                Route::post('/advisors/assign', [AdminController::class, 'assignStudentAdvisor'])->name('admin.advisors.assign');
                Route::post('/academic-events', [AdminController::class, 'storeAcademicEvent'])->name('admin.academic-events.store');
                Route::post('/academic-events/{academicEvent}', [AdminController::class, 'updateAcademicEvent'])->name('admin.academic-events.update');
                Route::delete('/academic-events/{academicEvent}', [AdminController::class, 'destroyAcademicEvent'])->name('admin.academic-events.destroy');
                Route::post('/academic-event-categories', [AdminController::class, 'storeAcademicEventCategory'])->name('admin.academic-event-categories.store');
                Route::post('/academic-event-categories/{category}', [AdminController::class, 'updateAcademicEventCategory'])->name('admin.academic-event-categories.update');
                Route::delete('/academic-event-categories/{category}', [AdminController::class, 'destroyAcademicEventCategory'])->name('admin.academic-event-categories.destroy');
                Route::post('/courses', [AdminController::class, 'storeCourse'])->name('admin.courses.store');
                Route::post('/courses/{course}/update', [AdminController::class, 'updateCourse'])->name('admin.courses.update');
                Route::post('/courses/{course}/toggle-active', [AdminController::class, 'toggleCourseStatus'])->name('admin.courses.toggle');
                Route::delete('/courses/{course}', [AdminController::class, 'destroyCourse'])->name('admin.courses.destroy');
                Route::post('/classes', [AdminController::class, 'storeClass'])->name('admin.classes.store');
                Route::post('/classes/{courseClass}/update', [AdminController::class, 'updateClass'])->name('admin.classes.update');
                Route::post('/classes/{courseClass}/clone', [AdminController::class, 'cloneClass'])->name('admin.classes.clone');
                Route::post('/grade-scales', [AdminController::class, 'updateGradeScales'])->name('admin.grade-scales.update');
                Route::post('/password-requests/{passwordRequest}/approve', [AdminController::class, 'approvePasswordRequest'])->name('admin.password-requests.approve');
                Route::post('/password-requests/{passwordRequest}/reject', [AdminController::class, 'rejectPasswordRequest'])->name('admin.password-requests.reject');
                Route::post('/students/{user}/reset-password', [AdminController::class, 'directResetStudentPassword'])->name('admin.students.reset-password');
            });

            Route::middleware('permission:academic.lecturers')->group(function () {
                Route::post('/lecturers', [AdminController::class, 'storeLecturer'])->name('admin.lecturers.store');
                Route::post('/lecturers/{user}', [AdminController::class, 'updateLecturer'])->name('admin.lecturers.update');
                Route::post('/lecturers/{user}/toggle-active', [AdminController::class, 'toggleLecturerActive'])->name('admin.lecturers.toggle');
                Route::delete('/lecturers/{user}', [AdminController::class, 'destroyLecturer'])->name('admin.lecturers.destroy');
            });

            Route::middleware('permission:enrollment.import|students.export')
                ->get('/enrollment-import', [AdminController::class, 'enrollmentImportIndex'])
                ->name('admin.enrollment-import');

            Route::middleware('permission:enrollment.import')->group(function () {
                Route::post('/enrollment-import', [AdminController::class, 'runEnrollmentImport'])->middleware('throttle:15,1')->name('admin.enrollment-import.run');
                Route::post('/enrollments/manual', [AdminController::class, 'storeManualEnrollment'])->middleware('throttle:40,1')->name('admin.enrollments.manual');
                Route::post('/enrollments/{enrollment}/toggle-status', [AdminController::class, 'toggleEnrollmentStatus'])->middleware('throttle:40,1')->name('admin.enrollments.toggle');
                Route::get('/enrollment-import/template', [AdminController::class, 'downloadEnrollmentTemplate'])->name('admin.enrollment-import.template');
                Route::post('/students-import', [AdminController::class, 'runStudentImport'])->middleware('throttle:15,1')->name('admin.students-import.run');
                Route::get('/students-import/template', [AdminController::class, 'downloadStudentTemplate'])->name('admin.students-import.template');
                Route::post('/students/quick-store', [AdminController::class, 'quickStoreStudent'])->middleware('throttle:30,1')->name('admin.students.quick-store');
            });

            Route::middleware('permission:students.export')->group(function () {
                Route::get('/students/export', [AdminController::class, 'exportStudents'])->name('admin.students.export');
            });

            // Audit Log Immutable & Kepatuhan UU PDP
            Route::middleware('permission:audit.view')->get('/audit-logs', [AdminController::class, 'auditLogsIndex'])->name('admin.audit-logs');
            Route::middleware('permission:audit.export')->get('/audit-logs/export', [AdminController::class, 'exportAuditLogs'])->name('admin.audit-logs.export');
            Route::middleware('permission:privacy.view')->get('/privacy', [AdminController::class, 'privacyIndex'])->name('admin.privacy');
            Route::middleware('permission:privacy.manage')->group(function () {
                Route::get('/privacy/users/{user}/export', [AdminController::class, 'exportUserData'])->name('admin.privacy.export');
                Route::post('/privacy/users/{user}/toggle-active', [AdminController::class, 'toggleUserActive'])->name('admin.privacy.toggle');
                Route::post('/privacy/users/{user}/anonymize', [AdminController::class, 'anonymizeUser'])->name('admin.privacy.anonymize');
                Route::post('/privacy/retention', [AdminController::class, 'updateRetentionPolicies'])->name('admin.privacy.retention');
                Route::post('/privacy/retention/{policy}/purge', [AdminController::class, 'runRetentionPurge'])->name('admin.privacy.retention.purge');
                Route::delete('/privacy/quarantine/{quarantinedFile}', [AdminController::class, 'destroyQuarantinedFile'])->name('admin.privacy.quarantine.destroy');
            });

            // Manajemen Akun Pengguna & Impor CSV User (L-21, FR-IDN-09,10,12)
            Route::middleware('permission:rbac.manage')->group(function () {
                Route::get('/users', [AdminController::class, 'usersIndex'])->name('admin.users');
                Route::post('/users', [AdminController::class, 'storeUser'])->middleware('throttle:30,1')->name('admin.users.store');
                Route::post('/users/import', [AdminController::class, 'importUsers'])->middleware('throttle:15,1')->name('admin.users.import');
                Route::get('/users/template', [AdminController::class, 'downloadUsersTemplate'])->name('admin.users.template');
                Route::post('/users/{user}/reset-to-id', [AdminController::class, 'resetUserPasswordToId'])->middleware('throttle:30,1')->name('admin.users.reset-id');
                Route::post('/users/{user}/unlock', [AdminController::class, 'unlockUser'])->middleware('throttle:30,1')->name('admin.users.unlock');
            });

            // Manajemen RBAC Dinamis (Eksklusif Admin Sistem / Izin rbac.*)
            Route::middleware('permission:rbac.view')->get('/rbac', [RbacController::class, 'index'])->name('admin.rbac');
            Route::middleware('permission:rbac.manage')->group(function () {
                Route::post('/rbac/roles', [RbacController::class, 'store'])->name('admin.rbac.roles.store');
                Route::post('/rbac/roles/{role}', [RbacController::class, 'update'])->name('admin.rbac.roles.update');
                Route::delete('/rbac/roles/{role}', [RbacController::class, 'destroy'])->name('admin.rbac.roles.destroy');
                Route::post('/rbac/levels', [RbacController::class, 'storeLevel'])->name('admin.rbac.levels.store');
                Route::post('/rbac/levels/{roleLevel}', [RbacController::class, 'updateLevel'])->name('admin.rbac.levels.update');
                Route::delete('/rbac/levels/{roleLevel}', [RbacController::class, 'destroyLevel'])->name('admin.rbac.levels.destroy');
                Route::post('/rbac/sync', [RbacController::class, 'syncPresets'])->name('admin.rbac.sync');
            });
            Route::middleware('permission:rbac.assign_users')->post('/rbac/users/{user}/assign', [RbacController::class, 'assignUserRole'])->name('admin.rbac.assign');
        });
    });
});
