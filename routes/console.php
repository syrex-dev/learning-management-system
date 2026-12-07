<?php

use App\Services\RetentionPurgeService;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Schedule::command('lms:send-reminders')
    ->hourly()
    ->name('lms-deadline-reminders');

Schedule::command('lms:backup --keep-days=7')
    ->dailyAt('01:00')
    ->name('lms-daily-backup');

Schedule::call(function (): void {
    RetentionPurgeService::runAllAutoPurge();
})->dailyAt('02:00')->name('pdp-retention-auto-purge');

Schedule::command('lms:sync-siakad')
    ->dailyAt('03:00')
    ->name('lms-siakad-sync');

Schedule::command('lms:run-ews')
    ->weeklyOn(1, '06:00')
    ->name('lms-early-warning-weekly');

Schedule::command('lms:send-daily-digest')
    ->dailyAt('07:00')
    ->name('lms-daily-notification-digest');
