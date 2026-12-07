<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->string('personal_email', 160)->nullable()->index()->after('email');
            $table->timestamp('personal_email_verified_at')->nullable()->after('personal_email');
            $table->string('pending_personal_email', 160)->nullable()->after('personal_email_verified_at');
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn([
                'personal_email',
                'personal_email_verified_at',
                'pending_personal_email',
            ]);
        });
    }
};
