import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import {
  AlertCircle,
  Calendar,
  Check,
  Filter,
  Hash,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Type,
  X,
} from 'lucide-react';
import { Button } from '@/components/common/Button';
import { getColumnValues } from '@/services/analyticsService';
import {
  AnalyticsDataFilters,
  DataFilterRule,
  SelectableColumnInfo,
} from '@/types/analytics';
import { formatNumberId } from '@/utils/formatters';

export interface DataSlicerBarProps {
  datasetId: string;
  cleanVersion: number | null;
  columns: SelectableColumnInfo[];
  filters: AnalyticsDataFilters;
  onChangeFilters: (next: AnalyticsDataFilters) => void;
  onResetAll: () => void;
  totalRows?: number | null;
  filteredRows?: number | null;
  isFetching?: boolean;
}

type EditorMode = 'values' | 'range';

function formatFilterChipSummary(rule: DataFilterRule): string {
  const parts: string[] = [];

  if (Array.isArray(rule.in) && rule.in.length > 0) {
    if (rule.in.length <= 2) {
      parts.push(rule.in.map((v) => String(v)).join(', '));
    } else {
      parts.push(
        `${String(rule.in[0])}, ${String(rule.in[1])} +${rule.in.length - 2}`
      );
    }
  }

  const hasMin = rule.min !== undefined && rule.min !== null && rule.min !== '';
  const hasMax = rule.max !== undefined && rule.max !== null && rule.max !== '';
  if (hasMin && hasMax) {
    const lo =
      typeof rule.min === 'number' ? formatNumberId(rule.min, 2) : String(rule.min);
    const hi =
      typeof rule.max === 'number' ? formatNumberId(rule.max, 2) : String(rule.max);
    parts.push(`${lo} – ${hi}`);
  } else if (hasMin) {
    const lo =
      typeof rule.min === 'number' ? formatNumberId(rule.min, 2) : String(rule.min);
    parts.push(`≥ ${lo}`);
  } else if (hasMax) {
    const hi =
      typeof rule.max === 'number' ? formatNumberId(rule.max, 2) : String(rule.max);
    parts.push(`≤ ${hi}`);
  }

  if (rule.include_null === true) {
    if (parts.length > 0) {
      parts.push('+ kosong');
    } else {
      parts.push('Hanya nilai kosong');
    }
  } else if (rule.include_null === false && parts.length === 0) {
    parts.push('Tanpa nilai kosong');
  }

  return parts.join(' ');
}

/**
 * Bar Filter Isi Data untuk Dashboard Analitik (Tab 3)
 * - Mendukung filter multi-kolom (AND antar kolom, OR antar nilai di kolom sama).
 * - Mode Checklist Multi-Select (dengan pencarian server-side + opsi nilai kosong) dan
 *   Mode Rentang Min–Maks (dengan validasi min <= max).
 * - Mematuhi design-system.md (Light & Dark Mode, min-h-control >= 38px, teks >= 14px, tabular-nums).
 */
