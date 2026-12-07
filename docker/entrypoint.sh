#!/usr/bin/env bash
set -euo pipefail

cd /var/www/html

if [ -d /opt/lms-public ]; then
    cp -rf /opt/lms-public/. /var/www/html/public/
fi

if [ "${DB_CONNECTION:-pgsql}" = "pgsql" ]; then
    echo "Menunggu PostgreSQL siap di ${DB_HOST:-postgres}:${DB_PORT:-5432}..."
    until php -r "try { new PDO('pgsql:host=' . getenv('DB_HOST') . ';port=' . (getenv('DB_PORT') ?: '5432') . ';dbname=' . getenv('DB_DATABASE'), getenv('DB_USERNAME'), getenv('DB_PASSWORD')); exit(0); } catch (Throwable \$e) { exit(1); }"; do
        sleep 2
    done
    echo "PostgreSQL siap."
fi

php artisan config:clear >/dev/null 2>&1 || true
php artisan storage:link >/dev/null 2>&1 || true
php artisan migrate --force

# Jalankan seeder otomatis sekali saja jika tabel users masih kosong
USER_COUNT=$(php -r "require 'vendor/autoload.php'; \$app = require 'bootstrap/app.php'; \$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap(); echo App\Models\User::query()->count();")
if [ "${USER_COUNT:-0}" = "0" ]; then
    echo "Basis data kosong — mengisi data awal Politeknik Mardira Indonesia..."
    php artisan db:seed --force
fi

exec "$@"
