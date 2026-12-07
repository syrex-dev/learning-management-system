<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class UsabilitySurvey extends Model
{
    protected $fillable = [
        'user_id',
        'role_snapshot',
        'responses',
        'sus_score',
        'feedback',
    ];

    protected function casts(): array
    {
        return [
            'responses' => 'array',
            'sus_score' => 'float',
        ];
    }

    /**
     * Compute standard John Brooke System Usability Scale (0..100) from 10 items (each 1..5).
     *
     * @param  array<int, int|string>  $responses
     */
    public static function calculateSusScore(array $responses): float
    {
        $sum = 0;
        for ($i = 0; $i < 10; $i++) {
            $val = max(1, min(5, (int) ($responses[$i] ?? 3)));
            $isOddQuestion = ($i % 2) === 0; // 1-based Q1, Q3, Q5, Q7, Q9
            $sum += $isOddQuestion ? ($val - 1) : (5 - $val);
        }

        return round($sum * 2.5, 2);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
