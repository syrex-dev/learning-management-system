<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('quarantined_files')) {
            Schema::create('quarantined_files', function (Blueprint $table) {
                $table->id();
                $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
                $table->string('original_filename', 255);
                $table->string('mime_type', 120)->nullable();
                $table->string('extension', 24)->nullable();
                $table->unsignedBigInteger('size_bytes')->default(0);
                $table->string('reason', 255);
                $table->string('quarantine_path', 255)->nullable();
                $table->string('status', 24)->default('quarantined');
                $table->foreignId('reviewed_by')->nullable()->constrained('users')->nullOnDelete();
                $table->timestamp('reviewed_at')->nullable();
                $table->timestamps();
            });
        }

        Schema::table('academic_periods', function (Blueprint $table) {
            if (! Schema::hasColumn('academic_periods', 'min_attendance_percent')) {
                $table->unsignedTinyInteger('min_attendance_percent')->default(75)->after('is_active');
            }
        });
    }

    public function down(): void
    {
        Schema::table('academic_periods', function (Blueprint $table) {
            if (Schema::hasColumn('academic_periods', 'min_attendance_percent')) {
                $table->dropColumn('min_attendance_percent');
            }
        });
        Schema::dropIfExists('quarantined_files');
    }
};
