# QHS — Product Requirements Document

## Original Problem Statement
Build a fully functional QHS (Quick Health Spectrum) platform for genomics-informed healthcare:
- Doctor + Patient login and registration using FastAPI + MongoDB (migrated from PostgreSQL 2026-12-07)
- Preserve existing React TypeScript UI; no redesign, no paid APIs
- Patient profiles with clinical data: genetics, allergies, medications, prescriptions
- PDF/image lab report OCR auto-fill with doctor review before saving
- 100-entry Gene-Drug Clinical Interaction Matrix (CPIC/PharmGKB) seeded into PostgreSQL
- Medicine compatibility checker: gene-drug + allergy-drug cross-reactivity
- Real clinical alerts generated from allergy/PGx screening — reviewable, dismissible
- PGx Risk Queue showing active gene-drug interactions per patient
- Latest request (2026-12-06): fill the PGx Risk Queue with synthetic data; user selected interactive examples isolated from real records.
- Follow-up (2026-12-06): “same like that also fill prescriptions and clinincal alerts similar to that”. User chose **Connected sample records**, sharing fictional patients and supported changes across the sample pages.
- Prescriptions module with Rx numbers, dates, refills, status
- Audit logs recording every clinical action
- Never automatically prescribe or adjust doses

## Architecture
- **Frontend**: React + TypeScript + Vite + Tailwind + shadcn/ui
- **Backend**: FastAPI (Python) + SQLAlchemy (async) + Alembic
- **Database**: MongoDB (Emergent-managed, via `MONGO_URL` + `DB_NAME`; Motor async driver)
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
- **MOCKED/UI-only**: initially page-local; superseded by Phase 6 shared doctor-workspace memory, preserving samples across page navigation and resetting on reload/sign-out/reset.
- Synthetic mode disables the live queue query, and sample actions return before any sync/review/dismiss API calls. No sample patients, prescriptions, clinical alerts, or audit entries are inserted. Sample names are not linked to real patient profiles. No backend/authentication/database changes.
- Existing real-patient API and profile navigation remain available through the Real patients source. Source changes clear pending notes/review targets; real sync/review also invalidate the clinical-alerts query.
- Files: `frontend/src/pages/doctor/PgxRiskQueuePage.tsx`, `PgxQueueRows.tsx`, `pgxQueueSamples.ts`.
- Verification: TypeScript check and targeted lint passed; authenticated external preview smoke check showed all 8 rows. `/app/test_reports/iteration_4.json`: **11/11 executed frontend test groups passed**, including notes/review/dismiss/cancel/reset/reload, searches/filters, unique test IDs, and responsive widths 320/768/1024/1440 (table-local scrolling allowed). Network checks confirmed zero alert requests, clinical mutations, or sample IDs submitted during synthetic-only actions.
- Coverage limitation: real-source switching/live API flow was not browser-tested because existing GET `/api/alerts/pgx-queue` auto-syncs and can write alerts. Source-switch draft clearing/state preservation were source-inspected only. SPA leave/return reset not separately browser-tested; full reload reset passed. No application changes by testing agent.
- Test credentials unchanged; reuse `/app/memory/test_credentials.md`.

