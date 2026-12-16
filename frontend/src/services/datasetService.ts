import { QueryClient } from '@tanstack/react-query';
import { apiClient } from './apiClient';
import {
  extractBlobErrorMessage,
  extractFilenameFromContentDisposition,
  sanitizeDownloadFilename,
  triggerBrowserBlobSave,
} from './forecastService';
import { BACKEND_CAPABILITIES } from '@/config/backendCapabilities';
import { BlobDownloadResult } from '@/types/forecast';
import {
  AnomalyGroupBy,
  AnomalyItem,
  AnomalyItemsResponse,
  AnomalyReviewActionStatus,
  AnomalyStatus,
  AnomalySummaryResponse,
  ApplyReviewResponse,
  BulkReviewPayload,
  BulkReviewResponse,
  CleanPreviewResponse,
  CleanReportResponse,
  ColumnDictionaryResponse,
  DashboardSummaryData,
  DashboardTopPendingItem,
  DataEditsListResponse,
  DataReviewAnomalyFilter,
  DatasetDetail,
  DatasetListQueryParams,
  DatasetListResponse,
  DatasetMetaUpdatePayload,
  DatasetMetaUpdateResponse,
  DatasetPreviewResponse,
  DeleteDatasetResponse,
  HistoryLogItem,
  PatchColumnDescriptionPayload,
  PatchColumnDescriptionResponse,
  PatchDataPayload,
  PatchDataResponse,
  RestoreDatasetResponse,
  ReviewSingleAnomalyResponse,
  RunCleanResponse,
  UnifiedDataReviewResponse,
  UploadDatasetResponse,
} from '@/types/dataset';

/**
 * Lapisan service dataset dengan integrasi saklar kemampuan backend (BACKEND_CAPABILITIES)
 * dan penanda TODO(B-xx) sesuai Bagian 12 PRD.
 */

export const MAX_ANOMALIES_BATCH_LOAD = 2000;

// B-08: Mengambil daftar katalog dataset terpaginasi (GET /datasets)
export async function getDatasets(
  params?: DatasetListQueryParams
): Promise<DatasetListResponse> {
  const queryParams: Record<string, string | number | boolean> = {
    limit: params?.limit ?? 20,
    offset: params?.offset ?? 0,
  };
  if (params?.search && params.search.trim() !== '') {
    queryParams.search = params.search.trim();
  }
  if (params?.status) {
    queryParams.status = params.status;
  }
  if (params?.jenis && params.jenis.trim() !== '') {
    queryParams.jenis = params.jenis.trim();
  }
  if (params?.include_deleted !== undefined) {
    queryParams.include_deleted = params.include_deleted;
  }

  const response = await apiClient.get<DatasetListResponse>('/datasets', {
    params: queryParams,
  });
  const payload = response.data;
  return {
    total: typeof payload?.total === 'number' ? payload.total : 0,
    limit: typeof payload?.limit === 'number' ? payload.limit : Number(queryParams.limit),
    offset: typeof payload?.offset === 'number' ? payload.offset : Number(queryParams.offset),
    data: Array.isArray(payload?.data) ? payload.data : [],
  };
}

// Mengambil ringkasan detail satu dataset (GET /datasets/{id})
export async function getDatasetDetail(
  datasetId: number | string
): Promise<DatasetDetail> {
  const response = await apiClient.get<DatasetDetail>(`/datasets/${datasetId}`);
  return response.data;
}

/**
 * Helper pembatas konkurensi maksimal N tugas paralel sekaligus
 */
async function runWithConcurrencyLimit<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = [];
  let index = 0;

  async function next(): Promise<void> {
    while (index < items.length) {
      const currentIdx = index++;
      results[currentIdx] = await worker(items[currentIdx]);
    }
  }

  const runners = Array.from({ length: Math.min(limit, items.length) }, () =>
    next()
  );
  await Promise.all(runners);
  return results;
}

