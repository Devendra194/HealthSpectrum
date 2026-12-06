// Hand-written mirrors of backend/schemas/*.py — keep in sync with the Pydantic models.
export type Role = "doctor" | "patient"; // self-registration roles
export type AnyRole = Role | "admin";
export type AccountStatus = "active" | "suspended" | "deactivated";
export type DoctorVerificationStatus = "pending" | "verified" | "rejected" | "suspended";

// schemas/doctor.py DoctorOut
export interface DoctorProfile {
  id: string;
  medical_registration_number: string;
  medical_council: string;
  qualification: string;
  specialization: string;
  hospital_name: string;
  years_of_experience: number;
  city: string;
  state: string;
  verification_status: DoctorVerificationStatus;
  verified_at: string | null;
  created_at: string;
  updated_at: string;
}

// schemas/patient.py PatientOut
export interface PatientProfile {
  id: string;
  health_id: string;
  date_of_birth: string | null;
  gender: string | null;
  blood_group: string | null;
  emergency_contact: string | null;
  city: string | null;
  state: string | null;
  created_at: string;
  updated_at: string;
}

// schemas/auth.py UserOut
export interface User {
  id: string;
  full_name: string;
  email: string;
  phone_number: string;
  role: AnyRole;
  account_status: AccountStatus;
  email_verified: boolean;
  created_at: string;
  updated_at: string;
  last_login: string | null;
  doctor: DoctorProfile | null;
  patient: PatientProfile | null;
}

interface RegisterBase {
  full_name: string;
  email: string;
  phone_number: string;
  password: string;
  confirm_password: string;
  accept_terms: boolean;
}
export type PatientRegisterRequest = RegisterBase;
export interface DoctorRegisterRequest extends RegisterBase {
  medical_registration_number: string;
  medical_council: string;
  qualification: string;
  specialization: string;
  hospital_name: string;
  years_of_experience: number;
  city: string;
  state: string;
}
export interface RegisterResponse {
  user: User;
  message: string;
  requires_verification: boolean;
}

export interface LoginRequest {
  email: string;
  password: string;
  role: Role;
  remember_me: boolean;
}
export interface AdminLoginRequest {
  email: string;
  password: string;
  otp_code?: string;
}
export interface AuthResponse {
  access_token: string;
  token_type: "bearer";
  expires_in: number;
  user: User;
}

export interface ForgotPasswordRequest {
  email: string;
}
export interface ForgotPasswordResponse {
  message: string;
  email_delivery_configured: boolean;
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
export interface AdminAccount {
  id: string;
  full_name: string;
  email: string;
  phone_number: string;
  role: AnyRole;
  account_status: AccountStatus;
  email_verified: boolean;
  created_at: string;
  last_login: string | null;
}
export interface AdminDoctor extends AdminAccount { doctor: DoctorProfile; verification_notes: string | null }
export interface AdminPatient extends AdminAccount { patient: PatientProfile }
export interface Page<T> { items: T[]; total: number; page: number; page_size: number }
export interface TrendPoint { period: string; doctors: number; patients: number }
export interface AuditLogEntry {
  id: string;
  timestamp: string;
  user_id: string | null;
  actor_email: string | null;
  actor_role: string | null;
  event_type: string;
  event_description: string;
  target_user_id: string | null;
  target_email: string | null;
  previous_status: string | null;
  new_status: string | null;
  reason: string | null;
  ip_address: string | null;
}
export interface AdminDashboardData {
  total_doctors: number;
  total_patients: number;
  pending_doctors: number;
  verified_doctors: number;
  rejected_doctors: number;
  suspended_accounts: number;
  registrations_30d: TrendPoint[];
  recent_admin_activity: AuditLogEntry[];
}
export interface AuditLogPage extends Page<AuditLogEntry> { available_event_types: string[] }
export interface SystemSettings {
  app_env: string;
  access_token_minutes: number;
  remember_me_days: number;
  session_hours: number;
  admin_session_hours: number;
  password_reset_minutes: number;
  smtp_configured: boolean;
  admin_mfa_required: boolean;
  my_mfa_enabled: boolean;
}
