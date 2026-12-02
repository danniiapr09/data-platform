import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import { ApiErrorDetail, LocalizedApiError } from '@/types/api';
import { showToast } from '@/components/common/Toast';
import { BACKEND_CAPABILITIES } from '@/config/backendCapabilities';

declare module 'axios' {
  export interface AxiosRequestConfig {
    /** Jika true, interseptor global tidak memunculkan toast error (ditangani komponen/modal) */
    skipErrorToast?: boolean;
  }
}

/**
 * Pemetaan kode error terstandar dari server ke pesan Bahasa Indonesia edukatif
 * tanpa membocorkan kode internal mentah ke antarmuka pengguna.
 */
const STANDARD_ERROR_CODE_MESSAGES: Record<string, string> = {
  DATASET_NOT_CLEANED:
    'Dataset belum melalui pembersihan otomatis. Jalankan pembersihan terlebih dahulu di Tab Review Anomali.',
  KOLOM_TIDAK_DITEMUKAN:
    'Kolom yang dipilih tidak ditemukan pada data bersih dataset ini.',
  INVALID_FILTER:
    'Filter status anomali yang dipilih tidak valid. Silakan pilih filter yang tersedia.',
  INVALID_SORT:
    'Kolom pengurutan yang dipilih tidak tersedia pada dataset ini.',
  INVALID_ORDER:
    'Arah pengurutan tidak valid. Gunakan urutan menaik atau menurun.',
  COLUMN_NOT_FOUND:
    'Kolom yang dipilih untuk analisis tidak ditemukan pada data bersih.',
  INVALID_AGG:
    'Fungsi agregasi yang dipilih tidak didukung untuk grafik ini.',
  METRIC_REQUIRED:
    'Pilih minimal satu kolom angka (metrik) untuk fungsi agregasi ini.',
  METRIC_NOT_NUMERIC:
    'Kolom metrik yang dipilih harus bertipe angka.',
  INVALID_LEVELS:
    'Pilih 1 hingga 4 kolom kategori berbeda untuk membentuk hierarki.',
  SAME_AXIS:
    'Kolom baris dan kolom pada matriks harus berbeda.',
  MATRIX_TOO_LARGE:
    'Kombinasi baris dan kolom terlalu besar (melebihi batas 50.000 sel). Pilih kolom dengan kategori lebih ringkas.',
  PERMINTAAN_TIDAK_VALID:
    'Permintaan tidak dapat diproses karena data atau pilihan belum sesuai. Silakan periksa kembali isian Anda.',
  BELUM_LOGIN:
    'Sesi belum terverifikasi. Silakan periksa akses aplikasi atau hubungi administrator.',
  AKSES_DITOLAK:
    'Aksi ditolak. Peran akun Anda tidak memiliki izin untuk melakukan tindakan ini.',
  TIDAK_DITEMUKAN:
    'Data yang diminta tidak ditemukan. Pastikan dataset masih tersedia di katalog.',
  METODE_TIDAK_DIIZINKAN:
    'Metode permintaan tidak didukung oleh layanan.',
  KONFLIK_DATA:
    'Terjadi bentrokan versi data karena dataset sudah memiliki perubahan sebelumnya. Tinjau opsi konfirmasi sebelum melanjutkan.',
  DATA_TIDAK_VALID:
    'Format berkas atau nilai yang dikirim belum sesuai. Silakan periksa kembali data Anda.',
  KESALAHAN_SERVER:
    'Terjadi kendala pada server saat memproses permintaan. Silakan coba beberapa saat lagi atau hubungi administrator.',
};

/**
 * Menyusun pesan error Bahasa Indonesia edukatif dari payload error terstandar B-12
 * ({ error_code, message, detail, field, timestamp }) maupun format lama ({ detail }).
 */
