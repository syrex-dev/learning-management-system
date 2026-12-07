<?php

namespace App\Services;

use App\Models\QuarantinedFile;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Process;
use Illuminate\Support\Str;

class FileSecurityScanner
{
    /**
     * Allowed file extensions and accepted MIME prefixes for academic materials & submissions.
     *
     * @var array<string, array<int, string>>
     */
    public const ALLOWED_TYPES = [
        'pdf' => ['application/pdf', 'application/x-pdf'],
        'doc' => ['application/msword', 'application/octet-stream'],
        'docx' => ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/zip', 'application/octet-stream'],
        'ppt' => ['application/vnd.ms-powerpoint', 'application/octet-stream'],
        'pptx' => ['application/vnd.openxmlformats-officedocument.presentationml.presentation', 'application/zip', 'application/octet-stream'],
        'xls' => ['application/vnd.ms-excel', 'application/octet-stream'],
        'xlsx' => ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/zip', 'application/octet-stream'],
        'txt' => ['text/plain'],
        'csv' => ['text/csv', 'text/plain', 'application/csv', 'application/vnd.ms-excel'],
        'zip' => ['application/zip', 'application/x-zip-compressed', 'application/octet-stream'],
        'rar' => ['application/x-rar-compressed', 'application/vnd.rar', 'application/octet-stream'],
        'png' => ['image/png'],
        'jpg' => ['image/jpeg'],
        'jpeg' => ['image/jpeg'],
        'webp' => ['image/webp'],
        'gif' => ['image/gif'],
        'mp4' => ['video/mp4'],
        'webm' => ['video/webm'],
        'ogg' => ['video/ogg', 'audio/ogg', 'application/ogg'],
        'mp3' => ['audio/mpeg', 'audio/mp3', 'application/octet-stream'],
        'wav' => ['audio/wav', 'audio/x-wav', 'audio/vnd.wave'],
        'm4a' => ['audio/mp4', 'audio/x-m4a', 'video/mp4'],
    ];

    /**
     * Sanitize an uploaded filename to prevent path traversal or unsafe control characters.
     */
    public static function sanitizeFilename(string $originalName, string $fallbackBase = 'berkas'): string
    {
        $base = basename(str_replace('\\', '/', $originalName));
        $ext = strtolower(pathinfo($base, PATHINFO_EXTENSION));
        $nameOnly = pathinfo($base, PATHINFO_FILENAME);

        $safeName = preg_replace('/[^A-Za-z0-9._-]+/', '_', $nameOnly) ?? '';
        $safeName = trim($safeName, '._-');
        if ($safeName === '') {
            $safeName = Str::slug($fallbackBase) ?: 'berkas';
        }
        $safeName = Str::limit($safeName, 100, '');

        $safeExt = preg_replace('/[^a-z0-9]+/', '', $ext) ?? '';

        return $safeExt !== '' ? "{$safeName}.{$safeExt}" : $safeName;
    }

