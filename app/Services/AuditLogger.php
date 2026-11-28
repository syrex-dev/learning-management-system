<?php

namespace App\Services;

use App\Models\AuditLog;
use App\Models\User;
use Illuminate\Http\Request;

class AuditLogger
{
    public static function log(
        string $action,
        string $summary,
        ?User $actor = null,
        ?string $targetType = null,
        string|int|null $targetId = null,
        array $metadata = [],
        ?Request $request = null,
    ): AuditLog {
        $resolvedActor = $actor ?? auth()->user();
        $resolvedRequest = $request ?? request();

        return AuditLog::query()->create([
            'actor_id' => $resolvedActor?->id,
            'actor_identifier' => $resolvedActor?->identifier ?? 'SYSTEM',
            'actor_role' => $resolvedActor?->role ?? 'system',
            'action' => $action,
            'target_type' => $targetType,
            'target_id' => $targetId !== null ? (string) $targetId : null,
            'summary' => $summary,
            'ip_address' => $resolvedRequest?->ip() ?? '127.0.0.1',
            'metadata' => $metadata,
            'created_at' => now(),
        ]);
    }
}
