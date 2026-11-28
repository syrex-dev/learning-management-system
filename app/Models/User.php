<?php

namespace App\Models;

use App\Services\RbacService;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;

class User extends Authenticatable
{
    use HasFactory, Notifiable;

    protected $fillable = [
        'sso_sub',
        'identifier',
        'name',
        'email',
        'avatar_path',
        'role',
        'role_id',
        'prodi',
        'semester',
        'advisor_id',
        'privacy_accepted_at',
        'is_active',
        'anonymized_at',
        'password',
        'failed_login_attempts',
        'locked_until',
        'must_change_password',
        'initial_password_expires_at',
    ];

    protected $appends = [
        'avatar_url',
    ];

    protected $hidden = [
        'password',
        'remember_token',
    ];

    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'privacy_accepted_at' => 'datetime',
            'anonymized_at' => 'datetime',
            'locked_until' => 'datetime',
            'initial_password_expires_at' => 'datetime',
            'is_active' => 'boolean',
            'must_change_password' => 'boolean',
            'failed_login_attempts' => 'integer',
            'password' => 'hashed',
        ];
    }

    public function getAvatarUrlAttribute(): ?string
    {
        $path = $this->attributes['avatar_path'] ?? null;
        if (! $path) {
            return null;
        }

        $rawUpdated = $this->attributes['updated_at'] ?? null;
        $ver = $rawUpdated ? (strtotime((string) $rawUpdated) ?: 1) : 1;

        return "/avatars/{$this->id}?v={$ver}";
    }

    public function roleLabel(): string
    {
        return RbacService::roleLabelForUser($this);
    }

    public function roleLevel(): int
    {
        return RbacService::roleLevelForUser($this);
    }

    public function hasPermission(string $permission): bool
    {
        return RbacService::userHasPermission($this, $permission);
    }

    public function roleModel(): BelongsTo
    {
        return $this->belongsTo(Role::class, 'role_id');
    }

    public function advisor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'advisor_id');
    }

    public function advisees(): HasMany
    {
        return $this->hasMany(User::class, 'advisor_id');
    }

    public function taughtClasses(): HasMany
    {
        return $this->hasMany(CourseClass::class, 'dosen_id');
    }

    public function enrollments(): HasMany
    {
        return $this->hasMany(Enrollment::class, 'student_id');
    }

    public function notifications(): HasMany
    {
        return $this->hasMany(UserNotification::class, 'user_id');
    }
}
