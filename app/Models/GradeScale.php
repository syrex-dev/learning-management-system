<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class GradeScale extends Model
{
    protected $fillable = ['letter', 'min_score', 'max_score', 'grade_point', 'predicate'];
}
