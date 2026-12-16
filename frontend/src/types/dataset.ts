/**
 * Definisi tipe data entitas dataset, skema kolom, laporan pembersihan, anomali, edit sel,
 * dan ringkasan beranda sesuai kontrak kode backend FastAPI.
 */

export type DatasetProcessingStatus = 'uploaded' | 'cleaned' | 'forecasted';

export type AnomalyStatus = 'diterima' | 'pending' | 'ditolak' | 'diperbaiki';

export type AnomalyReviewActionStatus = 'diterima' | 'ditolak' | 'pending';

export type AnomalyGroupBy = 'jenis' | 'kolom' | 'status' | 'data';

/** Dimensi dataset dari GET /datasets (B-08) */
export interface DatasetDimensions {
  total_baris: number;
  total_kolom: number | null;
}

/** Item dari GET /datasets (termasuk metadata katalog B-08 & status soft delete) */
export interface DatasetListItem {
  id: number;
  nama: string;
  jenis: string;
  status: DatasetProcessingStatus;
  uploaded_at: string;
  deleted_at?: string | null;
  file_size?: string | null;
  file_size_bytes?: number | null;
  sheet_name?: string | null;
  instansi_pengelola?: string | null;
  deskripsi?: string | null;
  dimensi?: DatasetDimensions | null;
  anomali_pending?: number;
}

/** Parameter query untuk GET /datasets terpaginasi */
export interface DatasetListQueryParams {
  limit?: number;
  offset?: number;
  search?: string;
  status?: DatasetProcessingStatus;
  jenis?: string;
  include_deleted?: boolean;
}

/** Respons terpaginasi dari GET /datasets */
export interface DatasetListResponse {
  total: number;
  limit: number;
  offset: number;
  data: DatasetListItem[];
}

/** Respons dari DELETE /datasets/{id} (soft delete) */
export interface DeleteDatasetResponse {
  dataset_id: number;
  status: string;
  deleted_at: string | null;
}

/** Respons dari POST /datasets/{id}/restore */
export interface RestoreDatasetResponse {
  dataset_id: number;
  status: string;
}

/** Payload untuk PATCH /datasets/{id}/meta (B-08) */
export interface DatasetMetaUpdatePayload {
  instansi_pengelola?: string | null;
  deskripsi?: string | null;
}

/** Respons dari PATCH /datasets/{id}/meta (B-08) */
export interface DatasetMetaUpdateResponse {
  dataset_id: number;
  instansi_pengelola: string | null;
  deskripsi: string | null;
}

/** Detail dari GET /datasets/{id} */
export interface DatasetDetail {
  id: number;
  nama: string;
  jenis: string;
  status: DatasetProcessingStatus;
  uploaded_at: string;
  baris_mentah: number;
  versi_bersih: number | null;
  baris_bersih: number;
  anomali: Record<string, number>;
  ada_forecast: boolean;
  jumlah_edit_manual: number;
  jumlah_review_diterapkan: number;
  cleaning_ulang_butuh_konfirmasi: boolean;
}

/** Profil tiap kolom dari POST /datasets/upload atau GET /datasets/{id}/columns (B-03) */
export interface ColumnProfileItem {
  kolom: string;
  tipe: string;
  kosong: number;
  persen_kosong?: number;
  unik: number;
  contoh: Array<string | number | boolean | null>;
  deskripsi?: string | null;
  is_numeric?: boolean;
  is_time?: boolean;
}

/** Payload untuk PATCH /datasets/{id}/columns (B-03: backend mewajibkan deskripsi bertipe string, "" untuk mengosongkan) */
export interface PatchColumnDescriptionPayload {
  kolom: string;
  deskripsi: string;
}

/** Respons dari PATCH /datasets/{id}/columns (B-03) */
export interface PatchColumnDescriptionResponse {
  kolom: string;
  deskripsi: string;
}

/** Respons dari POST /datasets/upload */
export interface UploadDatasetResponse {
  dataset_id: number;
  nama: string;
  jumlah_baris: number;
  jumlah_kolom: number;
  kolom: ColumnProfileItem[];
  preview: Array<Record<string, unknown>>;
}

/** Respons dari GET /datasets/{id}/preview */
export interface DatasetPreviewResponse {
  dataset_id: number;
  nama: string;
  total_baris: number;
  preview: Array<Record<string, unknown>>;
}

/** Baris pratinjau data bersih dengan row_index eksplisit (B-04) */
export type CleanPreviewRowItem = Record<string, unknown> & {
  row_index: number;
};

/** Respons dari GET /datasets/{id}/clean-preview (B-04) */
export interface CleanPreviewResponse {
  dataset_id: number;
  version: number;
  total_rows: number;
  rows: CleanPreviewRowItem[];
}

