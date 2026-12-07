<?php

use App\Models\User;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->string('district', 100)->nullable()->after('city')->index();
            $table->string('village', 100)->nullable()->after('district')->index();
        });

        $regions = [
            '2301010011' => ['Bandung', 'Sukasari', 'Sukarasa'],
            '2301010012' => ['Cimahi', 'Cimahi Tengah', 'Karangmekar'],
            '2301010013' => ['Bekasi', 'Bekasi Selatan', 'Kayuringin Jaya'],
            '2401010099' => ['Bandung', 'Coblong', 'Cipaganti'],
            '2401010014' => ['Jakarta Selatan', 'Mampang Prapatan', 'Bangka'],
            '2401010015' => ['Sleman', 'Depok', 'Caturtunggal'],
            '2501010016' => ['Bandung', 'Lengkong', 'Turangga'],
            '2501010017' => ['Bogor', 'Bogor Tengah', 'Babakan'],
            '2601010018' => ['Depok', 'Beji', 'Pondok Cina'],
            '2601010019' => ['Tangerang', 'Tangerang', 'Sukarasa'],
            '2302010001' => ['Surabaya', 'Dukuh Pakis', 'Dukuh Kupang'],
            '2302010002' => ['Bandung', 'Cimenyan', 'Ciburial'],
            '2402010003' => ['Semarang', 'Semarang Tengah', 'Pandansari'],
            '2402010004' => ['Cimahi', 'Cimahi Utara', 'Cibabat'],
            '2502010005' => ['Malang', 'Lowokwaru', 'Mojolangu'],
            '2502010006' => ['Bandung', 'Cidadap', 'Hegarmanah'],
            '2602010007' => ['Bekasi', 'Bekasi Barat', 'Kranji'],
            '2602010008' => ['Jakarta Selatan', 'Kebayoran Baru', 'Kramat Pela'],
            '2303010001' => ['Bandung', 'Antapani', 'Antapani Tengah'],
            '2303010002' => ['Surabaya', 'Gubeng', 'Airlangga'],
            '2403010003' => ['Sleman', 'Depok', 'Condongcatur'],
            '2403010004' => ['Bogor', 'Bogor Timur', 'Baranangsiang'],
            '2503010005' => ['Bandung', 'Cicendo', 'Pasir Kaliki'],
            '2503010006' => ['Semarang', 'Semarang Tengah', 'Sekayu'],
            '2603010007' => ['Depok', 'Pancoran Mas', 'Depok Jaya'],
            '2603010008' => ['Bandung', 'Lengkong', 'Turangga'],
        ];

        foreach ($regions as $nim => [$city, $district, $village]) {
            User::query()->where('identifier', $nim)->update([
                'city' => $city,
                'district' => $district,
                'village' => $village,
            ]);
        }
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn(['district', 'village']);
        });
    }
};