// B-08: Memperbarui metadata instansi pengelola dan deskripsi dataset (PATCH /datasets/{id}/meta)
export async function patchDatasetMeta(
  datasetId: number | string,
  payload: DatasetMetaUpdatePayload
): Promise<DatasetMetaUpdateResponse> {
  const response = await apiClient.patch<DatasetMetaUpdateResponse>(
    `/datasets/${datasetId}/meta`,
    payload
  );
  return response.data;
}

// Soft delete dataset milik pemilik akun (DELETE /datasets/{id})
// Memakai skipErrorToast: true agar penanganan error ditampilkan terkendali tanpa toast ganda.
export async function deleteDataset(
  datasetId: number | string
): Promise<DeleteDatasetResponse> {
  const response = await apiClient.delete<DeleteDatasetResponse>(
    `/datasets/${datasetId}`,
    { skipErrorToast: true }
  );
  return response.data;
}

// Pulihkan dataset terhapus milik pemilik akun (POST /datasets/{id}/restore)
// Memakai skipErrorToast: true agar penanganan error ditampilkan terkendali tanpa toast ganda.
export async function restoreDataset(
  datasetId: number | string
): Promise<RestoreDatasetResponse> {
  const response = await apiClient.post<RestoreDatasetResponse>(
    `/datasets/${datasetId}/restore`,
    null,
    { skipErrorToast: true }
  );
  return response.data;
}

// B-01 & B-09: Ringkasan metrik Beranda eksekutif (GET /ringkasan)
export async function getDashboardSummary(
  queryClient?: QueryClient
): Promise<DashboardSummaryData> {
  if (BACKEND_CAPABILITIES.B01_RINGKASAN_ENDPOINT) {
    const response = await apiClient.get<DashboardSummaryData>('/ringkasan');
    const data = response.data;
    return {
      total_datasets: data.total_datasets ?? 0,
      status_counts: {
        uploaded: data.status_counts?.uploaded ?? 0,
        cleaned: data.status_counts?.cleaned ?? 0,
        forecasted: data.status_counts?.forecasted ?? 0,
      },
      total_anomalies_pending: data.total_anomalies_pending ?? 0,
      rata_rata_kelengkapan:
        data.rata_rata_kelengkapan_persen ?? data.rata_rata_kelengkapan ?? null,
      rata_rata_kelengkapan_persen:
        data.rata_rata_kelengkapan_persen ?? data.rata_rata_kelengkapan ?? null,
      last_sync_timestamp: data.last_sync_timestamp ?? null,
      top_pending_anomalies: Array.isArray(data.top_pending_anomalies)
        ? data.top_pending_anomalies
        : [],
    };
  }

  // Fallback saat B-01 bernilai false: susun dari GET /datasets + GET /datasets/{id} (maks. 5 paralel)
  const fallbackParams: DatasetListQueryParams = { limit: 200, offset: 0 };
  const datasetsRes = queryClient
    ? await queryClient.fetchQuery({
        queryKey: ['datasets', fallbackParams],
        queryFn: () => getDatasets(fallbackParams),
        staleTime: 1000 * 30,
      })
    : await getDatasets(fallbackParams);
  const datasets = datasetsRes.data;

  const status_counts = {
    uploaded: 0,
    cleaned: 0,
    forecasted: 0,
  };

  for (const ds of datasets) {
    if (ds.status === 'uploaded') status_counts.uploaded += 1;
    else if (ds.status === 'cleaned') status_counts.cleaned += 1;
    else if (ds.status === 'forecasted') status_counts.forecasted += 1;
  }

  const processedDatasets = datasets.filter((d) => d.status !== 'uploaded');

  const details = await runWithConcurrencyLimit(
    processedDatasets,
    5,
    async (ds) => {
      try {
        if (queryClient) {
          return await queryClient.fetchQuery({
            queryKey: ['dataset-detail', String(ds.id)],
            queryFn: () => getDatasetDetail(ds.id),
            staleTime: 1000 * 30,
          });
        }
        return await getDatasetDetail(ds.id);
      } catch {
        return null;
      }
    }
  );

  let total_anomalies_pending = 0;
  const pendingItems: DashboardTopPendingItem[] = [];

  for (const detail of details) {
    if (!detail) continue;
    const pendingCount = detail.anomali?.pending || 0;
    if (pendingCount > 0) {
      total_anomalies_pending += pendingCount;
      pendingItems.push({
        dataset_id: detail.id,
        dataset_nama: detail.nama,
        jenis_data: detail.jenis,
        status: detail.status,
        updated_at: detail.uploaded_at,
        pending_count: pendingCount,
      });
    }
  }

  pendingItems.sort(
    (a, b) => b.pending_count - a.pending_count || a.dataset_id - b.dataset_id
  );

  return {
    total_datasets: datasets.length,
    status_counts,
    total_anomalies_pending,
    rata_rata_kelengkapan: null,
    rata_rata_kelengkapan_persen: null,
    last_sync_timestamp: null,
    top_pending_anomalies: pendingItems.slice(0, 5),
  };
}

