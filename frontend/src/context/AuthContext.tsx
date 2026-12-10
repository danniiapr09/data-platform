import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { BACKEND_CAPABILITIES } from '@/config/backendCapabilities';
import {
  setActiveAuthActor,
  setUnauthorizedSessionHandler,
} from '@/services/apiClient';
import { fetchCurrentUser, logoutUser } from '@/services/authService';
import { AuthUser } from '@/types/auth';
import { showToast } from '@/components/common/Toast';

interface AuthContextValue {
  user: AuthUser | null;
  isLoading: boolean;
  isLoggingOut: boolean;
  isAuthenticated: boolean;
  setAuthenticatedUser: (user: AuthUser | null) => void;
  refreshSession: () => Promise<AuthUser | null>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const queryClient = useQueryClient();
  const isAuthEnabled = BACKEND_CAPABILITIES.B11_AUTH_ENDPOINTS;

  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(isAuthEnabled);
  const [isLoggingOut, setIsLoggingOut] = useState<boolean>(false);

  // Cegah pemanggilan logout/reset berulang saat beberapa request paralel menerima 401 bersamaan
  const handledUnauthorizedRef = useRef<boolean>(false);

  const syncUserState = useCallback((nextUser: AuthUser | null) => {
    setUser(nextUser);
    if (nextUser) {
      handledUnauthorizedRef.current = false;
      setActiveAuthActor({
        nama: nextUser.nama,
        email: nextUser.email,
        role: nextUser.role,
      });
    } else {
      setActiveAuthActor(null);
    }
  }, []);

  const refreshSession = useCallback(async (): Promise<AuthUser | null> => {
    if (!isAuthEnabled) {
      setIsLoading(false);
      return null;
    }
    setIsLoading(true);
    try {
      const currentUser = await fetchCurrentUser();
      syncUserState(currentUser);
      return currentUser;
    } finally {
      setIsLoading(false);
    }
  }, [isAuthEnabled, syncUserState]);

  // Cek sesi awal melalui GET /auth/me saat aplikasi dimuat (tanpa toast error bila 401)
  useEffect(() => {
    if (!isAuthEnabled) {
      setIsLoading(false);
      return;
    }
    void refreshSession();
  }, [isAuthEnabled, refreshSession]);

  // Tangani sesi berakhir (HTTP 401 pada endpoint non-auth) secara terpusat tanpa loop redirect
  useEffect(() => {
    if (!isAuthEnabled) {
      setUnauthorizedSessionHandler(null);
      return;
    }

    setUnauthorizedSessionHandler((errorCode) => {
      if (handledUnauthorizedRef.current) return;
      handledUnauthorizedRef.current = true;

      syncUserState(null);
      queryClient.removeQueries({
        predicate: (q) => q.queryKey[0] !== 'backend-health',
      });

      if (errorCode === 'SESSION_EXPIRED') {
        showToast(
          'Sesi masuk Anda telah berakhir. Silakan masuk kembali.',
          'info'
        );
      }
    });

    return () => {
      setUnauthorizedSessionHandler(null);
    };
  }, [isAuthEnabled, queryClient, syncUserState]);

  const logout = useCallback(async () => {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    try {
      if (isAuthEnabled) {
        await logoutUser();
      }
    } catch {
      // Tetap bersihkan sesi klien meskipun server tidak merespons
    } finally {
      syncUserState(null);
      queryClient.removeQueries({
        predicate: (q) => q.queryKey[0] !== 'backend-health',
      });
      setIsLoggingOut(false);
      showToast('Anda telah keluar dari sesi aplikasi.', 'info');
    }
  }, [isAuthEnabled, isLoggingOut, queryClient, syncUserState]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isLoading,
      isLoggingOut,
      isAuthenticated: isAuthEnabled ? Boolean(user) : true,
      setAuthenticatedUser: syncUserState,
      refreshSession,
      logout,
    }),
    [
      user,
      isLoading,
      isLoggingOut,
      isAuthEnabled,
      syncUserState,
      refreshSession,
      logout,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth harus digunakan di dalam AuthProvider.');
  }
  return ctx;
}
