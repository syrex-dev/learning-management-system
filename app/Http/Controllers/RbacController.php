<?php

namespace App\Http\Controllers;

use App\Models\AuditLog;
use App\Models\Permission;
use App\Models\Role;
use App\Models\RoleLevel;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\RbacService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

class RbacController extends Controller
{
    public function index(Request $request): Response
    {
        RbacService::syncCatalogAndPresets();

        $actor = $request->user();
        $actorLevel = $actor->roleLevel();

        $roles = Role::query()
            ->with(['permissions:id,name', 'creator:id,name'])
            ->withCount('users')
            ->orderBy('level')
            ->orderByDesc('is_system')
            ->orderBy('name')
            ->get();

        $levels = RoleLevel::query()
            ->with(['roles' => fn ($q) => $q->orderBy('name')->select('id', 'slug', 'name', 'level', 'is_system')])
            ->withCount('roles')
            ->orderBy('level')
            ->get();

        $levelNameMap = $levels->pluck('name', 'level');

        $allPermissions = Permission::query()
            ->orderBy('id')
            ->get(['id', 'name', 'label', 'module', 'action', 'description']);

        $modules = $allPermissions
            ->groupBy('module')
            ->map(fn ($items, $moduleName) => [
                'module' => $moduleName,
                'actions' => $items->values(),
            ])
            ->values();

        $totalPerms = max(1, $allPermissions->count());

        $serializedRoles = $roles->map(fn (Role $r) => [
            'id' => $r->id,
            'slug' => $r->slug,
            'name' => $r->name,
            'description' => $r->description,
            'level' => $r->level,
            'level_name' => $levelNameMap[$r->level] ?? "Level {$r->level}",
            'is_system' => $r->is_system,
            'is_highest' => $r->isHighestAuthority(),
            'users_count' => $r->users_count,
            'creator_name' => $r->creator?->name ?? 'Sistem Poltekmi',
            'permissions' => $r->permissions->pluck('name')->values(),
            'perm_count' => $r->permissions->count(),
            'perm_ratio' => (int) round(($r->permissions->count() / $totalPerms) * 100),
            'can_edit' => $actor->hasPermission('rbac.manage')
                && ! $r->isHighestAuthority()
                && ($actorLevel === 1 || $r->level > $actorLevel),
            'can_delete' => $actor->hasPermission('rbac.manage')
                && ! $r->is_system
                && $r->users_count === 0
                && ($actorLevel === 1 || $r->level > $actorLevel),
        ]);

        $serializedLevels = $levels->map(fn (RoleLevel $lvl) => [
            'id' => $lvl->id,
            'level' => $lvl->level,
            'name' => $lvl->name,
            'description' => $lvl->description,
            'is_locked' => $lvl->is_locked || $lvl->level === 1,
            'roles_count' => $lvl->roles_count,
            'roles' => $lvl->roles->map(fn (Role $r) => [
                'id' => $r->id,
                'slug' => $r->slug,
                'name' => $r->name,
                'is_system' => $r->is_system,
            ])->values(),
            'can_edit' => $actor->hasPermission('rbac.manage') && ($actorLevel === 1 || $lvl->level > $actorLevel),
            'can_delete' => $actor->hasPermission('rbac.manage')
                && ! $lvl->is_locked
                && $lvl->level !== 1
                && $lvl->roles_count === 0
                && ($actorLevel === 1 || $lvl->level > $actorLevel),
        ]);

        $users = User::query()
            ->orderBy('role')
            ->orderBy('identifier')
            ->get(['id', 'identifier', 'name', 'email', 'avatar_path', 'updated_at', 'role', 'role_id', 'prodi', 'is_active'])
            ->map(fn (User $u) => [
                'id' => $u->id,
                'identifier' => $u->identifier,
                'name' => $u->name,
                'email' => $u->email,
                'avatar_url' => $u->avatar_url,
                'role' => $u->role,
                'role_id' => $u->role_id,
                'role_label' => $u->roleLabel(),
                'prodi' => $u->prodi,
                'is_active' => $u->is_active,
            ]);

        $recentRbacLogs = AuditLog::query()
            ->where('action', 'like', 'RBAC_%')
            ->latest('created_at')
            ->limit(6)
            ->get(['id', 'actor_identifier', 'action', 'summary', 'created_at']);

        return Inertia::render('Admin/Rbac', [
            'roles' => $serializedRoles,
            'levels' => $serializedLevels,
            'modules' => $modules,
            'users' => $users,
            'recentRbacLogs' => $recentRbacLogs,
            'stats' => [
                'total_roles' => $roles->count(),
                'preset_roles' => $roles->where('is_system', true)->count(),
                'custom_roles' => $roles->where('is_system', false)->count(),
                'total_levels' => $levels->count(),
                'total_permissions' => $allPermissions->count(),
            ],
            'currentUser' => [
                'id' => $actor->id,
                'role_level' => $actorLevel,
                'allowed_permissions' => RbacService::permissionsForUser($actor),
                'can_manage' => $actor->hasPermission('rbac.manage'),
                'can_assign' => $actor->hasPermission('rbac.assign_users'),
            ],
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        $actor = $request->user();
        $actorLevel = $actor->roleLevel();

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:80'],
            'slug' => ['nullable', 'string', 'max:48', 'unique:roles,slug'],
            'description' => ['nullable', 'string', 'max:255'],
            'level' => ['required', 'integer', 'min:2', 'max:99'],
            'permissions' => ['required', 'array', 'min:1'],
            'permissions.*' => ['required', 'string', 'exists:permissions,name'],
        ]);

        if ($actorLevel !== 1 && (int) $validated['level'] <= $actorLevel) {
            return back()->withErrors(['level' => 'Aturan anti-eskalasi: level peran baru harus di bawah level otoritas Anda.']);
        }

        $allowed = RbacService::permissionsForUser($actor);
        $filteredPerms = array_values(array_intersect($validated['permissions'], $allowed));
        if ($filteredPerms === []) {
            return back()->withErrors(['permissions' => 'Minimal satu hak akses yang valid dan berada dalam otoritas Anda harus dipilih.']);
        }

        $slug = Str::slug((string) (($validated['slug'] ?? null) ?: $validated['name']), '_');
        if (Role::query()->where('slug', $slug)->exists()) {
            $slug .= '_'.Str::lower(Str::random(3));
        }

        $role = Role::query()->create([
            'slug' => $slug,
            'name' => $validated['name'],
            'description' => $validated['description'] ?? null,
            'level' => (int) $validated['level'],
            'is_system' => false,
            'created_by' => $actor->id,
        ]);

        RoleLevel::query()->firstOrCreate(
            ['level' => (int) $validated['level']],
            ['name' => $validated['name'], 'description' => $validated['description'] ?? null, 'is_locked' => false]
        );

        $permIds = Permission::query()->whereIn('name', $filteredPerms)->pluck('id');
        $role->permissions()->sync($permIds);
        RbacService::flushCache();

        AuditLogger::log(
            'RBAC_ROLE_CREATED',
            "Admin Sistem membuat peran kustom '{$role->name}' (level {$role->level}, {$permIds->count()} izin).",
            $actor,
            'Role',
            $role->id,
            ['slug' => $role->slug, 'permissions' => $filteredPerms],
            $request
        );

        return back()->with('success', "Peran kustom '{$role->name}' berhasil dibuat dengan {$permIds->count()} hak akses.");
    }

