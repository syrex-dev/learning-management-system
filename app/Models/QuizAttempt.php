<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class QuizAttempt extends Model
{
    protected $fillable = [
        'quiz_id',
        'student_id',
        'attempt_number',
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
        'tab_switch_count',
    ];

    protected function casts(): array
    {
        return [
            'attempt_number' => 'integer',
            'started_at' => 'datetime',
            'expires_at' => 'datetime',
            'submitted_at' => 'datetime',
            'last_autosaved_at' => 'datetime',
            'answers' => 'array',
            'auto_score' => 'float',
            'manual_score' => 'float',
            'total_score' => 'float',
            'tab_switch_count' => 'integer',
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
