<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('rps', function (Blueprint $table) {
            $table->id();
            $table->foreignId('class_id')->unique()->constrained('classes')->cascadeOnDelete();
            $table->text('overview');
            $table->json('cpmk'); // array of {code, description}
            $table->json('weights'); // {presensi, tugas, kuis, uts, uas} sum === 100
            $table->string('status', 24)->default('draf')->index(); // draf, diajukan, disetujui, perlu_revisi
            $table->text('reviewer_notes')->nullable();
            $table->foreignId('reviewed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('submitted_at')->nullable();
            $table->timestamp('approved_at')->nullable();
            $table->timestamps();
        });

        Schema::create('course_sessions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('class_id')->constrained('classes')->cascadeOnDelete();
            $table->unsignedTinyInteger('session_number'); // 1..16
            $table->string('title');
            $table->string('sub_cpmk')->nullable();
            $table->string('learning_method', 64)->default('Tatap Muka & Praktikum Lab');
            $table->text('summary')->nullable();
            $table->date('session_date')->nullable();
            $table->string('virtual_meet_url')->nullable();
            $table->boolean('is_published')->default(true);
            $table->timestamps();

            $table->unique(['class_id', 'session_number']);
        });

        Schema::create('materials', function (Blueprint $table) {
            $table->id();
            $table->foreignId('course_session_id')->constrained('course_sessions')->cascadeOnDelete();
            $table->string('title');
            $table->string('type', 20); // pdf, slide, video, link
            $table->text('description')->nullable();
            $table->string('file_name')->nullable();
            $table->unsignedInteger('file_size_kb')->default(0);
            $table->string('external_url')->nullable();
            $table->text('preview_content')->nullable();
            $table->unsignedInteger('download_count')->default(0);
            $table->timestamps();
        });

        Schema::create('session_progress', function (Blueprint $table) {
            $table->id();
            $table->foreignId('course_session_id')->constrained('course_sessions')->cascadeOnDelete();
            $table->foreignId('student_id')->constrained('users')->cascadeOnDelete();
            $table->timestamp('completed_at')->useCurrent();
            $table->timestamps();

            $table->unique(['course_session_id', 'student_id']);
        });

        Schema::create('assignments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('class_id')->constrained('classes')->cascadeOnDelete();
            $table->foreignId('course_session_id')->nullable()->constrained('course_sessions')->nullOnDelete();
            $table->string('title');
            $table->text('description');
            $table->timestamp('due_at')->index();
            $table->unsignedSmallInteger('max_score')->default(100);
            $table->json('rubric'); // [{criteria, weight, max_points}]
            $table->boolean('allow_reupload')->default(true);
            $table->boolean('is_published')->default(true);
            $table->timestamps();
        });

        Schema::create('submissions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('assignment_id')->constrained('assignments')->cascadeOnDelete();
            $table->foreignId('student_id')->constrained('users')->cascadeOnDelete();
            $table->text('text_answer')->nullable();
            $table->string('file_name')->nullable();
            $table->unsignedInteger('file_size_kb')->default(0);
            $table->unsignedSmallInteger('attempt_count')->default(1);
            $table->timestamp('submitted_at');
            $table->string('status', 24)->default('tepat_waktu'); // tepat_waktu, terlambat, dinilai
            $table->json('rubric_scores')->nullable();
            $table->decimal('score', 5, 2)->nullable();
            $table->text('feedback')->nullable();
            $table->foreignId('graded_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('graded_at')->nullable();
            $table->timestamps();

            $table->unique(['assignment_id', 'student_id']);
        });

        Schema::create('quizzes', function (Blueprint $table) {
            $table->id();
            $table->foreignId('class_id')->constrained('classes')->cascadeOnDelete();
            $table->foreignId('course_session_id')->nullable()->constrained('course_sessions')->nullOnDelete();
            $table->string('title');
            $table->text('instructions')->nullable();
            $table->unsignedSmallInteger('duration_minutes')->default(30);
            $table->timestamp('opens_at')->nullable();
            $table->timestamp('closes_at')->nullable();
            $table->boolean('is_published')->default(true);
            $table->timestamps();
        });

        Schema::create('quiz_questions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('quiz_id')->constrained('quizzes')->cascadeOnDelete();
            $table->unsignedSmallInteger('order_number')->default(1);
            $table->string('type', 16); // pg, bs, esai
            $table->text('prompt');
            $table->json('options')->nullable(); // ["A...", "B..."] or ["Benar", "Salah"]
            $table->text('correct_answer')->nullable();
            $table->decimal('points', 5, 2)->default(20);
            $table->timestamps();
        });

        Schema::create('quiz_attempts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('quiz_id')->constrained('quizzes')->cascadeOnDelete();
            $table->foreignId('student_id')->constrained('users')->cascadeOnDelete();
            $table->timestamp('started_at');
            $table->timestamp('expires_at');
            $table->timestamp('submitted_at')->nullable();
            $table->timestamp('last_autosaved_at')->nullable();
            $table->json('answers')->nullable(); // {question_id: string}
            $table->decimal('auto_score', 5, 2)->default(0);
            $table->decimal('manual_score', 5, 2)->default(0);
            $table->decimal('total_score', 5, 2)->default(0);
            $table->string('status', 32)->default('sedang_mengerjakan'); // sedang_mengerjakan, selesai_otomatis, perlu_koreksi_esai, dinilai
            $table->text('grader_feedback')->nullable();
            $table->timestamps();

            $table->unique(['quiz_id', 'student_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('quiz_attempts');
        Schema::dropIfExists('quiz_questions');
        Schema::dropIfExists('quizzes');
        Schema::dropIfExists('submissions');
        Schema::dropIfExists('assignments');
        Schema::dropIfExists('session_progress');
        Schema::dropIfExists('materials');
        Schema::dropIfExists('course_sessions');
        Schema::dropIfExists('rps');
    }
};
