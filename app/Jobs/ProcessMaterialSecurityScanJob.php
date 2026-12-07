<?php

namespace App\Jobs;

use App\Models\Material;
use App\Models\QuarantinedFile;
use App\Models\User;
use App\Models\UserNotification;
use App\Services\AuditLogger;
use App\Services\LmsStorage;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\Process;
use Illuminate\Support\Str;

class ProcessMaterialSecurityScanJob implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public function __construct(
        public int $materialId,
        public ?int $uploaderId = null,
    ) {}

    public function handle(): void
    {
        $material = Material::query()->with('session.courseClass')->find($this->materialId);
        if (! $material || ! $material->external_url || ! str_starts_with($material->external_url, 'materials/')) {
            return;
        }

        $disk = LmsStorage::disk();
        if (! $disk->exists($material->external_url)) {
            return;
        }

        if (! (bool) config('services.security.clamav_enabled', false)) {
            return;
        }

        $tempPath = null;
        $scanPath = LmsStorage::isLocalDriver() ? $disk->path($material->external_url) : null;

        if ($scanPath === null) {
            $tmp = tempnam(sys_get_temp_dir(), 'lms_scan_');
            if ($tmp === false) {
                return;
            }
            file_put_contents($tmp, $disk->get($material->external_url) ?? '');
            $tempPath = $tmp;
            $scanPath = $tmp;
        }

        try {
            $binary = (string) config('services.security.clamav_binary', 'clamdscan');
            $result = Process::timeout(45)->run([$binary, '--no-summary', $scanPath]);
            if ($result->exitCode() !== 1) {
                return;
            }

            $quarantinePath = 'quarantine/'.now()->format('Ymd_His').'_'.Str::random(6).'_'.basename($material->external_url);
            $disk->move($material->external_url, $quarantinePath);

            $uploader = $this->uploaderId ? User::query()->find($this->uploaderId) : null;

            QuarantinedFile::query()->create([
                'user_id' => $uploader?->id,
                'original_filename' => $material->file_name ?: basename($material->external_url),
                'extension' => pathinfo((string) $material->file_name, PATHINFO_EXTENSION) ?: null,
                'size_bytes' => (int) ($material->file_size_kb * 1024),
                'reason' => 'Terdeteksi malware saat pemindaian antrean latar belakang (ClamAV).',
                'quarantine_path' => $quarantinePath,
                'status' => 'quarantined',
            ]);

            $material->update([
                'status' => 'draf',
                'external_url' => null,
            ]);

            AuditLogger::log(
                'ASYNC_MALWARE_QUARANTINED',
                "Pemindaian latar belakang mengkarantina materi '{$material->title}' karena terdeteksi malware.",
                $uploader,
                'Material',
                $material->id
            );

            if ($uploader) {
                UserNotification::query()->create([
                    'user_id' => $uploader->id,
                    'title' => 'Berkas Materi Dikarantina Keamanan',
                    'body' => "Materi \"{$material->title}\" dikarantina otomatis oleh pemindai antivirus latar belakang.",
                    'category' => 'keamanan',
                    'action_url' => '/profile',
                ]);
            }
        } finally {
            if ($tempPath && is_file($tempPath)) {
                @unlink($tempPath);
            }
        }
    }
}
