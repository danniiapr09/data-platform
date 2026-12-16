import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Database,
  Edit3,
  ExternalLink,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { AccessibleModalDialog } from '@/components/common/AccessibleModalDialog';
import { Button } from '@/components/common/Button';
import { showToast } from '@/components/common/Toast';
import {
  FormatFileBadge,
  ProcessingStatusBadge,
} from '@/components/common/StatusBadge';
import { BACKEND_CAPABILITIES } from '@/config/backendCapabilities';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import {
  deleteDataset,
  getDatasets,
  patchDatasetMeta,
  restoreDataset,
} from '@/services/datasetService';
import {
  DatasetListItem,
  DatasetListQueryParams,
  DatasetProcessingStatus,
} from '@/types/dataset';
import {
  formatDateTimeId,
  formatFileSizeId,
  formatNumberId,
  normalizeJenisLabel,
} from '@/utils/formatters';

const MAX_INSTANSI_LENGTH = 200; // Sesuai MetaUpdate.instansi_pengelola di backend/app/api/datasets.py
const MAX_DESKRIPSI_LENGTH = 1000; // Sesuai MetaUpdate.deskripsi di backend/app/api/datasets.py

export const CatalogPage: React.FC = () => {
  useDocumentTitle('Katalog Dataset');
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [jenisFilter, setJenisFilter] = useState<string>('ALL');
  const [includeDeleted, setIncludeDeleted] = useState<boolean>(false);
  const [pageSize, setPageSize] = useState<number>(20);
  const [currentPage, setCurrentPage] = useState<number>(1);

  // State modal konfirmasi soft delete (DELETE /datasets/{id})
  const [deletingDataset, setDeletingDataset] =
    useState<DatasetListItem | null>(null);
  const [restoringDatasetId, setRestoringDatasetId] = useState<number | null>(
    null
  );

  // Debounce pencarian server-side (~300 ms) agar tidak membanjiri API per ketukan
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  // State modal edit metadata katalog (B-08: PATCH /datasets/{id}/meta)
  const [editingMetaDataset, setEditingMetaDataset] =
    useState<DatasetListItem | null>(null);
  const [metaInstansi, setMetaInstansi] = useState<string>('');
  const [metaDeskripsi, setMetaDeskripsi] = useState<string>('');

  const openEditMetaModal = (ds: DatasetListItem) => {
    setEditingMetaDataset(ds);
    setMetaInstansi(ds.instansi_pengelola || '');
    setMetaDeskripsi(ds.deskripsi || '');
  };

  const updateMetaMutation = useMutation({
    mutationFn: (params: {
      datasetId: number;
      instansi_pengelola: string | null;
      deskripsi: string | null;
    }) =>
      patchDatasetMeta(params.datasetId, {
        instansi_pengelola: params.instansi_pengelola,
        deskripsi: params.deskripsi,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['datasets'] });
      showToast('Metadata dataset berhasil diperbarui.', 'success');
      setEditingMetaDataset(null);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (datasetId: number) => deleteDataset(datasetId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['datasets'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] }),
      ]);
      showToast(
        'Dataset berhasil dihapus sementara. Anda masih dapat memulihkannya dengan mengaktifkan opsi dataset terhapus.',
        'success'
      );
      setDeletingDataset(null);
    },
    onError: (err: unknown) => {
      const apiErr = err as {
        response?: { status?: number };
        localizedMessage?: string;
      };
      if (apiErr?.response?.status === 403) {
        showToast(
          'Anda tidak memiliki izin untuk menghapus dataset ini.',
          'error'
        );
      } else {
        showToast(
          apiErr?.localizedMessage || 'Gagal menghapus dataset.',
          'error'
        );
      }
      setDeletingDataset(null);
    },
  });

  const restoreMutation = useMutation({
    mutationFn: (datasetId: number) => restoreDataset(datasetId),
    onMutate: (datasetId) => {
      setRestoringDatasetId(datasetId);
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['datasets'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] }),
      ]);
      showToast('Dataset berhasil dipulihkan ke daftar aktif.', 'success');
    },
    onError: (err: unknown) => {
      const apiErr = err as {
        response?: { status?: number };
        localizedMessage?: string;
      };
      if (apiErr?.response?.status === 403) {
        showToast(
          'Anda tidak memiliki izin untuk memulihkan dataset ini.',
          'error'
        );
      } else {
        showToast(
          apiErr?.localizedMessage || 'Gagal memulihkan dataset.',
          'error'
        );
      }
    },
    onSettled: () => {
      setRestoringDatasetId(null);
    },
  });

  const queryParams = useMemo<DatasetListQueryParams>(
    () => ({
      limit: pageSize,
      offset: (currentPage - 1) * pageSize,
      search: debouncedSearch || undefined,
      status:
        statusFilter !== 'ALL'
          ? (statusFilter as DatasetProcessingStatus)
          : undefined,
      jenis: jenisFilter !== 'ALL' ? jenisFilter : undefined,
      include_deleted: includeDeleted,
    }),
    [
      pageSize,
      currentPage,
      debouncedSearch,
      statusFilter,
      jenisFilter,
      includeDeleted,
    ]
  );

  const {
    data: datasetsResponse,
    isLoading,
    isFetching,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['datasets', queryParams],
    queryFn: () => getDatasets(queryParams),
    placeholderData: keepPreviousData,
  });

  // Query referensi terpisah untuk daftar opsi dropdown Jenis agar tidak menyusut saat filter aktif
  const { data: jenisReferenceResponse } = useQuery({
    queryKey: ['datasets', 'jenis-options', includeDeleted],
    queryFn: () =>
      getDatasets({
        limit: 200,
        offset: 0,
        include_deleted: includeDeleted,
      }),
    staleTime: 1000 * 60,
  });

  const datasets = useMemo(
    () => datasetsResponse?.data ?? [],
    [datasetsResponse]
  );
  const totalDatasets = datasetsResponse?.total ?? 0;

  const errorMessage =
    (error as Error & { localizedMessage?: string })?.localizedMessage ||
    'Gagal memuat daftar katalog dataset dari server backend.';

  // Daftar opsi dropdown Jenis: dedup nilai mentah trim() untuk exact match backend,
  // tampilkan Title Case, dan tambahkan (raw) hanya jika ada variasi kapital berbeda dengan label sama.
  const jenisOptions = useMemo(() => {
    const sourceList = jenisReferenceResponse?.data ?? datasets;
    const rawSet = new Set<string>();
    for (const ds of sourceList) {
      const raw = (ds.jenis || '').trim();
      if (raw) rawSet.add(raw);
    }
    if (jenisFilter !== 'ALL' && jenisFilter.trim() !== '') {
      rawSet.add(jenisFilter.trim());
    }

    const labelCount = new Map<string, number>();
    for (const raw of rawSet) {
      const lbl = normalizeJenisLabel(raw);
      labelCount.set(lbl, (labelCount.get(lbl) ?? 0) + 1);
    }

    return Array.from(rawSet)
      .map((raw) => {
        const baseLabel = normalizeJenisLabel(raw);
        const hasDuplicateLabel = (labelCount.get(baseLabel) ?? 0) > 1;
        return {
          value: raw,
          label: hasDuplicateLabel ? `${baseLabel} (${raw})` : baseLabel,
        };
      })
      .sort((a, b) => a.label.localeCompare(b.label, 'id'));
  }, [jenisReferenceResponse, datasets, jenisFilter]);

  const totalPages = Math.max(1, Math.ceil(totalDatasets / pageSize));
  const safeCurrentPage = Math.min(currentPage, totalPages);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const handleResetFilters = () => {
    setSearchQuery('');
    setDebouncedSearch('');
    setStatusFilter('ALL');
    setJenisFilter('ALL');
    setIncludeDeleted(false);
    setCurrentPage(1);
  };

  const hasActiveFilter =
    searchQuery.trim() !== '' ||
    statusFilter !== 'ALL' ||
    jenisFilter !== 'ALL' ||
    includeDeleted;
  const hasServerFilter =
    debouncedSearch !== '' ||
    statusFilter !== 'ALL' ||
    jenisFilter !== 'ALL' ||
    includeDeleted;

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header Halaman */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-text-primary-light dark:text-text-primary-dark">
              Katalog Dataset
            </h1>
            <span className="px-3 py-1 rounded-full text-xs font-semibold tabular-numbers bg-brand-primary-light/10 dark:bg-brand-primary-dark/15 text-brand-primary-light dark:text-brand-primary-dark">
              {formatNumberId(totalDatasets, 0)} Dataset{' '}
              {hasServerFilter ? 'Ditemukan' : 'Terdaftar'}
            </span>
          </div>
          <p className="text-sm text-text-secondary-light dark:text-text-secondary-dark mt-1">
            Kelola, tinjau kualitas, dan analisis seluruh dataset terstruktur yang tersimpan di sistem registri.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Button
            variant="secondary"
            icon={<RefreshCw className={`w-4 h-4 ${isFetching ? 'animate-spin' : ''}`} />}
            onClick={() => refetch()}
            disabled={isFetching}
          >
            Segarkan
          </Button>
          <Button
            variant="primary"
            icon={<Plus className="w-4 h-4" />}
            onClick={() => navigate('/unggah')}
          >
            Unggah Dataset Baru
          </Button>
        </div>
      </div>

      {/* Penanganan Error Koneksi Backend */}
      {isError && (
        <div className="p-5 rounded-card bg-surface-light dark:bg-surface-dark border border-anomaly-danger-text-light/30 dark:border-anomaly-danger-text-dark/40 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-anomaly-danger-text-light dark:text-anomaly-danger-text-dark flex-shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-bold text-text-primary-light dark:text-text-primary-dark">
                Gagal Memuat Katalog Dataset
              </h3>
              <p className="text-sm text-text-secondary-light dark:text-text-secondary-dark mt-0.5">
                {errorMessage}
              </p>
            </div>
          </div>
          <Button
            variant="primary"
            icon={<RefreshCw className="w-4 h-4" />}
            onClick={() => refetch()}
          >
            Coba Lagi
          </Button>
        </div>
      )}

      {/* Bilah Pencarian & Filter Server-Side (F-05) */}
      <div className="p-4 rounded-card bg-surface-light dark:bg-surface-dark border border-border-light dark:border-border-dark space-y-3">
        <div className="flex flex-wrap items-center gap-4">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted-light dark:text-text-secondary-dark" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setCurrentPage(1);
            }}
            placeholder="Cari nama dataset..."
            aria-label="Cari nama dataset"
            className="w-full pl-10 pr-4 py-2 text-sm rounded-input border border-border-light dark:border-border-dark bg-canvas-light dark:bg-canvas-dark text-text-primary-light dark:text-text-primary-dark focus:outline-none focus:ring-2 focus:ring-brand-primary-light dark:focus:ring-brand-primary-dark min-h-control"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <label
              htmlFor="filter-status"
              className="text-xs font-medium text-text-secondary-light dark:text-text-secondary-dark"
            >
              Status:
            </label>
            <select
              id="filter-status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="px-3 py-2 text-sm rounded-input border border-border-light dark:border-border-dark bg-canvas-light dark:bg-canvas-dark text-text-primary-light dark:text-text-primary-dark focus:outline-none focus:ring-2 focus:ring-brand-primary-light dark:focus:ring-brand-primary-dark min-h-control"
            >
              <option value="ALL">Semua Status</option>
              <option value="uploaded">Uploaded</option>
              <option value="cleaned">Cleaned</option>
              <option value="forecasted">Forecasted</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label
              htmlFor="filter-jenis"
              className="text-xs font-medium text-text-secondary-light dark:text-text-secondary-dark"
            >
              Jenis:
            </label>
            <select
              id="filter-jenis"
              value={jenisFilter}
              onChange={(e) => {
                setJenisFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="px-3 py-2 text-sm rounded-input border border-border-light dark:border-border-dark bg-canvas-light dark:bg-canvas-dark text-text-primary-light dark:text-text-primary-dark focus:outline-none focus:ring-2 focus:ring-brand-primary-light dark:focus:ring-brand-primary-dark min-h-control"
            >
              <option value="ALL">Semua Kategori</option>
              {jenisOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <label
            htmlFor="toggle-include-deleted"
            className="inline-flex items-center gap-2 px-3 py-2 text-sm rounded-input border border-border-light dark:border-border-dark bg-canvas-light dark:bg-canvas-dark text-text-primary-light dark:text-text-primary-dark cursor-pointer select-none min-h-control"
          >
            <input
              id="toggle-include-deleted"
              type="checkbox"
              checked={includeDeleted}
              onChange={(e) => {
                setIncludeDeleted(e.target.checked);
                setCurrentPage(1);
              }}
              className="w-4 h-4 rounded-cell-input border-border-light dark:border-border-dark text-brand-primary-light focus:ring-brand-primary-light cursor-pointer"
            />
            <span className="text-xs font-medium text-text-secondary-light dark:text-text-secondary-dark">
              Sertakan dataset terhapus
            </span>
          </label>

          {hasActiveFilter && (
            <Button
              variant="secondary"
              icon={<X className="w-4 h-4" />}
              onClick={handleResetFilters}
            >
              Reset
            </Button>
          )}
        </div>
        </div>
      </div>

      {/* Tabel Katalog Dataset (F-04) */}
      {isLoading ? (
        <div className="p-12 rounded-card bg-surface-light dark:bg-surface-dark border border-border-light dark:border-border-dark text-center text-sm text-text-muted-light dark:text-text-secondary-dark">
          Memuat daftar katalog dataset...
        </div>
      ) : !isError && totalDatasets === 0 && !hasServerFilter ? (
        /* Kondisi Kosong (Empty State) jika belum ada dataset */
        <div className="p-12 rounded-card bg-surface-light dark:bg-surface-dark border border-border-light dark:border-border-dark text-center space-y-4">
          <div className="w-14 h-14 rounded-full bg-header-light dark:bg-header-dark text-brand-primary-light dark:text-brand-primary-dark mx-auto flex items-center justify-center">
            <UploadCloud className="w-7 h-7" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h3 className="text-base font-bold text-text-primary-light dark:text-text-primary-dark">
              Katalog Dataset Masih Kosong
            </h3>
            <p className="text-sm text-text-secondary-light dark:text-text-secondary-dark">
              Belum ada berkas data CSV atau Excel yang diunggah ke sistem. Unggah dataset pertama Anda untuk memulai.
            </p>
          </div>
          <div className="pt-2">
            <Button
              variant="primary"
              icon={<Plus className="w-4 h-4" />}
              onClick={() => navigate('/unggah')}
            >
              Unggah Dataset Pertama
            </Button>
          </div>
        </div>
      ) : datasets.length === 0 ? (
        <div className="p-10 rounded-card bg-surface-light dark:bg-surface-dark border border-border-light dark:border-border-dark text-center space-y-3">
          <p className="text-sm font-medium text-text-primary-light dark:text-text-primary-dark">
            Tidak ada dataset yang cocok dengan pencarian atau filter yang dipilih.
          </p>
          <Button variant="secondary" onClick={handleResetFilters}>
            Reset Pencarian & Filter
          </Button>
        </div>
      ) : (
        <div className="rounded-card bg-surface-light dark:bg-surface-dark border border-border-light dark:border-border-dark overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-header-light dark:bg-header-dark border-b border-border-light dark:border-border-dark text-xs font-bold uppercase tracking-wider text-text-secondary-light dark:text-text-secondary-dark sticky top-0">
                  <th className="py-3.5 px-5">Nama Dataset</th>
                  <th className="py-3.5 px-4">Jenis Data</th>
                  <th className="py-3.5 px-4">Dimensi Data</th>
                  <th className="py-3.5 px-4">Status Pemrosesan</th>
                  <th className="py-3.5 px-4">Anomali</th>
                  <th className="py-3.5 px-4">Tanggal Unggah</th>
                  <th className="py-3.5 px-5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-light dark:divide-border-dark text-sm">
                {datasets.map((ds) => {
                  const hasExtendedMeta =
                    BACKEND_CAPABILITIES.B08_CATALOG_EXTENDED_METADATA;
                  const isDeleted = Boolean(ds.deleted_at);
                  const isRestoringThis =
                    restoreMutation.isPending && restoringDatasetId === ds.id;

                  return (
                    <tr
                      key={ds.id}
                      className={`transition-colors ${
                        isDeleted
                          ? 'bg-anomaly-danger-bg-light/25 dark:bg-anomaly-danger-bg-dark/20'
                          : 'hover:bg-canvas-light dark:hover:bg-canvas-dark/50'
                      }`}
                    >
                      {/* Nama Dataset + Badge Format Berkas + Instansi/Deskripsi (B-08) */}
                      <td className="py-3.5 px-5 max-w-sm">
                        <div className="flex items-start gap-2.5">
                          <div className="p-2 rounded-button bg-header-light dark:bg-header-dark text-brand-primary-light dark:text-brand-primary-dark flex-shrink-0 mt-0.5">
                            <Database className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span
                                className={`font-mono font-semibold break-all ${
                                  isDeleted
                                    ? 'line-through text-text-secondary-light dark:text-text-secondary-dark'
                                    : 'text-text-primary-light dark:text-text-primary-dark'
                                }`}
                              >
                                {ds.nama}
                              </span>
                              <FormatFileBadge namaDataset={ds.nama} />
                              {isDeleted && (
                                <span
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-anomaly-danger-bg-light dark:bg-anomaly-danger-bg-dark text-anomaly-danger-text-light dark:text-anomaly-danger-text-dark border border-anomaly-danger-text-light/30 dark:border-anomaly-danger-text-dark/40"
                                  title={
                                    ds.deleted_at
                                      ? `Dihapus pada ${formatDateTimeId(ds.deleted_at)}`
                                      : 'Dataset terhapus'
                                  }
                                >
                                  <Trash2 className="w-3 h-3" aria-hidden="true" />
                                  <span>Terhapus</span>
                                </span>
                              )}
                              {hasExtendedMeta && ds.sheet_name && (
                                <span
                                  className="px-2 py-0.5 rounded-full text-[11px] font-mono bg-header-light dark:bg-header-dark text-text-secondary-light dark:text-text-secondary-dark border border-border-light dark:border-border-dark"
                                  title={`Nama sheet Excel: ${ds.sheet_name}`}
                                >
                                  {ds.sheet_name}
                                </span>
                              )}
                            </div>
                            {isDeleted && ds.deleted_at && (
                              <p className="text-xs font-mono text-anomaly-danger-text-light dark:text-anomaly-danger-text-dark">
                                Dihapus: {formatDateTimeId(ds.deleted_at)}
                              </p>
                            )}
                            {hasExtendedMeta && (
                              <div className="text-xs text-text-secondary-light dark:text-text-secondary-dark space-y-0.5">
                                <div className="flex items-center gap-1.5">
                                  <Building2 className="w-3.5 h-3.5 flex-shrink-0 text-text-muted-light dark:text-text-secondary-dark" />
                                  <span className="truncate">
                                    {ds.instansi_pengelola || '-'}
                                  </span>
                                </div>
                                {ds.deskripsi && (
                                  <p
                                    className="text-text-muted-light dark:text-text-secondary-dark truncate"
                                    title={ds.deskripsi}
                                  >
                                    {ds.deskripsi}
                                  </p>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Jenis Data (Kategori Semantik Ter-normalisasi) */}
                      <td className="py-3.5 px-4">
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-header-light dark:bg-header-dark text-text-secondary-light dark:text-text-secondary-dark border border-border-light dark:border-border-dark">
                          {normalizeJenisLabel(ds.jenis)}
                        </span>
                      </td>

                      {/* Dimensi Data (Di balik saklar B-08; fallback '-' saat null pada dataset lama) */}
                      <td className="py-3.5 px-4 font-mono text-sm text-text-secondary-light dark:text-text-secondary-dark tabular-numbers whitespace-nowrap">
                        {hasExtendedMeta && ds.dimensi ? (
                          <div>
                            <div className="font-semibold text-text-primary-light dark:text-text-primary-dark">
                              {formatNumberId(ds.dimensi.total_baris, 0)} baris
                            </div>
                            <div className="text-xs text-text-secondary-light dark:text-text-secondary-dark">
                              {ds.dimensi.total_kolom !== null &&
                              ds.dimensi.total_kolom !== undefined
                                ? `${formatNumberId(ds.dimensi.total_kolom, 0)} kolom`
                                : '- kolom'}
                              {' • '}
                              {ds.file_size
                                ? ds.file_size
                                : ds.file_size_bytes !== null &&
                                  ds.file_size_bytes !== undefined
                                ? formatFileSizeId(ds.file_size_bytes)
                                : '-'}
                            </div>
                          </div>
                        ) : (
                          <span>-</span>
                        )}
                      </td>

                      {/* Status Pemrosesan */}
                      <td className="py-3.5 px-4">
                        <ProcessingStatusBadge status={ds.status} />
                      </td>

                      {/* Status Anomali ('Belum diproses' untuk Uploaded; '-' saat B-08 false) */}
                      <td className="py-3.5 px-4 text-sm">
                        {ds.status === 'uploaded' ? (
                          <span className="text-text-secondary-light dark:text-text-secondary-dark italic">
                            Belum diproses
                          </span>
                        ) : hasExtendedMeta &&
                          ds.anomali_pending !== undefined &&
                          ds.anomali_pending !== null ? (
                          ds.anomali_pending > 0 ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold tabular-numbers bg-anomaly-warning-bg-light dark:bg-anomaly-warning-bg-dark text-anomaly-warning-text-light dark:text-anomaly-warning-text-dark">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              <span>
                                {formatNumberId(ds.anomali_pending, 0)} Pending
                              </span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-anomaly-success-bg-light dark:bg-anomaly-success-bg-dark text-anomaly-success-text-light dark:text-anomaly-success-text-dark">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>0 Bersih</span>
                            </span>
                          )
                        ) : (
                          <span className="font-mono text-text-secondary-light dark:text-text-secondary-dark">
                            -
                          </span>
                        )}
                      </td>

                      {/* Tanggal Unggah */}
                      <td className="py-3.5 px-4 font-mono text-sm text-text-secondary-light dark:text-text-secondary-dark whitespace-nowrap">
                        {formatDateTimeId(ds.uploaded_at)}
                      </td>

                      {/* Tombol Aksi Edit Metadata (B-08), Buka Workspace, Hapus / Pulihkan */}
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          {hasExtendedMeta && (
                            <Button
                              variant="secondary"
                              icon={<Edit3 className="w-4 h-4" />}
                              disabled={isDeleted}
                              onClick={() => openEditMetaModal(ds)}
                            >
                              Info
                            </Button>
                          )}
                          <Button
                            variant="secondary"
                            icon={<ExternalLink className="w-4 h-4" />}
                            disabled={isDeleted}
                            onClick={() =>
                              navigate(`/workspace/${ds.id}/data-struktur`)
                            }
                          >
                            Buka Workspace
                          </Button>
                          {isDeleted ? (
                            <Button
                              variant="primary"
                              icon={
                                isRestoringThis ? (
                                  <RefreshCw className="w-4 h-4 animate-spin" />
                                ) : (
                                  <RotateCcw className="w-4 h-4" />
                                )
                              }
                              disabled={restoreMutation.isPending}
                              onClick={() => restoreMutation.mutate(ds.id)}
                            >
                              {isRestoringThis ? 'Memulihkan...' : 'Pulihkan'}
                            </Button>
                          ) : (
                            <Button
                              variant="danger"
                              icon={<Trash2 className="w-4 h-4" />}
                              onClick={() => setDeletingDataset(ds)}
                            >
                              Hapus
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Kontrol Paginasi Server-Side */}
          <div className="px-5 py-3.5 bg-header-light/40 dark:bg-header-dark/40 border-t border-border-light dark:border-border-dark flex flex-wrap items-center justify-between gap-4 text-xs text-text-secondary-light dark:text-text-secondary-dark">
            <div className="flex items-center gap-2">
              <label htmlFor="page-size-select">Tampilkan:</label>
              <select
                id="page-size-select"
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setCurrentPage(1);
                }}
                className="px-2.5 py-1.5 text-sm rounded-input border border-border-light dark:border-border-dark bg-surface-light dark:bg-surface-dark text-text-primary-light dark:text-text-primary-dark min-h-control"
              >
                <option value={10}>10 baris</option>
                <option value={20}>20 baris</option>
                <option value={50}>50 baris</option>
              </select>
              <span className="tabular-numbers">
                per halaman (Total: {formatNumberId(totalDatasets, 0)}{' '}
                dataset)
              </span>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                icon={<ChevronLeft className="w-4 h-4" />}
                disabled={safeCurrentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              >
                Sebelumnya
              </Button>
              <span className="px-3 py-1.5 font-mono font-semibold text-sm tabular-numbers text-text-primary-light dark:text-text-primary-dark">
                {formatNumberId(safeCurrentPage, 0)} / {formatNumberId(totalPages, 0)}
              </span>
              <Button
                variant="secondary"
                icon={<ChevronRight className="w-4 h-4" />}
                disabled={safeCurrentPage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              >
                Selanjutnya
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Edit Metadata Dataset (B-08: PATCH /datasets/{id}/meta) */}
      <AccessibleModalDialog
        isOpen={Boolean(editingMetaDataset)}
        onClose={() => {
          if (!updateMetaMutation.isPending) {
            setEditingMetaDataset(null);
          }
        }}
        title="Ubah Metadata Dataset"
        subtitle={editingMetaDataset?.nama}
        maxWidthClassName="max-w-lg"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!editingMetaDataset) return;
            updateMetaMutation.mutate({
              datasetId: editingMetaDataset.id,
              instansi_pengelola: metaInstansi.trim() || null,
              deskripsi: metaDeskripsi.trim() || null,
            });
          }}
          className="space-y-4"
        >
          <div className="space-y-1.5">
            <label
              htmlFor="edit-meta-instansi"
              className="block text-xs font-bold uppercase tracking-wider text-text-secondary-light dark:text-text-secondary-dark"
            >
              Instansi Pengelola
            </label>
            <input
              id="edit-meta-instansi"
              type="text"
              maxLength={MAX_INSTANSI_LENGTH}
              value={metaInstansi}
              onChange={(e) => setMetaInstansi(e.target.value)}
              placeholder="Kosongkan untuk menghapus nilai instansi"
              className="w-full px-3.5 py-2 text-sm rounded-input border border-border-light dark:border-border-dark bg-canvas-light dark:bg-canvas-dark text-text-primary-light dark:text-text-primary-dark focus:outline-none focus:ring-2 focus:ring-brand-primary-light dark:focus:ring-brand-primary-dark min-h-control"
            />
            <p className="text-xs text-text-muted-light dark:text-text-secondary-dark tabular-numbers">
              Maksimal {formatNumberId(MAX_INSTANSI_LENGTH, 0)} karakter ({formatNumberId(metaInstansi.trim().length, 0)}/{formatNumberId(MAX_INSTANSI_LENGTH, 0)}).
            </p>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="edit-meta-deskripsi"
              className="block text-xs font-bold uppercase tracking-wider text-text-secondary-light dark:text-text-secondary-dark"
            >
              Deskripsi Singkat
            </label>
            <textarea
              id="edit-meta-deskripsi"
              rows={4}
              maxLength={MAX_DESKRIPSI_LENGTH}
              value={metaDeskripsi}
              onChange={(e) => setMetaDeskripsi(e.target.value)}
              placeholder="Kosongkan untuk menghapus deskripsi"
              className="w-full px-3.5 py-2 text-sm rounded-input border border-border-light dark:border-border-dark bg-canvas-light dark:bg-canvas-dark text-text-primary-light dark:text-text-primary-dark focus:outline-none focus:ring-2 focus:ring-brand-primary-light dark:focus:ring-brand-primary-dark resize-none"
            />
            <p className="text-xs text-text-muted-light dark:text-text-secondary-dark tabular-numbers">
              Maksimal {formatNumberId(MAX_DESKRIPSI_LENGTH, 0)} karakter ({formatNumberId(metaDeskripsi.trim().length, 0)}/{formatNumberId(MAX_DESKRIPSI_LENGTH, 0)}).
            </p>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-border-light dark:border-border-dark">
            <Button
              type="button"
              variant="secondary"
              disabled={updateMetaMutation.isPending}
              onClick={() => setEditingMetaDataset(null)}
            >
              Batal
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={updateMetaMutation.isPending}
            >
              {updateMetaMutation.isPending ? 'Menyimpan...' : 'Simpan Metadata'}
            </Button>
          </div>
        </form>
      </AccessibleModalDialog>

      {/* Modal Konfirmasi Soft Delete Dataset (DELETE /datasets/{id}) */}
      <AccessibleModalDialog
        isOpen={Boolean(deletingDataset)}
        onClose={() => {
          if (!deleteMutation.isPending) {
            setDeletingDataset(null);
          }
        }}
        title="Hapus Dataset Sementara"
        subtitle={deletingDataset?.nama}
        maxWidthClassName="max-w-md"
      >
        <div className="space-y-4">
          <div className="p-3.5 rounded-button bg-anomaly-warning-bg-light dark:bg-anomaly-warning-bg-dark border border-anomaly-warning-text-light/30 dark:border-anomaly-warning-text-dark/40 text-anomaly-warning-text-light dark:text-anomaly-warning-text-dark text-sm flex items-start gap-2.5">
            <AlertTriangle
              className="w-4 h-4 flex-shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <p className="leading-relaxed">
              Dataset{' '}
              <strong className="font-mono">{deletingDataset?.nama}</strong>{' '}
              akan disembunyikan dari katalog aktif. Data tetap tersimpan di
              server dan dapat dipulihkan kembali melalui opsi{' '}
              <strong>Sertakan dataset terhapus</strong>.
            </p>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-border-light dark:border-border-dark">
            <Button
              type="button"
              variant="secondary"
              disabled={deleteMutation.isPending}
              onClick={() => setDeletingDataset(null)}
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="danger"
              icon={
                deleteMutation.isPending ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <Trash2 className="w-4 h-4" />
                )
              }
              disabled={deleteMutation.isPending}
              onClick={() => {
                if (deletingDataset) {
                  deleteMutation.mutate(deletingDataset.id);
                }
              }}
            >
              {deleteMutation.isPending ? 'Menghapus...' : 'Hapus Dataset'}
            </Button>
          </div>
        </div>
      </AccessibleModalDialog>
    </div>
  );
};
