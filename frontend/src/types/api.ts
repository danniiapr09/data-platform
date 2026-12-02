/**
 * Definisi tipe data API dan respon HTTP terpusat
 */

export interface HealthResponse {
  status: string;
}

export interface ApiErrorDetail {
  error_code?: string;
  message?: string;
  detail?: string;
  field?: string | null;
  timestamp?: string;
}

export interface LocalizedApiError extends Error {
  localizedMessage?: string;
  errorCode?: string;
  errorField?: string | null;
}

export interface ActorHeaders {
  apiKey?: string;
  user?: string;
  role?: string;
}
