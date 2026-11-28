<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('session_polls', function (Blueprint $table) {
            $table->id();
            $table->foreignId('course_session_id')->constrained('course_sessions')->cascadeOnDelete();
            $table->foreignId('created_by')->constrained('users')->cascadeOnDelete();
            $table->string('question');
            $table->json('options');
            $table->boolean('is_active')->default(true);
            $table->timestamps();
        });

        Schema::create('session_poll_votes', function (Blueprint $table) {
            $table->id();
            $table->foreignId('session_poll_id')->constrained('session_polls')->cascadeOnDelete();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->unsignedTinyInteger('option_index');
            $table->timestamps();

            $table->unique(['session_poll_id', 'user_id']);
        });

        Schema::create('session_notes', function (Blueprint $table) {
            $table->id();
            $table->foreignId('course_session_id')->constrained('course_sessions')->cascadeOnDelete();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->string('reaction', 32)->nullable(); // paham | seru | butuh_penjelasan
            $table->text('note')->nullable();
            $table->timestamps();

            $table->unique(['course_session_id', 'user_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('session_notes');
        Schema::dropIfExists('session_poll_votes');
        Schema::dropIfExists('session_polls');
    }
};
