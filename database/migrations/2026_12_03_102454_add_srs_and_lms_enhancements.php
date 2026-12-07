<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('grades', function (Blueprint $table) {
            $table->boolean('is_locked')->default(false)->after('published_at');
            $table->timestamp('locked_at')->nullable()->after('is_locked');
            $table->foreignId('locked_by')->nullable()->after('locked_at')->constrained('users')->nullOnDelete();
        });

        Schema::table('forum_threads', function (Blueprint $table) {
            $table->boolean('is_locked')->default(false)->after('is_pinned');
        });

        Schema::table('announcements', function (Blueprint $table) {
            $table->timestamp('published_at')->nullable()->after('is_pinned')->index();
            $table->string('attachment_path')->nullable()->after('published_at');
            $table->string('attachment_name')->nullable()->after('attachment_path');
        });

        Schema::create('material_views', function (Blueprint $table) {
            $table->id();
            $table->foreignId('material_id')->constrained('materials')->cascadeOnDelete();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->unsignedInteger('view_count')->default(1);
            $table->timestamp('first_viewed_at')->useCurrent();
            $table->timestamp('last_viewed_at')->useCurrent();
            $table->timestamps();

            $table->unique(['material_id', 'user_id']);
        });

        Schema::table('quizzes', function (Blueprint $table) {
            $table->unsignedTinyInteger('max_attempts')->default(1)->after('shuffle_options');
            $table->boolean('show_answers_after_submit')->default(true)->after('max_attempts');
            $table->string('access_code', 16)->nullable()->after('show_answers_after_submit');
        });

        Schema::table('quiz_attempts', function (Blueprint $table) {
            $table->unsignedTinyInteger('attempt_number')->default(1)->after('student_id');
            $table->unsignedSmallInteger('tab_switch_count')->default(0)->after('grader_feedback');
        });

        Schema::table('quiz_attempts', function (Blueprint $table) {
            $table->dropUnique(['quiz_id', 'student_id']);
            $table->unique(['quiz_id', 'student_id', 'attempt_number']);
        });

        Schema::create('program_los', function (Blueprint $table) {
            $table->id();
            $table->foreignId('program_id')->constrained('programs')->cascadeOnDelete();
            $table->string('code', 24);
            $table->text('description');
            $table->timestamps();

            $table->unique(['program_id', 'code']);
        });

        Schema::create('course_question_bank', function (Blueprint $table) {
            $table->id();
            $table->foreignId('course_id')->constrained('courses')->cascadeOnDelete();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('type', 16); // pg, bs, isian, matching, esai
            $table->text('prompt');
            $table->json('options')->nullable();
            $table->text('correct_answer')->nullable();
            $table->decimal('points', 5, 2)->default(20);
            $table->string('difficulty', 16)->default('sedang'); // mudah, sedang, sulit
            $table->timestamps();
        });

        Schema::table('assignments', function (Blueprint $table) {
            $table->boolean('is_group_assignment')->default(false)->after('allow_late');
        });

        Schema::create('assignment_groups', function (Blueprint $table) {
            $table->id();
            $table->foreignId('class_id')->constrained('classes')->cascadeOnDelete();
            $table->foreignId('assignment_id')->nullable()->constrained('assignments')->cascadeOnDelete();
            $table->string('name', 100);
            $table->timestamps();
        });

        Schema::create('assignment_group_members', function (Blueprint $table) {
            $table->id();
            $table->foreignId('assignment_group_id')->constrained('assignment_groups')->cascadeOnDelete();
            $table->foreignId('student_id')->constrained('users')->cascadeOnDelete();
            $table->timestamps();

            $table->unique(['assignment_group_id', 'student_id']);
        });

        Schema::create('assignment_overrides', function (Blueprint $table) {
            $table->id();
            $table->foreignId('assignment_id')->constrained('assignments')->cascadeOnDelete();
            $table->foreignId('student_id')->constrained('users')->cascadeOnDelete();
            $table->timestamp('due_at');
            $table->string('reason', 255)->nullable();
            $table->timestamps();

            $table->unique(['assignment_id', 'student_id']);
        });

        Schema::create('submission_versions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('submission_id')->constrained('submissions')->cascadeOnDelete();
            $table->unsignedSmallInteger('attempt_number');
            $table->text('text_answer')->nullable();
            $table->string('file_name')->nullable();
            $table->unsignedInteger('file_size_kb')->default(0);
            $table->timestamp('submitted_at');
            $table->timestamps();
        });

        Schema::table('classes', function (Blueprint $table) {
            $table->boolean('gamification_enabled')->default(false)->after('is_active');
        });
    }

    public function down(): void
    {
        Schema::table('classes', function (Blueprint $table) {
            $table->dropColumn('gamification_enabled');
        });

        Schema::dropIfExists('submission_versions');
        Schema::dropIfExists('assignment_overrides');
        Schema::dropIfExists('assignment_group_members');
        Schema::dropIfExists('assignment_groups');

        Schema::table('assignments', function (Blueprint $table) {
            $table->dropColumn('is_group_assignment');
        });

        Schema::dropIfExists('course_question_bank');
        Schema::dropIfExists('program_los');

        Schema::table('quiz_attempts', function (Blueprint $table) {
            $table->dropUnique(['quiz_id', 'student_id', 'attempt_number']);
            $table->unique(['quiz_id', 'student_id']);
        });

        Schema::table('quiz_attempts', function (Blueprint $table) {
            $table->dropColumn(['attempt_number', 'tab_switch_count']);
        });

        Schema::table('quizzes', function (Blueprint $table) {
            $table->dropColumn(['max_attempts', 'show_answers_after_submit', 'access_code']);
        });

        Schema::dropIfExists('material_views');

        Schema::table('announcements', function (Blueprint $table) {
            $table->dropColumn(['published_at', 'attachment_path', 'attachment_name']);
        });

        Schema::table('forum_threads', function (Blueprint $table) {
            $table->dropColumn('is_locked');
        });

        Schema::table('grades', function (Blueprint $table) {
            $table->dropConstrainedForeignId('locked_by');
            $table->dropColumn(['is_locked', 'locked_at']);
        });
    }
};