// Unggah dataset baru (POST /datasets/upload) termasuk metadata opsional B-08
export async function uploadDataset(params: {
  file: File;
  nama?: string;
  jenis: string;
  instansi_pengelola?: string;
  deskripsi?: string;
  onProgress?: (percent: number) => void;
}): Promise<UploadDatasetResponse> {
  const formData = new FormData();
  formData.append('file', params.file);
  if (params.nama && params.nama.trim() !== '') {
    formData.append('nama', params.nama.trim());
  }
  formData.append('jenis', params.jenis);
  if (params.instansi_pengelola && params.instansi_pengelola.trim() !== '') {
    formData.append('instansi_pengelola', params.instansi_pengelola.trim());
  }
  if (params.deskripsi && params.deskripsi.trim() !== '') {
    formData.append('deskripsi', params.deskripsi.trim());
  }

  const response = await apiClient.post<UploadDatasetResponse>(
    '/datasets/upload',
    formData,
    {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
      timeout: 60000, // Waktu ekstra untuk unggah berkas hingga 10 MB
      onUploadProgress: (progressEvent) => {
        if (params.onProgress && progressEvent.total) {
          const percent = Math.round(
            (progressEvent.loaded * 100) / progressEvent.total
          );
          params.onProgress(percent);
        }
      },
    }
  );
  return response.data;
}

// Pratinjau baris data mentah v0 (GET /datasets/{id}/preview)
export async function getDatasetPreview(
  datasetId: number | string,
  limit = 10
): Promise<DatasetPreviewResponse> {
  const response = await apiClient.get<DatasetPreviewResponse>(
    `/datasets/${datasetId}/preview`,
    { params: { limit } }
  );
  return response.data;
}

// Pratinjau baris data bersih versi terbaru (GET /datasets/{id}/clean-preview)
// TODO(B-04): Pastikan atribut row_index asli database disertakan di setiap baris pada Fase 3.
// TODO(B-05): Alihkan ke endpoint terpadu GET /datasets/{id}/data-review pada Fase 3 ketika backend siap.
export async function getCleanDataPreview(
  datasetId: number | string,
  limit = 10
): Promise<CleanPreviewResponse> {
  const response = await apiClient.get<CleanPreviewResponse>(
    `/datasets/${datasetId}/clean-preview`,
    { params: { limit } }
  );
  return response.data;
}

// Laporan hasil pembersihan terakhir (GET /datasets/{id}/clean-report)
export async function getCleanReport(
  datasetId: number | string
): Promise<CleanReportResponse> {
  const response = await apiClient.get<CleanReportResponse>(
    `/datasets/${datasetId}/clean-report`
  );
  return response.data;
}

// Riwayat linimasa pemrosesan dataset (GET /datasets/{id}/history)
export async function getDatasetHistory(
  datasetId: number | string
): Promise<HistoryLogItem[]> {
  const response = await apiClient.get<HistoryLogItem[]>(
    `/datasets/${datasetId}/history`
  );
  return response.data;
}

