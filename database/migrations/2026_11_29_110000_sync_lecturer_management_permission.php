<?php

use App\Models\Permission;
use App\Models\Role;
use App\Services\RbacService;
use Illuminate\Database\Migrations\Migration;

return new class extends Migration
{
    public function up(): void
    {
        RbacService::syncCatalogAndPresets();

        $perm = Permission::query()->where('name', 'academic.lecturers')->first();
        if ($perm) {
            foreach (['admin_akademik', 'admin_sistem'] as $slug) {
                $role = Role::query()->where('slug', $slug)->first();
                if ($role) {
                    $role->permissions()->syncWithoutDetaching([$perm->id]);
                }
            }
        }

        RbacService::flushCache();
    }

    public function down(): void
    {
        $perm = Permission::query()->where('name', 'academic.lecturers')->first();
        if ($perm) {
            $perm->roles()->detach();
            $perm->delete();
        }

        RbacService::flushCache();
    }
};
