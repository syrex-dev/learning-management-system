<?php

namespace App\Console\Commands;

use App\Services\AuditLogger;
use App\Services\CsvEnrollmentImporter;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Http;

class SyncSiakadCommand extends Command
{
    protected $signature = 'lms:sync-siakad {--file= : Path berkas CSV enrollment SIAKAD lokal (opsional)}';

    protected $description = 'Menarik & menyinkronkan data enrollment dari SIAKAD (FR-INT-01)';

    public function handle(): int
    {
        $fileOption = (string) ($this->option('file') ?? '');
        $csvContent = null;
        $source = 'endpoint';

        if ($fileOption !== '') {
            if (! File::exists($fileOption)) {
                $this->error("Berkas sumber SIAKAD tidak ditemukan: {$fileOption}");

                return self::FAILURE;
            }
            $csvContent = File::get($fileOption);
            $source = 'file';
        } else {
            $endpoint = (string) config('services.siakad.endpoint', '');
            if ($endpoint === '') {
                $this->info('SIAKAD_SYNC_ENDPOINT belum dikonfigurasi; sinkronisasi terjadwal dilewati dengan aman.');

                return self::SUCCESS;
            }

            $token = (string) config('services.siakad.token', '');
            $req = Http::timeout(25)->accept('text/csv, application/json');
            if ($token !== '') {
                $req = $req->withToken($token);
            }

            $res = $req->get($endpoint);
            if (! $res->successful()) {
                $this->error("Gagal menarik data SIAKAD (HTTP {$res->status()}).");

                return self::FAILURE;
            }

            $csvContent = $res->body();
        }

        if (! is_string($csvContent) || trim($csvContent) === '') {
            $this->warn('Payload SIAKAD kosong.');

            return self::SUCCESS;
        }

        $report = CsvEnrollmentImporter::import($csvContent);
        AuditLogger::log(
            'SCHEDULED_SIAKAD_SYNC',
            "Sinkronisasi SIAKAD ({$source}): {$report['imported']} berhasil, {$report['skipped']} dilewati, {$report['failed']} gagal.",
            null,
            'Integration',
            null,
            ['source' => $source, 'total' => $report['total'], 'imported' => $report['imported']]
        );

        $this->info("Sinkronisasi SIAKAD selesai ({$report['imported']} berhasil, {$report['failed']} gagal).");

        return self::SUCCESS;
    }
}
