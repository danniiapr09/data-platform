import React from 'react';
import { useNavigate } from 'react-router-dom';
import { LogOut, User } from 'lucide-react';
import { Button } from '@/components/common/Button';
import { BACKEND_CAPABILITIES } from '@/config/backendCapabilities';
import { useAuth } from '@/context/AuthContext';

/**
 * Menampilkan identitas akun yang sedang login (nama/email) beserta tombol Keluar.
 * Tanpa lencana peran (Admin/Pegawai) sesuai konsep produk fleksibel per pemilik akun.
 */
export const UserSessionControls: React.FC = () => {
  const navigate = useNavigate();
  const { user, isLoggingOut, logout } = useAuth();

  if (!BACKEND_CAPABILITIES.B11_AUTH_ENDPOINTS || !user) {
    return null;
  }

  const displayName = user.nama?.trim() || user.email;

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="inline-flex items-center gap-2 flex-shrink-0">
      <div
        title={`${displayName}${user.email && user.email !== displayName ? ` (${user.email})` : ''}`}
        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-button bg-header-light dark:bg-header-dark border border-border-light dark:border-border-dark text-sm font-medium text-text-primary-light dark:text-text-primary-dark min-h-control max-w-[220px]"
      >
        <User
          className="w-4 h-4 text-brand-primary-light dark:text-brand-primary-dark flex-shrink-0"
          aria-hidden="true"
        />
        <span className="truncate">{displayName}</span>
      </div>

      <Button
        type="button"
        variant="secondary"
        disabled={isLoggingOut}
        icon={<LogOut className="w-4 h-4" aria-hidden="true" />}
        onClick={() => void handleLogout()}
        aria-label="Keluar dari sesi"
        className="whitespace-nowrap"
      >
        {isLoggingOut ? 'Keluar...' : 'Keluar'}
      </Button>
    </div>
  );
};
