<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;

class AcademicEventCategory extends Model
{
    protected $fillable = [
        'slug',
        'name',
        'is_holiday_default',
        'sort_order',
    ];

    protected function casts(): array
    {
        return [
            'is_holiday_default' => 'boolean',
            'sort_order' => 'integer',
        ];
    }

    public static function ensureDefaults(): void
    {
        if (self::query()->count() > 0) {
            return;
        }

        $defaults = [
            ['slug' => 'perkuliahan', 'name' => 'Perkuliahan', 'is_holiday_default' => false, 'sort_order' => 1],
            ['slug' => 'ujian', 'name' => 'Pekan Ujian (UTS / UAS)', 'is_holiday_default' => false, 'sort_order' => 2],
            ['slug' => 'krs', 'name' => 'KRS & Perwalian', 'is_holiday_default' => false, 'sort_order' => 3],
            ['slug' => 'libur', 'name' => 'Libur Kampus / Nasional', 'is_holiday_default' => true, 'sort_order' => 4],
            ['slug' => 'wisuda', 'name' => 'Yudisium & Wisuda', 'is_holiday_default' => false, 'sort_order' => 5],
            ['slug' => 'administrasi', 'name' => 'Administrasi Akademik', 'is_holiday_default' => false, 'sort_order' => 6],
        ];

        foreach ($defaults as $row) {
            self::query()->create($row);
        }
    }

    /**
     * @return Collection<int, self>
     */
    public static function orderedList(): Collection
    {
        self::ensureDefaults();

        return self::query()
            ->orderBy('sort_order')
            ->orderBy('id')
            ->get();
    }

    /**
     * @return array<string, string>
     */
    public static function labelMap(): array
    {
        return self::orderedList()->pluck('name', 'slug')->all();
    }
}
