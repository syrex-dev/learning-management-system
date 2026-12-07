<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class AcademicPeriod extends Model
{
    protected $fillable = ['code', 'name', 'start_date', 'end_date', 'is_active', 'min_attendance_percent'];

    protected function casts(): array
    {
        return [
            'start_date' => 'date',
            'end_date' => 'date',
            'is_active' => 'boolean',
            'min_attendance_percent' => 'integer',
        ];
    }

    public function classes(): HasMany
    {
        return $this->hasMany(CourseClass::class, 'academic_period_id');
    }

    public function events(): HasMany
    {
        return $this->hasMany(AcademicEvent::class, 'academic_period_id');
    }
}