    /**
     * Validate extension, MIME signature, and scan file header/body for dangerous script or executable payloads.
     *
     * @param  array<int, string>|null  $allowedExtensions
     */
    public static function scan(
        UploadedFile $file,
        ?array $allowedExtensions = null,
        ?User $actor = null,
        ?Request $request = null,
    ): ?string {
        $ext = strtolower((string) $file->getClientOriginalExtension());
        $allowed = $allowedExtensions ?? array_keys(self::ALLOWED_TYPES);

        if ($ext === '' || ! in_array($ext, $allowed, true)) {
            self::logBlocked($file, "Ekstensi berkas '.{$ext}' tidak diizinkan.", $actor, $request);

            return "Ekstensi berkas '.{$ext}' tidak diizinkan untuk diunggah.";
        }

        $detectedMime = strtolower((string) ($file->getMimeType() ?: $file->getClientMimeType() ?: ''));
        $expectedMimes = self::ALLOWED_TYPES[$ext] ?? [];
        if ($detectedMime !== '' && $expectedMimes !== [] && ! in_array($detectedMime, $expectedMimes, true)) {
            self::logBlocked($file, "Tipe MIME '{$detectedMime}' tidak cocok dengan ekstensi '.{$ext}'.", $actor, $request);

            return "Berkas ditolak karena isi MIME ({$detectedMime}) tidak sesuai dengan ekstensi .{$ext}.";
        }

        $head = '';
        if (property_exists($file, 'tempFile') && is_resource($file->tempFile)) {
            $pos = ftell($file->tempFile);
            rewind($file->tempFile);
            $head = (string) fread($file->tempFile, 65536);
            if ($pos !== false) {
                fseek($file->tempFile, $pos);
            }
        }
        $path = $file->getRealPath() ?: $file->getPathname();
        if ($head === '' && $path !== '' && is_file($path) && is_readable($path)) {
            $handle = @fopen($path, 'rb');
            if ($handle !== false) {
                $head = (string) fread($handle, 65536);
                fclose($handle);
            }
        }
        if ($head === '' && ($file->getSize() ?: 0) <= 5242880) {
            try {
                $head = substr((string) $file->getContent(), 0, 65536);
            } catch (\Throwable) {
                $head = '';
            }
        }
        if ($head !== '') {

            // Reject Windows PE / ELF executables disguised with document extensions
            if (str_starts_with($head, 'MZ') || str_starts_with($head, "\x7FELF")) {
                self::logBlocked($file, 'Terdeteksi tanda tangan biner eksekusi (MZ/ELF).', $actor, $request);

                return 'Berkas ditolak oleh pemindai keamanan (terdeteksi konten eksekusi berbahaya).';
            }

            // Reject embedded PHP tags or suspicious web script tags in non-archive/binary uploads
            if (! in_array($ext, ['zip', 'rar', 'docx', 'pptx', 'xlsx', 'mp4', 'webm', 'ogg', 'mp3', 'wav', 'm4a', 'png', 'jpg', 'jpeg', 'webp', 'gif'], true)) {
                if (preg_match('/<\?php|<\?=|<script\b|<svg\b[^>]*on\w+\s*=/i', $head)) {
                    self::logBlocked($file, 'Terdeteksi skrip aktif (PHP/HTML) di dalam dokumen.', $actor, $request);

                    return 'Berkas ditolak oleh pemindai keamanan karena mengandung skrip aktif berbahaya.';
                }
            }
        }

        if ((bool) config('services.security.clamav_enabled', false) && $path !== '' && is_file($path)) {
            $binary = (string) config('services.security.clamav_binary', 'clamdscan');
            $avResult = Process::timeout(20)->run([$binary, '--no-summary', $path]);
            if ($avResult->exitCode() === 1) {
                self::logBlocked($file, 'Terdeteksi ancaman malware oleh ClamAV scanner.', $actor, $request);

                return 'Berkas dikarantina karena terdeteksi potensi malware oleh pemindai antivirus.';
            }
        }

        return null;
    }

    private static function logBlocked(UploadedFile $file, string $reason, ?User $actor, ?Request $request): void
    {
        $quarantinePath = null;
        $ext = strtolower((string) $file->getClientOriginalExtension());
        $size = (int) ($file->getSize() ?: 0);

        try {
            $safeName = self::sanitizeFilename($file->getClientOriginalName(), 'karantina');
            $targetPath = 'quarantine/'.now()->format('Ymd_His').'_'.Str::random(6).'_'.$safeName;
            $rawPath = $file->getRealPath() ?: $file->getPathname();
            if ($size <= 5242880) {
                $bytes = ($rawPath !== '' && is_file($rawPath) && is_readable($rawPath))
                    ? file_get_contents($rawPath)
                    : $file->getContent();
                if ($bytes !== false) {
                    LmsStorage::disk()->put($targetPath, $bytes);
                    $quarantinePath = $targetPath;
                }
            }

            QuarantinedFile::query()->create([
                'user_id' => $actor?->id,
                'original_filename' => $file->getClientOriginalName(),
                'mime_type' => $file->getMimeType(),
                'extension' => $ext !== '' ? $ext : null,
                'size_bytes' => max(0, $size),
                'reason' => Str::limit($reason, 250),
                'quarantine_path' => $quarantinePath,
                'status' => 'quarantined',
            ]);
        } catch (\Throwable) {
            // Do not mask upload rejection if storage or table is unavailable during minimal unit checks
        }

        AuditLogger::log(
            'MALICIOUS_FILE_BLOCKED',
            "Unggahan '{$file->getClientOriginalName()}' diblokir & dikarantina pemindai keamanan: {$reason}",
            $actor,
            'Upload',
            null,
            [
                'filename' => $file->getClientOriginalName(),
                'mime' => $file->getMimeType(),
                'reason' => $reason,
                'quarantine_path' => $quarantinePath,
            ],
            $request
        );
    }
}
