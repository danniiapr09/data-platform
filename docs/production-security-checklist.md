# Daftar Pengamanan Sebelum Data Asli Instansi Masuk

Checklist ini wajib diverifikasi bersama pemegang database dan administrator server sebelum data produksi instansi diunggah.

---

## 1. Keamanan Koneksi & Jaringan
- [ ] **HTTPS (TLS) aktif** di reverse proxy / load balancer di depan frontend & FastAPI.
- [ ] **SSL PostgreSQL aktif** jika database berada di mesin berbeda dari backend (`?sslmode=require` atau `sslmode=verify-full` pada `DATABASE_URL`).
- [ ] Port PostgreSQL (`5432`) **tidak diekspos ke internet publik** — hanya dapat diakses dari jaringan internal/VPC backend.
- [ ] `CORS_ORIGINS` hanya berisi domain frontend produksi (bukan `*` atau `localhost`).

## 2. Autentikasi, Sesi & Rahasia
- [ ] `REQUIRE_AUTH=true` aktif di environment backend produksi.
- [ ] `COOKIE_SECURE=true` aktif (cookie `access_token` hanya dikirim lewat HTTPS).
- [ ] `JWT_SECRET` diisi nilai acak minimal 32–64 byte yang unik untuk produksi (bukan nilai dev).
- [ ] `INTERNAL_API_KEY` diganti dari nilai development (atau dikosongkan jika tidak ada integrasi server-to-server).
- [ ] Seluruh password & kunci hanya disimpan di `.env` / secret manager server (tidak pernah lewat chat grup atau Git).
- [ ] Akun `admin` awal dibuat secara terkontrol; registrasi mandiri selalu ber-role `pegawai`.

## 3. Database & Penyimpanan
- [ ] Backend terhubung dengan user non-superuser (`app_user`) yang hanya punya akses ke `app_db` (`REVOKE CONNECT ... FROM PUBLIC`).
- [ ] Migrasi Alembic dijalankan dengan `alembic upgrade head` dan diverifikasi dengan `alembic check` sebelum backend menyala (tanpa `create_all`).
- [ ] **Disk / volume database terenkripsi** (*encryption at rest* pada OS/cloud volume tempat `pgdata` berada).
- [ ] **Backup otomatis `pg_dump` aktif** dan **sudah lolos uji restore** sesuai [database-backup-restore.md](database-backup-restore.md).
- [ ] File upload sementara tidak menyimpan salinan tidak terenkripsi di luar folder yang terkontrol.
- [ ] **Catatan `JSON` vs `JSONB` untuk `row_json`**: saat ini `raw_data.row_json` dan `clean_data.row_json` sengaja dipertahankan sebagai `JSON` karena PostgreSQL `JSONB` mengubah urutan key (diurutkan berdasarkan panjang lalu abjad), sehingga mengubah urutan kolom asli CSV/Excel pada ekspor CSV, profil kolom, dan grid `datareview`. Jika nanti ingin pindah ke `JSONB` untuk kebutuhan indexing isi JSON, simpan dulu urutan kolom asli secara eksplisit di `dataset_meta` (mis. `columns_order`).

## 4. Pemantauan & Audit
- [ ] Log akses & error backend tersimpan dengan rotasi log (tidak mencatat password atau token JWT).
- [ ] `audit_log` aktif mencatat login, upload, review, edit data, soft delete, dan restore beserta `user_id`.
