# Panduan API Backend untuk Frontend

Dokumen ini menjadi acuan integrasi frontend langsung ke FastAPI (`http://localhost:8000`, dokumentasi interaktif di `/docs`).

---

## 1. Autentikasi dan Sesi (Browser -> FastAPI)

Frontend berkomunikasi **langsung ke FastAPI menggunakan sesi JWT di cookie `HttpOnly`** (tidak lagi melalui proxy Laravel dan **tidak** mengirim `X-API-Key` atau `X-User` dari browser).

- Saat login (`POST /auth/login`), backend menyetel cookie `access_token` (`HttpOnly`, `SameSite=Lax`).
- Frontend **wajib** mengirim cookie di setiap request:
  - `fetch(url, { credentials: "include" })`
  - Axios: `withCredentials: true`
- Untuk alat uji / script non-browser, token juga bisa dikirim lewat header `Authorization: Bearer <token>`.
- Identitas pengguna (`user_id`, `email`, `role`) selalu diambil dari token JWT; header `X-User` / `X-Role` dari browser diabaikan.

### Role dan Hak Akses

| Role | Hak Akses |
|---|---|
| `pegawai` *(default registrasi)* | Seluruh alur kerja data: upload, katalog, cleaning, review anomali, edit data, analisis, perbandingan, forecast, laporan, dan ekspor |
| `admin` | Seluruh hak `pegawai` + aksi administratif khusus (`DELETE /datasets/{id}`, `POST /datasets/{id}/restore`) |

---

## 2. Daftar Endpoint Utama

### Kesehatan & Autentikasi (Terbuka)

| Method | Endpoint | Keterangan |
|---|---|---|
| `GET` | `/health` | Cek status API & koneksi PostgreSQL (`{"status": "ok"}`) |
| `POST` | `/auth/register` | Daftar akun baru (`nama`, `email` standar, `password` min 8 karakter, `instansi` opsional; pembatasan domain opsional lewat env `ALLOWED_EMAIL_DOMAIN`). Role default: `pegawai` |
| `POST` | `/auth/login` | Login & set cookie `access_token` (`HttpOnly`). Dibatasi 5 kali gagal / 15 menit (`429`) |
| `GET` | `/auth/me` | Ambil profil user yang sedang login (butuh sesi valid) |
| `POST` | `/auth/logout` | Hapus cookie sesi |

### Katalog & Dataset

| Method | Endpoint | Keterangan |
|---|---|---|
| `POST` | `/datasets/upload` | Upload CSV/Excel (`multipart/form-data`: `file`, `nama`, `jenis`, `instansi_pengelola`, `deskripsi`) |
| `GET` | `/datasets` | Daftar dataset terpaginasi. Query: `limit` (default 20, maks 200), `offset` (default 0), `search`, `status`, `jenis`, `include_deleted` (`false`). Respons: `{"total", "limit", "offset", "data": [...]}` |
| `PATCH` | `/datasets/{id}/meta` | Ubah `instansi_pengelola` / `deskripsi` |
| `GET` | `/datasets/{id}/preview` | Preview data mentah (`?limit=20`) |
| `DELETE` | `/datasets/{id}` | Soft delete dataset milik akun yang sedang login |
| `POST` | `/datasets/{id}/restore` | Pulihkan dataset terhapus milik akun yang sedang login |

### Cleaning, Anomali & Data Review

| Method | Endpoint | Keterangan |
|---|---|---|
| `POST` | `/datasets/{id}/clean` | Jalankan cleaning (`?timpa=true` jika sudah ada edit/review) |
| `GET` | `/datasets/{id}/clean-preview` | Preview data bersih versi terbaru (`version`, `total_rows`, `rows`) |
| `GET` | `/datasets/{id}/datareview` | Grid review terpadu. Query: `page`, `limit`, `status_anomali` (`all\|any\|pending\|diterima\|ditolak\|diperbaiki`), `sort_by`, `order` (`asc\|desc`). Setiap sel beranomali memiliki `{"id", "jenis", "status", "pesan"}` |
| `GET` | `/datasets/{id}/anomalies/summary` | Ringkasan anomali (`group_by=jenis\|kolom\|status\|data`) |
| `GET` | `/datasets/{id}/anomalies/items` | Daftar anomali terfilter & terpaginasi (`jenis`, `kolom`, `status`, `limit`, `offset`) |
| `POST` | `/datasets/{id}/anomalies/review` | Review massal (`status`, `jenis`/`kolom`/`ids`/`semua`, `dari_status`) |
| `PATCH` | `/anomalies/{anomaly_id}` | Ubah status satu anomali (`diterima\|ditolak\|pending`) |
| `POST` | `/datasets/{id}/apply-review` | Terapkan review (`?preview=true` untuk simulasi tanpa menyimpan versi baru) |
| `PATCH` | `/datasets/{id}/data` | Edit manual sel data bersih (`alasan` min 5 karakter, `perubahan`) |
| `GET` | `/datasets/{id}/edits` | Riwayat edit manual |

### Profil Kolom, Analisis & Forecasting

| Method | Endpoint | Keterangan |
|---|---|---|
| `GET` / `PATCH` | `/datasets/{id}/columns` | Profil kolom & simpan deskripsi kolom |
| `GET` | `/datasets/{id}/columns/{kolom}/values` | Daftar nilai unik + frekuensi (`search`, `limit` default 100 maks 500) atau `min`/`max` untuk kolom numerik (Data Slicer B-15A) |
| `GET` | `/datasets/{id}/ringkasan` | Ringkasan eksekutif dataset |
| `GET` | `/datasets/{id}/eda`, `/eda/distribution`, `/eda/trend`, `/compare`, `/compare/periode`, `/ratio`, `/analysis/hierarchy`, `/analysis/matrix` | Endpoint analitik Tab 3; semua mendukung query opsional `filters` (JSON ter-encode, mis. `{"wilayah":{"in":["Kota Bandung"],"include_null":false},"tahun":{"min":2023,"max":2024}}`) dan mengembalikan `total_rows` + `filtered_rows` (HTTP 200 dengan data kosong jika 0 baris cocok; `422 INVALID_FILTER`/`COLUMN_NOT_FOUND` jika filter tidak valid) |
| `POST` | `/datasets/{id}/forecast` | Jalankan forecasting (`nilai`, `waktu`, `agg`, `horizon`) |
| `GET` | `/datasets/{id}/forecast` | Hasil prediksi tersimpan |
| `GET` | `/datasets/{id}/forecast/laporan` | Laporan lengkap forecast (termasuk versi data bersih & penanda usang) |

### Ekspor

| Method | Endpoint | Keterangan |
|---|---|---|
| `GET` | `/datasets/{id}/export/xlsx` | Laporan Excel lengkap (data bersih, riwayat edit, forecast) |
| `GET` | `/datasets/{id}/export/raw.csv` | Ekspor CSV data mentah (streaming) |
| `GET` | `/datasets/{id}/export/clean.csv` | Ekspor CSV data bersih versi terbaru (streaming) |
| `GET` | `/datasets/{id}/export/forecast.csv` | Ekspor CSV hasil forecast |

Header `Content-Disposition` sudah diekspos di CORS (`expose_headers=["Content-Disposition"]`) sehingga frontend dapat membaca nama file unduhan.

---

## 3. Format Error Seragam

Semua error API mengembalikan struktur JSON yang konsisten:

```json
{
  "error_code": "NOT_LOGGED_IN",
  "message": "Anda belum login.",
  "detail": "Silakan login terlebih dahulu.",
  "field": null,
  "timestamp": "2026-12-16T03:00:00Z"
}
```