/** Respons dari GET /datasets/{id}/clean-report */
export interface CleanReportResponse {
  baris_awal: number;
  baris_akhir: number;
  duplikat_ditemukan: number;
  duplikat_dihapus: number;
  kosong_per_kolom: Record<string, number>;
  kolom_diubah_ke_numerik: string[];
  anomali_total: number;
  anomali_per_jenis: Record<string, number>;
  kelengkapan_persen: number;
  aturan: Record<string, unknown>;
}

/** Respons dari POST /datasets/{id}/clean */
export interface RunCleanResponse {
  dataset_id: number;
  versi: number;
  laporan: CleanReportResponse;
}

/** Item anomali dari GET /datasets/{id}/anomalies/items atau contoh di summary */
export interface AnomalyItem {
  id: number;
  row_index: number;
  baris_di_file_asli: number;
  kolom: string;
  jenis: string;
  alasan: string;
  status: AnomalyStatus;
}

/** Kelompok anomali pada GET /datasets/{id}/anomalies/summary */
export interface AnomalySummaryGroup {
  kelompok: string;
  jumlah: number;
  pending: number;
  diterima: number;
  ditolak: number;
  diperbaiki: number;
  contoh: AnomalyItem[];
}

/** Respons dari GET /datasets/{id}/anomalies/summary */
export interface AnomalySummaryResponse {
  dataset_id: number;
  group_by: AnomalyGroupBy;
  total: number;
  per_status: {
    pending: number;
    diterima: number;
    ditolak: number;
    diperbaiki: number;
  };
  kelompok: AnomalySummaryGroup[];
  deskripsi: string;
}

/** Respons dari GET /datasets/{id}/anomalies/items */
export interface AnomalyItemsResponse {
  total: number;
  limit: number;
  offset: number;
  data: AnomalyItem[];
}

/** Respons dari PATCH /anomalies/{anomaly_id} */
export interface ReviewSingleAnomalyResponse {
  id: number;
  status: AnomalyReviewActionStatus;
}

/** Payload untuk POST /datasets/{id}/anomalies/review (Bulk Review) */
export interface BulkReviewPayload {
  status: AnomalyReviewActionStatus;
  jenis?: string | null;
  kolom?: string | null;
  ids?: number[] | null;
  semua?: boolean;
  dari_status?: AnomalyStatus | 'semua';
}

/** Respons dari POST /datasets/{id}/anomalies/review */
export interface BulkReviewResponse {
  jumlah_diubah: number;
  status_baru: AnomalyReviewActionStatus;
}

/** Item perubahan sel pada PATCH /datasets/{id}/data */
export interface CellEditInputItem {
  row_index: number;
  kolom: string;
  nilai: string | number | null;
}

/** Payload untuk PATCH /datasets/{id}/data */
export interface PatchDataPayload {
  perubahan: CellEditInputItem[];
  alasan: string;
}

/** Detail perubahan sel pada respons PATCH /datasets/{id}/data */
export interface CellEditResultItem {
  row_index: number;
  baris_di_file_asli: number;
  kolom: string;
  nilai_lama: unknown;
  nilai_baru: unknown;
}

/** Respons dari PATCH /datasets/{id}/data */
export interface PatchDataResponse {
  versi_baru: number;
  jumlah_sel_diubah: number;
  dilewati: number;
  anomali_diperbaiki: number;
  diubah_oleh: string;
  peringatan: string[];
  perubahan: CellEditResultItem[];
}

/** Ringkasan audit edit pada GET /datasets/{id}/edits */
export interface DataEditsSummary {
  jumlah_perubahan: number;
  sel_unik: number;
  baris_unik: number;
  baris_bersih: number;
  persen_baris_diedit: number | null;
  pengedit: string[];
  deskripsi: string;
}

/** Item riwayat edit pada GET /datasets/{id}/edits */
export interface DataEditHistoryItem {
  id: number;
  versi_baru: number;
  row_index: number;
  baris_di_file_asli: number;
  kolom: string;
  nilai_lama: unknown;
  nilai_baru: unknown;
  alasan: string;
  diubah_oleh: string;
  waktu: string;
}

/** Respons dari GET /datasets/{id}/edits */
export interface DataEditsListResponse {
  ringkasan: DataEditsSummary;
  total: number;
  data: DataEditHistoryItem[];
}

/** Penanda anomali per sel atau level baris pada GET /datasets/{id}/datareview (B-05) */
export interface DataReviewCellAnomaly {
  id: number;
  /** Kategori anomali dari backend: format | duplikat | outlier | kosong */
  jenis: string | null;
  status: AnomalyStatus;
  pesan: string;
}

