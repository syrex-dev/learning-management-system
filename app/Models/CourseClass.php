<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

class CourseClass extends Model
{
    protected $table = 'classes';

    protected $fillable = [
        'academic_period_id',
        'course_id',
        'dosen_id',
        'code',
        'section_name',
        'schedule_day',
        'schedule_time',
        'room',
        'capacity',
        'is_active',
        'gamification_enabled',
    ];

    protected function casts(): array
    {
        return [
            'is_active' => 'boolean',
            'gamification_enabled' => 'boolean',
        ];
    }

    public function period(): BelongsTo
    {
        return $this->belongsTo(AcademicPeriod::class, 'academic_period_id');
    }

    public function course(): BelongsTo
    {
        return $this->belongsTo(Course::class, 'course_id');
    }

    public function dosen(): BelongsTo
    {
        return $this->belongsTo(User::class, 'dosen_id');
    }

    public function enrollments(): HasMany
    {
        return $this->hasMany(Enrollment::class, 'class_id');
    }

    public function rps(): HasOne
    {
        return $this->hasOne(Rps::class, 'class_id');
    }

    public function sessions(): HasMany
    {
        return $this->hasMany(CourseSession::class, 'class_id')->orderBy('session_number');
    }

    public function assignments(): HasMany
    {
        return $this->hasMany(Assignment::class, 'class_id');
    }

    public function quizzes(): HasMany
    {
        return $this->hasMany(Quiz::class, 'class_id');
    }

    public function attendanceSessions(): HasMany
    {
        return $this->hasMany(AttendanceSession::class, 'class_id');
    }

    public function grades(): HasMany
    {
        return $this->hasMany(Grade::class, 'class_id');
    }

    public function evaluations(): HasMany
    {
        return $this->hasMany(CourseEvaluation::class, 'class_id');
    }

    public function announcements(): HasMany
    {
        return $this->hasMany(Announcement::class, 'class_id');
    }

    public function forumThreads(): HasMany
    {
        return $this->hasMany(ForumThread::class, 'class_id');
    }
}
