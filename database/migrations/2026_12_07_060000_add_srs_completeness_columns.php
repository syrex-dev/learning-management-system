<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('announcements', function (Blueprint $table) {
            if (! Schema::hasColumn('announcements', 'program_id')) {
                $table->foreignId('program_id')->nullable()->after('class_id')->constrained('programs')->nullOnDelete();
            }
        });

        Schema::table('forum_replies', function (Blueprint $table) {
            if (! Schema::hasColumn('forum_replies', 'parent_id')) {
                $table->foreignId('parent_id')->nullable()->after('forum_thread_id')->constrained('forum_replies')->cascadeOnDelete();
            }
            if (! Schema::hasColumn('forum_replies', 'attachment_path')) {
                $table->string('attachment_path')->nullable()->after('body');
            }
            if (! Schema::hasColumn('forum_replies', 'attachment_name')) {
                $table->string('attachment_name')->nullable()->after('attachment_path');
            }
            if (! Schema::hasColumn('forum_replies', 'code_snippet')) {
                $table->text('code_snippet')->nullable()->after('attachment_name');
            }
        });

        Schema::table('assignments', function (Blueprint $table) {
            if (! Schema::hasColumn('assignments', 'attachment_path')) {
                $table->string('attachment_path')->nullable()->after('description');
            }
            if (! Schema::hasColumn('assignments', 'attachment_name')) {
                $table->string('attachment_name')->nullable()->after('attachment_path');
            }
        });

        Schema::table('submissions', function (Blueprint $table) {
            if (! Schema::hasColumn('submissions', 'is_grade_published')) {
                $table->boolean('is_grade_published')->default(true)->after('graded_at');
            }
        });
    }

    public function down(): void
    {
        Schema::table('submissions', function (Blueprint $table) {
            if (Schema::hasColumn('submissions', 'is_grade_published')) {
                $table->dropColumn('is_grade_published');
            }
        });

        Schema::table('assignments', function (Blueprint $table) {
            $cols = array_values(array_filter(
                ['attachment_path', 'attachment_name'],
                fn (string $c): bool => Schema::hasColumn('assignments', $c)
            ));
            if ($cols !== []) {
                $table->dropColumn($cols);
            }
        });

        Schema::table('forum_replies', function (Blueprint $table) {
            if (Schema::hasColumn('forum_replies', 'parent_id')) {
                $table->dropConstrainedForeignId('parent_id');
            }
            $cols = array_values(array_filter(
                ['attachment_path', 'attachment_name', 'code_snippet'],
                fn (string $c): bool => Schema::hasColumn('forum_replies', $c)
            ));
            if ($cols !== []) {
                $table->dropColumn($cols);
            }
        });

        Schema::table('announcements', function (Blueprint $table) {
            if (Schema::hasColumn('announcements', 'program_id')) {
                $table->dropConstrainedForeignId('program_id');
            }
        });
    }
};
