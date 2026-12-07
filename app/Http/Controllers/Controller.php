<?php

namespace App\Http\Controllers;

use App\Models\CourseClass;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;

abstract class Controller
{
    protected function isClassAdminActor(User $user): bool
    {
        return $user->roleLevel() <= 2
            || $user->hasPermission('academic.manage')
            || $user->hasPermission('academic.view');
    }

    protected function canManageCourseClass(User $user, CourseClass $courseClass): bool
    {
        if ($courseClass->dosen_id === $user->id) {
            return true;
        }

        if ($user->roleLevel() <= 2 || $user->hasPermission('academic.manage')) {
            return true;
        }

        $courseClass->loadMissing('course:id,program_id');

        return $courseClass->course !== null
            && $user->ledPrograms()->where('id', $courseClass->course->program_id)->exists();
    }

    protected function canReviewCourseRps(User $user, CourseClass $courseClass): bool
    {
        if (! $user->hasPermission('rps.approve')) {
            return false;
        }

        if ($user->roleLevel() <= 2 || $user->hasPermission('academic.manage')) {
            return true;
        }

        $courseClass->loadMissing('course:id,program_id');

        return $courseClass->course !== null
            && $user->ledPrograms()->where('id', $courseClass->course->program_id)->exists();
    }

    protected function canAccessCourseClass(User $user, CourseClass $courseClass): bool
    {
        if ($this->canManageCourseClass($user, $courseClass) || $user->hasPermission('academic.view')) {
            return true;
        }

        return $courseClass->enrollments()
            ->where('student_id', $user->id)
            ->where('status', 'aktif')
            ->exists();
    }

    protected function authorizeClassManagement(
        User $user,
        CourseClass $courseClass,
        string $message = 'Anda tidak berwenang mengelola kelas ini.'
    ): void {
        abort_unless($this->canManageCourseClass($user, $courseClass), 403, $message);
    }

    protected function authorizeClassAccess(
        User $user,
        CourseClass $courseClass,
        string $message = 'Anda tidak terdaftar pada kelas perkuliahan ini.'
    ): void {
        abort_unless($this->canAccessCourseClass($user, $courseClass), 403, $message);
    }

    protected function isStudentScoped(User $user): bool
    {
        if ($user->role === 'mahasiswa') {
            return true;
        }

        return ! $this->isClassAdminActor($user)
            && ! $user->hasPermission('classes.update')
            && ! $user->hasPermission('rps.approve')
            && ! $user->hasPermission('assignments.create')
            && ! $user->hasPermission('assignments.grade')
            && ! $user->hasPermission('quizzes.create')
            && ! $user->hasPermission('quizzes.grade')
            && ! $user->hasPermission('attendance.manage')
            && ! $user->hasPermission('attendance.export')
            && ! $user->hasPermission('grades.update')
            && ! $user->hasPermission('grades.export');
    }

    protected function scopeClassQueryForUser(Builder $query, User $user): Builder
    {
        if ($this->isClassAdminActor($user)) {
            return $query;
        }

        if ($user->role === 'kaprodi' || $user->ledPrograms()->exists()) {
            $ledProgramIds = $user->ledPrograms()->pluck('id');

            return $query->whereHas('course', fn ($q) => $q->whereIn('program_id', $ledProgramIds));
        }

        if ($this->isStudentScoped($user)) {
            $enrolledIds = $user->enrollments()->where('status', 'aktif')->pluck('class_id');

            return $query->whereIn('id', $enrolledIds);
        }

        return $query->where('dosen_id', $user->id);
    }
}
