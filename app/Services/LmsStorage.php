<?php

namespace App\Services;

use Illuminate\Contracts\Filesystem\Filesystem;
use Illuminate\Filesystem\FilesystemAdapter;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\HttpFoundation\StreamedResponse;

class LmsStorage
{
    public static function diskName(): string
    {
        return (string) config('filesystems.lms_disk', 'local');
    }

    public static function disk(): Filesystem
    {
        return Storage::disk(self::diskName());
    }

    public static function isLocalDriver(): bool
    {
        return (string) config('filesystems.disks.'.self::diskName().'.driver', 'local') === 'local';
    }

    public static function streamInline(string $path, string $filename, array $headers = []): BinaryFileResponse|StreamedResponse
    {
        /** @var FilesystemAdapter $disk */
        $disk = self::disk();

        if (self::isLocalDriver()) {
            $safeName = addslashes($filename);

            return response()->file($disk->path($path), array_merge([
                'Content-Disposition' => "inline; filename=\"{$safeName}\"",
            ], $headers));
        }

        return $disk->response($path, $filename, $headers, 'inline');
    }

    public static function streamDownload(string $path, string $filename, array $headers = []): BinaryFileResponse|StreamedResponse
    {
        /** @var FilesystemAdapter $disk */
        $disk = self::disk();

        if (self::isLocalDriver()) {
            return response()->download($disk->path($path), $filename, $headers);
        }

        return $disk->download($path, $filename, $headers);
    }

    /**
     * Inspect a stored document safely on both local and remote (S3/MinIO) disks.
     *
     * @return array<string, mixed>
     */
    public static function inspectWithPreview(
        DocumentPreviewService $previewService,
        ?string $path,
        string $extension,
        ?string $fallbackText = null,
    ): array {
        $disk = self::disk();
        if (! $path || ! $disk->exists($path)) {
            return $previewService->inspect(null, $extension, $fallbackText);
        }

        if (self::isLocalDriver()) {
            return $previewService->inspect($disk->path($path), $extension, $fallbackText);
        }

        $tmp = tempnam(sys_get_temp_dir(), 'lms_prev_');
        if ($tmp === false) {
            return $previewService->inspect(null, $extension, $fallbackText);
        }
        $tmpWithExt = "{$tmp}.{$extension}";
        @rename($tmp, $tmpWithExt);

        try {
            file_put_contents($tmpWithExt, $disk->get($path) ?? '');

            return $previewService->inspect($tmpWithExt, $extension, $fallbackText);
        } finally {
            @unlink($tmpWithExt);
        }
    }
}
