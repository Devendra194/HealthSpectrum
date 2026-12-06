# QHS — Product Requirements Document

## Original Problem Statement
Build a fully functional QHS (Quick Health Spectrum) platform for genomics-informed healthcare:
- Doctor + Patient login and registration using FastAPI + PostgreSQL
- Preserve existing React TypeScript UI; no redesign, no paid APIs
- Patient profiles with clinical data: genetics, allergies, medications, prescriptions
- PDF/image lab report OCR auto-fill with doctor review before saving
- 100-entry Gene-Drug Clinical Interaction Matrix (CPIC/PharmGKB) seeded into PostgreSQL
- Medicine compatibility checker: gene-drug + allergy-drug cross-reactivity
- Real clinical alerts generated from allergy/PGx screening — reviewable, dismissible
- PGx Risk Queue showing active gene-drug interactions per patient
- Prescriptions module with Rx numbers, dates, refills, status
- Audit logs recording every clinical action
- Never automatically prescribe or adjust doses

## Architecture
- **Frontend**: React + TypeScript + Vite + Tailwind + shadcn/ui
- **Backend**: FastAPI (Python) + SQLAlchemy (async) + Alembic
- **Database**: PostgreSQL (via `DATABASE_URL` env var)
- **Auth**: JWT (access + refresh tokens), bcrypt password hashing

## Key Routes

### Auth
| Route | Description |
|-------|-------------|
| `POST /api/auth/register/doctor` | Doctor registration |
| `POST /api/auth/register/patient` | Patient registration |
| `POST /api/auth/login` | Login (role: doctor/patient) |

### Doctor Dashboard
| Route | Description |
|-------|-------------|
| `GET /api/doctor/overview` | Real KPIs from DB (is_demo=false) |
| `GET /api/doctor/sections/{key}` | Section pages (patients, audit-logs, prescriptions) |

### Clinical
| Route | Description |
|-------|-------------|
| `GET /api/clinical/patients` | All registered patients (real only) |
| `GET /api/clinical/patients/{uuid}` | Individual patient profile |
| `PATCH /api/clinical/patients/{id}/genetics` | Save genetic markers |
| `PATCH /api/clinical/patients/{id}/allergies` | Save allergies |
| `PATCH /api/clinical/patients/{id}/medications` | Save medications |
| `POST /api/clinical/ocr` | OCR PDF/image → gene/variant extraction |
| `POST /api/clinical/check` | Compatibility check (PGx + allergy) |

### Prescriptions
| Route | Description |
|-------|-------------|
| `GET /api/prescriptions` | All prescriptions (filterable by status) |
| `GET /api/prescriptions/patients/{id}` | Patient-specific prescriptions |
| `POST /api/prescriptions/patients/{id}` | Create prescription (Rx# auto-generated) |
| `PATCH /api/prescriptions/{id}` | Update status/details |

### Alerts
| Route | Description |
|-------|-------------|
| `GET /api/alerts` | All clinical alerts (auto-syncs on call) |
| `POST /api/alerts/sync` | Explicit sync from patient data |
| `GET /api/alerts/pgx-queue` | PGx gene-drug alerts only |
| `PATCH /api/alerts/{id}/review` | Mark reviewed + add note (audit logged) |
| `PATCH /api/alerts/{id}/dismiss` | Dismiss alert + reason (audit logged) |

## What's Been Implemented

### Phase 1 — Auth (complete)
- Doctor + Patient registration and login
- JWT auth, bcrypt hashing, role-based protected routes
- Doctor dashboard, patient dashboard

### Phase 2 — Clinical Features (complete)
- Patient profile page with tabs: Overview, Genetics, Allergies, Medications, Prescriptions, Compatibility
- 100 PGx rules seeded from CPIC/PharmGKB gene-drug matrix
- OCR: PyMuPDF (PDF) + Tesseract (images), gene/variant extraction
- Doctor review required before saving OCR-derived data
- Compatibility checker: gene-drug + allergy-drug cross-reactivity (drug family aware)
- Risk levels: contraindicated → high → moderate → low → informational

### Phase 3 — Real Data Only (complete Dec 2026)
- Removed ALL synthetic/demo patients everywhere
- Dashboard KPIs from real PostgreSQL counts
- Dedicated DoctorPatientsList page at /doctor/patients
- Download PDF button on patient profile
- Allergy alerts in compatibility tab

### Phase 4 — Prescriptions + Alerts + PGx Queue (complete Dec 2026)
- **Prescriptions**: Rx# auto-generated (QHS-RX-YYYY-NNNN), doctor adds per patient, complete/cancel from list or profile
- **ClinicalAlerts**: Generated from allergy-drug + pgx-gene-drug screening, auto-sync on page load, dedup_key prevents duplicates, Review/Dismiss with notes → recorded in audit_logs
- **PGx Risk Queue**: Filtered view of pgx_gene_drug alerts with gene/variant/marker table
- **Audit Logs**: Real entries from alert review/dismiss actions + existing auth events
- **Shared drug_utils.py**: `same_family()` and `variants_overlap()` used by both compatibility checker and alert sync

## Data Models

### Prescription
rx_number (QHS-RX-YYYY-NNNN), patient_id, doctor_id, medication_name, dosage, instructions, start_date, end_date, refills_allowed, refills_remaining, status (active/completed/cancelled)

### ClinicalAlert
patient_id, alert_type (allergy_drug | pgx_gene_drug), severity (critical/warning/info), title, detail, medication, gene, allergen, high_risk_marker, source, dedup_key (unique), status (active/reviewed/dismissed), review_notes, reviewed_by, reviewed_at

### PatientGeneticMarker
gene, variant, phenotype, notes, confirmed_by (doctor UUID)

### PatientAllergy
allergen, severity, reaction, confirmed_by

### PatientMedication
medication_name, dosage, status (active/discontinued), prescribing_doctor_id

### PgxRule (100 seeded)
pair_number, gene, medication, high_risk_marker, clinical_impact, alert_action, risk_level, source

## Prioritized Backlog

### P1 (High — user will notice)
- Patient profile self-edit: DOB, blood group, city from patient's own dashboard
- Alert re-creation on data change (new prescription after dismiss)

### P2 (Nice to have)
- Medicine schedule / adherence tracking
- Appointment system
- Prescription refill dispensing workflow

## Test Credentials
- Doctor: drjohn@qhstest.com / Doctor@123!
- Patient: alice@qhstest.com / Patient@123!
- Admin: created via CLI only (`python backend/manage.py create-admin`)
