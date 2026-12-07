<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class RubricTemplate extends Model
{
    protected $fillable = [
        'user_id',
        'name',
        'criteria',
        'is_shared',
    ];

    protected function casts(): array
    {
        return [
            'criteria' => 'array',
            'is_shared' => 'boolean',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
