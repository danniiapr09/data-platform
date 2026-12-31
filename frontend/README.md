# Frontend — Platform Data & Forecasting

Antarmuka web desktop (1280×720 hingga 1920×1080) untuk pengelolaan, pembersihan, review anomali, analisis eksploratif dengan Data Slicer, dan peramalan data tabular.

## Stack Teknologi
- **React 18** + **TypeScript** + **Vite 5**
- **Tailwind CSS 3** (Light Mode & Dark Mode *Obsidian Data Mode*, token di `docs/design-system.md`)
- **React Router v6**, **TanStack Query v5**, **TanStack Table v8**, **Axios** (`withCredentials: true`)
- **Recharts**, **d3-hierarchy** (Circle Packing), & **Lucide Icons**
- **Font lokal**: `@fontsource/plus-jakarta-sans` & `@fontsource/jetbrains-mono` (dengan `tabular-nums`)

> **Catatan Ekspor Grafik PNG/SVG (`src/utils/chartExporter.ts`):** Ekspor berjalan 100% di sisi klien tanpa permintaan jaringan. Berkas SVG/PNG memakai tumpukan font cadangan sistem (`Plus Jakarta Sans` / `Segoe UI` dan `JetBrains Mono` / `Consolas`) dengan `font-variant-numeric: tabular-nums` agar ukuran berkas ringan, stabil lintas browser, dan bebas risiko *canvas tainting*.

---

## Cara Menjalankan (Pengembangan & Build)

Jalankan perintah dari direktori `frontend/`:

```powershell
cd frontend
npm install
npm run dev      # Server pengembangan di http://localhost:5173
```

Pemeriksaan tipe dan build produksi:

```powershell
cd frontend
npm run lint     # Pemeriksaan TypeScript (tsc --noEmit)
npm run build    # Build produksi ke frontend/dist/
```

---

## Autentikasi & Variabel Lingkungan (`frontend/.env`)

Frontend berkomunikasi langsung ke FastAPI menggunakan **sesi cookie JWT `HttpOnly`** (`withCredentials: true` di `apiClient.ts`) tanpa mengirim header `X-API-Key`, `X-User`, atau `X-Role` dari browser. Pendaftaran akun menerima email standar (tanpa pembatasan domain `.go.id`) dengan isolasi penuh data per pemilik akun (akses ke ID dataset akun lain ditolak `404`).

Buat berkas `frontend/.env` secara lokal dari `frontend/.env.example` (jangan pernah di-commit ke Git):

| Nama Variabel | Wajib? | Keterangan |
|---|---|---|
| `VITE_API_BASE_URL` | Opsional | Alamat dasar API backend FastAPI (default: `http://localhost:8000`). |

---

## Tabel Saklar Kemampuan Backend (`src/config/backendCapabilities.ts`)