/** Sel individual pada GET /datasets/{id}/datareview (B-05) */
export interface DataReviewCell {
  value: unknown;
  anomaly: DataReviewCellAnomaly | null;
}

/** Baris data pada GET /datasets/{id}/datareview (B-05) */
export interface UnifiedDataReviewRow {
  row_index: number;
  /** Anomali level baris (kolom='*', mis. duplikat mode flag) jika ada */
  row_anomaly?: DataReviewCellAnomaly | null;
  cells: Record<string, DataReviewCell>;
}

export type DataReviewAnomalyFilter =
  | 'all'
  | 'any'
  | 'pending'
  | 'diterima'
  | 'ditolak'
  | 'diperbaiki';

/** Respons dari GET /datasets/{id}/datareview (B-05) */
export interface UnifiedDataReviewResponse {
  dataset_id: number;
  version: number;
  page: number;
  limit: number;
  total_rows: number;
  total_pages: number;
  columns: string[];
  data: UnifiedDataReviewRow[];
}

/** Item dari GET /datasets/{id}/history */
export interface HistoryLogItem {
  langkah: string;
  ringkasan: string;
  waktu: string;
}

/** Item dataset anomali pending teratas untuk tabel Beranda (B-01 / F-02) */
export interface DashboardTopPendingItem {
  dataset_id: number;
  dataset_nama: string;
  jenis_data?: string | null;
  status?: DatasetProcessingStatus;
  pending_count: number;
  updated_at?: string | null;
}

/** Struktur data ringkasan Beranda (B-01 & B-09: GET /ringkasan) */
export interface DashboardSummaryData {
  total_datasets: number;
  status_counts: {
    uploaded: number;
    cleaned: number;
    forecasted: number;
  };
  total_anomalies_pending: number;
  rata_rata_kelengkapan?: number | null;
  rata_rata_kelengkapan_persen: number | null;
  last_sync_timestamp: string | null;
  top_pending_anomalies: DashboardTopPendingItem[];
}

/** Respons dari GET /datasets/{id}/columns (B-03: array profil kolom langsung) */
export type ColumnDictionaryResponse = ColumnProfileItem[];

/** Rincian baris yang akan/telah dibuang pada respons POST /datasets/{id}/apply-review */
export interface ApplyReviewDroppedRowDetail {
  row_index: number;
  baris_di_file_asli: number;
  alasan: string[];
  // Field perluasan di balik saklar B-06 (isi baris aktual dari backend)
  kolom?: string[];
  row_json?: Record<string, unknown>;
}

/** Item sampel baris yang akan dibuang pada B-06 (POST /datasets/{id}/apply-review?preview=true) */
export type ApplyReviewRejectedRowSample = Record<string, unknown> & {
  row_index: number;
  alasan_dibuang?: string;
};

/** Respons dari POST /datasets/{id}/apply-review (?preview=true maupun ?preview=false) */
export interface ApplyReviewResponse {
  dataset_id: number;
  status?: 'preview' | 'applied';
  preview: boolean;
  versi_lama: number;
  versi_baru: number | null;
  baris_sebelum: number;
  baris_dibuang: number;
  baris_sesudah: number;
  anomali_ditolak_diterapkan: number;
  anomali_pending: number;
  diterapkan_oleh: string;
  rejected_rows_sample?: ApplyReviewRejectedRowSample[];
  detail_baris_dibuang: ApplyReviewDroppedRowDetail[];
  detail_terpotong: boolean;
  peringatan: string[];
  deskripsi: string;
  // Field kompatibilitas opsional
  rows?: Array<{
    row_index: number;
    baris_di_file_asli?: number;
    row_json?: Record<string, unknown>;
    data?: Record<string, unknown>;
    alasan?: string[];
  }>;
}

/**
 * Status hasil evaluasi pratinjau Apply Review untuk mengklasifikasikan
 * anomali ditolak AKTIF vs SUDAH DIBUANG (Penyesuaian Wajib butir c).
 */
export type RejectedAnomaliesClassificationMode =
  | 'exact_from_preview'
  | 'all_already_dropped'
  | 'blocked_all_rows'
  | 'uncertain';

export interface RejectedAnomaliesClassification {
  mode: RejectedAnomaliesClassificationMode;
  /** Himpunan row_index dengan anomali ditolak yang masih AKTIF di versi bersih saat ini */
  activeRejectedRowIndices: Set<number>;
  /** Himpunan row_index dengan anomali ditolak yang SUDAH DIBUANG pada versi sebelumnya */
  alreadyDroppedRowIndices: Set<number>;
  /** Apakah klasifikasi tiap anomali ditolak 100% pasti */
  isCertain: boolean;
  /** Catatan netral atau pesan pemblokiran jika ada */
  message: string | null;
}
