import React, { useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  LogIn,
  Mail,
  RefreshCw,
  ShieldCheck,
  User,
  UserPlus,
} from 'lucide-react';
import { BackendStatusBadge } from '@/components/common/BackendStatusBadge';
import { Button } from '@/components/common/Button';
import { ThemeToggle } from '@/components/common/ThemeToggle';
import { showToast } from '@/components/common/Toast';
import { BACKEND_CAPABILITIES } from '@/config/backendCapabilities';
import { useAuth } from '@/context/AuthContext';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { loginUser, registerUser } from '@/services/authService';
import { LocalizedApiError } from '@/types/api';

type AuthFormMode = 'login' | 'register';

interface LoginPageProps {
  initialMode?: AuthFormMode;
}

const STANDARD_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_NAMA_LENGTH = 2;
const MAX_NAMA_LENGTH = 100;
const MAX_EMAIL_LENGTH = 150;
const MAX_INSTANSI_LENGTH = 200;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;

interface LocationState {
  from?: {
    pathname?: string;
    search?: string;
    hash?: string;
  };
}

function resolveSafeRedirectPath(state: LocationState | null): string {
  const fromPath = state?.from?.pathname;
  if (
    !fromPath ||
    !fromPath.startsWith('/') ||
    fromPath.startsWith('//') ||
    fromPath === '/login' ||
    fromPath === '/register'
  ) {
    return '/beranda';
  }
  const search = state?.from?.search || '';
  const hash = state?.from?.hash || '';
  return `${fromPath}${search}${hash}`;
}

