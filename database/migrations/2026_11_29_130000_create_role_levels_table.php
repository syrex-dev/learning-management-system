<?php

use App\Services\RbacService;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('role_levels', function (Blueprint $table) {
            $table->id();
            $table->unsignedTinyInteger('level')->unique();
            $table->string('name', 80);
            $table->string('description')->nullable();
            $table->boolean('is_locked')->default(false);
            $table->timestamps();
        });

        RbacService::syncCatalogAndPresets();
    }

    public function down(): void
    {
        Schema::dropIfExists('role_levels');
    }
};