| Kode | Nama Saklar | Status | Endpoint / Kontrak Backend |
|---|---|---|---|
| **B-01** | `B01_RINGKASAN_ENDPOINT` | Aktif (`true`) | `GET /ringkasan` (terisolasi per akun & mengecualikan dataset terhapus) |
| **B-02** | `B02_LIVE_SYNC_CHANNEL` | Opsional (`false`) | `WS /ws/datasets/{id}` atau SSE `/events` (belum aktif di backend; memakai reactive auto-refetching React Query) |
| **B-03** | `B03_COLUMN_DICTIONARY_ENDPOINT` | Aktif (`true`) | `GET` & `PATCH /datasets/{id}/columns` (kamus data & deskripsi kolom maks. 1.000 karakter) |
| **B-04** | `B04_CLEAN_PREVIEW_ROW_INDEX` | Aktif (`true`) | `row_index` eksplisit di `GET /datasets/{id}/clean-preview` |
| **B-05** | `B05_UNIFIED_DATA_REVIEW_ENDPOINT` | Aktif (`true`) | `GET /datasets/{id}/datareview` (termasuk `cell.anomaly.jenis` dan `row_anomaly` / `cells['*']`) |
| **B-06** | `B06_APPLY_REVIEW_DIFF_ROWS` | Aktif (`true`) | `POST /datasets/{id}/apply-review?preview=true` (`detail_baris_dibuang` & `rejected_rows_sample`) |
| **B-07** | `B07_HIERARCHY_MATRIX_ANALYSIS_ENDPOINT` | Aktif (`true`) | `GET /datasets/{id}/analysis/matrix` & `/analysis/hierarchy` |
| **B-08** | `B08_CATALOG_EXTENDED_METADATA` | Aktif (`true`) | Metadata katalog terpaginasi `GET /datasets` (`limit`, `offset`, `search`, `status`, `jenis`, `include_deleted`), `PATCH /datasets/{id}/meta`, `DELETE /datasets/{id}`, & `POST /datasets/{id}/restore` |
| **B-09** | `B09_GLOBAL_COMPLETENESS_METRIC` | Aktif (`true`) | `rata_rata_kelengkapan_persen` & `last_sync_timestamp` pada `GET /ringkasan` |
| **B-10** | `B10_FULL_CSV_EXPORT_ENDPOINT` | Aktif (`true`) | `GET /datasets/{id}/export/raw.csv` & `/export/clean.csv` |
| **B-11** | `B11_AUTH_ENDPOINTS` | Aktif (`true`) | `POST /auth/register`, `POST /auth/login`, `GET /auth/me`, `POST /auth/logout` (cookie JWT `HttpOnly`) |
| **B-12** | `B12_STANDARD_ERROR_FORMAT` | Aktif (`true`) | Payload error JSON seragam (`error_code`, `message`, `detail`, `field`, `timestamp`) |
| **B-13** | `B13_FORECAST_DATA_VERSION` | Aktif (`true`) | `versi_bersih`, `versi_aktif`, dan penanda `usang` pada laporan peramalan |
| **B-15** | `B15_ANALYTICS_DATA_SLICER` | Aktif (`true`) | `GET /datasets/{id}/columns/{kolom}/values` (B-15A) & parameter `?filters=...` + `total_rows`/`filtered_rows` pada 8 endpoint analitik Tab 3 (B-15B) |

---

## Catatan Audit Keamanan Dependency (`npm audit`)

- Kerentanan non-breaking pada `axios` telah ditambal melalui `npm audit fix`.
- Sisa temuan pada `react-router-dom` (memerlukan upgrade mayor ke v7) dan `esbuild`/`vite` (memerlukan upgrade mayor ke Vite v8) sengaja **tidak** di-upgrade paksa (`--force`) untuk menjaga stabilitas produksi:
  - Aplikasi ini adalah **SPA murni sisi klien** (tanpa SSR hydration dan tanpa loader `redirect()`), serta validasi rute redirect di `LoginPage.tsx` (`resolveSafeRedirectPath`) membatasi hanya path lokal berawalan `/` tunggal.
  - Temuan `esbuild`/`vite` hanya berdampak pada dev server lokal (`devDependencies`) dan tidak masuk ke bundle produksi (`dist/`).
  - Upgrade mayor ke `react-router-dom` v7 dan `vite` v8 dicatat sebagai *backlog* pemeliharaan terpisah.

---

## Struktur Folder `frontend/`

```text
frontend/
├── docs/                        # Acuan PRD.md & design-system.md
├── public/                      # Aset statis (favicon.svg)
├── src/
│   ├── components/
│   │   ├── analytics/           # Galeri grafik Tab 3, DataSlicerBar, matriks korelasi, pemilih kolom, modal layar penuh
│   │   ├── common/              # Button, StatusBadge, Toast, ThemeToggle, AccessibleModalDialog, AppErrorBoundary
│   │   ├── forecast/            # Form konfigurasi, grafik proyeksi, papan peringkat model, pusat ekspor
│   │   ├── navigation/          # Sidebar global, WorkspaceHeader (breadcrumb + 4 tab), UserSessionControls
│   │   └── review/              # ApplyReviewModal, CleanConflictModal, InlineCellEditorPopover, Drawer Audit/Riwayat
│   ├── config/                  # Saklar backendCapabilities.ts
│   ├── context/                 # AuthContext.tsx & WorkspaceTabStateContext.tsx (memori React)
│   ├── hooks/                   # useDocumentTitle.ts
│   ├── layouts/                 # MainLayout.tsx & WorkspaceLayout.tsx
│   ├── pages/                   # LoginPage, HomePage, CatalogPage, UploadPage, NotFoundPage, workspace/* (Tab 1-4)
│   ├── services/                # apiClient, authService, datasetService, analyticsService, forecastService, healthService
│   ├── types/                   # Definisi tipe TypeScript (api, auth, dataset, analytics, forecast)
│   └── utils/                   # formatters.ts, chartExporter.ts, rowIndexMapper.ts
├── .env.example
├── index.html
├── tailwind.config.ts
└── vite.config.ts
```
