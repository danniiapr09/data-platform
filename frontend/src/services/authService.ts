import { apiClient } from './apiClient';
import {
  AuthUser,
  AuthUserResponse,
  LoginPayload,
  LogoutResponse,
  RegisterPayload,
} from '@/types/auth';

/**
 * Lapisan layanan autentikasi mandiri (B-11 / F-32)
 * Seluruh panggilan memakai `skipErrorToast: true` agar error validasi/kredensial
 * dan pengecekan sesi awal `GET /auth/me` (401) ditangani secara terkendali tanpa toast ganda.
 */

// POST /auth/login -> menyetel HttpOnly cookie `access_token` dan mengembalikan `{ user }`
export async function loginUser(
  payload: LoginPayload
): Promise<AuthUserResponse> {
  const response = await apiClient.post<AuthUserResponse>(
    '/auth/login',
    {
      email: payload.email.trim(),
      password: payload.password,
    },
    {
      skipErrorToast: true,
    }
  );
  return response.data;
}

// POST /auth/register (201) -> mendaftarkan akun baru dan mengembalikan `{ user }`
export async function registerUser(
  payload: RegisterPayload
): Promise<AuthUserResponse> {
  const body: RegisterPayload = {
    nama: payload.nama.trim(),
    email: payload.email.trim(),
    password: payload.password,
  };
  if (payload.instansi && payload.instansi.trim() !== '') {
    body.instansi = payload.instansi.trim();
  }

  const response = await apiClient.post<AuthUserResponse>(
    '/auth/register',
    body,
    {
      skipErrorToast: true,
    }
  );
  return response.data;
}

// GET /auth/me -> mengembalikan profil pengguna aktif, atau `null` jika belum login (401)
export async function fetchCurrentUser(): Promise<AuthUser | null> {
  try {
    const response = await apiClient.get<AuthUserResponse>('/auth/me', {
      skipErrorToast: true,
    });
    return response.data?.user ?? null;
  } catch (err: unknown) {
    const axiosErr = err as { response?: { status?: number } };
    if (axiosErr?.response?.status === 401) {
      return null;
    }
    // Jika server sementara tidak terjangkau saat cek awal, anggap belum terautentikasi
    // agar pengguna tetap dapat membuka halaman /login (indikator status server tampil di header).
    return null;
  }
}

// POST /auth/logout -> menghapus cookie sesi `access_token`
export async function logoutUser(): Promise<LogoutResponse> {
  const response = await apiClient.post<LogoutResponse>(
    '/auth/logout',
    null,
    {
      skipErrorToast: true,
    }
  );
  return response.data;
}
