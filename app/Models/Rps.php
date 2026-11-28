<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Rps extends Model
{
    protected $table = 'rps';

    protected $fillable = [
        'class_id',
        'overview',
        'cpmk',
        'weights',
        'status',
        'reviewer_notes',
        'reviewed_by',
        'submitted_at',
        'approved_at',
    ];

    protected function casts(): array
    {
        return [
            'cpmk' => 'array',
            'weights' => 'array',
            'submitted_at' => 'datetime',
            'approved_at' => 'datetime',
        ];
    }

    public function courseClass(): BelongsTo
    {
        return $this->belongsTo(CourseClass::class, 'class_id');
    }

    public function reviewer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'reviewed_by');
    }
}
