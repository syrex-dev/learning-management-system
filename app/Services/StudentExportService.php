<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Database\Eloquent\Builder;

class StudentExportService
{
    /**
     * Ordered catalog of exportable student columns.
     *
     * @return array<string, string>
     */
    public static function availableColumns(): array
    {
        return [
            'nim' => 'NIM',
            'name' => 'Nama Lengkap',
            'gender' => 'Jenis Kelamin',
            'prodi' => 'Program Studi',
            'cohort_year' => 'Angkatan',
            'semester' => 'Semester',
            'advisor' => 'Dosen PA',
            'city' => 'Kota / Kabupaten',
            'district' => 'Kecamatan',
            'village' => 'Desa / Kelurahan',
            'address' => 'Alamat Lengkap',
            'phone' => 'No. HP / Telepon',
            'email' => 'Email Kampus',
            'classes' => 'Kelas Diikuti',
            'status' => 'Status Akun',
        ];
    }

    /**
     * Build a shared query for both on-screen preview and file export.
     *
     * @param  array<string, mixed>  $filters
     */
    public static function filteredQuery(array $filters): Builder
    {
        $scope = (string) ($filters['scope'] ?? 'all');
        $prodi = trim((string) ($filters['prodi'] ?? ''));
        $classId = isset($filters['class_id']) && is_numeric($filters['class_id']) ? (int) $filters['class_id'] : null;
        $gender = strtoupper(trim((string) ($filters['gender'] ?? 'all')));
        $city = trim((string) ($filters['city'] ?? 'all'));
        $district = trim((string) ($filters['district'] ?? 'all'));
        $village = trim((string) ($filters['village'] ?? 'all'));
        $address = trim((string) ($filters['address'] ?? ''));
        $cohortYear = isset($filters['cohort_year']) && is_numeric($filters['cohort_year']) ? (int) $filters['cohort_year'] : null;
        $semester = isset($filters['semester']) && is_numeric($filters['semester']) ? (int) $filters['semester'] : null;
        $status = trim((string) ($filters['status'] ?? 'all'));
        $search = trim((string) ($filters['search'] ?? ''));

        $query = User::query()
            ->where('role', 'mahasiswa')
            ->with([
                'advisor:id,name,identifier',
                'enrollments' => fn ($q) => $q->where('status', 'aktif')->with('courseClass:id,code,section_name,course_id', 'courseClass.course:id,code,name'),
            ]);

        if ($scope === 'prodi' && $prodi !== '' && $prodi !== 'all') {
            $query->where('prodi', $prodi);
        } elseif ($scope !== 'prodi' && $prodi !== '' && $prodi !== 'all') {
            $query->where('prodi', $prodi);
        }

        if (($scope === 'class' || $classId !== null) && $classId !== null && $classId > 0) {
            $query->whereHas('enrollments', function (Builder $eq) use ($classId) {
                $eq->where('class_id', $classId)->where('status', 'aktif');
            });
        }

        if (in_array($gender, ['L', 'P'], true)) {
            $query->where('gender', $gender);
        }

        if ($city !== '' && strtolower($city) !== 'all') {
            $query->where('city', $city);
        }

        if ($district !== '' && strtolower($district) !== 'all') {
            $query->where('district', $district);
        }

        if ($village !== '' && strtolower($village) !== 'all') {
            $query->where('village', $village);
        }

        if ($address !== '') {
            $like = '%'.strtolower($address).'%';
            $query->where(function (Builder $q) use ($like) {
                $q->whereRaw("LOWER(COALESCE(address, '')) LIKE ?", [$like])
                    ->orWhereRaw("LOWER(COALESCE(city, '')) LIKE ?", [$like])
                    ->orWhereRaw("LOWER(COALESCE(district, '')) LIKE ?", [$like])
                    ->orWhereRaw("LOWER(COALESCE(village, '')) LIKE ?", [$like]);
            });
        }

        if ($cohortYear !== null && $cohortYear > 1900) {
            $query->where('cohort_year', $cohortYear);
        }

        if ($semester !== null && $semester >= 1 && $semester <= 8) {
            $query->where('semester', $semester);
        }

        if ($status === 'active') {
            $query->where('is_active', true);
        } elseif ($status === 'inactive') {
            $query->where('is_active', false);
        }

        if ($search !== '') {
            $like = '%'.strtolower($search).'%';
            $query->where(function (Builder $q) use ($like) {
                $q->whereRaw('LOWER(identifier) LIKE ?', [$like])
                    ->orWhereRaw('LOWER(name) LIKE ?', [$like])
                    ->orWhereRaw('LOWER(email) LIKE ?', [$like])
                    ->orWhereRaw("LOWER(COALESCE(phone, '')) LIKE ?", [$like])
                    ->orWhereRaw("LOWER(COALESCE(city, '')) LIKE ?", [$like])
                    ->orWhereRaw("LOWER(COALESCE(district, '')) LIKE ?", [$like])
                    ->orWhereRaw("LOWER(COALESCE(village, '')) LIKE ?", [$like])
                    ->orWhereRaw("LOWER(COALESCE(address, '')) LIKE ?", [$like]);
            });
        }

        return $query->orderBy('prodi')->orderBy('cohort_year')->orderBy('identifier');
    }

    /**
     * Format rows for XLSX/CSV export.
     *
     * @param  array<string, mixed>  $filters
     * @param  array<int, string>|null  $requestedColumns
     * @return array{columns: array<int, string>, headers: array<int, string>, rows: array<int, array<int, string|int|null>>, count: int}
     */
    public static function buildDataset(array $filters, ?array $requestedColumns = null): array
    {
        $catalog = self::availableColumns();
        $selectedKeys = collect($requestedColumns ?? array_keys($catalog))
            ->filter(fn ($key) => is_string($key) && isset($catalog[$key]))
            ->values()
            ->all();

        if (empty($selectedKeys)) {
            $selectedKeys = array_keys($catalog);
        }

        $headers = array_map(fn (string $key) => $catalog[$key], $selectedKeys);
        $students = self::filteredQuery($filters)->get();

        $rows = [];
        foreach ($students as $student) {
            $activeClassCodes = $student->enrollments
                ->map(fn ($e) => $e->courseClass?->code)
                ->filter()
                ->unique()
                ->values()
                ->implode(', ');

            $genderLabel = match ($student->gender) {
                'L' => 'Laki-laki',
                'P' => 'Perempuan',
                default => '-',
            };

            $map = [
                'nim' => $student->identifier,
                'name' => $student->name,
                'gender' => $genderLabel,
                'prodi' => $student->prodi ?? '-',
                'cohort_year' => $student->cohort_year ?: '-',
                'semester' => $student->semester ?: '-',
                'advisor' => $student->advisor?->name ?? '-',
                'city' => $student->city ?? '-',
                'district' => $student->district ?? '-',
                'village' => $student->village ?? '-',
                'address' => $student->address ?? '-',
                'phone' => $student->phone ?? '-',
                'email' => $student->email,
                'classes' => $activeClassCodes !== '' ? $activeClassCodes : '-',
                'status' => $student->is_active ? 'Aktif' : 'Nonaktif',
            ];

            $rows[] = array_map(fn (string $key) => $map[$key], $selectedKeys);
        }

        return [
            'columns' => $selectedKeys,
            'headers' => $headers,
            'rows' => $rows,
            'count' => count($rows),
        ];
    }

    public static function toCsv(array $headers, array $rows): string
    {
        return CsvExportHelper::build($headers, $rows);
    }
}
