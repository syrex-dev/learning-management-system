<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class RoleLevel extends Model
{
    protected $fillable = [
        'level',
        'name',
        'description',
        'is_locked',
    ];

    protected function casts(): array
    {
        return [
            'level' => 'integer',
            'is_locked' => 'boolean',
        ];
    }

    public function roles(): HasMany
    {
        return $this->hasMany(Role::class, 'level', 'level');
    }
}
