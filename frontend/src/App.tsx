import React, { Suspense, lazy } from 'react';
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  Outlet,
  useLocation,
} from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';

import { BACKEND_CAPABILITIES } from '@/config/backendCapabilities';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { MainLayout } from '@/layouts/MainLayout';
import { WorkspaceLayout } from '@/layouts/WorkspaceLayout';
import { ToastContainer } from '@/components/common/Toast';
import { AppErrorBoundary } from '@/components/common/AppErrorBoundary';

import { HomePage } from '@/pages/HomePage';
import { CatalogPage } from '@/pages/CatalogPage';
import { UploadPage } from '@/pages/UploadPage';
import { LoginPage } from '@/pages/LoginPage';
import { NotFoundPage } from '@/pages/NotFoundPage';

// Code splitting: seluruh tab Workspace dimuat secara lazy agar bundle awal tetap ringan (< 500 KB)
const DataStructureTab = lazy(() =>
  import('@/pages/workspace/DataStructureTab').then((m) => ({
    default: m.DataStructureTab,
  }))
);
const AnomalyEditorTab = lazy(() =>
  import('@/pages/workspace/AnomalyEditorTab').then((m) => ({
    default: m.AnomalyEditorTab,
  }))
);
const AnalyticsTab = lazy(() => import('@/pages/workspace/AnalyticsTab'));
const ForecastingTab = lazy(() => import('@/pages/workspace/ForecastingTab'));

const TabSuspenseFallback: React.FC<{ label: string }> = ({ label }) => (
  <div className="p-12 text-center text-sm text-text-secondary-light dark:text-text-secondary-dark">
    Memuat modul {label}...
  </div>
);

// Inisialisasi React Query Client terpusat (nonaktifkan retry otomatis untuk 401/403/404)
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: true,
      staleTime: 1000 * 30, // 30 detik
      retry: (failureCount, error) => {
        const status = (error as { response?: { status?: number } })?.response
          ?.status;
        if (status === 401 || status === 403 || status === 404) {
          return false;
        }
        return failureCount < 1;
      },
    },
  },
});

const ProtectedRoute: React.FC = () => {
  const { isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  if (!BACKEND_CAPABILITIES.B11_AUTH_ENDPOINTS) {
    return <Outlet />;
  }

  if (isLoading) {
    return (
      <div className="min-h-screen bg-canvas-light dark:bg-canvas-dark text-text-primary-light dark:text-text-primary-dark flex items-center justify-center p-6">
        <div className="p-6 rounded-card bg-surface-light dark:bg-surface-dark border border-border-light dark:border-border-dark flex items-center gap-3 text-sm text-text-secondary-light dark:text-text-secondary-dark">
          <RefreshCw
            className="w-5 h-5 animate-spin text-brand-primary-light dark:text-brand-primary-dark"
            aria-hidden="true"
          />
          <span>Memeriksa sesi masuk...</span>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <Outlet />;
};

export const App: React.FC = () => {
  return (
    <AppErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <AuthProvider>
            <Routes>
              {/* Rute Publik Autentikasi (F-32 / B-11) */}
              <Route path="/login" element={<LoginPage initialMode="login" />} />
              <Route
                path="/register"
                element={<LoginPage initialMode="register" />}
              />

              {/* Rute Terproteksi Aplikasi */}
              <Route element={<ProtectedRoute />}>
                {/* Rute Halaman Global dengan Sidebar Kiri */}
                <Route element={<MainLayout />}>
                  <Route path="/" element={<Navigate to="/beranda" replace />} />
                  <Route path="/beranda" element={<HomePage />} />
                  <Route path="/katalog" element={<CatalogPage />} />
                  <Route path="/unggah" element={<UploadPage />} />
                </Route>

                {/* Rute Workspace Dataset Layar Penuh (Full-Width) dengan 4 Tab */}
                <Route path="/workspace/:datasetId" element={<WorkspaceLayout />}>
                  <Route index element={<Navigate to="data-struktur" replace />} />
                  <Route
                    path="data-struktur"
                    element={
                      <Suspense fallback={<TabSuspenseFallback label="Data & Struktur" />}>
                        <DataStructureTab />
                      </Suspense>
                    }
                  />
                  <Route
                    path="review-anomali"
                    element={
                      <Suspense fallback={<TabSuspenseFallback label="Review Anomali & Editor" />}>
                        <AnomalyEditorTab />
                      </Suspense>
                    }
                  />
                  <Route
                    path="dashboard-analitik"
                    element={
                      <Suspense fallback={<TabSuspenseFallback label="Dashboard Analitik" />}>
                        <AnalyticsTab />
                      </Suspense>
                    }
                  />
                  <Route
                    path="peramalan-ekspor"
                    element={
                      <Suspense fallback={<TabSuspenseFallback label="Peramalan & Ekspor" />}>
                        <ForecastingTab />
                      </Suspense>
                    }
                  />
                  <Route path="*" element={<NotFoundPage />} />
                </Route>

                {/* Halaman 404 untuk rute tidak dikenal */}
                <Route element={<MainLayout />}>
                  <Route path="*" element={<NotFoundPage />} />
                </Route>
              </Route>
            </Routes>
            <ToastContainer />
          </AuthProvider>
        </BrowserRouter>
      </QueryClientProvider>
    </AppErrorBoundary>
  );
};

export default App;
