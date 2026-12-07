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
                'personal_email' => $user->personal_email,
                'personal_email_verified_at' => $user->personal_email_verified_at?->toIso8601String(),
                'role' => $user->roleLabel(),
                'prodi' => $user->prodi,
                'semester' => $user->semester,
                'cohort_year' => $user->cohort_year,
                'gender' => $user->gender,
                'phone' => $user->phone,
                'city' => $user->city,
                'district' => $user->district,
                'village' => $user->village,
                'address' => $user->address,
                'privacy_accepted_at' => $user->privacy_accepted_at?->toIso8601String(),
            ],
            'enrollments' => $user->enrollments()->with('courseClass.course:id,code,name')->get(),
            'grades' => Grade::query()
                ->where('student_id', $user->id)
                ->with('courseClass:id,code')
                ->get()
                ->map(function (Grade $g) {
                    $published = (bool) $g->is_published;

                    return [
                        'class_code' => $g->courseClass?->code,
                        'presensi_score' => (float) $g->presensi_score,
                        'tugas_score' => (float) $g->tugas_score,
                        'kuis_score' => (float) $g->kuis_score,
                        'uts_score' => $published ? (float) $g->uts_score : null,
                        'uas_score' => $published ? (float) $g->uas_score : null,
                        'final_score' => $published ? (float) $g->final_score : null,
                        'letter_grade' => $published ? $g->letter_grade : 'Belum Terbit',
                        'is_published' => $published,
                    ];
                })
                ->values(),
            'recent_audit_events' => AuditLog::query()
                ->where('actor_id', $user->id)
                ->latest('created_at')
                ->limit(25)
                ->get(['action', 'summary', 'created_at']),
        ];

        return (string) json_encode($payload, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);
    }
}