### Phase 6 — Connected prescription and clinical-alert examples (complete 2026-12-06)
- User approved connected sample records, preserving existing UI and isolating all fictional data from real clinical records.
- Added **12 sample prescriptions** (10 active, 1 completed, 1 cancelled), **10 sample clinical alerts** (8 PGx, 2 exact-match allergy examples), linked to the same 8 fictional patients as the PGx queue. No dosing guidance seeded; dosage displays “Not specified (sample)”.
- Shared React provider inside doctor workspace: sample source selection and changes survive navigation among Prescriptions, Clinical Alerts, PGx, and other doctor pages. All samples reset on reload, sign-out, or **Reset all examples** on any of the three sample pages. This replaces Phase 5's page-leave reset behavior.
- New sample prescription form: fictional-patient dropdown only, required patient/medication validation, date ordering, integer refills 0–12, dosage/instructions/notes capture, cancel/close. Modal is keyboard-accessible and scrollable on mobile.
- Complete/cancel a sample Rx updates its linked alert to synthetic-only `resolved` when the last active Rx for that exact patient/drug ends. Resolved entries show “No active sample prescription. Historical example only.” in both alert views. Re-adding that exact pair reactivates the same alert with cleared review state; duplicates never add extra alerts. Duplicate active Rx preserve existing review/dismiss state until final exposure ends.
- Only predefined sample patient–drug pairs are screened, normalized for case/whitespace. Unknown drugs and wrong-patient pairs show **Not assessed — no matching sample rule**, never invented risks or a claim of safety.
- Clinical Alerts and PGx review/dismiss/note changes sync bidirectionally. All pages support search, status/severity/type filters as applicable; reset clears draft forms/filters and all connected sample edits.
- **MOCKED/UI-only:** no database, backend, authentication, integrations, or real audit-record changes. Sample queries are disabled, and all sample mutations return before API calls. Fake patients do not navigate to actual patient profiles. Existing real source remains accessible; real mutations reject sample identifiers defensively.
- New files: `NewPrescriptionModal.tsx`, `ClinicalAlertCard.tsx`, `samples/clinicalSamples.ts`, `samples/sampleReducer.ts`, `samples/useClinicalSamples.ts`, `samples/ClinicalSamplesProvider.tsx`, `samples/SampleSourceControls.tsx`; updated `App.tsx`, `PrescriptionsPage.tsx`, `ClinicalAlertsPage.tsx`, `PgxRiskQueuePage.tsx`, `PgxQueueRows.tsx`.
- Preview smoke initially found stale Vite resolution after a file extension rename. Fixed by using a distinct hook module basename (`useClinicalSamples.ts`); subsequent authenticated smoke passed with 10 active sample Rx rows.
- Testing: `/app/test_reports/iteration_5.json`: **11/11 browser test groups + 7/7 reducer tests passed**, typecheck passed, targeted implementation lint clean. Confirmed cross-page persistence, duplicate/resolved/reactivated scenarios, validation, note synchronization, global reset, reload/sign-out, unique test IDs, and responsive pages/modal at 320/768/1024/1440.
- Network verification: **zero clinical API requests and no sample identifiers submitted during sample-only actions**. Only a read-only real prescriptions fetch was allowed for source-switch checks. Existing auto-writing real alert GET requests were deliberately aborted before reaching the server; error/retry states and return-to-sample preservation passed. Successful real-alert fetch/sync/mutations still need an isolated real-data regression.
- Test-only additions: `/app/tests/connected_samples_browser.py`, `samples/sampleReducer.test.ts`, `/app/test_reports/connected_samples_results.json`, `/app/test_reports/pytest/connected_reducer.xml`. No application fixes from testing agent; no credentials created or changed.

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
- No blocking issues found in connected synthetic prescriptions, clinical alerts, or PGx examples.

### P1 (High — user will notice)
- Complete successful real-alert fetch/sync/mutations and positive PGx regression against an isolated clinical database, including duplicate prevention. Source toggle, safe real prescription fetch, real-alert error states, and sample-state preservation are now verified.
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

## Stage 9 — Medicine Schedule + Patient Records (2026-12-07)
- New tables (alembic 0004/0005): medication_schedules (1 per prescription, effective-dated time_history), dose_logs (taken/skipped/missed per slot, marked_at/marked_by), reminder_preferences (enabled, lead_minutes, missed_window_minutes default 120).
- Schedules auto-generated on prescription create (frequency parsed from dosage/instructions; default 08:00). Doctor changes timings only via PATCH /api/prescriptions/{id} {schedule_times} (audited); dosage change re-derives timings from today; cancel/complete → schedule inactive. Past days keep their original timings.
- Unmarked doses past the window show "Missed — unconfirmed" (computed on read, patient can correct).
- Endpoints: GET /api/medicine-schedule/me, POST /me/doses, GET/PUT /me/preferences (patient); GET /api/medicine-schedule/patients/{id} (doctor); GET /api/patient/clinical-profile, /api/patient/prescriptions.
- UI: /doctor/medicine-schedule, /patient/medicine-schedule (day/week calendar, mark buttons, upcoming reminders, prefs, history), /patient/genetic-report, /patient/allergies, /patient/prescriptions (download .html / print). In-app reminder banner in patient shell (no push).
- Env: local PostgreSQL installed in pod; re-provision after pod restart with `bash /app/scripts/setup_postgres.sh`.

## Backlog
- P1: store patient time zone server-side (currently client-supplied tz)
- P2: patient dashboard medicine panel still uses demo data; wire to real schedule

