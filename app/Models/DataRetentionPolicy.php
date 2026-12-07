<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class DataRetentionPolicy extends Model
{
    protected $fillable = [
        'data_type',
        'label',
        'retention_days',
        'auto_purge',
        'last_purged_at',
        'updated_by',
    ];

    protected function casts(): array
    {
        return [
            'retention_days' => 'integer',
            'auto_purge' => 'boolean',
            'last_purged_at' => 'datetime',
        ];
    }

    public function updater(): BelongsTo
    {
        return $this->belongsTo(User::class, 'updated_by');
    }

    public static function ensureDefaults(): void
    {
        $defaults = [
            ['data_type' => 'password_otp_logs', 'label' => 'Token OTP & Riwayat Reset Sandi', 'retention_days' => 90, 'auto_purge' => true],
            ['data_type' => 'notifications', 'label' => 'Notifikasi In-App Sudah Dibaca', 'retention_days' => 180, 'auto_purge' => true],
            ['data_type' => 'attendance_sessions', 'label' => 'Token Sesi Presensi Ditutup', 'retention_days' => 180, 'auto_purge' => false],
            ['data_type' => 'submissions_files', 'label' => 'Arsip Berkas Pengumpulan Tugas Lulus', 'retention_days' => 730, 'auto_purge' => false],
            ['data_type' => 'audit_logs', 'label' => 'Rekaman Jejak Audit Immutable', 'retention_days' => 1825, 'auto_purge' => false],
        ];

        foreach ($defaults as $row) {
            self::query()->firstOrCreate(
                ['data_type' => $row['data_type']],
                $row
            );
        }
    }
}