export const LoginPage: React.FC<LoginPageProps> = ({
  initialMode = 'login',
}) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { isAuthenticated, isLoading, setAuthenticatedUser } = useAuth();

  const [mode, setMode] = useState<AuthFormMode>(initialMode);
  useDocumentTitle(mode === 'register' ? 'Daftar Akun Baru' : 'Masuk');

  // Sinkronkan mode bila rute berpindah antara /login dan /register
  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  // State form Login
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  // State form Register
  const [regNama, setRegNama] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regInstansi, setRegInstansi] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [showRegConfirmPassword, setShowRegConfirmPassword] = useState(false);

  // State umpan balik form
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  const redirectTarget = resolveSafeRedirectPath(
    (location.state as LocationState | null) ?? null
  );

  // Jika B-11 tidak aktif atau pengguna sudah login, arahkan langsung ke aplikasi
  if (!BACKEND_CAPABILITIES.B11_AUTH_ENDPOINTS) {
    return <Navigate to="/beranda" replace />;
  }

  if (isLoading) {
    return (
      <div className="min-h-screen bg-canvas-light dark:bg-canvas-dark text-text-primary-light dark:text-text-primary-dark flex flex-col items-center justify-center p-6">
        <div className="p-6 rounded-card bg-surface-light dark:bg-surface-dark border border-border-light dark:border-border-dark flex items-center gap-3 text-sm text-text-secondary-light dark:text-text-secondary-dark">
          <RefreshCw
            className="w-5 h-5 animate-spin text-brand-primary-light dark:text-brand-primary-dark"
            aria-hidden="true"
          />
          <span>Memeriksa sesi autentikasi...</span>
        </div>
      </div>
    );
  }

  if (isAuthenticated) {
    return <Navigate to={redirectTarget} replace />;
  }

  const switchMode = (nextMode: AuthFormMode) => {
    setMode(nextMode);
    setFieldErrors({});
    setServerError(null);
    if (nextMode === 'register') {
      setSuccessNotice(null);
    }
    const targetPath = nextMode === 'register' ? '/register' : '/login';
    if (location.pathname !== targetPath) {
      navigate(targetPath, { replace: true, state: location.state });
    }
  };

  const clearFieldError = (field: string) => {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
    if (serverError) setServerError(null);
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);
    setSuccessNotice(null);

    const errors: Record<string, string> = {};
    const trimmedEmail = loginEmail.trim();

    if (!trimmedEmail) {
      errors.loginEmail = 'Alamat email wajib diisi.';
    } else if (!STANDARD_EMAIL_REGEX.test(trimmedEmail)) {
      errors.loginEmail = 'Format alamat email tidak valid.';
    }

    if (!loginPassword) {
      errors.loginPassword = 'Kata sandi wajib diisi.';
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);
    try {
      const res = await loginUser({
        email: trimmedEmail,
        password: loginPassword,
      });
      setAuthenticatedUser(res.user);
      showToast(`Selamat datang, ${res.user.nama}.`, 'success');
      navigate(redirectTarget, { replace: true });
    } catch (err: unknown) {
      const apiErr = err as LocalizedApiError;
      const msg =
        apiErr?.localizedMessage ||
        'Gagal masuk ke dalam sistem. Periksa kembali email dan kata sandi Anda.';
      setServerError(msg);
      if (apiErr?.errorField === 'email') {
        setFieldErrors({ loginEmail: msg });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);
    setSuccessNotice(null);

    const errors: Record<string, string> = {};
    const trimmedNama = regNama.trim();
    const trimmedEmail = regEmail.trim();
    const trimmedInstansi = regInstansi.trim();

    if (trimmedNama.length < MIN_NAMA_LENGTH) {
      errors.regNama = `Nama lengkap wajib diisi minimal ${MIN_NAMA_LENGTH} karakter.`;
    } else if (trimmedNama.length > MAX_NAMA_LENGTH) {
      errors.regNama = `Nama lengkap maksimal ${MAX_NAMA_LENGTH} karakter.`;
    }

    if (!trimmedEmail) {
      errors.regEmail = 'Alamat email wajib diisi.';
    } else if (trimmedEmail.length > MAX_EMAIL_LENGTH) {
      errors.regEmail = `Alamat email maksimal ${MAX_EMAIL_LENGTH} karakter.`;
    } else if (!STANDARD_EMAIL_REGEX.test(trimmedEmail)) {
      errors.regEmail = 'Format alamat email tidak valid.';
    }

    if (trimmedInstansi.length > MAX_INSTANSI_LENGTH) {
      errors.regInstansi = `Nama instansi atau unit kerja maksimal ${MAX_INSTANSI_LENGTH} karakter.`;
    }

    if (regPassword.length < MIN_PASSWORD_LENGTH) {
      errors.regPassword = `Kata sandi wajib minimal ${MIN_PASSWORD_LENGTH} karakter.`;
    } else if (regPassword.length > MAX_PASSWORD_LENGTH) {
      errors.regPassword = `Kata sandi maksimal ${MAX_PASSWORD_LENGTH} karakter.`;
    }

    if (!regConfirmPassword) {
      errors.regConfirmPassword = 'Konfirmasi kata sandi wajib diisi.';
    } else if (regConfirmPassword !== regPassword) {
      errors.regConfirmPassword = 'Konfirmasi kata sandi tidak sama dengan kata sandi.';
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);
    try {
      const res = await registerUser({
        nama: trimmedNama,
        email: trimmedEmail,
        password: regPassword,
        instansi: trimmedInstansi || null,
      });

      // Setelah registrasi (201), arahkan ke tab Masuk dengan email terisi otomatis
      setLoginEmail(res.user.email);
      setLoginPassword('');
      setRegNama('');
      setRegEmail('');
      setRegInstansi('');
      setRegPassword('');
      setRegConfirmPassword('');
      setSuccessNotice(
        `Akun untuk ${res.user.email} berhasil didaftarkan. Silakan masuk menggunakan kata sandi Anda.`
      );
      showToast('Pendaftaran akun berhasil. Silakan masuk.', 'success');
      setMode('login');
      if (location.pathname !== '/login') {
        navigate('/login', { replace: true, state: location.state });
      }
    } catch (err: unknown) {
      const apiErr = err as LocalizedApiError;
      const msg =
        apiErr?.localizedMessage ||
        'Gagal mendaftarkan akun baru. Periksa kembali isian formulir Anda.';
      setServerError(msg);
      if (apiErr?.errorField === 'email') {
        setFieldErrors({ regEmail: msg });
      } else if (apiErr?.errorField === 'nama') {
        setFieldErrors({ regNama: msg });
      } else if (apiErr?.errorField === 'password') {
        setFieldErrors({ regPassword: msg });
      } else if (apiErr?.errorField === 'instansi') {
        setFieldErrors({ regInstansi: msg });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas-light dark:bg-canvas-dark text-text-primary-light dark:text-text-primary-dark flex flex-col">
      {/* Header Atas Halaman Autentikasi */}
      <header className="h-16 px-6 bg-surface-light dark:bg-surface-dark border-b border-border-light dark:border-border-dark flex items-center justify-between gap-4 flex-shrink-0">
        <div className="flex items-center gap-2.5">
          <div
            className="w-8 h-8 rounded-button bg-brand-primary-light dark:bg-brand-cyan flex items-center justify-center text-white dark:text-canvas-dark font-bold text-sm"
            aria-hidden="true"
          >
            PD
          </div>
          <div>
            <p className="text-sm font-bold leading-tight text-text-primary-light dark:text-text-primary-dark">
              Platform Data & Forecasting
            </p>
            <p className="text-xs text-text-secondary-light dark:text-text-secondary-dark">
              Sistem Registri, Kurasi & Analisis Data
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <BackendStatusBadge />
          <ThemeToggle />
        </div>
      </header>

      {/* Konten Utama 2 Kolom Desktop */}
      <main className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 rounded-card bg-surface-light dark:bg-surface-dark border border-border-light dark:border-border-dark overflow-hidden shadow-sm">
          {/* Panel Kiri: Identitas & Alur Kerja Platform */}
          <div className="lg:col-span-5 p-8 bg-header-light/70 dark:bg-header-dark border-b lg:border-b-0 lg:border-r border-border-light dark:border-border-dark flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-surface-light dark:bg-surface-dark border border-border-light dark:border-border-dark text-brand-primary-light dark:text-brand-primary-dark">
                <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Workspace Operasional Data</span>
              </div>

              <h1 className="text-2xl font-bold tracking-tight text-text-primary-light dark:text-text-primary-dark leading-snug">
                Platform Data & Forecasting
              </h1>

              <p className="text-sm text-text-secondary-light dark:text-text-secondary-dark leading-relaxed">
                Kelola siklus data tabular dari unggah berkas, pembersihan
                otomatis, verifikasi anomali, eksplorasi analitik, hingga
                peramalan dan ekspor laporan resmi.
              </p>

              <ol className="space-y-2.5 pt-2 text-sm text-text-secondary-light dark:text-text-secondary-dark">
                {[
                  'Data Masuk: Unggah CSV atau Excel dengan profil skema kolom.',
                  'Olah Data: Deteksi anomali, koreksi sel langsung, dan audit log.',
                  'Analisis Data: Statistik deskriptif, korelasi, dan galeri diagram.',
                  'Unduh Data: Proyeksi peramalan serta laporan Excel multi-sheet.',
                ].map((stepText, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-brand-primary-light/15 dark:bg-brand-primary-dark/20 text-brand-primary-light dark:text-brand-primary-dark font-mono text-xs font-bold flex items-center justify-center flex-shrink-0 mt-0.5 tabular-numbers">
                      {idx + 1}
                    </span>
                    <span className="leading-snug">{stepText}</span>
                  </li>
                ))}
              </ol>
            </div>

            <div className="p-3.5 rounded-button bg-surface-light/80 dark:bg-surface-dark/80 border border-border-light dark:border-border-dark text-xs text-text-secondary-light dark:text-text-secondary-dark leading-relaxed">
              <strong className="text-text-primary-light dark:text-text-primary-dark block mb-0.5">
                Integritas Data Non-Destruktif
              </strong>
              Data mentah (v0) tidak pernah diubah. Setiap koreksi sel dan
              penerapan hasil review tercatat pada riwayat perubahan akun Anda.
            </div>
          </div>

          {/* Panel Kanan: Form Masuk & Daftar Akun Baru */}
          <div className="lg:col-span-7 p-8 flex flex-col justify-center">
            <div className="max-w-md w-full mx-auto space-y-6">
              {/* Toggle Tab Masuk / Daftar Akun Baru */}
              <div
                role="tablist"
                aria-label="Pilih mode autentikasi"
                className="grid grid-cols-2 p-1 rounded-button bg-header-light dark:bg-header-dark border border-border-light dark:border-border-dark"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'login'}
                  onClick={() => switchMode('login')}
                  className={`inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold rounded-button transition-colors min-h-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary-light dark:focus-visible:ring-brand-primary-dark ${
                    mode === 'login'
                      ? 'bg-surface-light dark:bg-surface-dark text-brand-primary-light dark:text-brand-primary-dark shadow-sm'
                      : 'text-text-secondary-light dark:text-text-secondary-dark hover:text-text-primary-light dark:hover:text-text-primary-dark'
                  }`}
                >
                  <LogIn className="w-4 h-4" aria-hidden="true" />
                  <span>Masuk</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'register'}
                  onClick={() => switchMode('register')}
                  className={`inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold rounded-button transition-colors min-h-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary-light dark:focus-visible:ring-brand-primary-dark ${
                    mode === 'register'
                      ? 'bg-surface-light dark:bg-surface-dark text-brand-primary-light dark:text-brand-primary-dark shadow-sm'
                      : 'text-text-secondary-light dark:text-text-secondary-dark hover:text-text-primary-light dark:hover:text-text-primary-dark'
                  }`}
                >
                  <UserPlus className="w-4 h-4" aria-hidden="true" />
                  <span>Daftar Akun Baru</span>
                </button>
              </div>

              <div>
                <h2 className="text-lg font-bold text-text-primary-light dark:text-text-primary-dark">
                  {mode === 'login'
                    ? 'Masuk ke Akun Anda'
                    : 'Daftar Akun Pengguna Baru'}
                </h2>
                <p className="text-sm text-text-secondary-light dark:text-text-secondary-dark mt-1">
                  {mode === 'login'
                    ? 'Masukkan email dan kata sandi untuk mengakses ruang kerja data Anda.'
                    : 'Lengkapi identitas berikut untuk membuat akun baru pada platform.'}
                </p>
              </div>

              {/* Banner Sukses Setelah Registrasi */}
              {successNotice && (
                <div
                  role="status"
                  className="p-3.5 rounded-button bg-anomaly-success-bg-light dark:bg-anomaly-success-bg-dark border border-anomaly-success-text-light/30 dark:border-anomaly-success-text-dark/40 text-anomaly-success-text-light dark:text-anomaly-success-text-dark text-sm font-medium flex items-start gap-2.5"
                >
                  <CheckCircle2
                    className="w-4 h-4 flex-shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>{successNotice}</span>
                </div>
              )}

              {/* Banner Error Server (401, 409, 422, 429, Jaringan) */}
              {serverError && (
                <div
                  role="alert"
                  className="p-3.5 rounded-button bg-anomaly-danger-bg-light dark:bg-anomaly-danger-bg-dark border border-anomaly-danger-text-light/30 dark:border-anomaly-danger-text-dark/40 text-anomaly-danger-text-light dark:text-anomaly-danger-text-dark text-sm font-medium flex items-start gap-2.5"
                >
                  <AlertCircle
                    className="w-4 h-4 flex-shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>{serverError}</span>
                </div>
              )}

              {mode === 'login' ? (
                /* ================= FORM MASUK ================= */
                <form
                  onSubmit={handleLoginSubmit}
                  noValidate
                  className="space-y-4"
                >
                  <div className="space-y-1.5">
                    <label
                      htmlFor="login-email"
                      className="block text-xs font-bold uppercase tracking-wider text-text-secondary-light dark:text-text-secondary-dark"
                    >
                      Alamat Email
                    </label>
                    <div className="relative">
                      <Mail
                        className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted-light dark:text-text-secondary-dark pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="login-email"
                        type="email"
                        autoComplete="email"
                        maxLength={MAX_EMAIL_LENGTH}
                        value={loginEmail}
                        disabled={isSubmitting}
                        onChange={(e) => {
                          setLoginEmail(e.target.value);
                          clearFieldError('loginEmail');
                        }}
                        aria-invalid={Boolean(fieldErrors.loginEmail)}
                        aria-describedby={
                          fieldErrors.loginEmail
                            ? 'login-email-error'
                            : undefined
                        }
                        placeholder="nama@instansi.go.id"
                        className="w-full pl-10 pr-3.5 py-2 text-sm rounded-input border border-border-light dark:border-border-dark bg-canvas-light dark:bg-canvas-dark text-text-primary-light dark:text-text-primary-dark focus:outline-none focus:ring-2 focus:ring-brand-primary-light dark:focus:ring-brand-primary-dark min-h-control"
                      />
                    </div>
                    {fieldErrors.loginEmail && (
                      <p
                        id="login-email-error"
                        className="text-xs font-medium text-anomaly-danger-text-light dark:text-anomaly-danger-text-dark"
                      >
                        {fieldErrors.loginEmail}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="login-password"
                      className="block text-xs font-bold uppercase tracking-wider text-text-secondary-light dark:text-text-secondary-dark"
                    >
                      Kata Sandi
                    </label>
                    <div className="relative">
                      <Lock
                        className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted-light dark:text-text-secondary-dark pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="login-password"
                        type={showLoginPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        maxLength={MAX_PASSWORD_LENGTH}
                        value={loginPassword}
                        disabled={isSubmitting}
                        onChange={(e) => {
                          setLoginPassword(e.target.value);
                          clearFieldError('loginPassword');
                        }}
                        aria-invalid={Boolean(fieldErrors.loginPassword)}
                        aria-describedby={
                          fieldErrors.loginPassword
                            ? 'login-password-error'
                            : undefined
                        }
                        placeholder="Masukkan kata sandi Anda"
                        className="w-full pl-10 pr-11 py-2 text-sm rounded-input border border-border-light dark:border-border-dark bg-canvas-light dark:bg-canvas-dark text-text-primary-light dark:text-text-primary-dark focus:outline-none focus:ring-2 focus:ring-brand-primary-light dark:focus:ring-brand-primary-dark min-h-control"
                      />
                      <button
                        type="button"
                        onClick={() => setShowLoginPassword((prev) => !prev)}
                        aria-label={
                          showLoginPassword
                            ? 'Sembunyikan kata sandi'
                            : 'Tampilkan kata sandi'
                        }
                        className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-9 min-h-[34px] rounded-button text-text-secondary-light dark:text-text-secondary-dark hover:text-text-primary-light dark:hover:text-text-primary-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary-light dark:focus-visible:ring-brand-primary-dark"
                      >
                        {showLoginPassword ? (
                          <EyeOff className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <Eye className="w-4 h-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                    {fieldErrors.loginPassword && (
                      <p
                        id="login-password-error"
                        className="text-xs font-medium text-anomaly-danger-text-light dark:text-anomaly-danger-text-dark"
                      >
                        {fieldErrors.loginPassword}
                      </p>
                    )}
                  </div>

                  <div className="pt-2">
                    <Button
                      type="submit"
                      variant="primary"
                      disabled={isSubmitting}
                      icon={
                        isSubmitting ? (
                          <RefreshCw className="w-4 h-4 animate-spin" />
                        ) : (
                          <LogIn className="w-4 h-4" />
                        )
                      }
                      className="w-full"
                    >
                      {isSubmitting ? 'Memverifikasi...' : 'Masuk'}
                    </Button>
                  </div>

                  <p className="text-sm text-center text-text-secondary-light dark:text-text-secondary-dark pt-1">
                    Belum memiliki akun?{' '}
                    <button
                      type="button"
                      onClick={() => switchMode('register')}
                      className="font-semibold text-brand-primary-light dark:text-brand-primary-dark hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary-light dark:focus-visible:ring-brand-primary-dark rounded-sm"
                    >
                      Daftar Akun Baru
                    </button>
                  </p>
                </form>
              ) : (
                /* ================= FORM DAFTAR AKUN BARU ================= */
                <form
                  onSubmit={handleRegisterSubmit}
                  noValidate
                  className="space-y-3.5"
                >
                  <div className="space-y-1.5">
                    <label
                      htmlFor="register-nama"
                      className="block text-xs font-bold uppercase tracking-wider text-text-secondary-light dark:text-text-secondary-dark"
                    >
                      Nama Lengkap
                    </label>
                    <div className="relative">
                      <User
                        className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted-light dark:text-text-secondary-dark pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="register-nama"
                        type="text"
                        autoComplete="name"
                        maxLength={MAX_NAMA_LENGTH}
                        value={regNama}
                        disabled={isSubmitting}
                        onChange={(e) => {
                          setRegNama(e.target.value);
                          clearFieldError('regNama');
                        }}
                        aria-invalid={Boolean(fieldErrors.regNama)}
                        aria-describedby={
                          fieldErrors.regNama
                            ? 'register-nama-error'
                            : undefined
                        }
                        placeholder="Masukkan nama lengkap Anda"
                        className="w-full pl-10 pr-3.5 py-2 text-sm rounded-input border border-border-light dark:border-border-dark bg-canvas-light dark:bg-canvas-dark text-text-primary-light dark:text-text-primary-dark focus:outline-none focus:ring-2 focus:ring-brand-primary-light dark:focus:ring-brand-primary-dark min-h-control"
                      />
                    </div>
                    {fieldErrors.regNama && (
                      <p
                        id="register-nama-error"
                        className="text-xs font-medium text-anomaly-danger-text-light dark:text-anomaly-danger-text-dark"
                      >
                        {fieldErrors.regNama}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="register-email"
                      className="block text-xs font-bold uppercase tracking-wider text-text-secondary-light dark:text-text-secondary-dark"
                    >
                      Alamat Email
                    </label>
                    <div className="relative">
                      <Mail
                        className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted-light dark:text-text-secondary-dark pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="register-email"
                        type="email"
                        autoComplete="email"
                        maxLength={MAX_EMAIL_LENGTH}
                        value={regEmail}
                        disabled={isSubmitting}
                        onChange={(e) => {
                          setRegEmail(e.target.value);
                          clearFieldError('regEmail');
                        }}
                        aria-invalid={Boolean(fieldErrors.regEmail)}
                        aria-describedby={
                          fieldErrors.regEmail
                            ? 'register-email-error'
                            : undefined
                        }
                        placeholder="nama@instansi.go.id"
                        className="w-full pl-10 pr-3.5 py-2 text-sm rounded-input border border-border-light dark:border-border-dark bg-canvas-light dark:bg-canvas-dark text-text-primary-light dark:text-text-primary-dark focus:outline-none focus:ring-2 focus:ring-brand-primary-light dark:focus:ring-brand-primary-dark min-h-control"
                      />
                    </div>
                    {fieldErrors.regEmail && (
                      <p
                        id="register-email-error"
                        className="text-xs font-medium text-anomaly-danger-text-light dark:text-anomaly-danger-text-dark"
                      >
                        {fieldErrors.regEmail}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="register-instansi"
                      className="block text-xs font-bold uppercase tracking-wider text-text-secondary-light dark:text-text-secondary-dark"
                    >
                      Instansi / Unit Kerja (Opsional)
                    </label>
                    <div className="relative">
                      <Building2
                        className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted-light dark:text-text-secondary-dark pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="register-instansi"
                        type="text"
                        autoComplete="organization"
                        maxLength={MAX_INSTANSI_LENGTH}
                        value={regInstansi}
                        disabled={isSubmitting}
                        onChange={(e) => {
                          setRegInstansi(e.target.value);
                          clearFieldError('regInstansi');
                        }}
                        aria-invalid={Boolean(fieldErrors.regInstansi)}
                        aria-describedby={
                          fieldErrors.regInstansi
                            ? 'register-instansi-error'
                            : undefined
                        }
                        placeholder="Contoh: Dinas Pendidikan atau Unit Statistik"
                        className="w-full pl-10 pr-3.5 py-2 text-sm rounded-input border border-border-light dark:border-border-dark bg-canvas-light dark:bg-canvas-dark text-text-primary-light dark:text-text-primary-dark focus:outline-none focus:ring-2 focus:ring-brand-primary-light dark:focus:ring-brand-primary-dark min-h-control"
                      />
                    </div>
                    {fieldErrors.regInstansi && (
                      <p
                        id="register-instansi-error"
                        className="text-xs font-medium text-anomaly-danger-text-light dark:text-anomaly-danger-text-dark"
                      >
                        {fieldErrors.regInstansi}
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="register-password"
                        className="block text-xs font-bold uppercase tracking-wider text-text-secondary-light dark:text-text-secondary-dark"
                      >
                        Kata Sandi
                      </label>
                      <div className="relative">
                        <Lock
                          className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted-light dark:text-text-secondary-dark pointer-events-none"
                          aria-hidden="true"
                        />
                        <input
                          id="register-password"
                          type={showRegPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          maxLength={MAX_PASSWORD_LENGTH}
                          value={regPassword}
                          disabled={isSubmitting}
                          onChange={(e) => {
                            setRegPassword(e.target.value);
                            clearFieldError('regPassword');
                          }}
                          aria-invalid={Boolean(fieldErrors.regPassword)}
                          aria-describedby={
                            fieldErrors.regPassword
                              ? 'register-password-error'
                              : 'register-password-help'
                          }
                          placeholder="Min. 8 karakter"
                          className="w-full pl-10 pr-11 py-2 text-sm rounded-input border border-border-light dark:border-border-dark bg-canvas-light dark:bg-canvas-dark text-text-primary-light dark:text-text-primary-dark focus:outline-none focus:ring-2 focus:ring-brand-primary-light dark:focus:ring-brand-primary-dark min-h-control"
                        />
                        <button
                          type="button"
                          onClick={() => setShowRegPassword((prev) => !prev)}
                          aria-label={
                            showRegPassword
                              ? 'Sembunyikan kata sandi'
                              : 'Tampilkan kata sandi'
                          }
                          className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-9 min-h-[34px] rounded-button text-text-secondary-light dark:text-text-secondary-dark hover:text-text-primary-light dark:hover:text-text-primary-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary-light dark:focus-visible:ring-brand-primary-dark"
                        >
                          {showRegPassword ? (
                            <EyeOff className="w-4 h-4" aria-hidden="true" />
                          ) : (
                            <Eye className="w-4 h-4" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                      {fieldErrors.regPassword ? (
                        <p
                          id="register-password-error"
                          className="text-xs font-medium text-anomaly-danger-text-light dark:text-anomaly-danger-text-dark"
                        >
                          {fieldErrors.regPassword}
                        </p>
                      ) : (
                        <p
                          id="register-password-help"
                          className="text-xs text-text-muted-light dark:text-text-secondary-dark"
                        >
                          Minimal 8 karakter.
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="register-confirm-password"
                        className="block text-xs font-bold uppercase tracking-wider text-text-secondary-light dark:text-text-secondary-dark"
                      >
                        Konfirmasi Sandi
                      </label>
                      <div className="relative">
                        <Lock
                          className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted-light dark:text-text-secondary-dark pointer-events-none"
                          aria-hidden="true"
                        />
                        <input
                          id="register-confirm-password"
                          type={showRegConfirmPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          maxLength={MAX_PASSWORD_LENGTH}
                          value={regConfirmPassword}
                          disabled={isSubmitting}
                          onChange={(e) => {
                            setRegConfirmPassword(e.target.value);
                            clearFieldError('regConfirmPassword');
                          }}
                          aria-invalid={Boolean(fieldErrors.regConfirmPassword)}
                          aria-describedby={
                            fieldErrors.regConfirmPassword
                              ? 'register-confirm-error'
                              : undefined
                          }
                          placeholder="Ulangi kata sandi"
                          className="w-full pl-10 pr-11 py-2 text-sm rounded-input border border-border-light dark:border-border-dark bg-canvas-light dark:bg-canvas-dark text-text-primary-light dark:text-text-primary-dark focus:outline-none focus:ring-2 focus:ring-brand-primary-light dark:focus:ring-brand-primary-dark min-h-control"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setShowRegConfirmPassword((prev) => !prev)
                          }
                          aria-label={
                            showRegConfirmPassword
                              ? 'Sembunyikan konfirmasi kata sandi'
                              : 'Tampilkan konfirmasi kata sandi'
                          }
                          className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-9 min-h-[34px] rounded-button text-text-secondary-light dark:text-text-secondary-dark hover:text-text-primary-light dark:hover:text-text-primary-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary-light dark:focus-visible:ring-brand-primary-dark"
                        >
                          {showRegConfirmPassword ? (
                            <EyeOff className="w-4 h-4" aria-hidden="true" />
                          ) : (
                            <Eye className="w-4 h-4" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                      {fieldErrors.regConfirmPassword && (
                        <p
                          id="register-confirm-error"
                          className="text-xs font-medium text-anomaly-danger-text-light dark:text-anomaly-danger-text-dark"
                        >
                          {fieldErrors.regConfirmPassword}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="pt-2">
                    <Button
                      type="submit"
                      variant="primary"
                      disabled={isSubmitting}
                      icon={
                        isSubmitting ? (
                          <RefreshCw className="w-4 h-4 animate-spin" />
                        ) : (
                          <UserPlus className="w-4 h-4" />
                        )
                      }
                      className="w-full"
                    >
                      {isSubmitting ? 'Mendaftarkan...' : 'Daftar Akun Baru'}
                    </Button>
                  </div>

                  <p className="text-sm text-center text-text-secondary-light dark:text-text-secondary-dark pt-1">
                    Sudah memiliki akun?{' '}
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className="font-semibold text-brand-primary-light dark:text-brand-primary-dark hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary-light dark:focus-visible:ring-brand-primary-dark rounded-sm"
                    >
                      Masuk di sini
                    </button>
                  </p>
                </form>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};

export default LoginPage;
