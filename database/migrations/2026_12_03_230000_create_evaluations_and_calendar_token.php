<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('course_evaluations', function (Blueprint $table) {
            $table->id();
            $table->foreignId('class_id')->constrained('classes')->cascadeOnDelete();
            $table->foreignId('student_id')->constrained('users')->cascadeOnDelete();
            $table->unsignedTinyInteger('clarity_score');
            $table->unsignedTinyInteger('discipline_score');
            $table->unsignedTinyInteger('interaction_score');
            $table->unsignedTinyInteger('fairness_score');
            $table->decimal('average_score', 3, 2);
            $table->text('comment')->nullable();
            $table->timestamps();

            $table->unique(['class_id', 'student_id']);
        });

        Schema::create('usability_surveys', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->unique()->constrained('users')->cascadeOnDelete();
            $table->string('role_snapshot', 60);
            $table->json('responses');
            $table->decimal('sus_score', 5, 2);
            $table->text('feedback')->nullable();
            $table->timestamps();
        });

        Schema::table('users', function (Blueprint $table) {
            if (! Schema::hasColumn('users', 'calendar_feed_token')) {
                $table->string('calendar_feed_token', 64)->nullable()->unique()->after('advisor_id');
            }
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            if (Schema::hasColumn('users', 'calendar_feed_token')) {
                $table->dropUnique(['calendar_feed_token']);
                $table->dropColumn('calendar_feed_token');
            }
        });
        Schema::dropIfExists('usability_surveys');
        Schema::dropIfExists('course_evaluations');
    }
};
