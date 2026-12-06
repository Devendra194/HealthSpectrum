// Hand-written mirrors of backend/schemas/*.py — keep in sync with the Pydantic models.
export type Role = "doctor" | "patient"; // self-registration roles
export type AnyRole = Role | "admin";

// schemas/auth.py UserOut
export interface User {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  role: AnyRole;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

// schemas/auth.py RegisterRequest
export interface RegisterRequest {
  full_name: string;
  email: string;
  phone: string;
  password: string;
  confirm_password: string;
  role: Role;
  accept_terms: boolean;
}

// schemas/auth.py RegisterResponse
export interface RegisterResponse {
  user: User;
  message: string;
  requires_approval: boolean;
}

// schemas/auth.py LoginRequest
export interface LoginRequest {
  email: string;
  password: string;
  role: AnyRole;
  remember_me: boolean;
}

// schemas/auth.py LoginResponse
export interface LoginResponse {
  user: User;
  expires_at: string;
}

// schemas/auth.py ForgotPasswordRequest / ResetPasswordRequest / MessageResponse
export interface ForgotPasswordRequest {
  email: string;
}
export interface ResetPasswordRequest {
  token: string;
  password: string;
  confirm_password: string;
}
export interface MessageResponse {
  message: string;
}

// schemas/dashboard.py
export interface ModuleInfo {
  key: string;
  title: string;
  description: string;
  status: "coming_soon" | "available";
}
export interface DashboardResponse {
  role: Role;
  greeting: string;
  modules: ModuleInfo[];
}

// ---- schemas/dashboard.py (demo-backed dashboard endpoints) ----
export type Trend = "up" | "down" | "flat";
export interface Kpi { key: string; label: string; value: number; delta: string; trend: Trend }
export interface SeriesPoint { date: string; count: number }
export interface ActivityItem { id: string; kind: string; title: string; detail: string; time: string }
export type GeneticStatus = "Complete" | "Pending review" | "In progress" | "Not tested";
export type RiskStatus = "High" | "Moderate" | "Low";
export interface PatientRow {
  patient_id: string;
  name: string;
  age: number;
  sex: "F" | "M";
  last_visit: string;
  genetic_status: GeneticStatus;
  risk_status: RiskStatus;
  conditions: string[];
}
export type AlertSeverity = "critical" | "warning" | "info";
export interface ClinicalAlert { id: string; severity: AlertSeverity; title: string; detail: string; patient_id: string; time: string }
export interface ActivitySummaryItem { label: string; value: number }
export type DateRange = "7d" | "30d" | "90d";
export interface DoctorOverview {
  is_demo: boolean;
  range: DateRange;
  today: string;
  kpis: Kpi[];
  registrations: SeriesPoint[];
  activity_summary: ActivitySummaryItem[];
  recent_patients: PatientRow[];
  alerts: ClinicalAlert[];
  recent_activity: ActivityItem[];
}
export interface ProfileCompletion { percent: number; completed: string[]; missing: string[] }
export type DoseStatus = "taken" | "skipped" | "pending";
export interface MedicineDose { id: string; time: string; medicine: string; instructions: string; status: DoseStatus }
export interface GeneticMarker { gene: string; result: string }
export interface GeneticReportSummary { available: boolean; title: string; lab: string; last_updated: string; markers: GeneticMarker[] }
export interface PatientPrescription { id: string; medication: string; doctor: string; date: string; status: "Active" | "Completed"; notes: string }
export interface Reminder { id: string; title: string; when: string }
export interface PatientOverview {
  is_demo: boolean;
  today: string;
  profile_completion: ProfileCompletion;
  genetic_status: string;
  active_prescriptions: number;
  upcoming_medicines: number;
  allergies: string[];
  schedule_today: MedicineDose[];
  genetic_report: GeneticReportSummary;
  prescriptions: PatientPrescription[];
  reminders: Reminder[];
  recent_activity: ActivityItem[];
}
export interface SectionColumn { key: string; label: string; kind: "text" | "badge" | "date" }
export interface SectionResponse {
  key: string;
  title: string;
  description: string;
  is_demo: boolean;
  notice: string;
  columns: SectionColumn[];
  rows: Record<string, string>[];
}

// ---- schemas/admin.py ----
export type ManagedRole = Role;
export type VerificationStatus = "not_required" | "pending" | "approved" | "rejected";
export interface AdminUser {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  role: AnyRole;
  is_active: boolean;
  verification_status: VerificationStatus;
  verification_note: string | null;
  verified_at: string | null;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}
export interface UserListResponse { items: AdminUser[]; total: number; page: number; page_size: number }
export interface AdminCreateUser { full_name: string; email: string; phone: string; role: ManagedRole }
export interface AdminUpdateUser { full_name?: string; email?: string; phone?: string; role?: ManagedRole }
export interface CreateUserResponse { user: AdminUser; message: string }
export interface CountByRole { doctors: number; patients: number; admins: number }
export interface TrendPoint { period: string; doctors: number; patients: number }
export interface ActivityCount { category: string; count: number }
export interface AuditLogEntry {
  id: string;
  created_at: string;
  actor_id: string | null;
  actor_email: string | null;
  actor_role: string | null;
  action: string;
  target_user_id: string | null;
  target_email: string | null;
  details: Record<string, unknown>;
  ip_address: string | null;
}
export interface AdminStats {
  totals: CountByRole;
  active_accounts: number;
  inactive_accounts: number;
  pending_verifications: number;
  rejected_verifications: number;
  registrations_30d: TrendPoint[];
  activity_7d: ActivityCount[];
  recent_admin_activity: AuditLogEntry[];
}
export interface AuditLogPage { items: AuditLogEntry[]; total: number; page: number; page_size: number; available_actions: string[] }
export interface StatusSplit { role: string; active: number; inactive: number }
export interface DailyActivity { date: string; logins: number; account_changes: number; verifications: number }
export interface ReportsResponse { months: number; monthly_registrations: TrendPoint[]; status_by_role: StatusSplit[]; activity_trend: DailyActivity[]; totals: CountByRole }
export interface AdminPreferences { notify_new_doctor: boolean; notify_security: boolean; notify_weekly_digest: boolean; session_timeout_minutes: number }
export interface AdminSettingsResponse { profile: AdminUser; preferences: AdminPreferences }
export interface AdminProfileUpdate { full_name: string; phone: string }
export interface ChangePasswordRequest { current_password: string; new_password: string; confirm_password: string }
