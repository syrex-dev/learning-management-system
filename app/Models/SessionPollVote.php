<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class SessionPollVote extends Model
{
    protected $fillable = [
        'session_poll_id',
        'user_id',
        'option_index',
    ];

    public function poll(): BelongsTo
    {
        return $this->belongsTo(SessionPoll::class, 'session_poll_id');
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
