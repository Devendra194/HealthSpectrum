# QHS — Product Requirements Document

## Original Problem Statement
Build a fully functional QHS (Quick Health Spectrum) platform for genomics-informed healthcare:
- Doctor + Patient login and registration using FastAPI + PostgreSQL (hashed passwords, JWT, role-based access)
- Preserve existing React TypeScript UI exactly
- Remove all mock/static auth and demo data
- Doctor-facing patient profiles with clinical data: genetic markers, allergies, medications
- PDF/image lab report OCR auto-fill (PyMuPDF + Tesseract) with doctor review before saving
- Import 100-entry Gene-Drug Clinical Interaction Matrix (CPIC/PharmGKB) into PostgreSQL
- Medicine compatibility checker: gene-drug interactions + allergy-drug cross-reactivity
- Adverse reaction/contraindication display with risk levels, clinical recommendations, source refs
- Insufficient-information state when genetic data is missing
- No automatic prescribing or dose adjustment
- No paid APIs

## Architecture
- **Frontend**: React + TypeScript + Vite + Tailwind + shadcn/ui
- **Backend**: FastAPI (Python) + SQLAlchemy (async) + Alembic
- **Database**: PostgreSQL (via `DATABASE_URL` env var)
- **Auth**: JWT (access + refresh tokens), bcrypt password hashing

## Key Routes
| Route | Description |
|-------|-------------|
| `GET /api/doctor/overview` | Real KPIs from DB (is_demo=false) |
| `GET /api/doctor/sections/patients` | Real patient list from DB |
| `GET /api/clinical/patients` | All registered patients (real only) |
| `GET /api/clinical/patients/{uuid}` | Individual patient profile |
| `PATCH /api/clinical/patients/{id}/genetics` | Save genetic markers |
| `PATCH /api/clinical/patients/{id}/allergies` | Save allergies |
| `PATCH /api/clinical/patients/{id}/medications` | Save medications |
| `POST /api/clinical/ocr` | OCR PDF/image → gene/variant extraction |
| `POST /api/clinical/check` | Compatibility check (PGx + allergy) |
| `GET /api/clinical/pgx-rules` | List all 100 seeded PGx rules |

## What's Been Implemented

### Phase 1 — Auth (completed)
- Doctor + Patient registration and login
- JWT auth, bcrypt hashing, role-based protected routes
- Doctor dashboard, patient dashboard

### Phase 2 — Clinical Features (completed)
- Patient profile page with 5 tabs: Overview, Genetic Markers, Allergies, Medications, Compatibility
- 100 PGx rules seeded from CPIC/PharmGKB gene-drug matrix
- OCR: PyMuPDF (PDF) + Tesseract (images), gene/variant extraction
- Doctor review required before saving OCR-derived data
- Compatibility checker: gene-drug + allergy-drug cross-reactivity (drug family aware)
- Risk levels: contraindicated → high → moderate → low → informational
- Insufficient-data state when genetic markers absent

### Phase 3 — Real Data Only (completed Dec 2026)
- Removed ALL synthetic/demo patients everywhere
- `/api/doctor/overview` → real PostgreSQL counts, real patient list
- `/api/doctor/sections/patients` → real patients only, is_demo=false
- `/api/clinical/patients` → real patients only (was 24 demo + real, now real only)
- Dashboard KPIs: total registered patients, active medications, pending genetic reviews
- Dedicated `DoctorPatientsList` page at `/doctor/patients` with View Profile buttons
- Download PDF button on patient profile → print-ready clinical summary (no library needed)
- Allergy alerts in compatibility tab: flags medications matching documented allergens
- Removed "PROTOTYPE: synthetic demo data" sidebar banner
- 12/12 backend tests pass

## Data Models

### PatientGeneticMarker
gene, variant, phenotype, notes, confirmed_by (doctor UUID), patient_id

### PatientAllergy
allergen, severity (mild/moderate/severe/life_threatening/unknown), reaction, confirmed_by

### PatientMedication
medication_name, dosage, status (active/discontinued), prescribing_doctor_id, notes

### PgxRule (100 seeded)
pair_number, gene, medication, high_risk_marker, clinical_impact, alert_action, risk_level, source, is_verified

## Prioritized Backlog

### P0 (Critical — must fix before go-live)
- None currently

### P1 (High — user will notice)
- Patient profile self-edit: DOB, blood group, city, state from patient's own dashboard
- Allergy section: prompt to complete profile when key fields missing

### P2 (Nice to have)
- Prescriptions module with real data
- PGx risk queue with real data
- Clinical alerts based on actual interactions
- Medicine schedule / adherence tracking
- Appointment system
- Audit logs (real activity trail)

## Test Credentials
- Doctor: drjohn@qhstest.com / Doctor@123!
- Patient: alice@qhstest.com / Patient@123!
- Admin: created via CLI only (`python backend/manage.py create-admin`)
