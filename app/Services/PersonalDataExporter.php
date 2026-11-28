<?php

namespace App\Services;

use App\Models\AuditLog;
use App\Models\Grade;
use App\Models\User;

class PersonalDataExporter
{
    public static function build(User $user): string
    {
        $payload = [
            'exported_at' => now()->toIso8601String(),
            'compliance_basis' => 'UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi (Hak Akses & Portabilitas Subjek Data)',
            'profile' => [
                'sso_sub' => $user->sso_sub,
                'identifier' => $user->identifier,
                'name' => $user->name,
                'email' => $user->email,
                'role' => $user->roleLabel(),
                'prodi' => $user->prodi,
                'semester' => $user->semester,
                'privacy_accepted_at' => $user->privacy_accepted_at?->toIso8601String(),
            ],
            'enrollments' => $user->enrollments()->with('courseClass.course:id,code,name')->get(),
            'grades' => Grade::query()->where('student_id', $user->id)->with('courseClass:id,code')->get(),
            'recent_audit_events' => AuditLog::query()
                ->where('actor_id', $user->id)
                ->latest('created_at')
                ->limit(25)
                ->get(['action', 'summary', 'created_at']),
        ];

        return (string) json_encode($payload, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);
    }
}
