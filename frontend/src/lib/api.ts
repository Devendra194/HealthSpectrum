// Typed HTTP client over the FastAPI backend.
// - Access token: kept in memory only (never localStorage), sent as a Bearer header.
// - Refresh token: HttpOnly cookie owned by the backend; rotated via POST /auth/refresh with a CSRF header.
// - Any 401 triggers one single-flight refresh + retry, which also restores the session after a page reload.
import type { AuthResponse } from "./types";

const ORIGIN = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");
const BASE = `${ORIGIN}/api`;
const NO_REFRESH = ["/auth/login", "/auth/refresh", "/auth/logout", "/admin/login", "/auth/register/patient", "/auth/register/doctor", "/auth/forgot-password", "/auth/reset-password"];

export class ApiError extends Error {
  status: number;
  body: unknown;

  constructor(status: number, body: unknown) {
    super(`request failed with ${status}`);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
  }
}

let accessToken: string | null = null;
let refreshing: Promise<AuthResponse | null> | null = null;

export const setAccessToken = (token: string | null) => {
  accessToken = token;
};

function csrfToken(): string | undefined {
  return document.cookie.split("; ").find((c) => c.startsWith("qhs_csrf="))?.split("=")[1];
}

async function send(method: string, path: string, body?: unknown): Promise<Response> {
  const headers: Record<string, string> = {};
  const isFormData = body instanceof FormData;
  if (body !== undefined && !isFormData) headers["Content-Type"] = "application/json";
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  const csrf = csrfToken();
  if (csrf && (path === "/auth/refresh" || path === "/auth/logout")) headers["X-CSRF-Token"] = csrf;
  return fetch(`${BASE}${path}`, {
    method,
    headers,
    credentials: "include",
    body: body === undefined ? undefined : isFormData ? (body as FormData) : JSON.stringify(body),
  });
}

/** Rotate the refresh cookie and get a fresh access token. Resolves null when there is no valid session. */
export function refreshSession(): Promise<AuthResponse | null> {
  if (!refreshing) {
    refreshing = (async () => {
      if (!csrfToken()) return null;
      const res = await send("POST", "/auth/refresh");
      if (!res.ok) {
        accessToken = null;
        return null;
      }
      const data = (await res.json()) as AuthResponse;
      accessToken = data.access_token;
      return data;
    })().finally(() => {
      refreshing = null;
    });
  }
  return refreshing;
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res = await send(method, path, body);
  if (res.status === 401 && !NO_REFRESH.includes(path) && (await refreshSession())) {
    res = await send(method, path, body);
  }
  if (!res.ok) {
    const errBody = await res.json().catch(() => null);
    throw new ApiError(res.status, errBody);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const apiGet = <T>(path: string) => request<T>("GET", path);
export const apiPost = <T>(path: string, body?: unknown) => request<T>("POST", path, body ?? null);
export const apiPatch = <T>(path: string, body?: unknown) => request<T>("PATCH", path, body ?? null);
export const apiPut = <T>(path: string, body?: unknown) => request<T>("PUT", path, body ?? null);
