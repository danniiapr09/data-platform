# Prosedur Backup dan Uji Restore PostgreSQL

Dokumen satu halaman untuk backup rutin (`pg_dump`) dan verifikasi restore (`pg_restore`) database `app_db`.

---

## 1. Membuat Backup (`pg_dump`)

Gunakan format *custom* (`-Fc`) karena sudah terkompresi dan mendukung restore selektif/paralel.

### Via Docker Compose
```powershell
$ts = Get-Date -Format "yyyyMMdd_HHmmss"
New-Item -ItemType Directory -Force -Path backups | Out-Null
docker compose exec -T db pg_dump -U app_user -d app_db -Fc > "backups/app_db_$ts.dump"
```

### Langsung ke Server PostgreSQL (Linux/Produksi)
```bash
TS=$(date +%Y%m%d_%H%M%S)
mkdir -p /var/backups/platform-data
pg_dump -h "$DB_HOST" -p 5432 -U app_user -d app_db -Fc -f "/var/backups/platform-data/app_db_${TS}.dump"
```

> **Catatan keamanan:** File `.dump` berisi data asli instansi. Simpan di media/bucket terenkripsi dengan izin file `600`, jangan pernah di-commit ke Git.

---

## 2. Uji Restore ke Database Sementara (Wajib Berkala)

Backup dianggap **belum valid** sebelum pernah berhasil di-restore ke database uji terpisah.

```powershell
# 1. Buat database uji kosong
docker compose exec db psql -U platform -d platform_data -c "DROP DATABASE IF EXISTS app_restore_test;"
docker compose exec db psql -U platform -d platform_data -c "CREATE DATABASE app_restore_test OWNER app_user;"

# 2. Restore file backup terbaru ke database uji
Get-Content -Encoding Byte -Raw "backups/app_db_YYYYMMDD_HHMMSS.dump" | `
  docker compose exec -T db pg_restore -U app_user -d app_restore_test --no-owner --clean --if-exists

# 3. Verifikasi tabel, versi Alembic, dan jumlah baris utama
docker compose exec db psql -U app_user -d app_restore_test -c "\dt"
docker compose exec db psql -U app_user -d app_restore_test -c "SELECT version_num FROM alembic_version;"
docker compose exec db psql -U app_user -d app_restore_test -c "SELECT count(*) AS datasets FROM datasets; SELECT count(*) AS raw_rows FROM raw_data;"

# 4. Bersihkan database uji setelah verifikasi lulus
docker compose exec db psql -U platform -d platform_data -c "DROP DATABASE app_restore_test;"
```

---

## 3. Jadwal dan Retensi yang Disarankan

- **Backup harian otomatis** (cron / Task Scheduler) sebelum jam kerja.
- **Retensi**: simpan 7 backup harian terakhir + 4 backup mingguan.
- **Uji restore**: lakukan minimal **1 kali per bulan** (dan 1 kali sebelum *go-live* data asli) lalu catat tanggal & hasilnya.
