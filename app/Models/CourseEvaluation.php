<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class CourseEvaluation extends Model
{
    protected $fillable = [
        'class_id',
        'student_id',
        'clarity_score',
        'discipline_score',
        'interaction_score',
        'fairness_score',
        'average_score',
        'comment',
    ];

    protected function casts(): array
    {
        return [
            'clarity_score' => 'integer',
            'discipline_score' => 'integer',
            'interaction_score' => 'integer',
            'fairness_score' => 'integer',
            'average_score' => 'float',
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