// F-11: Eksekusi Pembersihan Otomatis (POST /datasets/{id}/clean)
// Memakai skipErrorToast: true agar konflik HTTP 409 ditangani oleh modal konfirmasi tanpa toast error ganda
export async function runDatasetCleaning(
  datasetId: number | string,
  timpa = false
): Promise<RunCleanResponse> {
  const response = await apiClient.post<RunCleanResponse>(
    `/datasets/${datasetId}/clean`,
    null,
    {
      params: timpa ? { timpa: true } : undefined,
      skipErrorToast: true,
    }
  );
  return response.data;
}

// F-13: Dashboard Ringkasan Anomali (GET /datasets/{id}/anomalies/summary)
export async function getAnomalySummary(
  datasetId: number | string,
  params?: {
    group_by?: AnomalyGroupBy;
    data_kolom?: string | null;
    status?: AnomalyStatus | null;
  }
): Promise<AnomalySummaryResponse> {
  const queryParams: Record<string, string> = {};
  if (params?.group_by) queryParams.group_by = params.group_by;
  if (params?.group_by === 'data' && params?.data_kolom) {
    queryParams.data_kolom = params.data_kolom;
  }
  if (params?.status) queryParams.status = params.status;

  const response = await apiClient.get<AnomalySummaryResponse>(
    `/datasets/${datasetId}/anomalies/summary`,
    { params: queryParams }
  );
  return response.data;
}

// F-14: Daftar Item Anomali dengan Filter & Paginasi Server (GET /datasets/{id}/anomalies/items)
export async function getAnomalyItems(
  datasetId: number | string,
  params?: {
    jenis?: string | null;
    kolom?: string | null;
    status?: AnomalyStatus | null;
    limit?: number;
    offset?: number;
  }
): Promise<AnomalyItemsResponse> {
  const queryParams: Record<string, string | number> = {
    limit: params?.limit ?? 50,
    offset: params?.offset ?? 0,
  };
  if (params?.jenis) queryParams.jenis = params.jenis;
  if (params?.kolom) queryParams.kolom = params.kolom;
  if (params?.status) queryParams.status = params.status;

  const response = await apiClient.get<AnomalyItemsResponse>(
    `/datasets/${datasetId}/anomalies/items`,
    { params: queryParams }
  );
  return response.data;
}

/**
 * Memuat item anomali dataset hingga maksimal MAX_ANOMALIES_BATCH_LOAD (2.000 item).
 * Jika total anomali > 2.000, mengembalikan `isTruncated: true` agar UI beralih ke paginasi/filter server.
 */
export async function getBoundedAnomalyItems(
  datasetId: number | string,
  filters?: {
    jenis?: string | null;
    kolom?: string | null;
    status?: AnomalyStatus | null;
  }
): Promise<{
  items: AnomalyItem[];
  total: number;
  isTruncated: boolean;
}> {
  const pageSize = 500; // Batas maksimum per request di anomalies.py: min(max(limit, 1), 500)
  const firstPage = await getAnomalyItems(datasetId, {
    ...filters,
    limit: pageSize,
    offset: 0,
  });

  const collected: AnomalyItem[] = [...firstPage.data];
  const total = firstPage.total;
  const maxToLoad = Math.min(total, MAX_ANOMALIES_BATCH_LOAD);

  let currentOffset = pageSize;
  while (collected.length < maxToLoad && currentOffset < maxToLoad) {
    const nextPage = await getAnomalyItems(datasetId, {
      ...filters,
      limit: Math.min(pageSize, maxToLoad - currentOffset),
      offset: currentOffset,
    });
    if (nextPage.data.length === 0) break;
    collected.push(...nextPage.data);
    currentOffset += pageSize;
  }

  return {
    items: collected,
    total,
    isTruncated: total > MAX_ANOMALIES_BATCH_LOAD,
  };
}

