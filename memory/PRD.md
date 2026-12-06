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
- Latest request (2026-12-06): fill the PGx Risk Queue with synthetic data; user selected interactive examples isolated from real records.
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

### Phase 5 — Interactive synthetic PGx examples (complete 2026-12-06)
- User request: “for PGx Risk Queue fill sentactic data”. Approved choice: **Interactive examples**, with review/dismiss actions that do not change real records.
- `/doctor/pgx-risk-queue` now initially displays 8 clearly labeled fictional examples: 4 critical, 3 warning, 1 informational. Example gene/drug associations and severity mappings reference existing QHS seeded rules; they are not newly validated clinical guidance.
- Preserved the existing queue table and styling. Added Synthetic examples / Real patients source controls, source references, status filtering, and Reset examples.
- Search supports patient name, health ID, gene, and medication; severity/status filters combine. Sample reviews/dismissals support optional notes, visible saved notes, cancel, and reviewed/dismissed views.
- **MOCKED/UI-only**: sample data and review state exist only in page memory. Leaving/reloading resets them; source toggling within the page retains sample state. Reset restores the original 8 entries and clears filters/drafts.
- Synthetic mode disables the live queue query, and sample actions return before any sync/review/dismiss API calls. No sample patients, prescriptions, clinical alerts, or audit entries are inserted. Sample names are not linked to real patient profiles. No backend/authentication/database changes.
- Existing real-patient API and profile navigation remain available through the Real patients source. Source changes clear pending notes/review targets; real sync/review also invalidate the clinical-alerts query.
- Files: `frontend/src/pages/doctor/PgxRiskQueuePage.tsx`, `PgxQueueRows.tsx`, `pgxQueueSamples.ts`.
- Verification: TypeScript check and targeted lint passed; authenticated external preview smoke check showed all 8 rows. `/app/test_reports/iteration_4.json`: **11/11 executed frontend test groups passed**, including notes/review/dismiss/cancel/reset/reload, searches/filters, unique test IDs, and responsive widths 320/768/1024/1440 (table-local scrolling allowed). Network checks confirmed zero alert requests, clinical mutations, or sample IDs submitted during synthetic-only actions.
- Coverage limitation: real-source switching/live API flow was not browser-tested because existing GET `/api/alerts/pgx-queue` auto-syncs and can write alerts. Source-switch draft clearing/state preservation were source-inspected only. SPA leave/return reset not separately browser-tested; full reload reset passed. No application changes by testing agent.
- Test credentials unchanged; reuse `/app/memory/test_credentials.md`.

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

### P0
- No blocking issues found in the requested synthetic-example feature.

### P1 (High — user will notice)
- Complete real-source toggle/positive PGx regression against an isolated clinical database, including duplicate prevention (existing real-data workflow, not required for sample interactions).
- Patient profile self-edit: DOB, blood group, city from patient's own dashboard
- Alert re-creation on data change (new prescription after dismiss)

### P2 (Nice to have)
- Optional enhancement: isolated synthetic patient detail previews (not real profile links).
- Medicine schedule / adherence tracking
- Appointment system
- Prescription refill dispensing workflow

## Test Credentials
- Doctor: drjohn@qhstest.com / Doctor@123!
- Patient: alice@qhstest.com / Patient@123!
- Admin: created via CLI only (`python backend/manage.py create-admin`)
