<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class AuditLog extends Model
{
    public $timestamps = false;

    protected static function booted(): void
    {
        static::updating(function (): void {
            throw new \LogicException('Log audit bersifat append-only (immutable) dan tidak boleh diubah.');
        });

        static::deleting(function (): void {
            throw new \LogicException('Log audit bersifat append-only (immutable) dan tidak boleh dihapus.');
        });
    }

    protected $fillable = [
        'actor_id',
        'actor_identifier',
        'actor_role',
        'action',
        'target_type',
        'target_id',
        'summary',
        'ip_address',
        'metadata',
        'created_at',
    ];

    protected function casts(): array
    {
        return [
            'metadata' => 'array',
            'created_at' => 'datetime',
        ];
    }

    public function actor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'actor_id');
    }
}