// F-15: Verifikasi Individual Anomali: Terima / Tolak / Kembalikan ke Pending (PATCH /anomalies/{anomaly_id})
export async function patchAnomalyStatus(
  anomalyId: number,
  status: AnomalyReviewActionStatus
): Promise<ReviewSingleAnomalyResponse> {
  const response = await apiClient.patch<ReviewSingleAnomalyResponse>(
    `/anomalies/${anomalyId}`,
    { status }
  );
  return response.data;
}

// F-16: Verifikasi Massal / Bulk Review (POST /datasets/{id}/anomalies/review)
export async function postBulkAnomalyReview(
  datasetId: number | string,
  payload: BulkReviewPayload
): Promise<BulkReviewResponse> {
  const response = await apiClient.post<BulkReviewResponse>(
    `/datasets/${datasetId}/anomalies/review`,
    payload
  );
  return response.data;
}

// F-15 & F-19: Edit Nilai Sel via Popover Inline Editor (PATCH /datasets/{id}/data)
export async function patchDatasetCells(
  datasetId: number | string,
  payload: PatchDataPayload
): Promise<PatchDataResponse> {
  const response = await apiClient.patch<PatchDataResponse>(
    `/datasets/${datasetId}/data`,
    payload
  );
  return response.data;
}

// F-20: Riwayat Perubahan Data / Audit Log (GET /datasets/{id}/edits)
export async function getDatasetEdits(
  datasetId: number | string,
  params?: {
    row_index?: number | null;
    kolom?: string | null;
    limit?: number;
    offset?: number;
  }
): Promise<DataEditsListResponse> {
  const queryParams: Record<string, string | number> = {
    limit: params?.limit ?? 100,
    offset: params?.offset ?? 0,
  };
  if (params?.row_index !== undefined && params?.row_index !== null) {
    queryParams.row_index = params.row_index;
  }
  if (params?.kolom) {
    queryParams.kolom = params.kolom;
  }

  const response = await apiClient.get<DataEditsListResponse>(
    `/datasets/${datasetId}/edits`,
    { params: queryParams }
  );
  return response.data;
}

// B-05: Endpoint Grid Data Terpadu dengan Penanda Anomali per Sel (GET /datasets/{id}/datareview)
export async function getUnifiedDataReview(
  datasetId: number | string,
  params?: {
    page?: number;
    limit?: number;
    status_anomali?: DataReviewAnomalyFilter;
    sort_by?: string;
    order?: 'asc' | 'desc';
  }
): Promise<UnifiedDataReviewResponse | null> {
  if (!BACKEND_CAPABILITIES.B05_UNIFIED_DATA_REVIEW_ENDPOINT) {
    return null;
  }
  const queryParams: Record<string, string | number> = {
    page: params?.page ?? 1,
    limit: params?.limit ?? 50,
    status_anomali: params?.status_anomali ?? 'all',
    sort_by: params?.sort_by ?? 'row_index',
    order: params?.order ?? 'asc',
  };
  const response = await apiClient.get<UnifiedDataReviewResponse>(
    `/datasets/${datasetId}/datareview`,
    { params: queryParams }
  );
  return response.data;
}

// B-03: Profil skema kolom permanen dan deskripsi kamus data (GET /datasets/{id}/columns)
// Hanya boleh dipanggil untuk dataset yang sudah di-cleaning (mengembalikan 400 DATASET_NOT_CLEANED jika belum).
export async function getDatasetColumnDictionary(
  datasetId: number | string
): Promise<ColumnDictionaryResponse | null> {
  if (!BACKEND_CAPABILITIES.B03_COLUMN_DICTIONARY_ENDPOINT) {
    return null;
  }
  const response = await apiClient.get<ColumnDictionaryResponse>(
    `/datasets/${datasetId}/columns`
  );
  return Array.isArray(response.data) ? response.data : [];
}

