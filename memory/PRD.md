# Quick Health Spectrum (QHS) — Product Requirements Document

## Original Problem Statement
Implement real authentication and authorization for the existing QHS React + TypeScript frontend.
- Python FastAPI backend with PostgreSQL (SQLAlchemy 2.x, Psycopg 3, Alembic, Pydantic v2)
- Argon2id password hashing, JWT access tokens, rotating refresh tokens
- Real patient and doctor registration, login, session restoration, logout
- Role validation on backend; redirect doctors and patients to their respective dashboards
- Protect dashboard routes against unauthorized access
- Display authenticated user's actual name
- No Supabase, Firebase, MongoDB
- No admin dashboard, forgot password, or email verification in this phase

## User Personas
- **Patients**: Self-register, login immediately, see patient dashboard with health ID
- **Doctors**: Self-register (pending verification), login, see doctor dashboard (clinical features gated until verified)

## Architecture

### Backend (FastAPI + PostgreSQL)
- **Port**: 8001 (supervisor-managed)
- **DB**: PostgreSQL 15, database `qhs_db`, user `qhs_app`
- **ORM**: SQLAlchemy 2.x async (`async_sessionmaker`, `expire_on_commit=False`)
- **Driver**: Psycopg 3 (`postgresql+psycopg://`)
- **Migrations**: Alembic (`0001_initial_schema`)

### Frontend (Vite + React 19 + TypeScript)
- **Port**: 3000 (Vite dev server, supervisor-managed)
- **API routing**: Vite proxy `/api → localhost:8001` (no frontend .env needed)
- **Auth state**: In-memory access token + HttpOnly refresh cookie
- **Session**: React Query cache, restored via `/api/auth/refresh` on page reload

### Key Files
- `backend/routers/auth.py` — registration, login, refresh, logout, /me
- `backend/deps.py` — `get_current_user` dependency (SELECT + selectinload)
- `backend/services/auth_service.py` — session lifecycle, cookies
- `backend/core/security.py` — password hashing, JWT
- `backend/models/` — User, Doctor, Patient, RefreshSession, PasswordResetToken, AuditLog
- `frontend/src/lib/api.ts` — typed HTTP client
- `frontend/src/lib/session.ts` — beginSession / endSession
- `frontend/src/pages/Login.tsx` — login form
- `frontend/src/pages/Register.tsx` — registration form (patient + doctor)
- `frontend/src/components/qhs/ProtectedRoute.tsx` — role-based route guard

### Database Tables
- `users` — id, full_name, email, phone_number, password_hash, role, account_status
- `doctors` — medical profile, verification_status (pending/verified/rejected/suspended)
- `patients` — health_id (QHS-XXXXX), demographics
- `refresh_sessions` — hashed rotating refresh tokens, family_id for reuse detection
- `password_reset_tokens` — hashed, expiring, single-use
- `audit_logs` — immutable admin action log

## What's Been Implemented (Dec 2026)

### Core Auth (Complete ✅)
- Patient self-registration → immediate login
- Doctor self-registration → pending verification, can login but clinical features gated
- JWT access tokens (15 min) + rotating refresh tokens (HttpOnly cookie)
- CSRF double-submit protection
- Role mismatch detection (server-side, never trusts client role)
- Account status enforcement (suspended accounts blocked)
- Rate limiting on login/registration
- Session restoration on page reload (via /auth/refresh)
- Logout (server-side revocation)

### Critical Bug Fixed (Dec 2026)
- **Root cause**: `load_user()` in `auth.py` used double `db.refresh()` which caused `MissingGreenlet` error on `updated_at` column (`onupdate=func.now()` expires at flush time, not commit time — `expire_on_commit=False` doesn't help for this)
- **Fix**: Replaced double-refresh with fresh `SELECT ... options(selectinload(doctor), selectinload(patient))` in both `load_user()` and `get_current_user()`

### Also Implemented (by previous session)
- Private admin portal at `/qhs-control/login` and `/qhs-control/dashboard`
- Admin CLI for creating admin accounts (`backend/manage.py`)
- Demo seed script (`backend/scripts/seed_demo.py`)
- Doctor verification workflow with admin approval/rejection/notes
- Audit logging for all admin actions
- Admin APIs: dashboard stats, doctor/patient management, audit logs

## Backlog / Not Yet Implemented

### P0 (Must for production)
- SMTP configuration for password reset emails (backend ready, SMTP config deferred)
- Admin MFA (noted as required before production deployment)
- Doctor verification by admin (admin portal exists, needs real admin account)

### P1
- Patient profile completion (edit demographics)
- Doctor profile updates
- Password change (authenticated user)

### P2
- Email verification on registration
- Clinical features (prescriptions, genetic data, appointments)
- Mobile-responsive improvements

## Environment Variables (backend/.env)
- `DATABASE_URL` — `postgresql+psycopg://qhs_app:...@localhost:5432/qhs_db`
- `JWT_SECRET_KEY` — min 32 chars
- `FRONTEND_URL` — preview/prod URL (used for CORS and password reset links)
- `CORS_ORIGINS` — comma-separated additional origins
- `COOKIE_SECURE` — `true` in production, `false` for plain HTTP dev
- `SMTP_*` — email config (all empty until configured)
