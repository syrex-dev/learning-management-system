<?php

namespace App\Console\Commands;

use App\Services\AuditLogger;
use App\Services\EarlyWarningService;
use Illuminate\Console\Command;

class RunEarlyWarningCommand extends Command
{
    protected $signature = 'lms:run-ews';

    protected $description = 'Mengevaluasi mahasiswa berisiko akademik (EWS) dan mengirim peringatan ke Dosen PA & mahasiswa';

    public function handle(): int
    {
        $summary = EarlyWarningService::evaluateAndNotify();

        AuditLogger::log(
            'EWS_BATCH_EVALUATED',
            "Evaluasi EWS selesai: {$summary['evaluated']} mahasiswa diperiksa, {$summary['flagged']} teridentifikasi berisiko, {$summary['notifications_sent']} notifikasi dikirim.",
            null,
            'EarlyWarning',
            null,
            $summary
        );

        $this->info("EWS selesai: {$summary['flagged']}/{$summary['evaluated']} berisiko, {$summary['notifications_sent']} notifikasi dikirim.");

        return self::SUCCESS;
    }
}
