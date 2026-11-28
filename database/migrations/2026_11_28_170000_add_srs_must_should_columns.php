<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->unsignedTinyInteger('failed_login_attempts')->default(0)->after('password');
            $table->timestamp('locked_until')->nullable()->after('failed_login_attempts');
            $table->boolean('must_change_password')->default(false)->after('locked_until');
            $table->timestamp('initial_password_expires_at')->nullable()->after('must_change_password');
        });

        Schema::table('assignments', function (Blueprint $table) {
            $table->boolean('allow_late')->default(true)->after('allow_reupload');
        });

        Schema::table('materials', function (Blueprint $table) {
            $table->string('status', 24)->default('terbit')->after('download_count')->index();
            $table->timestamp('published_at')->nullable()->after('status');
        });

        Schema::table('quizzes', function (Blueprint $table) {
            $table->boolean('shuffle_questions')->default(false)->after('is_published');
            $table->boolean('shuffle_options')->default(false)->after('shuffle_questions');
        });

        Schema::create('data_retention_policies', function (Blueprint $table) {
            $table->id();
            $table->string('data_type', 64)->unique();
            $table->string('label', 160);
            $table->unsignedSmallInteger('retention_days');
            $table->boolean('auto_purge')->default(false);
            $table->timestamp('last_purged_at')->nullable();
            $table->foreignId('updated_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('data_retention_policies');

        Schema::table('quizzes', function (Blueprint $table) {
            $table->dropColumn(['shuffle_questions', 'shuffle_options']);
        });

        Schema::table('materials', function (Blueprint $table) {
            $table->dropColumn(['status', 'published_at']);
        });

        Schema::table('assignments', function (Blueprint $table) {
            $table->dropColumn(['allow_late']);
        });

        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn([
                'failed_login_attempts',
                'locked_until',
                'must_change_password',
                'initial_password_expires_at',
            ]);
        });
    }
};
