<?php

use App\Http\Controllers\AdminController;
use App\Http\Controllers\AssignmentController;
use App\Http\Controllers\ClassroomController;
use App\Http\Controllers\DashboardController;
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

// Public Avatar Serving (visible publicly for all roles across SSO & LMS)
Route::get('/avatars/{user}', [ProfileController::class, 'showAvatar'])->name('avatars.show');

// SSO OIDC PKCE Gateway
Route::prefix('sso')->group(function () {
    Route::get('/authorize', [SsoAuthController::class, 'showAuthorize'])->name('sso.authorize');
    Route::post('/login', [SsoAuthController::class, 'login'])->middleware('throttle:30,1')->name('sso.login');
    Route::post('/forgot-password/send-otp', [SsoAuthController::class, 'sendForgotOtp'])->middleware('throttle:15,1')->name('sso.forgot.send-otp');
    Route::post('/forgot-password/reset-otp', [SsoAuthController::class, 'resetWithOtp'])->middleware('throttle:15,1')->name('sso.forgot.reset-otp');
    Route::post('/forgot-password/request-admin', [SsoAuthController::class, 'requestAdminReset'])->middleware('throttle:15,1')->name('sso.forgot.request-admin');
    Route::post('/logout', [SsoAuthController::class, 'logout'])->name('sso.logout');
});

