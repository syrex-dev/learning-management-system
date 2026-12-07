<?php

namespace App\Services;

class CsvExportHelper
{
    /**
     * Neutralize spreadsheet formula triggers (=, +, -, @, tab, CR) on string cells.
     */
    public static function sanitizeCell(mixed $value): string|int|float
    {
        if (is_int($value) || is_float($value)) {
            return $value;
        }

        $str = (string) ($value ?? '');
        if ($str === '') {
            return '';
        }

        $first = $str[0];
        if (in_array($first, ['=', '+', '-', '@', "\t", "\r"], true)) {
            if (($first === '-' || $first === '+') && is_numeric($str)) {
                return $str;
            }

            return "'".$str;
        }

        return $str;
    }

    /**
     * Build a UTF-8 BOM CSV string with formula-safe cells.
     *
     * @param  array<int, string|int|float|null>  $headers
     * @param  array<int, array<int, string|int|float|null>>  $rows
     */
    public static function build(array $headers, array $rows): string
    {
        $handle = fopen('php://temp', 'r+');
        if ($handle === false) {
            return '';
        }

        fputcsv($handle, array_map([self::class, 'sanitizeCell'], $headers));
        foreach ($rows as $row) {
            fputcsv($handle, array_map([self::class, 'sanitizeCell'], $row));
        }

        rewind($handle);
        $csv = stream_get_contents($handle) ?: '';
        fclose($handle);

        return "\xEF\xBB\xBF".$csv;
    }
}
