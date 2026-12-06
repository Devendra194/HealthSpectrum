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
- **Doctors**: Self-register (no verification required), login, see doctor dashboard with patient profiles and clinical tools

## Architecture

### Backend (FastAPI + PostgreSQL)
- **Port**: 8001 (supervisor-managed)
- **DB**: PostgreSQL 15, database `qhs_db`, user `qhs_app`
- **ORM**: SQLAlchemy 2.x async (`async_sessionmaker`, `expire_on_commit=False`)
- **Driver**: Psycopg 3 (`postgresql+psycopg://`)
- **Migrations**: Alembic (`0001_initial_schema`, `0002_clinical_data`)

### Frontend (Vite + React 19 + TypeScript)
- **Port**: 3000 (Vite dev server, supervisor-managed)
- **API routing**: Vite proxy `/api → localhost:8001` (no frontend .env needed)
- **Auth state**: In-memory access token + HttpOnly refresh cookie
- **Session**: React Query cache, restored via `/api/auth/refresh` on page reload

### Key Files
- `backend/routers/auth.py` — registration, login, refresh, logout, /me
- `backend/routers/clinical.py` — patient profiles, genetics, allergies, medications, OCR, compatibility
- `backend/routers/doctors.py` — doctor profile + demo overview/sections
- `backend/deps.py` — `get_current_user` dependency (SELECT + selectinload)
- `backend/services/auth_service.py` — session lifecycle, cookies
- `backend/core/security.py` — password hashing, JWT
- `backend/models/` — User, Doctor, Patient, RefreshSession, PasswordResetToken, AuditLog, PgxRule, PatientGeneticMarker, PatientAllergy, PatientMedication
- `backend/scripts/seed_pgx.py` — seeds 100 gene-drug rules
- `frontend/src/lib/api.ts` — typed HTTP client (supports JSON + FormData)
- `frontend/src/lib/session.ts` — beginSession / endSession
- `frontend/src/pages/Login.tsx` — login form
- `frontend/src/pages/Register.tsx` — registration form (patient + doctor)
- `frontend/src/pages/doctor/PatientProfile.tsx` — full patient profile with 5 tabs
- `frontend/src/components/qhs/ProtectedRoute.tsx` — role-based route guard
- `frontend/src/components/qhs/AppShell.tsx` — sidebar nav (Genetic Analysis removed)

### Database Tables
- `users` — id, full_name, email, phone_number, password_hash, role, account_status
- `doctors` — medical profile, verification_status (always verified)
- `patients` — health_id (QHS-XXXXX), demographics
- `refresh_sessions` — hashed rotating refresh tokens, family_id for reuse detection
- `password_reset_tokens` — hashed, expiring, single-use
- `audit_logs` — immutable admin action log
- `pgx_rules` — 100 gene-drug interaction records (CPIC/PharmGKB), gene, medication, high_risk_marker, clinical_impact, alert_action, risk_level
- `patient_genetic_markers` — gene/variant pairs per patient, confirmed by doctor
- `patient_allergies` — allergen, severity, reaction per patient
- `patient_medications` — medication name, dosage, status per patient

## What's Been Implemented

### Core Auth (Complete ✅ — Dec 2026)
- Patient self-registration → immediate login
- Doctor self-registration → immediate full access (no verification required)
- JWT access tokens (15 min) + rotating refresh tokens (HttpOnly cookie)
- CSRF double-submit protection
- Role mismatch detection (server-side)
- Account status enforcement
- Rate limiting on login/registration
- Session restoration on page reload
- Logout (server-side revocation)

### Critical Bug Fixed (Dec 2026)
- **Root cause**: `load_user()` double `db.refresh()` caused `MissingGreenlet` on `updated_at`
- **Fix**: Fresh `SELECT ... options(selectinload)` in `load_user()` and `get_current_user()`

### Doctor Verification Gate Removed (Dec 2026)
- Doctors register as `verified` immediately; no admin approval needed

### Clinical Features (Complete ✅ — Dec 2026)
- 100 PGx rules imported from CPIC/PharmGKB PDF into PostgreSQL (`pgx_rules` table)
- Patient list shows both real registered patients + 24 synthetic demo patients
- Full patient profile page (`/doctor/patients/:patientId`) with 5 tabs:
  - Overview: demographics, blood group, DOB
  - Genetic Markers: view/add/edit with OCR upload (PDF/image)
  - Allergies: view/add/edit with severity
  - Medications: view/add/edit with status
  - Compatibility Check: select medications → cross-reference gene-drug rules → show alerts
- Medicine compatibility checker: matches patient genetic markers against 100 PGx rules, shows risk level (contraindicated/high/moderate/low/informational), clinical impact, alert action, disclaimer
- OCR: PyMuPDF (PDF) + Tesseract (images) extract gene/variant pairs from lab reports
- Doctor must review and confirm OCR results before saving
- Demo patients are read-only; real registered patients are fully editable
- ID normalisation: `QHS-P-{n}` dashboard format maps to `DEMO-{n-1001}` clinical format
- Genetic Analysis removed from doctor sidebar nav (merged into patient profiles)

## Backlog / Not Yet Implemented

### P0 (Must for production)
- SMTP configuration for password reset emails (backend ready, SMTP config deferred)
- Admin MFA (noted as required before production deployment)

### P1
- Patient profile completion (edit demographics: DOB, blood group, city)
- Doctor profile updates (edit specialization, hospital, years experience)
- Password change (authenticated user)
- `/doctor/patients` section page: add "View Profile" buttons to the patients section list (currently generic SectionPage)

### P2
- Email verification on registration
- Clinical features: prescriptions, appointments, medical history
- Real-time medication alerts
- Mobile-responsive improvements
- Admin portal activation (create admin account via CLI, then enable the portal)

## Environment Variables (backend/.env)
- `DATABASE_URL` — `postgresql+psycopg://qhs_app:...@localhost:5432/qhs_db`
- `JWT_SECRET_KEY` — min 32 chars
- `FRONTEND_URL` — preview/prod URL (used for CORS and password reset links)
- `CORS_ORIGINS` — comma-separated additional origins
- `COOKIE_SECURE` — `true` in production, `false` for plain HTTP dev
- `SMTP_*` — email config (all empty until configured)
