<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Program extends Model
{
    protected $fillable = ['code', 'name', 'degree', 'kaprodi_id', 'is_active'];

    protected function casts(): array
    {
        return ['is_active' => 'boolean'];
    }

    public function kaprodi(): BelongsTo
    {
        return $this->belongsTo(User::class, 'kaprodi_id');
    }

    public function courses(): HasMany
    {
        return $this->hasMany(Course::class);
    }

    public function learningOutcomes(): HasMany
    {
        return $this->hasMany(ProgramLo::class)->orderBy('code');
    }

    public function los(): HasMany
    {
        return $this->learningOutcomes();
    }
}
