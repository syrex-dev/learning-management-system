<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Assignment extends Model
{
    protected $fillable = [
        'class_id',
        'course_session_id',
        'title',
        'description',
        'attachment_path',
        'attachment_name',
        'due_at',
        'max_score',
        'rubric',
        'allow_reupload',
        'allow_late',
        'is_group_assignment',
        'is_published',
    ];

    protected function casts(): array
    {
        return [
            'due_at' => 'datetime',
            'rubric' => 'array',
            'allow_reupload' => 'boolean',
            'allow_late' => 'boolean',
            'is_group_assignment' => 'boolean',
            'is_published' => 'boolean',
        ];
    }

    public function groups(): HasMany
    {
        return $this->hasMany(AssignmentGroup::class);
    }

    public function overrides(): HasMany
    {
        return $this->hasMany(AssignmentOverride::class);
    }

    public function courseClass(): BelongsTo
    {
        return $this->belongsTo(CourseClass::class, 'class_id');
    }

    public function session(): BelongsTo
    {
        return $this->belongsTo(CourseSession::class, 'course_session_id');
    }

    public function submissions(): HasMany
    {
        return $this->hasMany(Submission::class);
    }
}
