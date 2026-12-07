<?php

namespace App\Console\Commands;

use App\Services\AuditLogger;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Process;

class LmsBackupCommand extends Command
{
    protected $signature = 'lms:backup {--keep-days=7 : Jumlah hari retensi arsip backup}';

    protected $description = 'Mencadangkan basis data LMS terenkripsi AES-256 dan metadata berkas untuk pemenuhan target RPO <= 24 jam (NFR-REL-03)';

    public function handle(): int
    {
        $stamp = now()->format('Ymd_His');
        $backupRoot = storage_path('app/backups');
        $targetDir = "{$backupRoot}/{$stamp}";
        File::ensureDirectoryExists($targetDir);

        $connection = (string) config('database.default');
        $driver = (string) config("database.connections.{$connection}.driver", 'sqlite');
        $dbBackupFile = null;
        $rawBackupPath = null;

        if ($driver === 'sqlite') {
            $dbPath = (string) config("database.connections.{$connection}.database");
            if ($dbPath !== '' && $dbPath !== ':memory:' && File::exists($dbPath)) {
                $rawBackupPath = "{$targetDir}/database.sqlite";
                File::copy($dbPath, $rawBackupPath);
            }
        } elseif ($driver === 'pgsql') {
            $cfg = config("database.connections.{$connection}");
            $dumpFile = "{$targetDir}/database.sql";
            $result = Process::env([
                'PGPASSWORD' => (string) ($cfg['password'] ?? ''),
            ])->run([
                'pg_dump',
                '-h', (string) ($cfg['host'] ?? '127.0.0.1'),
                '-p', (string) ($cfg['port'] ?? '5432'),
                '-U', (string) ($cfg['username'] ?? 'postgres'),
                '-d', (string) ($cfg['database'] ?? 'lms_poltekmi'),
                '-f', $dumpFile,
            ]);

            if ($result->successful() && File::exists($dumpFile)) {
                $rawBackupPath = $dumpFile;
            }
        }

        $encrypted = false;
        if ($rawBackupPath !== null && File::exists($rawBackupPath)) {
            $compressed = gzencode((string) File::get($rawBackupPath), 6);
            if ($compressed !== false) {
                $encryptedPath = "{$rawBackupPath}.gz.enc";
                File::put($encryptedPath, Crypt::encryptString(base64_encode($compressed)));
                File::delete($rawBackupPath);
                $dbBackupFile = $encryptedPath;
                $encrypted = true;
            } else {
                $dbBackupFile = $rawBackupPath;
            }
        }

        $privateDir = storage_path('app/private');
        $storedFiles = File::exists($privateDir)
            ? collect(File::allFiles($privateDir))->map(fn ($f) => [
                'path' => str_replace('\\', '/', $f->getRelativePathname()),
                'size_bytes' => $f->getSize(),
            ])->values()->all()
            : [];

        $manifest = [
            'generated_at' => now()->toIso8601String(),
            'driver' => $driver,
            'encrypted' => $encrypted,
            'cipher' => $encrypted ? (string) config('app.cipher', 'AES-256-CBC') : null,
            'database_backup' => $dbBackupFile ? basename($dbBackupFile) : null,
            'files_count' => count($storedFiles),
            'files' => $storedFiles,
        ];

        File::put("{$targetDir}/manifest.json", json_encode($manifest, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));

        $keepDays = max(1, (int) $this->option('keep-days'));
        $pruned = 0;
        if (File::exists($backupRoot)) {
            $cutoffTs = now()->subDays($keepDays)->timestamp;
            foreach (File::directories($backupRoot) as $dir) {
                if (basename($dir) !== $stamp && filemtime($dir) < $cutoffTs) {
                    File::deleteDirectory($dir);
                    $pruned++;
                }
            }
        }

        AuditLogger::log(
            'SYSTEM_BACKUP_COMPLETED',
            "Cadangan sistem ({$driver}) selesai disimpan pada backups/{$stamp} ({$manifest['files_count']} berkas terindeks).",
            null,
            'SystemBackup',
            null,
            ['stamp' => $stamp, 'driver' => $driver, 'pruned' => $pruned]
        );

        $this->info("Backup selesai: {$targetDir}");

        return self::SUCCESS;
    }
}
