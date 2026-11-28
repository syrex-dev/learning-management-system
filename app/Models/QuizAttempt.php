<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class QuizAttempt extends Model
{
    protected $fillable = [
        'quiz_id',
        'student_id',
        'started_at',
        'expires_at',
        'submitted_at',
        'last_autosaved_at',
        'answers',
        'auto_score',
        'manual_score',
        'total_score',
        'status',
        'grader_feedback',
    ];

    protected function casts(): array
    {
        return [
            'started_at' => 'datetime',
            'expires_at' => 'datetime',
            'submitted_at' => 'datetime',
            'last_autosaved_at' => 'datetime',
            'answers' => 'array',
            'auto_score' => 'float',
            'manual_score' => 'float',
            'total_score' => 'float',
        ];
    }

    public function quiz(): BelongsTo
    {
        return $this->belongsTo(Quiz::class);
    }

    public function student(): BelongsTo
    {
        return $this->belongsTo(User::class, 'student_id');
    }
}
