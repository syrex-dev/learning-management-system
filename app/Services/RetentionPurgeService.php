<?php

namespace App\Services;

use App\Models\AttendanceSession;
use App\Models\DataRetentionPolicy;
use App\Models\PasswordOtp;
use App\Models\Submission;
use App\Models\User;
use App\Models\UserNotification;
use Illuminate\Http\Request;

class RetentionPurgeService
{
    /**
     * Execute a single UU PDP data retention policy and record an immutable audit event.
     */
    public static function execute(DataRetentionPolicy $policy, ?User $actor = null, ?Request $request = null): int
    {
        $cutoff = now()->subDays(max(1, (int) $policy->retention_days));
        $affected = 0;

        if ($policy->data_type === 'password_otp_logs') {
            $affected = PasswordOtp::query()->where('created_at', '<', $cutoff)->delete();
        } elseif ($policy->data_type === 'attendance_sessions') {
            $affected = AttendanceSession::query()
                ->where(function ($q) use ($cutoff) {
                    $q->where(function ($sub) use ($cutoff) {
                        $sub->where('is_open', false)->where('closes_at', '<', $cutoff);
                    })->orWhere(function ($sub) use ($cutoff) {
                        $sub->whereNotNull('closes_at')->where('closes_at', '<', $cutoff);
                    });
                })
                ->where('token_code', '!=', 'EXPIRED')
                ->update([
                    'is_open' => false,
                    'token_code' => 'EXPIRED',
                ]);
        } elseif ($policy->data_type === 'submissions_files') {
            $disk = LmsStorage::disk();
            $staleSubmissions = Submission::query()
                ->whereNotNull('file_name')
                ->whereNotNull('graded_at')
                ->where('graded_at', '<', $cutoff)
                ->get(['id', 'assignment_id', 'student_id', 'file_name']);

            foreach ($staleSubmissions as $sub) {
                $path = "submissions/{$sub->assignment_id}/{$sub->student_id}_{$sub->file_name}";
                if ($disk->exists($path)) {
                    $disk->delete($path);
                    $sub->update(['file_name' => null, 'file_size_kb' => 0]);
                    $affected++;
                }
            }
        } elseif ($policy->data_type === 'notifications') {
            $affected = UserNotification::query()
                ->whereNotNull('read_at')
                ->where('created_at', '<', $cutoff)
                ->delete();
        } elseif ($policy->data_type === 'audit_logs') {
            // Audit log tetap dipertahankan sesuai kebijakan immutability jejak audit
            $affected = 0;
        }

        $policy->update([
            'last_purged_at' => now(),
            'updated_by' => $actor?->id ?? $policy->updated_by,
        ]);

        $action = $actor ? 'UU_PDP_RETENTION_PURGED' : 'RETENTION_AUTO_PURGE';
        $actorLabel = $actor ? "Eksekusi retensi data '{$policy->label}'" : "Pembersihan retensi terjadwal '{$policy->label}'";

        AuditLogger::log(
            $action,
            "{$actorLabel} (batas {$policy->retention_days} hari): {$affected} entri kadaluarsa diproses.",
            $actor,
            'DataRetentionPolicy',
            $policy->id,
            ['data_type' => $policy->data_type, 'affected' => $affected],
            $request
        );

        return $affected;
    }

    /**
     * Run all auto-purge enabled retention policies (invoked by daily scheduler).
     */
    public static function runAllAutoPurge(): int
    {
        DataRetentionPolicy::ensureDefaults();

        $totalAffected = 0;
        $policies = DataRetentionPolicy::query()
            ->where('auto_purge', true)
            ->get();

        foreach ($policies as $policy) {
            $totalAffected += self::execute($policy);
        }

        return $totalAffected;
    }
}
