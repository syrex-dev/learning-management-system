<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class AcademicEvent extends Model
{
    protected $fillable = [
        'academic_period_id',
        'created_by',
        'title',
        'category',
        'start_date',
        'end_date',
        'location',
        'description',
        'is_holiday',
        'is_published',
    ];

    protected function casts(): array
    {
        return [
            'start_date' => 'date',
            'end_date' => 'date',
            'is_holiday' => 'boolean',
            'is_published' => 'boolean',
        ];
    }

    public function period(): BelongsTo
    {
        return $this->belongsTo(AcademicPeriod::class, 'academic_period_id');
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public static function categoryLabel(string $category, ?array $labelMap = null): string
    {
        if ($labelMap !== null && isset($labelMap[$category])) {
            return $labelMap[$category];
        }

        $fromDb = AcademicEventCategory::query()->where('slug', $category)->value('name');
        if ($fromDb) {
            return $fromDb;
        }

        return match ($category) {
            'perkuliahan' => 'Perkuliahan',
            'ujian' => 'Pekan Ujian (UTS / UAS)',
            'krs' => 'KRS & Perwalian',
            'libur' => 'Libur Kampus / Nasional',
            'wisuda' => 'Yudisium & Wisuda',
            'administrasi' => 'Administrasi Akademik',
            default => ucfirst($category),
        };
    }
}
