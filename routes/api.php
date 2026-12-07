<?php

use App\Http\Controllers\IntegrationApiController;
use Illuminate\Support\Facades\Route;

Route::get('/openapi.json', [IntegrationApiController::class, 'openapi'])->name('api.openapi');

Route::prefix('v1')->group(function () {
    Route::get('/health', [IntegrationApiController::class, 'health'])->name('api.v1.health');
    Route::post('/siakad/students', [IntegrationApiController::class, 'syncStudents'])
        ->middleware('throttle:30,1')
        ->name('api.v1.siakad.students');
    Route::post('/siakad/enrollments', [IntegrationApiController::class, 'syncEnrollments'])
        ->middleware('throttle:30,1')
        ->name('api.v1.siakad.enrollments');
});