export const DataSlicerBar: React.FC<DataSlicerBarProps> = ({
  datasetId,
  cleanVersion,
  columns,
  filters,
  onChangeFilters,
  onResetAll,
  totalRows,
  filteredRows,
  isFetching = false,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);

  const [isColumnPickerOpen, setIsColumnPickerOpen] = useState(false);
  const [columnPickerSearch, setColumnPickerSearch] = useState('');
  const [editingColumn, setEditingColumn] = useState<string | null>(null);

  // State internal Popover Editor Filter Kolom
  const [valueSearchInput, setValueSearchInput] = useState('');
  const [debouncedValueSearch, setDebouncedValueSearch] = useState('');
  const [editorMode, setEditorMode] = useState<EditorMode>('values');
  const [hasUserPickedMode, setHasUserPickedMode] = useState(false);
  const [selectedValues, setSelectedValues] = useState<
    Array<string | number | boolean>
  >([]);
  const [minInput, setMinInput] = useState('');
  const [maxInput, setMaxInput] = useState('');
  const [includeNull, setIncludeNull] = useState<boolean>(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  const activeFilterEntries = useMemo(
    () =>
      Object.entries(filters).filter(([, rule]) => {
        if (!rule) return false;
        const hasIn = Array.isArray(rule.in) && rule.in.length > 0;
        const hasMin =
          rule.min !== undefined && rule.min !== null && rule.min !== '';
        const hasMax =
          rule.max !== undefined && rule.max !== null && rule.max !== '';
        const hasNullRule = typeof rule.include_null === 'boolean';
        return hasIn || hasMin || hasMax || hasNullRule;
      }),
    [filters]
  );

  const hasActiveFilters = activeFilterEntries.length > 0;

  // Debounce pencarian nilai unik kolom (~300 ms)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedValueSearch(valueSearchInput.trim());
    }, 300);
    return () => window.clearTimeout(timer);
  }, [valueSearchInput]);

  // Tutup dropdown/popover saat klik di luar atau tekan Esc
  useEffect(() => {
    if (!isColumnPickerOpen && !editingColumn) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsColumnPickerOpen(false);
        setEditingColumn(null);
      }
    };
    const handleMouseDown = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setIsColumnPickerOpen(false);
        setEditingColumn(null);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleMouseDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleMouseDown);
    };
  }, [isColumnPickerOpen, editingColumn]);

  // Query nilai unik / rentang kolom yang sedang dibuka di popover
  const {
    data: columnValuesData,
    isLoading: isValuesLoading,
    isFetching: isValuesFetching,
    error: valuesError,
    refetch: refetchValues,
  } = useQuery({
    queryKey: [
      'dataset-column-values',
      datasetId,
      cleanVersion,
      editingColumn,
      debouncedValueSearch,
    ],
    queryFn: ({ signal }) =>
      getColumnValues(
        datasetId,
        editingColumn!,
        {
          search: debouncedValueSearch || undefined,
          limit: 100,
        },
        signal
      ),
    enabled: Boolean(datasetId) && Boolean(editingColumn),
    placeholderData: keepPreviousData,
    staleTime: 1000 * 60,
  });

  const isNumericColumnType =
    columnValuesData?.tipe === 'integer' || columnValuesData?.tipe === 'float';
  const canUseChecklistForNumeric =
    isNumericColumnType &&
    !columnValuesData?.truncated &&
    (columnValuesData?.values?.length ?? 0) > 0;

  // Sesuaikan mode default popover saat respons kolom pertama kali dimuat
  useEffect(() => {
    if (!columnValuesData || hasUserPickedMode) return;
    const existing = editingColumn ? filters[editingColumn] : undefined;
    const existingHasRange =
      existing &&
      ((existing.min !== undefined && existing.min !== null && existing.min !== '') ||
        (existing.max !== undefined && existing.max !== null && existing.max !== ''));

    if (existingHasRange) {
      setEditorMode('range');
      return;
    }

    if (
      (columnValuesData.tipe === 'integer' || columnValuesData.tipe === 'float') &&
      (columnValuesData.truncated || columnValuesData.values.length === 0)
    ) {
      setEditorMode('range');
    } else {
      setEditorMode('values');
    }
  }, [columnValuesData, hasUserPickedMode, editingColumn, filters]);

  const openEditorForColumn = (colName: string) => {
    const existing = filters[colName];
    const existingHasRange =
      existing &&
      ((existing.min !== undefined && existing.min !== null && existing.min !== '') ||
        (existing.max !== undefined && existing.max !== null && existing.max !== ''));

    setIsColumnPickerOpen(false);
    setColumnPickerSearch('');
    setEditingColumn(colName);
    setValueSearchInput('');
    setDebouncedValueSearch('');
    setValidationError(null);
    setHasUserPickedMode(Boolean(existingHasRange));
    setEditorMode(existingHasRange ? 'range' : 'values');
    setSelectedValues(Array.isArray(existing?.in) ? [...existing.in] : []);
    setMinInput(
      existing?.min !== undefined && existing?.min !== null
        ? String(existing.min)
        : ''
    );
    setMaxInput(
      existing?.max !== undefined && existing?.max !== null
        ? String(existing.max)
        : ''
    );
    setIncludeNull(Boolean(existing?.include_null));
  };

  const handleRemoveSingleFilter = (colName: string) => {
    const next = { ...filters };
    delete next[colName];
    onChangeFilters(next);
    if (editingColumn === colName) {
      setEditingColumn(null);
    }
  };

  const handleToggleValue = (val: string | number | boolean) => {
    setValidationError(null);
    setSelectedValues((prev) => {
      const exists = prev.some((item) => item === val);
      if (exists) {
        return prev.filter((item) => item !== val);
      }
      return [...prev, val];
    });
  };

  const handleSelectAllVisibleValues = () => {
    if (!columnValuesData?.values) return;
    setValidationError(null);
    setSelectedValues((prev) => {
      const next = [...prev];
      for (const item of columnValuesData.values) {
        if (!next.some((v) => v === item.value)) {
          next.push(item.value);
        }
      }
      return next;
    });
  };

  const handleClearValuesSelection = () => {
    setValidationError(null);
    setSelectedValues([]);
    setIncludeNull(false);
  };

  const handleApplyColumnFilter = () => {
    if (!editingColumn) return;
    setValidationError(null);

    if (editorMode === 'range') {
      const rawMin = minInput.trim();
      const rawMax = maxInput.trim();

      if (rawMin === '' && rawMax === '' && !includeNull) {
        setValidationError(
          'Masukkan minimal batas Minimum atau Maksimum, atau centang Sertakan nilai kosong.'
        );
        return;
      }

      const parsedMin = rawMin !== '' ? Number(rawMin) : null;
      const parsedMax = rawMax !== '' ? Number(rawMax) : null;

      if (rawMin !== '' && (parsedMin === null || Number.isNaN(parsedMin))) {
        setValidationError('Nilai Minimum harus berupa angka yang valid.');
        return;
      }
      if (rawMax !== '' && (parsedMax === null || Number.isNaN(parsedMax))) {
        setValidationError('Nilai Maksimum harus berupa angka yang valid.');
        return;
      }
      if (
        parsedMin !== null &&
        parsedMax !== null &&
        parsedMin > parsedMax
      ) {
        setValidationError(
          'Nilai Minimum tidak boleh lebih besar dari nilai Maksimum.'
        );
        return;
      }

      const rule: DataFilterRule = {};
      if (parsedMin !== null) rule.min = parsedMin;
      if (parsedMax !== null) rule.max = parsedMax;
      if (columnValuesData?.has_null) {
        rule.include_null = includeNull;
      }

      onChangeFilters({
        ...filters,
        [editingColumn]: rule,
      });
      setEditingColumn(null);
      return;
    }

    // Mode Checklist Multi-Select
    if (selectedValues.length === 0 && !includeNull) {
      setValidationError(
        'Pilih minimal satu nilai atau centang Sertakan nilai kosong.'
      );
      return;
    }

    const rule: DataFilterRule = {};
    if (selectedValues.length > 0) {
      rule.in = selectedValues;
    }
    if (columnValuesData?.has_null || includeNull) {
      rule.include_null = includeNull;
    } else {
      rule.include_null = false;
    }

    onChangeFilters({
      ...filters,
      [editingColumn]: rule,
    });
    setEditingColumn(null);
  };

  const filteredPickerColumns = useMemo(() => {
    const q = columnPickerSearch.trim().toLowerCase();
    if (!q) return columns;
    return columns.filter((c) => c.name.toLowerCase().includes(q));
  }, [columns, columnPickerSearch]);

  const valuesErrorMessage = valuesError
    ? (valuesError as Error & { localizedMessage?: string })
        ?.localizedMessage || 'Gagal memuat daftar nilai kolom dari server.'
    : null;

  const isZeroRows = hasActiveFilters && filteredRows === 0;

  return (
    <div
      ref={containerRef}
      className="relative rounded-card bg-surface-light dark:bg-surface-dark border border-border-light dark:border-border-dark p-3.5 space-y-3"
    >
      {/* Baris Utama: Label Filter Isi Data + Chip Aktif + Tombol Tambah & Reset */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
          <div className="inline-flex items-center gap-2 text-sm font-semibold text-text-primary-light dark:text-text-primary-dark pr-1">
            <SlidersHorizontal
              className="w-4 h-4 text-brand-primary-light dark:text-brand-primary-dark flex-shrink-0"
              aria-hidden="true"
            />
            <span>Filter Isi Data</span>
          </div>

          {/* Chip Filter Aktif */}
          {activeFilterEntries.map(([colName, rule]) => {
            const summary = formatFilterChipSummary(rule);
            const isEditingThis = editingColumn === colName;
            return (
              <div
                key={colName}
                className={`inline-flex items-center gap-1 rounded-full border text-sm transition-colors ${
                  isEditingThis
                    ? 'bg-brand-primary-light/15 dark:bg-brand-primary-dark/20 border-brand-primary-light dark:border-brand-primary-dark text-brand-primary-light dark:text-brand-primary-dark'
                    : 'bg-header-light dark:bg-header-dark border-border-light dark:border-border-dark text-text-primary-light dark:text-text-primary-dark'
                }`}
              >
                <button
                  type="button"
                  onClick={() => openEditorForColumn(colName)}
                  title={`Ubah filter kolom ${colName}`}
                  className="inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1.5 min-h-control rounded-l-full hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary-light dark:focus-visible:ring-brand-primary-dark"
                >
                  <span className="font-mono font-semibold">{colName}:</span>
                  <span className="font-mono tabular-numbers max-w-[220px] truncate">
                    {summary}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handleRemoveSingleFilter(colName)}
                  aria-label={`Hapus filter kolom ${colName}`}
                  title={`Hapus filter kolom ${colName}`}
                  className="inline-flex items-center justify-center pr-2.5 pl-1 py-1.5 min-h-control rounded-r-full text-text-secondary-light dark:text-text-secondary-dark hover:text-anomaly-danger-text-light dark:hover:text-anomaly-danger-text-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary-light dark:focus-visible:ring-brand-primary-dark"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            );
          })}

          {/* Tombol Tambah Filter */}
          <div className="relative">
            <Button
              type="button"
              variant="secondary"
              icon={<Plus className="w-4 h-4" />}
              onClick={() => {
                setEditingColumn(null);
                setIsColumnPickerOpen((prev) => !prev);
              }}
              disabled={columns.length === 0}
              aria-expanded={isColumnPickerOpen}
            >
              Tambah Filter
            </Button>

            {/* Dropdown Pemilih Kolom */}
            {isColumnPickerOpen && (
              <div
                role="dialog"
                aria-label="Pilih kolom untuk difilter"
                className="absolute left-0 top-full mt-2 z-30 w-80 rounded-card bg-surface-light dark:bg-surface-dark border border-border-light dark:border-border-dark shadow-lg p-3 space-y-2.5"
              >
                <div className="relative">
                  <Search
                    className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-text-muted-light dark:text-text-secondary-dark pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={columnPickerSearch}
                    onChange={(e) => setColumnPickerSearch(e.target.value)}
                    placeholder="Cari nama kolom..."
                    aria-label="Cari nama kolom untuk difilter"
                    autoFocus
                    className="w-full pl-9 pr-3 py-2 text-sm rounded-input border border-border-light dark:border-border-dark bg-canvas-light dark:bg-canvas-dark text-text-primary-light dark:text-text-primary-dark focus:outline-none focus:ring-2 focus:ring-brand-primary-light dark:focus:ring-brand-primary-dark min-h-control"
                  />
                </div>

                <div className="max-h-64 overflow-y-auto divide-y divide-border-light/60 dark:divide-border-dark/60">
                  {filteredPickerColumns.length === 0 ? (
                    <p className="py-4 text-center text-sm text-text-muted-light dark:text-text-secondary-dark">
                      Kolom tidak ditemukan.
                    </p>
                  ) : (
                    filteredPickerColumns.map((col) => {
                      const isAlreadyFiltered = Boolean(filters[col.name]);
                      return (
                        <button
                          key={col.name}
                          type="button"
                          onClick={() => openEditorForColumn(col.name)}
                          className="w-full flex items-center justify-between gap-2 px-2.5 py-2 text-left text-sm hover:bg-header-light dark:hover:bg-header-dark transition-colors min-h-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary-light dark:focus-visible:ring-brand-primary-dark"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {col.kind === 'time' ? (
                              <Calendar
                                className="w-3.5 h-3.5 text-brand-violet flex-shrink-0"
                                aria-hidden="true"
                              />
                            ) : col.kind === 'numeric' ? (
                              <Hash
                                className="w-3.5 h-3.5 text-brand-primary-light dark:text-brand-primary-dark flex-shrink-0"
                                aria-hidden="true"
                              />
                            ) : (
                              <Type
                                className="w-3.5 h-3.5 text-brand-cyan flex-shrink-0"
                                aria-hidden="true"
                              />
                            )}
                            <span className="font-mono text-sm text-text-primary-light dark:text-text-primary-dark truncate">
                              {col.name}
                            </span>
                          </div>
                          {isAlreadyFiltered && (
                            <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-brand-primary-light/15 dark:bg-brand-primary-dark/20 text-brand-primary-light dark:text-brand-primary-dark flex-shrink-0">
                              Aktif
                            </span>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          {!hasActiveFilters && (
            <span className="text-sm text-text-muted-light dark:text-text-secondary-dark">
              Belum ada filter aktif — menampilkan seluruh baris data bersih.
            </span>
          )}
        </div>

        {/* Tombol Reset Semua Filter */}
        {hasActiveFilters && (
          <Button
            type="button"
            variant="secondary"
            icon={<RotateCcw className="w-4 h-4" />}
            onClick={() => {
              setEditingColumn(null);
              setIsColumnPickerOpen(false);
              onResetAll();
            }}
          >
            Reset Semua Filter
          </Button>
        )}
      </div>

      {/* Banner Jumlah Baris Tersaring saat Filter Aktif */}
      {hasActiveFilters && (
        <div
          role="status"
          className={`px-3.5 py-2.5 rounded-button border flex flex-wrap items-center justify-between gap-2 text-sm ${
            isZeroRows
              ? 'bg-anomaly-warning-bg-light dark:bg-anomaly-warning-bg-dark border-anomaly-warning-text-light/30 dark:border-anomaly-warning-text-dark/40 text-anomaly-warning-text-light dark:text-anomaly-warning-text-dark'
              : 'bg-header-light/70 dark:bg-header-dark/70 border-border-light dark:border-border-dark text-text-primary-light dark:text-text-primary-dark'
          }`}
        >
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
            <span>
              Menampilkan{' '}
              <strong className="font-mono tabular-numbers">
                {filteredRows !== null && filteredRows !== undefined
                  ? formatNumberId(filteredRows, 0)
                  : '-'}
              </strong>{' '}
              dari{' '}
              <strong className="font-mono tabular-numbers">
                {totalRows !== null && totalRows !== undefined
                  ? formatNumberId(totalRows, 0)
                  : '-'}
              </strong>{' '}
              baris
            </span>
            {isFetching && (
              <RefreshCw
                className="w-3.5 h-3.5 animate-spin text-text-secondary-light dark:text-text-secondary-dark"
                aria-hidden="true"
              />
            )}
          </div>
          <span className="text-xs text-text-secondary-light dark:text-text-secondary-dark">
            {formatNumberId(activeFilterEntries.length, 0)} kolom difilter
          </span>
        </div>
      )}

      {/* Popover Editor Filter untuk Kolom yang Sedang Dipilih */}
      {editingColumn && (
        <div
          role="dialog"
          aria-label={`Atur filter untuk kolom ${editingColumn}`}
          className="mt-2 rounded-card bg-canvas-light dark:bg-canvas-dark border border-brand-primary-light/50 dark:border-brand-primary-dark/50 shadow-lg p-4 space-y-3.5 max-w-xl"
        >
          {/* Header Popover */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-light dark:border-border-dark pb-2.5">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-text-primary-light dark:text-text-primary-dark">
                  Filter Kolom:{' '}
                  <span className="font-mono text-brand-primary-light dark:text-brand-primary-dark">
                    {editingColumn}
                  </span>
                </h3>
                {columnValuesData?.tipe && (
                  <span className="px-2 py-0.5 rounded-full text-xs font-mono bg-header-light dark:bg-header-dark border border-border-light dark:border-border-dark text-text-secondary-light dark:text-text-secondary-dark">
                    {columnValuesData.tipe}
                  </span>
                )}
              </div>
              {columnValuesData && (
                <p className="text-xs text-text-secondary-light dark:text-text-secondary-dark mt-0.5 tabular-numbers">
                  Total nilai unik: {formatNumberId(columnValuesData.total_unik, 0)}
                  {isNumericColumnType &&
                    columnValuesData.min !== null &&
                    columnValuesData.min !== undefined &&
                    columnValuesData.max !== null &&
                    columnValuesData.max !== undefined && (
                      <>
                        {' '}
                        • Rentang data: {formatNumberId(columnValuesData.min, 2)}{' '}
                        – {formatNumberId(columnValuesData.max, 2)}
                      </>
                    )}
                </p>
              )}
            </div>

            <div className="flex items-center gap-2">
              {/* Toggle Pilih Nilai | Rentang untuk kolom numerik dengan nilai unik sedikit */}
              {canUseChecklistForNumeric && (
                <div
                  role="tablist"
                  aria-label="Mode filter numerik"
                  className="inline-flex p-0.5 rounded-button bg-header-light dark:bg-header-dark border border-border-light dark:border-border-dark"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={editorMode === 'values'}
                    onClick={() => {
                      setHasUserPickedMode(true);
                      setEditorMode('values');
                      setValidationError(null);
                    }}
                    className={`px-3 py-1.5 text-sm font-semibold rounded-button transition-colors min-h-control ${
                      editorMode === 'values'
                        ? 'bg-surface-light dark:bg-surface-dark text-brand-primary-light dark:text-brand-primary-dark shadow-sm'
                        : 'text-text-secondary-light dark:text-text-secondary-dark'
                    }`}
                  >
                    Pilih Nilai
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={editorMode === 'range'}
                    onClick={() => {
                      setHasUserPickedMode(true);
                      setEditorMode('range');
                      setValidationError(null);
                    }}
                    className={`px-3 py-1.5 text-sm font-semibold rounded-button transition-colors min-h-control ${
                      editorMode === 'range'
                        ? 'bg-surface-light dark:bg-surface-dark text-brand-primary-light dark:text-brand-primary-dark shadow-sm'
                        : 'text-text-secondary-light dark:text-text-secondary-dark'
                    }`}
                  >
                    Rentang
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => setEditingColumn(null)}
                aria-label="Tutup panel filter kolom"
                className="inline-flex items-center justify-center p-2 rounded-button text-text-secondary-light dark:text-text-secondary-dark hover:bg-header-light dark:hover:bg-header-dark min-h-control min-w-[38px]"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Konten Popover: Loading / Error / Mode Checklist / Mode Rentang */}
          {isValuesLoading && !columnValuesData ? (
            <div className="py-6 flex items-center justify-center gap-2 text-sm text-text-secondary-light dark:text-text-secondary-dark">
              <RefreshCw className="w-4 h-4 animate-spin" aria-hidden="true" />
              <span>Memuat daftar nilai kolom...</span>
            </div>
          ) : valuesErrorMessage ? (
            <div className="p-3.5 rounded-button bg-anomaly-danger-bg-light dark:bg-anomaly-danger-bg-dark border border-anomaly-danger-text-light/30 dark:border-anomaly-danger-text-dark/40 text-anomaly-danger-text-light dark:text-anomaly-danger-text-dark text-sm space-y-2">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                <span>{valuesErrorMessage}</span>
              </div>
              <Button
                type="button"
                variant="secondary"
                icon={<RefreshCw className="w-4 h-4" />}
                onClick={() => refetchValues()}
              >
                Coba Lagi
              </Button>
            </div>
          ) : editorMode === 'range' ? (
            /* MODE RENTANG MIN - MAKS */
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label
                    htmlFor="slicer-range-min"
                    className="block text-xs font-bold uppercase tracking-wider text-text-secondary-light dark:text-text-secondary-dark"
                  >
                    Minimum
                  </label>
                  <input
                    id="slicer-range-min"
                    type="number"
                    step="any"
                    value={minInput}
                    onChange={(e) => {
                      setMinInput(e.target.value);
                      setValidationError(null);
                    }}
                    placeholder={
                      columnValuesData?.min !== null &&
                      columnValuesData?.min !== undefined
                        ? String(columnValuesData.min)
                        : 'Batas bawah'
                    }
                    className="w-full px-3 py-2 text-sm font-mono tabular-numbers rounded-input border border-border-light dark:border-border-dark bg-surface-light dark:bg-surface-dark text-text-primary-light dark:text-text-primary-dark focus:outline-none focus:ring-2 focus:ring-brand-primary-light dark:focus:ring-brand-primary-dark min-h-control"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="slicer-range-max"
                    className="block text-xs font-bold uppercase tracking-wider text-text-secondary-light dark:text-text-secondary-dark"
                  >
                    Maksimum
                  </label>
                  <input
                    id="slicer-range-max"
                    type="number"
                    step="any"
                    value={maxInput}
                    onChange={(e) => {
                      setMaxInput(e.target.value);
                      setValidationError(null);
                    }}
                    placeholder={
                      columnValuesData?.max !== null &&
                      columnValuesData?.max !== undefined
                        ? String(columnValuesData.max)
                        : 'Batas atas'
                    }
                    className="w-full px-3 py-2 text-sm font-mono tabular-numbers rounded-input border border-border-light dark:border-border-dark bg-surface-light dark:bg-surface-dark text-text-primary-light dark:text-text-primary-dark focus:outline-none focus:ring-2 focus:ring-brand-primary-light dark:focus:ring-brand-primary-dark min-h-control"
                  />
                </div>
              </div>

              {columnValuesData?.has_null && (
                <label className="inline-flex items-center gap-2 text-sm text-text-primary-light dark:text-text-primary-dark cursor-pointer min-h-control">
                  <input
                    type="checkbox"
                    checked={includeNull}
                    onChange={(e) => {
                      setIncludeNull(e.target.checked);
                      setValidationError(null);
                    }}
                    className="w-4 h-4 rounded accent-brand-primary-light dark:accent-brand-primary-dark"
                  />
                  <span>Sertakan nilai kosong (null)</span>
                </label>
              )}
            </div>
          ) : (
            /* MODE CHECKLIST MULTI-SELECT */
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[200px]">
                  <Search
                    className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-text-muted-light dark:text-text-secondary-dark pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={valueSearchInput}
                    onChange={(e) => setValueSearchInput(e.target.value)}
                    placeholder="Cari nilai dalam kolom..."
                    aria-label="Cari nilai dalam kolom"
                    className="w-full pl-9 pr-3 py-2 text-sm rounded-input border border-border-light dark:border-border-dark bg-surface-light dark:bg-surface-dark text-text-primary-light dark:text-text-primary-dark focus:outline-none focus:ring-2 focus:ring-brand-primary-light dark:focus:ring-brand-primary-dark min-h-control"
                  />
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={handleSelectAllVisibleValues}
                >
                  Pilih Semua
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={handleClearValuesSelection}
                >
                  Kosongkan
                </Button>
              </div>

              {columnValuesData?.truncated && (
                <p className="text-xs text-text-secondary-light dark:text-text-secondary-dark">
                  Menampilkan hingga 100 nilai teratas dari{' '}
                  <strong className="font-mono tabular-numbers">
                    {formatNumberId(columnValuesData.total_unik, 0)}
                  </strong>{' '}
                  nilai unik. Gunakan kotak pencarian untuk mencari nilai lainnya.
                </p>
              )}

              <div className="max-h-56 overflow-y-auto rounded-input border border-border-light dark:border-border-dark bg-surface-light dark:bg-surface-dark divide-y divide-border-light/60 dark:divide-border-dark/60">
                {isValuesFetching && (
                  <div className="px-3 py-1.5 text-xs text-text-muted-light dark:text-text-secondary-dark flex items-center gap-1.5 bg-header-light/50 dark:bg-header-dark/50">
                    <RefreshCw className="w-3 h-3 animate-spin" />
                    <span>Menyaring daftar nilai...</span>
                  </div>
                )}

                {columnValuesData && columnValuesData.values.length === 0 ? (
                  <p className="p-4 text-center text-sm text-text-muted-light dark:text-text-secondary-dark">
                    Tidak ada nilai yang cocok dengan pencarian.
                  </p>
                ) : (
                  (columnValuesData?.values || []).map((item) => {
                    const isChecked = selectedValues.some(
                      (v) => v === item.value
                    );
                    const displayLabel =
                      typeof item.value === 'boolean'
                        ? item.value
                          ? 'Benar (true)'
                          : 'Salah (false)'
                        : String(item.value);
                    return (
                      <label
                        key={String(item.value)}
                        className="flex items-center justify-between gap-3 px-3 py-2 text-sm cursor-pointer hover:bg-header-light/60 dark:hover:bg-header-dark/60 min-h-control"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => handleToggleValue(item.value)}
                            className="w-4 h-4 rounded accent-brand-primary-light dark:accent-brand-primary-dark flex-shrink-0"
                          />
                          <span className="font-mono text-sm text-text-primary-light dark:text-text-primary-dark truncate">
                            {displayLabel}
                          </span>
                        </div>
                        <span className="px-2 py-0.5 rounded-full text-xs font-mono tabular-numbers bg-header-light dark:bg-header-dark text-text-secondary-light dark:text-text-secondary-dark flex-shrink-0">
                          {formatNumberId(item.count, 0)}
                        </span>
                      </label>
                    );
                  })
                )}
              </div>

              {columnValuesData?.has_null && (
                <label className="inline-flex items-center gap-2 text-sm text-text-primary-light dark:text-text-primary-dark cursor-pointer min-h-control">
                  <input
                    type="checkbox"
                    checked={includeNull}
                    onChange={(e) => {
                      setIncludeNull(e.target.checked);
                      setValidationError(null);
                    }}
                    className="w-4 h-4 rounded accent-brand-primary-light dark:accent-brand-primary-dark"
                  />
                  <span>Sertakan nilai kosong (null)</span>
                </label>
              )}
            </div>
          )}

          {/* Pesan Validasi Lokal */}
          {validationError && (
            <p
              role="alert"
              className="text-sm font-medium text-anomaly-danger-text-light dark:text-anomaly-danger-text-dark flex items-center gap-1.5"
            >
              <AlertCircle className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
              <span>{validationError}</span>
            </p>
          )}

          {/* Footer Aksi Popover */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border-light dark:border-border-dark">
            <div>
              {filters[editingColumn] && (
                <Button
                  type="button"
                  variant="danger"
                  onClick={() => handleRemoveSingleFilter(editingColumn)}
                >
                  Hapus Filter Kolom
                </Button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setEditingColumn(null)}
              >
                Batal
              </Button>
              <Button
                type="button"
                variant="primary"
                icon={<Check className="w-4 h-4" />}
                onClick={handleApplyColumnFilter}
                disabled={isValuesLoading || Boolean(valuesErrorMessage)}
              >
                Terapkan Filter
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
