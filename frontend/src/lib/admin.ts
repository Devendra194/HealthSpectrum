import type { AuditLogEntry, DoctorVerificationStatus } from "./types";

export const EVENT_LABELS: Record<string, string> = {
  "auth.login": "Signed in",
  "auth.login_failed": "Failed sign-in",
  "auth.logout": "Signed out",
  "auth.password_reset_requested": "Password reset requested",
  "auth.password_reset": "Password reset completed",
  "user.registered": "Self-registered",
  "admin.login": "Admin signed in",
  "admin.login_failed": "Failed admin sign-in",
  "admin.created": "Admin created (CLI)",
  "admin.mfa_enabled": "Admin MFA enabled",
  "doctor.verified": "Doctor verified",
  "doctor.rejected": "Doctor rejected",
  "doctor.suspended": "Doctor suspended",
  "doctor.reactivated": "Doctor reactivated",
  "doctor.pending": "Doctor set to pending",
  "patient.suspended": "Patient suspended",
  "patient.reactivated": "Patient reactivated",
};

export const eventLabel = (e: string) => EVENT_LABELS[e] ?? e;

export function describeAudit(e: AuditLogEntry): string {
  const parts: string[] = [];
  if (e.previous_status || e.new_status) parts.push(`${e.previous_status ?? "—"} → ${e.new_status ?? "—"}`);
  if (e.reason) parts.push(`Reason: ${e.reason}`);
  return parts.join(" · ") || e.event_description;
}

export const VERIFICATION_LABEL: Record<DoctorVerificationStatus, string> = {
  pending: "Pending review",
  verified: "Verified",
  rejected: "Rejected",
  suspended: "Suspended",
};

/** UTC timestamp as shown in audit tables. */
export const utcStamp = (iso: string) => new Date(iso).toISOString().replace("T", " ").slice(0, 19) + " UTC";
