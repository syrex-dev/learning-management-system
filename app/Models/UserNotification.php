<?php

namespace App\Models;

use App\Services\PersonalEmailNotificationService;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class UserNotification extends Model
{
    protected $fillable = ['user_id', 'title', 'body', 'category', 'action_url', 'read_at'];

    protected static function booted(): void
    {
        static::created(function (UserNotification $notification): void {
            PersonalEmailNotificationService::dispatchFromUserNotification($notification);
        });
    }

    protected function casts(): array
    {
        return ['read_at' => 'datetime'];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
