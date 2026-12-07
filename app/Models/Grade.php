<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Grade extends Model
{
    protected $fillable = [
        'class_id',
        'student_id',
        'presensi_score',
        'tugas_score',
        'kuis_score',
        'uts_score',
        'uas_score',
        'final_score',
        'letter_grade',
        'is_published',
        'published_at',
        'is_locked',
        'locked_at',
        'locked_by',
    ];

    protected function casts(): array
    {
        return [
            'presensi_score' => 'float',
            'tugas_score' => 'float',
            'kuis_score' => 'float',
            'uts_score' => 'float',
            'uas_score' => 'float',
            'final_score' => 'float',
            'is_published' => 'boolean',
            'published_at' => 'datetime',
            'is_locked' => 'boolean',
            'locked_at' => 'datetime',
        ];
    }

    public function courseClass(): BelongsTo
    {
        return $this->belongsTo(CourseClass::class, 'class_id');
    }

    public function student(): BelongsTo
    {
        return $this->belongsTo(User::class, 'student_id');
    }
}
