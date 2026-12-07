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
        'personal_email',
        'personal_email_verified_at',
        'pending_personal_email',
        'avatar_path',
        'role',
        'role_id',
        'prodi',
        'semester',
        'cohort_year',
        'gender',
        'phone',
        'city',
        'district',
        'village',
        'address',
        'advisor_id',
        'privacy_accepted_at',
        'is_active',
        'anonymized_at',
        'password',
        'failed_login_attempts',
        'locked_until',
        'must_change_password',
        'initial_password_expires_at',
        'two_factor_secret',
        'two_factor_confirmed_at',
        'two_factor_recovery_codes',
        'notification_preferences',
    ];

    protected $appends = [
        'avatar_url',
    ];

    protected $hidden = [
        'password',
        'remember_token',
        'calendar_feed_token',
        'two_factor_secret',
        'two_factor_recovery_codes',
    ];

    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'personal_email_verified_at' => 'datetime',
            'privacy_accepted_at' => 'datetime',
            'anonymized_at' => 'datetime',
            'locked_until' => 'datetime',
            'initial_password_expires_at' => 'datetime',
            'two_factor_confirmed_at' => 'datetime',
            'two_factor_secret' => 'encrypted',
            'two_factor_recovery_codes' => 'encrypted:array',
            'notification_preferences' => 'array',
            'is_active' => 'boolean',
            'must_change_password' => 'boolean',
            'failed_login_attempts' => 'integer',
            'semester' => 'integer',
            'cohort_year' => 'integer',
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

    public function hasVerifiedPersonalEmail(): bool
    {
        return ! empty($this->personal_email) && $this->personal_email_verified_at !== null;
    }

    public function notificationEmail(): ?string
    {
        return $this->hasVerifiedPersonalEmail() ? (string) $this->personal_email : null;
    }

    public function preferredEmail(): string
    {
        return $this->notificationEmail() ?? (string) $this->email;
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

    public function ledPrograms(): HasMany
    {
        return $this->hasMany(Program::class, 'kaprodi_id');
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
