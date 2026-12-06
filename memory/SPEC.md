# QHS — Quick Health Spectrum: Spec (Authentication module v0.1)

## What it does
First module of the QHS healthcare SaaS: real registration/login for **Doctors** and **Patients**,
role-protected dashboards (placeholders for future modules), logout, forgot/reset password.
Prototype — synthetic data only.

## Stack
- Frontend: React 19 + Vite + Tailwind v4 + shadcn/ui (`frontend/`), calls relative `/api/*`.
- Backend: FastAPI + SQLAlchemy 2 (async, asyncpg) + Alembic (`backend/`).
- DB: PostgreSQL 15 running in-pod under supervisor program `postgresql`, db `qhs`, role `qhs_app`.
  (Template's MongoDB is unused by this app.)

## Data model (PostgreSQL, migration `alembic/versions/0001_auth_tables.py`)
- `users`: id UUID PK, full_name varchar(100), email varchar(255) UNIQUE (`users_email_key`, lowercase CHECK),
  phone varchar(20), password_hash varchar(255) (bcrypt, cost 12), role ENUM `user_role`('doctor','patient'),
  is_active bool default true, created_at/updated_at timestamptz default now().
- `password_reset_tokens`: id, user_id FK→users (cascade), token_hash (sha256, unique), expires_at, used_at, created_at.
- `revoked_tokens`: jti PK, expires_at, revoked_at (logout denylist).

## Auth rules
- JWT (HS256, `JWT_SECRET` env) in httpOnly cookie `qhs_access_token` (SameSite=Lax, Secure). 60 min, or 7 days with "Remember me".
- Patients: active on register. **Doctors: is_active=false on register → login returns 403 `doctor_pending_approval`**
  until approved via CLI: `cd /app/backend && python manage.py approve-doctor <email>`.
- Login requires selected role to match account role (403 `role_mismatch`, only after password is verified).
- Wrong password / unknown email → 401 "Invalid email or password". 5 failures / 15 min per email+IP → 429.
- Tokens issued before the user's last update (e.g. password reset) are rejected; logout revokes the jti.
- RBAC: `GET /api/doctor/dashboard` doctor-only, `GET /api/patient/dashboard` patient-only (403 otherwise).

## Endpoints (Swagger: /api/docs)
POST /api/auth/register (201 | 409 dup | 422) · POST /api/auth/login (200 | 401 | 403 | 422 | 429)
POST /api/auth/logout (200) · GET /api/auth/me (200 | 401) · POST /api/auth/forgot-password (always 200 generic)
POST /api/auth/reset-password (200 | 400 invalid/expired/used | 422)

## Password reset
Generic response always; token never in API response. Email sent via Emergent managed email (Resend)
with link `${APP_URL}/reset-password?token=...` (30 min, single use). When `APP_ENV=development`,
the link is also logged to `/var/log/supervisor/backend.err.log` as `[DEV ONLY] Password reset link`.

## Dashboards (v0.2)
- Doctor (`/doctor/*`, AppShell navy sidebar + topbar search/notifications/profile menu):
  dashboard, patients, genetic-analysis, prescriptions, pgx-risk-queue, clinical-alerts, medicine-schedule, audit-logs, settings.
- Patient (`/patient/*`): dashboard, profile, genetic-report, allergies, prescriptions, medicine-schedule, ai-assistant, human-body, settings.
- Backend (all role-gated via require_role; cross-role → 403, anonymous → 401):
  GET /api/doctor/overview?range=7d|30d|90d (422 otherwise), GET /api/doctor/sections/{key} (404 unknown),
  GET /api/patient/overview, GET /api/patient/sections/{key} (genetic-report, allergies, prescriptions, medicine-schedule).
- DATA SOURCE: all clinical content is SYNTHETIC from `backend/services/demo_data.py` (`is_demo: true`, "Demo data" badges in UI),
  deterministic, no dosages, no recommendations. REAL (PostgreSQL via /api/auth/me): user name/email/phone/role/status/created_at
  (welcome headings, profile menu, My Profile/Settings), and patient profile-completion % (computed from real account fields).
- Demo-only interactions (not persisted): marking doses taken/skipped, notification preference toggles, Add Patient/Create Prescription quick actions (toast + navigate).

## Frontend routes
/login, /register, /forgot-password, /reset-password?token=, /doctor/<section>, /patient/<section> (protected; wrong role redirects to own dashboard).

## Admin Panel (v0.3) — all LIVE PostgreSQL data (no demo data)
- Role `admin` (enum value added in migration `0002_admin_panel`). Cannot self-register (RegisterRequest role = doctor|patient → 422).
  Admin role can only be granted from the server: `python manage.py create-admin <email> --name ..` (unusable random password +
  emailed/printed 24h set-password link) and `python manage.py admin-link <email>`.
- Admin sign-in: separate page `/admin/login` (POST /api/auth/login with role "admin"). Main /login page unchanged.
  Admin logging in as doctor/patient → 403 role_mismatch; non-admin selecting admin → 403.
- Admin sessions: lifetime = user_settings.session_timeout_minutes (15–480, default 60), no remember-me.
- New columns on users: verification_status ('not_required'|'pending'|'approved'|'rejected'), verification_note, verified_at,
  verified_by, last_login_at, tokens_valid_after (JWTs with iat < this are rejected; set on password change/reset, role change,
  deactivation, doctor rejection, "sign out other sessions"). New tables: user_settings, audit_logs (append-only: DB trigger blocks UPDATE/DELETE).
- Doctor rejected → is_active=false, login 403 `doctor_rejected`, record kept; can be re-approved.
- Endpoints (all `require_admin`; doctor/patient → 403, anon → 401; admin → /api/doctor/* and /api/patient/* → 403):
  GET /api/admin/stats · GET /api/admin/users?role=doctor|patient&status&verification&q&page&page_size · GET/PATCH /api/admin/users/{id}
  POST /api/admin/users (doctor|patient only; doctor created by admin = approved) · POST /api/admin/users/{id}/activate|deactivate|send-password-link
  (cannot target self or other admins → 403; activating unapproved doctor → 409) · GET /api/admin/verifications?status=pending|approved|rejected
  POST /api/admin/verifications/{id}/approve {note?} | reject {reason ≥5 chars} · GET /api/admin/audit-logs?user&action&date_from&date_to&page (UTC)
  GET /api/admin/reports?months=3|6|12 · GET /api/admin/settings · PATCH /api/admin/settings/profile · PUT /api/admin/settings/preferences
  POST /api/admin/settings/password · POST /api/admin/settings/revoke-sessions
- Audit actions: auth.login|login_failed|logout|password_reset_requested|password_reset, user.registered|created|updated|role_changed|
  activated|deactivated|password_link_sent, doctor.approved|rejected, admin.profile_updated|password_changed|preferences_updated|sessions_revoked.
- Admin never sees password hashes or clinical data. Notification preferences are stored but no notification emails are sent yet.
- Frontend: /admin/{dashboard,users,verifications,audit-logs,reports,settings,profile}, sidebar Logout.