export function resolveStandardErrorMessage(
  payload: ApiErrorDetail | null | undefined,
  status?: number
): { message: string; errorCode?: string; errorField?: string | null } {
  const errorCode =
    typeof payload?.error_code === 'string' && payload.error_code.trim()
      ? payload.error_code.trim()
      : undefined;
  const errorField =
    payload?.field !== undefined ? payload.field : null;

  const rawMessage =
    typeof payload?.message === 'string' && payload.message.trim()
      ? payload.message.trim()
      : undefined;
  const rawDetail =
    typeof payload?.detail === 'string' && payload.detail.trim()
      ? payload.detail.trim()
      : undefined;

  if (BACKEND_CAPABILITIES.B12_STANDARD_ERROR_FORMAT) {
    // Prioritas 1: Untuk kode spesifik yang membutuhkan edukasi UX ramah, pakai pemetaan atau message+detail
    if (errorCode && STANDARD_ERROR_CODE_MESSAGES[errorCode]) {
      // Jika server mengirim pesan khusus Bahasa Indonesia yang jelas dan bukan error 500 generik,
      // gunakan pesan server untuk kode umum, dan gunakan pesan terpetakan untuk kode spesifik teknis.
      const isSpecificCode = ![
        'PERMINTAAN_TIDAK_VALID',
        'BELUM_LOGIN',
        'AKSES_DITOLAK',
        'TIDAK_DITEMUKAN',
        'METODE_TIDAK_DIIZINKAN',
        'KONFLIK_DATA',
        'DATA_TIDAK_VALID',
        'KESALAHAN_SERVER',
      ].includes(errorCode);

      if (isSpecificCode) {
        return {
          message: STANDARD_ERROR_CODE_MESSAGES[errorCode],
          errorCode,
          errorField,
        };
      }
    }

    // Prioritas 2: Gunakan field `message` dari server (kontrak B-12: teks utama Bahasa Indonesia untuk toast)
    if (rawMessage && status !== 500) {
      const combined =
        rawDetail &&
        rawDetail !== rawMessage &&
        rawDetail.length <= 160
          ? `${rawMessage} ${rawDetail}`
          : rawMessage;
      return { message: combined, errorCode, errorField };
    }

    // Prioritas 3: Pemetaan berdasarkan error_code bawaan
    if (errorCode && STANDARD_ERROR_CODE_MESSAGES[errorCode]) {
      return {
        message: STANDARD_ERROR_CODE_MESSAGES[errorCode],
        errorCode,
        errorField,
      };
    }
  }

  // Fallback format lama atau status HTTP
  const configuredApiKey = import.meta.env.VITE_INTERNAL_API_KEY;
  const isApiKeyEmpty =
    !configuredApiKey || String(configuredApiKey).trim() === '';

  switch (status) {
    case 400:
      return {
        message:
          rawDetail ||
          rawMessage ||
          'Permintaan tidak dapat diproses karena data atau pilihan belum sesuai. Silakan periksa kembali isian Anda.',
        errorCode,
        errorField,
      };
    case 401:
      return {
        message: isApiKeyEmpty
          ? 'Akses belum terverifikasi. Silakan hubungi administrator untuk mengaktifkan kunci akses aplikasi.'
          : 'Verifikasi akses ditolak oleh server. Periksa kembali kredensial akses atau hubungi administrator.',
        errorCode,
        errorField,
      };
    case 403:
      return {
        message:
          'Aksi ditolak. Peran akun Anda tidak memiliki izin untuk melakukan tindakan ini.',
        errorCode,
        errorField,
      };
    case 404:
      return {
        message:
          rawDetail ||
          rawMessage ||
          'Data yang diminta tidak ditemukan. Pastikan dataset masih tersedia di katalog.',
        errorCode,
        errorField,
      };
    case 409:
      return {
        message:
          rawDetail ||
          rawMessage ||
          'Terjadi bentrokan versi data karena dataset sudah memiliki perubahan sebelumnya. Tinjau opsi konfirmasi sebelum melanjutkan.',
        errorCode,
        errorField,
      };
    case 422:
      return {
        message:
          rawDetail ||
          rawMessage ||
          'Format berkas atau nilai yang dikirim belum sesuai. Silakan periksa kembali data Anda.',
        errorCode,
        errorField,
      };
    case 500:
      return {
        message:
          'Terjadi kendala pada server saat memproses permintaan. Silakan coba beberapa saat lagi atau hubungi administrator.',
        errorCode,
        errorField,
      };
    default:
      return {
        message:
          rawMessage ||
          rawDetail ||
          (status
            ? `Permintaan gagal diproses (kode status ${status}). Silakan coba lagi.`
            : 'Terjadi kesalahan sistem yang tidak terduga.'),
        errorCode,
        errorField,
      };
  }
}

const baseURL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000';

export const apiClient = axios.create({
  baseURL,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Interseptor Request: Sisipkan X-API-Key, X-User, X-Role jika dikonfigurasi
apiClient.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    const apiKey = import.meta.env.VITE_INTERNAL_API_KEY;
    if (apiKey && String(apiKey).trim() !== '') {
      config.headers.set('X-API-Key', String(apiKey).trim());
    }
    // Header identitas default pegawai instansi untuk mode pengembangan
    if (!config.headers.has('X-User')) {
      config.headers.set('X-User', 'pegawai_instansi');
    }
    if (!config.headers.has('X-Role')) {
      config.headers.set('X-Role', 'admin');
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Interseptor Response: Tangani error global dengan pesan Bahasa Indonesia yang edukatif
apiClient.interceptors.response.use(
  (response) => response,
  (error: AxiosError<ApiErrorDetail>) => {
    let userMessage = 'Terjadi kesalahan sistem yang tidak terduga.';
    let errorCode: string | undefined;
    let errorField: string | null = null;

    if (!error.response) {
      userMessage =
        'Tidak dapat terhubung ke server layanan data. Periksa koneksi jaringan atau pastikan server sedang aktif.';
    } else {
      const resolved = resolveStandardErrorMessage(
        error.response.data,
        error.response.status
      );
      userMessage = resolved.message;
      errorCode = resolved.errorCode;
      errorField = resolved.errorField ?? null;
    }

    // Tempelkan pesan yang telah dilokalisasi dan kode error ke objek error
    const localizedErr = error as unknown as LocalizedApiError;
    localizedErr.localizedMessage = userMessage;
    localizedErr.errorCode = errorCode;
    localizedErr.errorField = errorField;

    // Tampilkan toast error kecuali untuk polling background /health atau jika skipErrorToast aktif
    const reqUrl = error.config?.url || '';
    const skipToast = Boolean(error.config?.skipErrorToast);
    if (reqUrl !== '/health' && !skipToast) {
      showToast(userMessage, 'error');
    }

    return Promise.reject(error);
  }
);
