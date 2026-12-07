<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Material extends Model
{
    protected $fillable = [
        'course_session_id',
        'title',
        'type',
        'description',
        'file_name',
        'file_size_kb',
        'external_url',
        'preview_content',
        'download_count',
        'status',
        'published_at',
    ];

    protected function casts(): array
    {
        return [
            'published_at' => 'datetime',
        ];
    }

    public function isVisibleToStudent(): bool
    {
        if ($this->status === 'draf') {
            return false;
        }
        if ($this->status === 'terjadwal' && $this->published_at && $this->published_at->isFuture()) {
            return false;
        }

        return true;
    }

    public function session(): BelongsTo
    {
        return $this->belongsTo(CourseSession::class, 'course_session_id');
    }

    public function views(): HasMany
    {
        return $this->hasMany(MaterialView::class);
    }
}
