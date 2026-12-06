import { useQuery } from "@tanstack/react-query";
import { ApiError, apiGet } from "./api";
import type { AnyRole, User } from "./types";

export const ME_KEY = ["auth", "me"] as const;

export function useMe() {
  return useQuery({
    queryKey: ME_KEY,
    queryFn: () => apiGet<User>("/auth/me"),
    retry: false,
    staleTime: 60_000,
  });
}

export const dashboardPath = (role: AnyRole) => (role === "admin" ? "/qhs-control/dashboard" : `/${role}/dashboard`);

export interface ParsedApiError {
  message: string;
  code?: string;
  fields: Record<string, string>;
}

/** Normalises FastAPI error bodies: string detail, {code,message} detail, or 422 list. */
export function parseApiError(err: unknown): ParsedApiError {
  if (!(err instanceof ApiError)) {
    return { message: "Unable to reach the server. Please check your connection and try again.", fields: {} };
  }
  const detail = (err.body as { detail?: unknown } | null)?.detail;
  if (typeof detail === "string") return { message: detail, fields: {} };
  if (Array.isArray(detail)) {
    const fields: Record<string, string> = {};
    let general = "";
    for (const item of detail as { loc?: (string | number)[]; msg?: string }[]) {
      const field = item.loc && item.loc.length > 1 ? String(item.loc[item.loc.length - 1]) : "";
      const msg = (item.msg ?? "Invalid value").replace(/^Value error, /, "");
      if (field && field !== "body") fields[field] = msg;
      else general = msg;
    }
    return { message: general || "Please correct the highlighted fields.", fields };
  }
  if (detail && typeof detail === "object") {
    const d = detail as { code?: string; message?: string };
    return { message: d.message ?? "Request failed", code: d.code, fields: {} };
  }
  if (err.status === 429) return { message: "Too many attempts. Please try again later.", fields: {} };
  return { message: "Something went wrong. Please try again.", fields: {} };
}

// ---- Client-side validation (mirrors backend/schemas/auth.py) ----
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const NAME_RE = /^[A-Za-z][A-Za-z .'-]*$/;
const PHONE_RE = /^\+?[0-9 ()-]{7,20}$/;

export function validateName(v: string): string | null {
  const t = v.trim().replace(/\s+/g, " ");
  if (t.length < 2) return "Full name must be at least 2 characters";
  if (t.length > 100) return "Full name must be at most 100 characters";
  if (!NAME_RE.test(t)) return "Use letters, spaces, apostrophes, dots and hyphens only";
  return null;
}

export function validateEmail(v: string): string | null {
  if (!v.trim()) return "Email is required";
  if (!EMAIL_RE.test(v.trim())) return "Enter a valid email address";
  return null;
}

export function validatePhone(v: string): string | null {
  const t = v.trim();
  const digits = t.replace(/\D/g, "");
  if (!t) return "Phone number is required";
  if (!PHONE_RE.test(t) || digits.length < 7 || digits.length > 15)
    return "Enter a valid phone number (7-15 digits, optional leading +)";
  return null;
}

export const PASSWORD_RULES: { label: string; test: (v: string) => boolean }[] = [
  { label: "8+ characters", test: (v) => v.length >= 8 },
  { label: "Uppercase letter", test: (v) => /[A-Z]/.test(v) },
  { label: "Lowercase letter", test: (v) => /[a-z]/.test(v) },
  { label: "Number", test: (v) => /\d/.test(v) },
  { label: "Special character", test: (v) => /[^A-Za-z0-9]/.test(v) },
];

export function validatePassword(v: string): string | null {
  if (!v) return "Password is required";
  if (v.length > 128) return "Password must be at most 128 characters";
  const failed = PASSWORD_RULES.find((r) => !r.test(v));
  return failed ? `Password needs: ${failed.label.toLowerCase()}` : null;
}

export function validateRequired(v: string, label: string): string | null {
  return v.trim().length < 2 ? `${label} is required` : null;
}
