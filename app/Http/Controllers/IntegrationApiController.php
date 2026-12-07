<?php

namespace App\Http\Controllers;

use App\Services\AuditLogger;
use App\Services\CsvEnrollmentImporter;
use App\Services\CsvStudentImporter;
use App\Services\LmsStorage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;

class IntegrationApiController extends Controller
{
    public function health(): JsonResponse
    {
        $dbOk = true;
        $dbError = null;
        try {
            DB::select('SELECT 1');
        } catch (\Throwable $e) {
            $dbOk = false;
            Log::error('Health check DB probe failed', ['error' => $e->getMessage()]);
            $dbError = 'database_unavailable';
        }

        $storageOk = true;
        $storageError = null;
        try {
            LmsStorage::disk()->exists('.health-probe');
        } catch (\Throwable $e) {
            $storageOk = false;
            Log::error('Health check storage probe failed', ['error' => $e->getMessage()]);
            $storageError = 'storage_unavailable';
        }

        $failedJobs = null;
        if ($dbOk && Schema::hasTable('failed_jobs')) {
            $failedJobs = DB::table('failed_jobs')->count();
        }

        $overallOk = $dbOk && $storageOk;

        return response()->json([
            'status' => $overallOk ? 'ok' : 'degraded',
            'app' => config('app.name'),
            'timestamp' => now()->toIso8601String(),
            'checks' => [
                'database' => ['ok' => $dbOk, 'driver' => config('database.default'), 'error' => $dbError],
                'storage' => ['ok' => $storageOk, 'disk' => LmsStorage::diskName(), 'error' => $storageError],
                'queue' => [
                    'connection' => config('queue.default'),
                    'failed_jobs' => $failedJobs,
                ],
            ],
        ], $overallOk ? 200 : 503);
    }

    public function openapi(Request $request): JsonResponse
    {
        $baseUrl = rtrim($request->getSchemeAndHttpHost(), '/');

        return response()->json([
            'openapi' => '3.0.3',
            'info' => [
                'title' => 'LMS Politeknik Mardira Indonesia - Integration API',
                'version' => '1.1.0',
                'description' => 'Antarmuka integrasi SIAKAD (EXT-02), iCal Calendar Feed, SSO OIDC Back-Channel Logout, dan pemantauan kesehatan sistem (NFR-MNT-01 / FR-INT-01).',
            ],
            'servers' => [
                ['url' => $baseUrl],
            ],
            'components' => [
                'securitySchemes' => [
                    'SiakadBearer' => [
                        'type' => 'http',
                        'scheme' => 'bearer',
                        'bearerFormat' => 'Token',
                    ],
                ],
            ],
            'paths' => [
                '/api/v1/health' => [
                    'get' => [
                        'summary' => 'Deep Health Probe (DB, Storage, Queue)',
                        'responses' => ['200' => ['description' => 'Sistem sehat'], '503' => ['description' => 'Degradasi layanan']],
                    ],
                ],
                '/api/v1/siakad/students' => [
                    'post' => [
                        'summary' => 'Sinkronisasi data master mahasiswa dari SIAKAD (FR-INT-01)',
                        'security' => [['SiakadBearer' => []]],
                        'requestBody' => [
                            'required' => true,
                            'content' => [
                                'application/json' => [
                                    'schema' => [
                                        'type' => 'object',
                                        'properties' => [
                                            'csv_text' => ['type' => 'string'],
                                        ],
                                    ],
                                ],
                            ],
                        ],
                        'responses' => [
                            '200' => ['description' => 'Laporan hasil sinkronisasi mahasiswa'],
                            '401' => ['description' => 'Token Bearer tidak valid'],
                        ],
                    ],
                ],
                '/api/v1/siakad/enrollments' => [
                    'post' => [
                        'summary' => 'Sinkronisasi KRS / enrollment mahasiswa ke kelas dari SIAKAD (FR-INT-01)',
                        'security' => [['SiakadBearer' => []]],
                        'requestBody' => [
                            'required' => true,
                            'content' => [
                                'application/json' => [
                                    'schema' => [
                                        'type' => 'object',
                                        'properties' => [
                                            'csv_text' => ['type' => 'string'],
                                        ],
                                    ],
                                ],
                            ],
                        ],
                        'responses' => [
                            '200' => ['description' => 'Laporan hasil sinkronisasi KRS'],
                            '401' => ['description' => 'Token Bearer tidak valid'],
                        ],
                    ],
                ],
                '/calendar/feed/{token}.ics' => [
                    'get' => [
                        'summary' => 'Langganan Kalender Akademik & Tenggat iCalendar (.ics)',
                        'parameters' => [
                            ['name' => 'token', 'in' => 'path', 'required' => true, 'schema' => ['type' => 'string']],
                        ],
                        'responses' => ['200' => ['description' => 'Feed text/calendar valid']],
                    ],
                ],
                '/sso/backchannel-logout' => [
                    'post' => [
                        'summary' => 'OIDC Back-Channel Logout Webhook (FR-IDN-08 / FR-IDN-11)',
                        'responses' => ['200' => ['description' => 'Sesi dicabut'], '400' => ['description' => 'logout_token tidak valid']],
                    ],
                ],
            ],
        ]);
    }

    public function syncStudents(Request $request): JsonResponse
    {
        if (! $this->hasValidSiakadToken($request)) {
            return response()->json(['error' => 'unauthorized', 'message' => 'Token integrasi SIAKAD tidak valid atau belum dikonfigurasi.'], 401);
        }

        $validated = $request->validate([
            'csv_text' => ['required', 'string', 'min:5'],
        ]);

        $report = CsvStudentImporter::import($validated['csv_text']);

        AuditLogger::log(
            'API_SIAKAD_STUDENTS_SYNC',
            "Sinkronisasi API SIAKAD mahasiswa: {$report['created']} dibuat, {$report['updated']} diperbarui, {$report['failed']} gagal.",
            null,
            'Integration',
            null,
            ['total' => $report['total'], 'created' => $report['created'], 'updated' => $report['updated'], 'failed' => $report['failed']],
            $request
        );

        return response()->json(['ok' => true, 'report' => $report]);
    }

    public function syncEnrollments(Request $request): JsonResponse
    {
        if (! $this->hasValidSiakadToken($request)) {
            return response()->json(['error' => 'unauthorized', 'message' => 'Token integrasi SIAKAD tidak valid atau belum dikonfigurasi.'], 401);
        }

        $validated = $request->validate([
            'csv_text' => ['required', 'string', 'min:5'],
        ]);

        $report = CsvEnrollmentImporter::import($validated['csv_text']);

        AuditLogger::log(
            'API_SIAKAD_ENROLLMENTS_SYNC',
            "Sinkronisasi API SIAKAD enrollment: {$report['imported']} berhasil, {$report['skipped']} lewati, {$report['failed']} gagal.",
            null,
            'Integration',
            null,
            ['total' => $report['total'], 'imported' => $report['imported'], 'failed' => $report['failed']],
            $request
        );

        return response()->json(['ok' => true, 'report' => $report]);
    }

    private function hasValidSiakadToken(Request $request): bool
    {
        $configured = (string) config('services.siakad.token', '');
        $provided = (string) $request->bearerToken();

        return $configured !== '' && $provided !== '' && hash_equals($configured, $provided);
    }
}