## Iteration — PGx sync, tag cleanup, Add Patient (2026-12-08)
- PGx/allergy alert sync runs automatically after genetics/allergies/medications saves; stale alerts → `resolved` (hidden), re-activated when the match returns; dedup_key prevents duplicates. Frontend invalidates pgx-queue/clinical-alerts after saves.
- DemoBadge renders only with explicit label (e.g. "Coming soon", "Not saved yet"); "Demo data" tags and "synthetic" count prefixes removed. Kept: synthetic-mode notices, login prototype notice, dashboard simulated-data line.
- care_links table (alembic 0006; existing doctor×patient pairs backfilled as approved). Doctor: Add Patient dialog → GET /api/clinical/link-lookup?health_id, POST /api/clinical/link-requests, GET /api/clinical/link-requests. Patient: GET /api/patient/care-requests, POST /api/patient/care-requests/{id} {approve}. Consent banner in patient shell.
- Doctor data scoped to approved links: clinical patients/profile/saves/check, prescriptions (list/patient/create/update), alerts list + pgx queue, doctor medicine schedule, doctor overview KPIs/recent patients (overview now counts real active Rx + critical alerts).
## Backlog
- P1: patient /overview still uses demo_data (genetic status/prescriptions hardcoded); doctor overview alerts list empty
- P2: alert review/dismiss endpoints not scoped to care links; sex defaults to M when gender missing

## Iteration — AI Evaluation Score hardening (2026-12-07, additive only)
Goal: lift Testing 0 / Security 60 / Accessibility 76 without touching existing features, APIs, UI, schema or records.
- Security (+): new `core/security_headers.py` middleware adds X-Content-Type-Options, X-Frame-Options:DENY, Referrer-Policy:no-referrer, Permissions-Policy, COOP, CORP, CSP (`default-src 'none'; frame-ancestors 'none'; base-uri 'none'`), and HSTS outside development. Swagger/ReDoc/openapi.json now only exposed when APP_ENV=development.
- Testing (+): two new pytest files — `backend/tests/test_security_hardening.py` (12 tests: header presence, CORS no-wildcard, auth guards, no stacktrace leak, generic auth errors) and `backend/tests/test_api_contract.py` (9 tests: health JSON shape, validation errors, forgot-password enumeration guard, refresh/logout contracts). 21/21 passing.
- Accessibility (+): AppShell now has skip-to-main link, `<main id="main-content" role="main">`, `<header role="banner">`, labelled search input, aria-labels on sidebar nav + nav links, aria-expanded on mobile nav button, aria-label on notifications button reflecting unread count, aria-hidden on decorative icons. FormBits: `aria-live` on field errors, `role=progressbar` + aria-valuetext on password strength, aria-hidden on icons. ReminderBanner: `role=status` + `aria-live=polite`. QhsLogo link has aria-label. RoleToggle icon marked aria-hidden (already had role=tablist + aria-selected).
- Zero changes to routers/services/models/alembic/routes/business logic. Testing agent iteration_9 report: 100% backend (21/21 new) + 100% frontend smoke, no regressions.


### Phase 7 — Migrated PostgreSQL -> MongoDB (2026-12-07)
- User request: "shift the backend and database from PostgreSQL to emergents". Choices: fresh start with sample data, keep all features/screens identical.
- Replaced SQLAlchemy/Alembic/psycopg with Motor. `models/base.py` Document base (UUID string `_id`, dates as ISO strings). Doctor/Patient profiles embedded in `users`.
- Indexes created on startup (`core/database.py`), 100 PGx rules + dev demo accounts seeded (`services/seed.py`). Health IDs from atomic `counters` collection.
- Same API shapes. Fixes: allergy family-match typo (drug_utils), save-genetics/allergies/meds now insert-then-delete, alert review/dismiss scoped to linked patients, doctor sections (patients/prescriptions/audit-logs) scoped to the doctor.
- Admin created via `python manage.py create-admin` (see test_credentials.md).

## Backlog (from review iteration_1)
- P0: doctor self-registration auto-verified (no admin approval); rejected doctors keep clinical access
- P1: compatibility check not run automatically when issuing prescriptions; PGx allele matching too loose (e.g. HLA-B *57:02 vs *57:01)
- P1: patient dashboard overview still returns empty clinical lists; reviewed/dismissed alerts never reopen; allergy severity edits not reflected in existing alerts
- P2: SMTP not configured (password reset email unavailable); schedule times for "every 6h" are not evenly spaced
