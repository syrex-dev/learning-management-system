<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('academic_periods', function (Blueprint $table) {
            $table->id();
            $table->string('code', 20)->unique(); // e.g., 20252
            $table->string('name'); // e.g., 2025/2026 Genap
            $table->date('start_date');
            $table->date('end_date');
            $table->boolean('is_active')->default(false)->index();
            $table->timestamps();
        });

        Schema::create('programs', function (Blueprint $table) {
            $table->id();
            $table->string('code', 20)->unique();
            $table->string('name');
            $table->string('degree', 10); // D3, D4
            $table->foreignId('kaprodi_id')->nullable()->constrained('users')->nullOnDelete();
            $table->boolean('is_active')->default(true);
            $table->timestamps();
        });

        Schema::create('courses', function (Blueprint $table) {
            $table->id();
            $table->foreignId('program_id')->constrained('programs')->cascadeOnDelete();
            $table->string('code', 24)->unique();
            $table->string('name');
            $table->unsignedTinyInteger('sks');
            $table->unsignedTinyInteger('semester');
            $table->text('description')->nullable();
            $table->boolean('is_active')->default(true)->index();
            $table->timestamps();
        });

        Schema::create('classes', function (Blueprint $table) {
            $table->id();
            $table->foreignId('academic_period_id')->constrained('academic_periods')->cascadeOnDelete();
            $table->foreignId('course_id')->constrained('courses')->cascadeOnDelete();
            $table->foreignId('dosen_id')->constrained('users')->restrictOnDelete();
            $table->string('code', 32)->unique(); // e.g., TRPL-4A-20252
            $table->string('section_name', 32); // Kelas A / Kelas B
            $table->string('schedule_day', 20);
            $table->string('schedule_time', 32);
            $table->string('room', 64);
            $table->unsignedSmallInteger('capacity')->default(40);
            $table->boolean('is_active')->default(true)->index();
            $table->timestamps();
        });

        Schema::create('enrollments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('class_id')->constrained('classes')->cascadeOnDelete();
            $table->foreignId('student_id')->constrained('users')->cascadeOnDelete();
            $table->string('status', 20)->default('aktif'); // aktif, nonaktif
            $table->string('source', 20)->default('csv_import');
            $table->timestamp('enrolled_at')->useCurrent();
            $table->timestamps();

            $table->unique(['class_id', 'student_id']);
        });

        Schema::create('grade_scales', function (Blueprint $table) {
            $table->id();
            $table->string('letter', 4)->unique(); // A, AB, B, BC, C, D, E
            $table->decimal('min_score', 5, 2);
            $table->decimal('max_score', 5, 2);
            $table->decimal('grade_point', 3, 2);
            $table->string('predicate', 32);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('grade_scales');
        Schema::dropIfExists('enrollments');
        Schema::dropIfExists('classes');
        Schema::dropIfExists('courses');
        Schema::dropIfExists('programs');
        Schema::dropIfExists('academic_periods');
    }
};
