# LMS Politeknik Mardira Indonesia (LMS + SSO OIDC)

Implementasi web **Learning Management System (LMS)** berbasis **Laravel 13 + React 19 (Inertia) + Tailwind CSS v4** dengan autentikasi **SSO OIDC PKCE** dan kepatuhan **UU No. 27 Tahun 2022 (UU PDP)** tanpa modul SIAKAD.

## 1. Menjalankan dengan Laravel Herd (Windows Lokal)

Proyek ini sudah ditautkan ke **Laravel Herd** (`lms-poltekmi`):

- URL Aplikasi: `http://lms-poltekmi.test`
- Konfigurasi aktif di `.env` memakai SQLite (`database/database.sqlite`).
- Jika ingin mereset data demo kapan saja:

```powershell
php artisan migrate:fresh --seed
```

## 2. Menjalankan dengan Docker Compose + PostgreSQL 16 (WSL / Docker)

Konfigurasi Docker siap pakai tersedia pada `Dockerfile`, `compose.yaml`, `docker/nginx/default.conf`, `docker/php/local.ini`, dan `docker/entrypoint.sh`:

- **App Container (`app`)**: Multi-stage build (Node 22 Vite build + Composer 2 + PHP 8.5 FPM Alpine dengan ekstensi `pdo_pgsql`, `zip`, `intl`, dan OPcache inti PHP 8.5).
- **Web Server (`nginx`)**: Nginx 1.27 Alpine pada port `8080`.
- **Database (`postgres`)**: PostgreSQL 16 Alpine (`lms_poltekmi` / `lms_user` / `lms_secret_password`) pada port `5432`, otomatis menjalankan migrasi dan seeder saat startup pertama.

```bash
docker compose up -d --build
```

Setelah container berjalan, buka:

- URL Aplikasi Docker: `http://localhost:8080`
- Koneksi PostgreSQL (opsional dari host): `127.0.0.1:5432`

## 3. Akun Simulasi 6 Peran RBAC

Semua akun menggunakan kata sandi default `poltekmi2026` atau dapat langsung diklik melalui panel **Akses Cepat 6 Peran RBAC** di `/sso/authorize`:

| Peran | Identifier | Nama |
| :--- | :--- | :--- |
| Mahasiswa | `2301010011` | Dede Kurniawan |
| Mahasiswa (Uji UU PDP Login Pertama) | `2401010099` | Nadia Putri |
| Dosen Pengampu | `0415088501` | Budi Santoso, M.Kom. |
| Ketua Program Studi | `0402037902` | Dr. Hendra Wijaya, M.T. |
| Dosen Pembimbing Akademik | `0411098203` | Siti Rahmawati, M.T. |
| Admin Akademik | `ADM-AKD-01` | Rina Kusuma, S.Kom. |
| Admin Sistem | `ADM-SYS-01` | Andi Pratama, S.T. |
