import type { AuditLogEntry } from "./types";

export const ACTION_LABELS: Record<string, string> = {
  "auth.login": "Signed in",
  "auth.login_failed": "Failed sign-in",
  "auth.logout": "Signed out",
  "auth.password_reset_requested": "Password reset requested",
  "auth.password_reset": "Password reset completed",
  "user.registered": "Self-registered",
  "user.created": "Account created",
  "user.updated": "Account updated",
  "user.role_changed": "Role changed",
  "user.activated": "Account activated",
  "user.deactivated": "Account deactivated",
  "user.password_link_sent": "Password link sent",
  "doctor.approved": "Doctor approved",
  "doctor.rejected": "Doctor rejected",
  "admin.profile_updated": "Admin profile updated",
  "admin.password_changed": "Admin password changed",
  "admin.preferences_updated": "Admin preferences updated",
  "admin.sessions_revoked": "Sessions revoked",
};

export const actionLabel = (a: string) => ACTION_LABELS[a] ?? a;

export function describeAudit(e: AuditLogEntry): string {
  const d = e.details as Record<string, unknown>;
  if (e.action === "user.role_changed") return `${String(d.from)} → ${String(d.to)}`;
  if (e.action === "doctor.rejected") return `Reason: ${String(d.reason ?? "")}`;
  if (e.action === "doctor.approved" && d.note) return `Note: ${String(d.note)}`;
  if ((e.action === "user.updated" || e.action === "admin.profile_updated") && d.changes)
    return `Changed: ${Object.keys(d.changes as object).join(", ")}`;
  if (e.action === "user.created" || e.action === "user.registered") return `Role: ${String(d.role ?? "")}`;
  if (e.action === "admin.preferences_updated") return `Session timeout ${String(d.session_timeout_minutes)} min`;
  return d.via ? `via ${String(d.via)}` : "";
}

/** UTC timestamp as shown in audit tables. */
export const utcStamp = (iso: string) => new Date(iso).toISOString().replace("T", " ").slice(0, 19) + " UTC";