// Authenticated routes (First-login UU PDP consent + Force Initial Password + Dynamic RBAC)
Route::middleware('auth')->group(function () {
    Route::get('/privacy-consent', [SsoAuthController::class, 'showPrivacyConsent'])->name('privacy.consent');
    Route::post('/privacy-consent', [SsoAuthController::class, 'acceptPrivacyConsent'])->name('privacy.consent.accept');
    Route::get('/password-required', [SsoAuthController::class, 'showForcePasswordChange'])->name('password.required');
    Route::post('/password-required', [SsoAuthController::class, 'updateRequiredPassword'])->name('password.required.update');

    Route::middleware(['privacy', 'password.changed'])->group(function () {
        Route::post('/sso/keep-alive', [SsoAuthController::class, 'keepAlive'])->name('sso.keep-alive');
        Route::get('/dashboard', [DashboardController::class, 'index'])->name('dashboard');
        Route::post('/announcements', [DashboardController::class, 'storeCampusAnnouncement'])
            ->middleware('permission:announcements.create')
            ->name('announcements.campus.store');
        Route::get('/profile', [ProfileController::class, 'show'])->name('profile.show');
        Route::post('/profile/avatar', [ProfileController::class, 'updateAvatar'])->name('profile.avatar.update');
        Route::delete('/profile/avatar', [ProfileController::class, 'destroyAvatar'])->name('profile.avatar.destroy');
        Route::post('/profile/password/send-otp', [ProfileController::class, 'sendPasswordOtp'])->middleware('throttle:15,1')->name('profile.password.send-otp');
        Route::post('/profile/password/request-admin', [ProfileController::class, 'requestAdminPasswordReset'])->middleware('throttle:15,1')->name('profile.password.request-admin');
        Route::post('/profile/password', [ProfileController::class, 'updatePassword'])->middleware('throttle:15,1')->name('profile.password');
        Route::get('/profile/export-my-data', [ProfileController::class, 'exportMyData'])->name('profile.export');
        Route::post('/notifications/read-all', [DashboardController::class, 'markNotificationsRead'])->name('notifications.read-all');
        Route::post('/notifications/{notification}/read', [DashboardController::class, 'markSingleNotificationRead'])->name('notifications.read');

        // Ruang Kuliah Digital 16 Sesi & RPS
        Route::get('/classes', [ClassroomController::class, 'index'])->middleware('permission:classes.view')->name('classes.index');
        Route::get('/classes/{courseClass}', [ClassroomController::class, 'show'])->middleware('permission:classes.view')->name('classes.show');
        Route::post('/sessions/{session}/toggle-progress', [ClassroomController::class, 'toggleSessionProgress'])->name('sessions.toggle-progress');

        Route::post('/classes/{courseClass}/rps', [ClassroomController::class, 'updateRps'])
            ->middleware('permission:rps.update')
            ->name('classes.rps.update');
        Route::post('/sessions/{session}/update', [ClassroomController::class, 'updateSession'])
            ->middleware('permission:classes.update')
            ->name('sessions.update');
        Route::post('/sessions/{session}/materials', [ClassroomController::class, 'storeMaterial'])
            ->middleware('permission:classes.update')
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
        Route::post('/polls/{poll}/vote', [ClassroomController::class, 'votePoll'])->name('polls.vote');
        Route::post('/sessions/{session}/note', [ClassroomController::class, 'saveSessionNote'])->name('sessions.note.save');
        Route::post('/classes/{courseClass}/announcements', [ClassroomController::class, 'storeAnnouncement'])
            ->middleware('permission:announcements.create')
            ->name('announcements.store');
        Route::post('/classes/{courseClass}/assignments', [AssignmentController::class, 'store'])
            ->middleware('permission:assignments.create')
            ->name('assignments.store');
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

        Route::post('/classes/{courseClass}/rps/review', [ClassroomController::class, 'reviewRps'])
            ->middleware('permission:rps.approve')
            ->name('classes.rps.review');

        // Signed URL 5 Menit untuk Materi (FR-KLS-08)
        Route::post('/materials/{material}/signed-link', [ClassroomController::class, 'issueSignedLink'])->middleware('throttle:40,1')->name('materials.signed-link');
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
        Route::post('/classes/{courseClass}/threads', [ClassroomController::class, 'storeThread'])->name('threads.store');
        Route::post('/threads/{thread}/replies', [ClassroomController::class, 'replyThread'])->name('threads.reply');
        Route::post('/threads/{thread}/toggle-pin', [ClassroomController::class, 'togglePinThread'])
            ->middleware('permission:classes.update')
            ->name('threads.toggle-pin');
        Route::post('/replies/{reply}/toggle-verify', [ClassroomController::class, 'toggleVerifyReply'])
            ->middleware('permission:classes.update')
            ->name('replies.toggle-verify');

        // Tugas & Penilaian Rubrik
        Route::get('/classes/{courseClass}/assignments/{assignment}', [AssignmentController::class, 'show'])
            ->middleware('permission:assignments.view')
            ->name('assignments.show');
        Route::post('/classes/{courseClass}/assignments/{assignment}/submit', [AssignmentController::class, 'submit'])
            ->middleware('permission:assignments.submit')
            ->name('assignments.submit');
        Route::post('/submissions/{submission}/grade', [AssignmentController::class, 'grade'])
            ->middleware('permission:assignments.grade')
            ->name('submissions.grade');
        Route::get('/submissions/{submission}/preview', [AssignmentController::class, 'previewSubmission'])
            ->middleware('permission:assignments.grade')
            ->name('submissions.preview');
        Route::get('/submissions/{submission}/download', [AssignmentController::class, 'downloadSubmission'])
            ->middleware('permission:assignments.grade')
            ->name('submissions.download');

        // Kuis Daring Fokus & Autosave
        Route::get('/classes/{courseClass}/quizzes/{quiz}', [QuizController::class, 'show'])
            ->middleware('permission:quizzes.view')
            ->name('quizzes.show');
        Route::post('/classes/{courseClass}/quizzes/{quiz}/start', [QuizController::class, 'start'])
            ->middleware('permission:quizzes.take')
            ->name('quizzes.start');
        Route::post('/quiz-attempts/{attempt}/autosave', [QuizController::class, 'autosave'])->name('quizzes.autosave');
        Route::post('/quiz-attempts/{attempt}/submit', [QuizController::class, 'submit'])->name('quizzes.submit');
        Route::post('/quiz-attempts/{attempt}/grade-essay', [QuizController::class, 'gradeEssay'])
            ->middleware('permission:quizzes.grade')
            ->name('quizzes.grade-essay');
        Route::get('/quizzes/{quiz}/export', [QuizController::class, 'exportAttempts'])
            ->middleware('permission:quizzes.grade')
            ->name('quizzes.export');

        // Presensi, Kalender & Buku Nilai + Ekspor CSV/XLSX Baku
        Route::get('/calendar', [GradeAndAttendanceController::class, 'calendarIndex'])->name('calendar.index');
        Route::get('/calendar/export.ics', [GradeAndAttendanceController::class, 'exportCalendarIcs'])->name('calendar.export');
        Route::get('/attendance', [GradeAndAttendanceController::class, 'attendanceIndex'])
            ->middleware('permission:attendance.view')
            ->name('attendance.index');
        Route::post('/attendance/{attendanceSession}/checkin', [GradeAndAttendanceController::class, 'checkIn'])
            ->middleware('permission:attendance.checkin')
            ->name('attendance.checkin');
        Route::post('/attendance/{attendanceSession}/excuse', [GradeAndAttendanceController::class, 'submitExcuse'])
            ->middleware('permission:attendance.checkin')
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
        Route::post('/classes/{courseClass}/grades', [GradeAndAttendanceController::class, 'updateClassGrades'])
            ->middleware('permission:grades.update')
            ->name('grades.update');
        Route::get('/classes/{courseClass}/grades/export', [GradeAndAttendanceController::class, 'exportGrades'])
            ->middleware('permission:grades.export')
            ->name('grades.export');

        // Perwalian Dosen PA
        Route::get('/advising', [GradeAndAttendanceController::class, 'advisingIndex'])
            ->middleware('permission:advising.view')
            ->name('advising.index');
        Route::post('/advising/{student}/notes', [GradeAndAttendanceController::class, 'storeAdvisingNote'])
            ->middleware('permission:advising.manage')
            ->name('advising.notes.store');

        // Modul Admin Akademik & Impor CSV Enrollment
        Route::prefix('admin')->group(function () {
            Route::middleware('permission:academic.view')->get('/academic', [AdminController::class, 'academicIndex'])->name('admin.academic');
            Route::middleware('permission:academic.manage')->group(function () {
                Route::post('/periods/{period}/activate', [AdminController::class, 'activatePeriod'])->name('admin.periods.activate');
                Route::post('/periods/{period}/update', [AdminController::class, 'updatePeriod'])->name('admin.periods.update');
                Route::post('/programs', [AdminController::class, 'storeProgram'])->name('admin.programs.store');
                Route::post('/programs/{program}/update', [AdminController::class, 'updateProgram'])->name('admin.programs.update');
                Route::post('/advisors/assign', [AdminController::class, 'assignStudentAdvisor'])->name('admin.advisors.assign');
                Route::post('/academic-events', [AdminController::class, 'storeAcademicEvent'])->name('admin.academic-events.store');
                Route::post('/academic-events/{academicEvent}', [AdminController::class, 'updateAcademicEvent'])->name('admin.academic-events.update');
                Route::delete('/academic-events/{academicEvent}', [AdminController::class, 'destroyAcademicEvent'])->name('admin.academic-events.destroy');
                Route::post('/courses', [AdminController::class, 'storeCourse'])->name('admin.courses.store');
                Route::post('/classes', [AdminController::class, 'storeClass'])->name('admin.classes.store');
                Route::post('/courses/{course}/toggle-active', [AdminController::class, 'toggleCourseStatus'])->name('admin.courses.toggle');
                Route::post('/grade-scales', [AdminController::class, 'updateGradeScales'])->name('admin.grade-scales.update');
                Route::post('/password-requests/{passwordRequest}/approve', [AdminController::class, 'approvePasswordRequest'])->name('admin.password-requests.approve');
                Route::post('/password-requests/{passwordRequest}/reject', [AdminController::class, 'rejectPasswordRequest'])->name('admin.password-requests.reject');
                Route::post('/students/{user}/reset-password', [AdminController::class, 'directResetStudentPassword'])->name('admin.students.reset-password');
            });

            Route::middleware('permission:enrollment.import')->group(function () {
                Route::get('/enrollment-import', [AdminController::class, 'enrollmentImportIndex'])->name('admin.enrollment-import');
                Route::post('/enrollment-import', [AdminController::class, 'runEnrollmentImport'])->middleware('throttle:15,1')->name('admin.enrollment-import.run');
                Route::get('/enrollment-import/template', [AdminController::class, 'downloadEnrollmentTemplate'])->name('admin.enrollment-import.template');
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
            });

            // Manajemen Akun Pengguna & Impor CSV User (L-21, FR-IDN-09,10,12)
            Route::middleware('permission:rbac.manage')->group(function () {
                Route::get('/users', [AdminController::class, 'usersIndex'])->name('admin.users');
                Route::post('/users', [AdminController::class, 'storeUser'])->middleware('throttle:30,1')->name('admin.users.store');
                Route::post('/users/import', [AdminController::class, 'importUsers'])->middleware('throttle:15,1')->name('admin.users.import');
                Route::get('/users/template', [AdminController::class, 'downloadUsersTemplate'])->name('admin.users.template');
                Route::post('/users/{user}/reset-to-id', [AdminController::class, 'resetUserPasswordToId'])->middleware('throttle:30,1')->name('admin.users.reset-id');
            });

            // Manajemen RBAC Dinamis (Eksklusif Admin Sistem / Izin rbac.*)
            Route::middleware('permission:rbac.view')->get('/rbac', [RbacController::class, 'index'])->name('admin.rbac');
            Route::middleware('permission:rbac.manage')->group(function () {
                Route::post('/rbac/roles', [RbacController::class, 'store'])->name('admin.rbac.roles.store');
                Route::post('/rbac/roles/{role}', [RbacController::class, 'update'])->name('admin.rbac.roles.update');
                Route::delete('/rbac/roles/{role}', [RbacController::class, 'destroy'])->name('admin.rbac.roles.destroy');
                Route::post('/rbac/sync', [RbacController::class, 'syncPresets'])->name('admin.rbac.sync');
            });
            Route::middleware('permission:rbac.assign_users')->post('/rbac/users/{user}/assign', [RbacController::class, 'assignUserRole'])->name('admin.rbac.assign');
        });
    });
});