// B-03: Simpan atau ubah deskripsi kolom (PATCH /datasets/{id}/columns, maks. 1000 karakter)
export async function patchColumnDescription(
  datasetId: number | string,
  payload: PatchColumnDescriptionPayload
): Promise<PatchColumnDescriptionResponse> {
  const response = await apiClient.patch<PatchColumnDescriptionResponse>(
    `/datasets/${datasetId}/columns`,
    payload
  );
  return response.data;
}

// B-10: Unduhan berkas CSV utuh untuk data mentah (v0) dan data bersih versi terbaru
// Wajib menggunakan apiClient (blob) agar cookie sesi JWT (withCredentials: true) selalu terkirim.
export async function downloadDatasetCsv(
  datasetId: number | string,
  type: 'raw' | 'clean',
  options?: {
    datasetName?: string | null;
    cleanVersion?: number | null;
  }
): Promise<BlobDownloadResult> {
  if (!BACKEND_CAPABILITIES.B10_FULL_CSV_EXPORT_ENDPOINT) {
    throw new Error('Fitur ekspor CSV penuh belum diaktifkan pada aplikasi.');
  }

  const rawStem = (options?.datasetName || `dataset_${datasetId}`)
    .trim()
    .replace(/\.(csv|xlsx|xls)$/i, '');
  const fallbackRawName =
    type === 'raw'
      ? `${rawStem}_raw.csv`
      : `${rawStem}_clean_v${options?.cleanVersion ?? 1}.csv`;
  const fallbackFilename = sanitizeDownloadFilename(
    fallbackRawName,
    type === 'raw' ? `dataset_${datasetId}_raw.csv` : `dataset_${datasetId}_clean.csv`
  );

  try {
    const response = await apiClient.get<Blob>(
      `/datasets/${datasetId}/export/${type}.csv`,
      {
        responseType: 'blob',
        timeout: 60000,
        skipErrorToast: true,
      }
    );

    const contentDisposition =
      (response.headers?.['content-disposition'] as string | undefined) || null;
    const filename = extractFilenameFromContentDisposition(
      contentDisposition,
      fallbackFilename
    );

    const blob = response.data;
    triggerBrowserBlobSave(blob, filename);

    return {
      filename,
      sizeBytes: blob.size,
    };
  } catch (err: unknown) {
    const msg = await extractBlobErrorMessage(
      err,
      type === 'raw'
        ? 'Gagal mengunduh berkas CSV data mentah.'
        : 'Gagal mengunduh berkas CSV data bersih.'
    );
    throw new Error(msg);
  }
}

// F-17 & B-06: Terapkan Hasil Review (POST /datasets/{id}/apply-review)
// Memakai skipErrorToast: true agar kode status 400 ("Tidak ada baris..." atau "Semua baris akan terbuang...")
// ditangani secara spesifik di dalam modal dan klasifikasi anomali ditolak tanpa memicu toast error ganda.
// Guard defensif: jika backend mengembalikan null/kosong (mis. karena bug indentasi preview=true),
// lempar error Bahasa Indonesia yang edukatif agar UI tidak menampilkan modal kosong.
export async function postApplyReview(
  datasetId: number | string,
  preview: boolean
): Promise<ApplyReviewResponse> {
  const response = await apiClient.post<ApplyReviewResponse | null>(
    `/datasets/${datasetId}/apply-review`,
    null,
    {
      params: { preview },
      skipErrorToast: true,
    }
  );
  const data = response.data;
  if (
    !data ||
    typeof data !== 'object' ||
    typeof data.baris_dibuang !== 'number' ||
    !Array.isArray(data.detail_baris_dibuang)
  ) {
    const err = new Error(
      preview
        ? 'Server mengembalikan respons pratinjau kosong (tidak valid) untuk Terapkan Hasil Review. Silakan hubungi tim backend untuk memeriksa endpoint apply-review.'
        : 'Server mengembalikan respons kosong (tidak valid) saat menerapkan hasil review. Muat ulang halaman untuk memastikan status versi data.'
    ) as Error & { localizedMessage?: string };
    err.localizedMessage = err.message;
    throw err;
  }
  return data;
}
