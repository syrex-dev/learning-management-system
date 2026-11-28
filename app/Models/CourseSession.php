<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class CourseSession extends Model
{
    protected $fillable = [
        'class_id',
        'session_number',
        'title',
        'sub_cpmk',
        'learning_method',
        'summary',
        'session_date',
        'virtual_meet_url',
        'is_published',
        'requires_previous',
    ];

    protected function casts(): array
    {
        return [
            'session_date' => 'date',
            'is_published' => 'boolean',
            'requires_previous' => 'boolean',
        ];
    }

    public function courseClass(): BelongsTo
    {
        return $this->belongsTo(CourseClass::class, 'class_id');
    }

    public function materials(): HasMany
    {
        return $this->hasMany(Material::class);
    }

    public function progress(): HasMany
    {
        return $this->hasMany(SessionProgress::class);
    }

    public function polls(): HasMany
    {
        return $this->hasMany(SessionPoll::class);
    }

    public function notes(): HasMany
    {
        return $this->hasMany(SessionNote::class);
    }
}