    public function update(Request $request, Role $role): RedirectResponse
    {
        if ($role->isHighestAuthority()) {
            return back()->withErrors(['role' => 'Peran otoritas tertinggi (Admin Sistem) terkunci demi keamanan sistem.']);
        }

        $actor = $request->user();
        $actorLevel = $actor->roleLevel();

        if ($actorLevel !== 1 && $role->level <= $actorLevel) {
            abort(403, 'Tidak diizinkan menyunting peran dengan level setara atau lebih tinggi.');
        }

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:80'],
            'description' => ['nullable', 'string', 'max:255'],
            'level' => ['required', 'integer', 'min:2', 'max:99'],
            'permissions' => ['required', 'array', 'min:1'],
            'permissions.*' => ['required', 'string', 'exists:permissions,name'],
        ]);

        $newLevel = (int) $validated['level'];
        if ($actorLevel !== 1 && $newLevel <= $actorLevel) {
            return back()->withErrors(['level' => 'Aturan anti-eskalasi: level peran harus di bawah level otoritas Anda.']);
        }

        $allowed = RbacService::permissionsForUser($actor);
        $filteredPerms = array_values(array_intersect($validated['permissions'], $allowed));
        if ($filteredPerms === []) {
            return back()->withErrors(['permissions' => 'Minimal satu hak akses yang valid dan berada dalam otoritas Anda harus dipilih.']);
        }

        $role->update([
            'name' => $validated['name'],
            'description' => $validated['description'] ?? null,
            'level' => $newLevel,
        ]);

        RoleLevel::query()->firstOrCreate(
            ['level' => $newLevel],
            ['name' => $validated['name'], 'description' => $validated['description'] ?? null, 'is_locked' => false]
        );

        $permIds = Permission::query()->whereIn('name', $filteredPerms)->pluck('id');
        $role->permissions()->sync($permIds);
        RbacService::flushCache();

        AuditLogger::log(
            'RBAC_ROLE_UPDATED',
            "Matriks & level peran '{$role->name}' (L{$role->level}) diperbarui ({$permIds->count()} izin aktif).",
            $actor,
            'Role',
            $role->id,
            ['slug' => $role->slug, 'level' => $role->level, 'perm_count' => $permIds->count()],
            $request
        );

        return back()->with('success', "Peran '{$role->name}' (Level {$role->level}) diperbarui & cache RBAC disegarkan.");
    }

    public function storeLevel(Request $request): RedirectResponse
    {
        $actor = $request->user();
        $actorLevel = $actor->roleLevel();

        $validated = $request->validate([
            'level' => ['required', 'integer', 'min:2', 'max:99', 'unique:role_levels,level'],
            'name' => ['required', 'string', 'max:80'],
            'description' => ['nullable', 'string', 'max:255'],
        ], [
            'level.unique' => 'Nomor level hierarki tersebut sudah terdaftar.',
        ]);

        $levelNumber = (int) $validated['level'];
        if ($actorLevel !== 1 && $levelNumber <= $actorLevel) {
            return back()->withErrors(['level' => 'Anti-eskalasi: level baru harus berada di bawah otoritas Anda.']);
        }

        $roleLevel = RoleLevel::query()->create([
            'level' => $levelNumber,
            'name' => trim($validated['name']),
            'description' => isset($validated['description']) && trim($validated['description']) !== '' ? trim($validated['description']) : null,
            'is_locked' => false,
        ]);

        RbacService::flushCache();

        AuditLogger::log(
            'RBAC_LEVEL_CREATED',
            "Admin Sistem menambahkan level hierarki L{$roleLevel->level} ({$roleLevel->name}).",
            $actor,
            'RoleLevel',
            $roleLevel->id,
            ['level' => $roleLevel->level, 'name' => $roleLevel->name],
            $request
        );

        return back()->with('success', "Level hierarki L{$roleLevel->level} ({$roleLevel->name}) berhasil dibuat.");
    }

    public function updateLevel(Request $request, RoleLevel $roleLevel): RedirectResponse
    {
        $actor = $request->user();
        $actorLevel = $actor->roleLevel();
        $isLocked = $roleLevel->is_locked || $roleLevel->level === 1;

        if ($actorLevel !== 1 && $roleLevel->level <= $actorLevel) {
            abort(403, 'Anti-eskalasi: tidak boleh menyunting level setara atau lebih tinggi dari otoritas Anda.');
        }

        $rules = [
            'name' => ['required', 'string', 'max:80'],
            'description' => ['nullable', 'string', 'max:255'],
        ];
        if (! $isLocked) {
            $rules['level'] = ['required', 'integer', 'min:2', 'max:99', Rule::unique('role_levels', 'level')->ignore($roleLevel->id)];
        }

        $validated = $request->validate($rules, [
            'level.unique' => 'Nomor level hierarki tersebut sudah digunakan tingkatan lain.',
        ]);

        $oldLevel = $roleLevel->level;
        $newLevel = $isLocked ? $oldLevel : (int) $validated['level'];

        if (! $isLocked && $actorLevel !== 1 && $newLevel <= $actorLevel) {
            return back()->withErrors(['level' => 'Anti-eskalasi: target nomor level harus di bawah otoritas Anda.']);
        }

        DB::transaction(function () use ($roleLevel, $validated, $oldLevel, $newLevel) {
            $roleLevel->update([
                'level' => $newLevel,
                'name' => trim($validated['name']),
                'description' => isset($validated['description']) && trim($validated['description']) !== '' ? trim($validated['description']) : null,
            ]);

            if ($oldLevel !== $newLevel) {
                Role::query()->where('level', $oldLevel)->update(['level' => $newLevel]);
            }
        });

        RbacService::flushCache();

        AuditLogger::log(
            'RBAC_LEVEL_UPDATED',
            "Level hierarki L{$oldLevel} diperbarui menjadi L{$newLevel} ({$roleLevel->name}).",
            $actor,
            'RoleLevel',
            $roleLevel->id,
            ['old_level' => $oldLevel, 'new_level' => $newLevel, 'name' => $roleLevel->name],
            $request
        );

        return back()->with('success', "Level hierarki L{$newLevel} ({$roleLevel->name}) berhasil diperbarui.");
    }

    public function destroyLevel(Request $request, RoleLevel $roleLevel): RedirectResponse
    {
        if ($roleLevel->is_locked || $roleLevel->level === 1) {
            return back()->withErrors(['level' => 'Level L1 (Otoritas Sistem Tertinggi) terkunci dan tidak boleh dihapus.']);
        }

        $actor = $request->user();
        $actorLevel = $actor->roleLevel();
        if ($actorLevel !== 1 && $roleLevel->level <= $actorLevel) {
            abort(403, 'Anti-eskalasi: tidak boleh menghapus level setara atau lebih tinggi.');
        }

        $attachedCount = Role::query()->where('level', $roleLevel->level)->count();
        if ($attachedCount > 0) {
            return back()->withErrors(['level' => "Level L{$roleLevel->level} masih digunakan oleh {$attachedCount} peran. Pindahkan peran terlebih dahulu sebelum menghapus level ini."]);
        }

        $deletedCode = $roleLevel->level;
        $deletedName = $roleLevel->name;
        $deletedId = $roleLevel->id;
        $roleLevel->delete();

        RbacService::flushCache();

        AuditLogger::log(
            'RBAC_LEVEL_DELETED',
            "Level hierarki L{$deletedCode} ({$deletedName}) dihapus oleh Admin Sistem.",
            $actor,
            'RoleLevel',
            $deletedId,
            ['level' => $deletedCode],
            $request
        );

        return back()->with('success', "Level hierarki L{$deletedCode} ({$deletedName}) telah dihapus.");
    }

    public function destroy(Request $request, Role $role): RedirectResponse
    {
        $actorLevel = $request->user()->roleLevel();
        if ($actorLevel !== 1 && $role->level <= $actorLevel) {
            abort(403, 'Tidak dapat menghapus peran dengan level otoritas setara atau lebih tinggi dari peran Anda.');
        }

        if ($role->is_system) {
            return back()->withErrors(['role' => 'Peran bawaan sistem SRS tidak boleh dihapus.']);
        }

        if ($role->users()->count() > 0) {
            return back()->withErrors(['role' => 'Pindahkan seluruh pengguna dari peran ini sebelum menghapusnya.']);
        }

        $roleName = $role->name;
        $role->delete();
        RbacService::flushCache();

        AuditLogger::log(
            'RBAC_ROLE_DELETED',
            "Peran kustom '{$roleName}' dihapus oleh Admin Sistem.",
            $request->user(),
            'Role',
            $role->id,
            [],
            $request
        );

        return back()->with('success', "Peran kustom '{$roleName}' telah dihapus.");
    }

    public function syncPresets(Request $request): RedirectResponse
    {
        RbacService::syncCatalogAndPresets();

        AuditLogger::log(
            'RBAC_CATALOG_SYNCED',
            'Katalog hak akses 12 modul LMS dan 6 peran preset disinkronkan ulang.',
            $request->user(),
            'Rbac',
            null,
            [],
            $request
        );

        return back()->with('success', 'Katalog modul & izin RBAC berhasil disinkronkan.');
    }

    public function assignUserRole(Request $request, User $user): RedirectResponse
    {
        $actor = $request->user();
        if ($user->id === $actor->id) {
            return back()->withErrors(['user' => 'Tidak dapat mengubah peran akun Anda sendiri yang sedang aktif.']);
        }

        $validated = $request->validate([
            'role_id' => ['required', 'integer', 'exists:roles,id'],
        ]);

        $role = Role::query()->findOrFail($validated['role_id']);
        $actorLevel = $actor->roleLevel();

        if ($actorLevel !== 1 && ($user->role === 'admin_sistem' || $user->roleLevel() <= $actorLevel || $role->level <= $actorLevel)) {
            abort(403, 'Anti-eskalasi: tidak boleh mengubah atau menetapkan peran setara maupun lebih tinggi dari otoritas Anda.');
        }

        $previousRole = $user->roleLabel();
        $user->update([
            'role_id' => $role->id,
            'role' => $role->slug,
        ]);

        AuditLogger::log(
            'RBAC_USER_ROLE_CHANGED',
            "Peran {$user->name} ({$user->identifier}) diubah dari '{$previousRole}' menjadi '{$role->name}'.",
            $actor,
            'User',
            $user->id,
            ['from' => $previousRole, 'to' => $role->slug],
            $request
        );

        return back()->with('success', "Peran {$user->name} diperbarui menjadi {$role->name}.");
    }
}
