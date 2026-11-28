<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('academic_events', function (Blueprint $table) {
            $table->id();
            $table->foreignId('academic_period_id')->nullable()->constrained('academic_periods')->nullOnDelete();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('title', 180);
            $table->string('category', 32)->default('perkuliahan');
            $table->date('start_date');
            $table->date('end_date')->nullable();
            $table->string('location', 120)->nullable();
            $table->text('description')->nullable();
            $table->boolean('is_holiday')->default(false);
            $table->boolean('is_published')->default(true);
            $table->timestamps();

            $table->index(['start_date', 'end_date']);
            $table->index(['is_published', 'category']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('academic_events');
    }
};
