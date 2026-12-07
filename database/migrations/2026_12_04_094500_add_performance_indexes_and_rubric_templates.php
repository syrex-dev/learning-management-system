<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('user_notifications', function (Blueprint $table) {
            $table->index(['user_id', 'read_at', 'created_at'], 'idx_notif_user_read_created');
        });

        Schema::table('enrollments', function (Blueprint $table) {
            $table->index(['student_id', 'status'], 'idx_enroll_student_status');
        });

        Schema::table('submissions', function (Blueprint $table) {
            $table->index(['student_id', 'submitted_at'], 'idx_sub_student_submitted');
            $table->index('status', 'idx_sub_status');
        });

        Schema::table('quiz_attempts', function (Blueprint $table) {
            $table->index(['quiz_id', 'status'], 'idx_qa_quiz_status');
            $table->index(['student_id', 'submitted_at'], 'idx_qa_student_submitted');
        });

        Schema::table('attendance_records', function (Blueprint $table) {
            $table->index(['student_id', 'status'], 'idx_attrec_student_status');
        });

        Schema::table('course_evaluations', function (Blueprint $table) {
            $table->index(['class_id', 'created_at'], 'idx_edom_class_created');
        });

        if (! Schema::hasTable('rubric_templates')) {
            Schema::create('rubric_templates', function (Blueprint $table) {
                $table->id();
                $table->foreignId('user_id')->nullable()->constrained('users')->cascadeOnDelete();
                $table->string('name', 120);
                $table->json('criteria');
                $table->boolean('is_shared')->default(false);
                $table->timestamps();
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('rubric_templates');

        Schema::table('course_evaluations', function (Blueprint $table) {
            $table->dropIndex('idx_edom_class_created');
        });
        Schema::table('attendance_records', function (Blueprint $table) {
            $table->dropIndex('idx_attrec_student_status');
        });
        Schema::table('quiz_attempts', function (Blueprint $table) {
            $table->dropIndex('idx_qa_quiz_status');
            $table->dropIndex('idx_qa_student_submitted');
        });
        Schema::table('submissions', function (Blueprint $table) {
            $table->dropIndex('idx_sub_student_submitted');
            $table->dropIndex('idx_sub_status');
        });
        Schema::table('enrollments', function (Blueprint $table) {
            $table->dropIndex('idx_enroll_student_status');
        });
        Schema::table('user_notifications', function (Blueprint $table) {
            $table->dropIndex('idx_notif_user_read_created');
        });
    }
};
