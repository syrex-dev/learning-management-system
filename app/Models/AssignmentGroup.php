<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

class AssignmentGroup extends Model
{
    protected $fillable = [
        'class_id',
        'assignment_id',
        'name',
    ];

    public function courseClass(): BelongsTo
    {
        return $this->belongsTo(CourseClass::class, 'class_id');
    }

    public function assignment(): BelongsTo
    {
        return $this->belongsTo(Assignment::class);
    }

    public function members(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'assignment_group_members', 'assignment_group_id', 'student_id')
            ->withTimestamps();
    }
}
