<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class CourseQuestionBank extends Model
{
    protected $table = 'course_question_bank';

    protected $fillable = [
        'course_id',
        'created_by',
        'type',
        'prompt',
        'options',
        'correct_answer',
        'points',
        'difficulty',
    ];

    protected function casts(): array
    {
        return [
            'options' => 'array',
            'points' => 'float',
        ];
    }

    public function course(): BelongsTo
    {
        return $this->belongsTo(Course::class);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
