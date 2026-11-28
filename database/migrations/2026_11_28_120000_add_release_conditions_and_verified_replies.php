<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('course_sessions', function (Blueprint $table) {
            $table->boolean('requires_previous')->default(false)->after('is_published');
        });

        Schema::table('forum_replies', function (Blueprint $table) {
            $table->boolean('is_verified_answer')->default(false)->after('body');
        });
    }

    public function down(): void
    {
        Schema::table('forum_replies', function (Blueprint $table) {
            $table->dropColumn('is_verified_answer');
        });

        Schema::table('course_sessions', function (Blueprint $table) {
            $table->dropColumn('requires_previous');
        });
    }
};
