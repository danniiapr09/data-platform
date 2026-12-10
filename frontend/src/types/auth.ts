/**
 * Definisi tipe data autentikasi mandiri (B-11 / F-32)
 * sesuai kontrak `backend/app/api/auth.py` dan `backend/app/auth_service.py`.
 */

export interface AuthUser {
  id: number;
  email: string;
  nama: string;
  instansi: string | null;
  role: string;
}

export interface AuthUserResponse {
  user: AuthUser;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface RegisterPayload {
  nama: string;
  email: string;
  password: string;
  instansi?: string | null;
}

export interface LogoutResponse {
  status: string;
}
