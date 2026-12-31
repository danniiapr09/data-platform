# Platform Data & Forecasting — Frontend

![React](https://img.shields.io/badge/React-18.3-1D4ED8?style=flat-square&logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.6-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-5.4-646CFF?style=flat-square&logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3.4-0EA5E9?style=flat-square&logo=tailwindcss&logoColor=white)

Antarmuka web desktop (`1280×720` hingga `1920×1080`) untuk mengelola siklus data tabular secara menyeluruh: mulai dari unggah berkas CSV/Excel, pembersihan dan kurasi anomali dengan jejak audit, eksplorasi analitik interaktif dengan penyaring isi data, hingga peramalan deret waktu dan ekspor laporan resmi. Dibangun dengan navigasi hybrid serta dukungan penuh **Light Mode** dan **Dark Mode** (*Obsidian Data Mode*).

---

## Fitur Utama

- **Autentikasi Cookie JWT & Isolasi Akun**: Halaman Masuk (`/login`) dan Daftar Akun Baru (`/register`) menerima email standar (tanpa batasan domain tertentu). Setiap pemilik akun hanya melihat dan mengolah dataset miliknya sendiri (akses lintas akun ditolak `404`).
- **Beranda Ringkasan**: Kartu metrik global (total dataset, distribusi status, anomali pending, rata-rata kelengkapan data) dan daftar 5 dataset prioritas dengan anomali pending terbanyak yang terisolasi per akun.
- **Katalog Dataset**: Paginasi dan penyaringan server-side (`search` ter-debounce, `status`, `jenis`, `limit`, `offset`), edit metadata instansi & deskripsi, serta **Soft Delete & Pulihkan** dengan toggle *Sertakan dataset terhapus*.
- **Unggah CSV / Excel**: Drag-and-drop berkas `.csv`, `.xlsx`, atau `.xls` (maks. 10 MB) dengan validasi ukuran, profil tipe kolom awal, dan pratinjau 10 baris mentah pertama.
- **Workspace Dataset (4 Tab Layar Penuh)**:
  1. **Data & Struktur**: Ringkasan kualitas data, linimasa pemrosesan, tabel skema kolom + edit deskripsi kamus data, toggle pratinjau data mentah vs bersih, dan unduh CSV penuh (`raw.csv` & `clean.csv`).
  2. **Review Anomali & Editor**: Pembersihan otomatis (dengan dialog konflik 409 `?timpa=true`), grid data penuh dengan lencana kategori (`Format`, `Duplikat`, `Outlier`, `Kosong`), indikator anomali tingkat baris (`*`), aksi Terima/Tolak/Batalkan/Bulk Review, editor sel inline (wajib alasan ≥ 5 karakter, pintasan `Enter`/`Esc`), drawer Audit Log, dan modal konfirmasi dua langkah **Terapkan Hasil Review**.
  3. **Dashboard Analitik & Filter Isi Data**: Panel pemilih kolom reaktif, **Filter Isi Data (Data Slicer)** multi-kolom (checklist multi-select + pencarian + opsi nilai kosong, serta rentang numerik `Min–Maks` + banner jumlah baris tersaring), statistik 5 angka, matriks korelasi, histogram, komparasi periode A vs B, kalkulator rasio, galeri 8 jenis diagram (Bar, Donut, Line, Heatmap Matriks 2D, Time Series Heatmap, Bubble/Scatter, Circle Packing, Sunburst), mode layar penuh, serta ekspor PNG/SVG di sisi klien.
  4. **Peramalan & Ekspor**: Konfigurasi horizon 1–24 periode, grafik proyeksi dengan pita ketidakpastian 95%, papan peringkat 4 model baseline (*Naive, Moving Average, Drift, Linear Trend*), deteksi peramalan usang otomatis, serta unduh Excel multi-sheet (`.xlsx`) dan proyeksi CSV.
- **Tema Ganda**: Toggle **Light Mode** dan **Dark Mode** dengan tipografi `Plus Jakarta Sans` + `JetBrains Mono` (`tabular-nums`).

---

## Prasyarat & Cara Menjalankan Cepat (Quick Start)

### Prasyarat
- **Node.js** v18 atau lebih baru (disarankan v20 LTS) beserta `npm`.
- **Backend FastAPI + PostgreSQL** sudah berjalan di `http://localhost:8000` (skema database sudah dimigrasi via Alembic).

### Langkah Cepat
```powershell
# 1. Masuk ke direktori frontend
cd frontend

# 2. Pasang seluruh dependency
npm install

# 3. Salin konfigurasi lingkungan lokal (jangan pernah commit file .env)
Copy-Item .env.example .env

# 4. Jalankan server pengembangan
npm run dev
```

Isi `frontend/.env`:
```env
VITE_API_BASE_URL=http://localhost:8000
```

> **Penting:** Buka aplikasi di browser melalui **`http://localhost:5173`** (jangan memakai `http://127.0.0.1:5173`) agar selaras dengan daftar `CORS_ORIGINS` backend dan cookie sesi `HttpOnly` (`SameSite=Lax`) dapat dikirim serta diterima dengan benar.

---

## Perintah Penting (`npm scripts`)

Jalankan seluruh perintah dari dalam direktori `frontend/`:

| Perintah | Fungsi |
|---|---|
| `npm run dev` | Menjalankan server pengembangan Vite di `http://localhost:5173`. |
| `npm run lint` | Menjalankan pemeriksaan tipe TypeScript ketat (`tsc --noEmit`). |
| `npm run build` | Memeriksa tipe TypeScript dan membangun bundle produksi ke `frontend/dist/`. |
| `npm run preview` | Menjalankan pratinjau lokal terhadap hasil build produksi (`frontend/dist/`). |

---

## Tech Stack & Arsitektur Folder

| Lapisan | Teknologi |
|---|---|
| Inti UI & Build | React 18, TypeScript 5, Vite 5 |
| Styling & Ikon | Tailwind CSS 3, Lucide Icons, Font lokal (`@fontsource/plus-jakarta-sans`, `@fontsource/jetbrains-mono`) |
| Routing & State Server | React Router v6, TanStack Query v5, Axios (`withCredentials: true`) |
| Tabel & Visualisasi | TanStack Table v8, Recharts, `d3-hierarchy` |

```text
frontend/
├── docs/                  # Acuan produk (PRD.md) & token visual (design-system.md)
├── public/                # Aset statis (favicon)
├── src/
│   ├── components/        # Komponen modular: analytics/, common/, forecast/, navigation/, review/
│   ├── config/            # Saklar kemampuan backend (backendCapabilities.ts)
│   ├── context/           # AuthContext (sesi login) & WorkspaceTabStateContext (memori antar-tab)
│   ├── hooks/             # Custom hooks (useDocumentTitle)
│   ├── layouts/           # MainLayout (sidebar global) & WorkspaceLayout (layar penuh 4 tab)
│   ├── pages/             # Halaman global (Login, Beranda, Katalog, Unggah) & workspace/* (Tab 1–4)
│   ├── services/          # Klien HTTP & layanan API (apiClient, auth, dataset, analytics, forecast, health)
│   ├── types/             # Definisi tipe TypeScript (api, auth, dataset, analytics, forecast)
│   └── utils/             # Format angka/tanggal Indonesia, ekspor PNG/SVG klien, pemetaan baris
├── .env.example           # Contoh variabel lingkungan frontend
├── package.json
└── vite.config.ts
```

---

## Ringkasan Integrasi API & Autentikasi

### Mekanisme Autentikasi
- Seluruh permintaan ke FastAPI melalui `src/services/apiClient.ts` menyertakan `withCredentials: true` agar cookie `HttpOnly` (`access_token`) terkirim otomatis.
- Browser **tidak** mengirim header `X-API-Key`, `X-User`, atau `X-Role`; identitas pengguna dibaca langsung dari token JWT di server.
- Respons `401` (`NOT_LOGGED_IN`, `SESSION_EXPIRED`, `INVALID_TOKEN`) otomatis membersihkan cache sesi dan mengarahkan pengguna kembali ke `/login`.
- Seluruh data filter dan state antar-tab disimpan murni di memori React (`WorkspaceTabStateContext`), tidak pernah ke `localStorage`/`sessionStorage` (hanya preferensi tema yang disimpan di `localStorage`).

### Status Saklar Kemampuan Backend (`src/config/backendCapabilities.ts`)

| Kode | Saklar | Status | Cakupan Endpoint |
|---|---|---|---|
| **B-01 / B-09** | `B01_RINGKASAN_ENDPOINT`, `B09_GLOBAL_COMPLETENESS_METRIC` | Aktif (`true`) | `GET /ringkasan` (terisolasi per akun & `deleted_at IS NULL`) |
| **B-02** | `B02_LIVE_SYNC_CHANNEL` | Opsional (`false`) | WebSocket / SSE real-time (belum aktif di backend; memakai reactive auto-refetching) |
| **B-03** | `B03_COLUMN_DICTIONARY_ENDPOINT` | Aktif (`true`) | `GET` & `PATCH /datasets/{id}/columns` |
| **B-04 / B-05** | `B04_CLEAN_PREVIEW_ROW_INDEX`, `B05_UNIFIED_DATA_REVIEW_ENDPOINT` | Aktif (`true`) | `GET /datasets/{id}/clean-preview` & `/datareview` (`anomaly.jenis`, `row_anomaly`) |
| **B-06** | `B06_APPLY_REVIEW_DIFF_ROWS` | Aktif (`true`) | `POST /datasets/{id}/apply-review?preview=true` (`rejected_rows_sample`) |
| **B-07** | `B07_HIERARCHY_MATRIX_ANALYSIS_ENDPOINT` | Aktif (`true`) | `GET /datasets/{id}/analysis/matrix` & `/analysis/hierarchy` |
| **B-08** | `B08_CATALOG_EXTENDED_METADATA` | Aktif (`true`) | Katalog terpaginasi `GET /datasets`, `PATCH /meta`, Soft Delete & Restore |
| **B-10** | `B10_FULL_CSV_EXPORT_ENDPOINT` | Aktif (`true`) | `GET /datasets/{id}/export/raw.csv` & `/clean.csv` |
| **B-11 / B-12** | `B11_AUTH_ENDPOINTS`, `B12_STANDARD_ERROR_FORMAT` | Aktif (`true`) | `/auth/*` (cookie JWT) & struktur error JSON seragam |
| **B-13** | `B13_FORECAST_DATA_VERSION` | Aktif (`true`) | Penanda `versi_bersih`, `versi_aktif`, dan `usang` pada laporan forecast |
| **B-15** | `B15_ANALYTICS_DATA_SLICER` | Aktif (`true`) | `GET /datasets/{id}/columns/{kolom}/values` & `?filters=...` pada 8 endpoint Tab 3 |

### Catatan Keamanan Dependency (`npm audit`)
- Kerentanan non-breaking pada `axios` telah ditambal melalui `npm audit fix`.
- Sisa temuan pada `react-router-dom` (butuh upgrade mayor ke v7) dan `esbuild`/`vite` (butuh upgrade mayor ke Vite v8) sengaja **tidak** di-upgrade paksa (`--force`) demi stabilitas produksi:
  - Aplikasi berjalan sebagai **SPA murni sisi klien** (tanpa SSR hydration maupun loader `redirect()`), dan `LoginPage.tsx` memvalidasi path redirect lokal secara ketat.
  - Temuan `esbuild`/`vite` hanya berdampak pada dev server lokal (`devDependencies`) dan tidak masuk ke bundle produksi (`dist/`).
  - Upgrade mayor ke `react-router-dom` v7 dan `vite` v8 dicatat sebagai *backlog* pemeliharaan terpisah.

---

## Troubleshooting Singkat

| Gejala | Penyebab Umum | Solusi Cepat |
|---|---|---|
| **Error CORS / gagal login terus-menerus** | Aplikasi dibuka melalui `http://127.0.0.1:5173`, berbeda origin dari `localhost`. | Akses aplikasi melalui `http://localhost:5173` dan pastikan `VITE_API_BASE_URL=http://localhost:8000`. |
| **Backend error 500 saat buka Katalog / Login** | Tabel PostgreSQL belum dimigrasi setelah pull branch backend baru. | Jalankan migrasi Alembic di sisi backend (`alembic upgrade head`), lalu muat ulang halaman. |
| **Otomatis kembali ke `/login` (HTTP 401)** | Cookie sesi `access_token` kedaluwarsa, dihapus, atau `JWT_SECRET` backend berubah saat restart. | Masuk kembali di `/login`; untuk pengembangan stabil, pastikan `JWT_SECRET` tetap terisi di `.env` backend. |
| **Halaman Workspace menampilkan 404** | Dataset tidak ditemukan, sudah dihapus sementara, atau milik akun lain. | Kembali ke `/katalog`; jika dataset sempat dihapus sementara, centang *Sertakan dataset terhapus* lalu klik **Pulihkan**. |
