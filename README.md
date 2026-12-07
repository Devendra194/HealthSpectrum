# Quick Health Spectrum (QHS)

**One health profile. Connected care. Beyond geographical boundaries.**

![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black) ![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white) ![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white) ![MongoDB](https://img.shields.io/badge/MongoDB-47A248?logo=mongodb&logoColor=white) ![Status](https://img.shields.io/badge/Status-Hackathon%20Prototype-orange)

QHS is a genomics-informed healthcare web application developed by **Team CodeHackers, KGCE**. It brings patient medical records, pharmacogenomic (PGx) screening, prescriptions and medication adherence into connected doctor and patient workspaces.





## 🔐 Demo Login Credentials

Explore Quick Health Spectrum (QHS) using the following demo accounts. No additional registration is required.

### 🩺 Doctor Portal

| Email | Password |
|---|---|
| bob@gmail.com | Bob@12345 |

### 👤 Patient Portal

| Email | Password |
|---|---|
| lavanya@gmail.com | Lavanya@123 |
| abc@gmail.com | Abc@12345 |

### How to Access

1. Open the QHS web application.
2. Select Doctor or Patient on the login page.
3. Enter the corresponding demo credentials.
4. Sign in and explore the available features.

> **Note:** These accounts are intended exclusively for hackathon demonstrations, evaluation and testing. Do not upload real or confidential patient information.

## Problem statement

- The same medication can affect different patients differently because of genetic variation and other clinical factors.
- Medical reports, allergies and prescription histories can be fragmented across healthcare providers.
- Patients visiting a new hospital may need to reconstruct their medical history, potentially delaying assessment and leading to unnecessary repeat investigations.
- Following medication schedules and communicating adherence to doctors can be difficult.

## Our solution

QHS provides a portable health profile with a unique Health ID. A doctor can request access to an existing patient's profile, and the patient can approve or decline that request. Once authorized, the doctor can review the records available in QHS and use the rule-based screening tools to identify potential medication-related concerns.

Our vision is to support continuity of care across hospitals, cities and countries. This prototype shares records between participating QHS accounts; it does not currently establish interoperability with external hospital systems or guarantee international clinical availability.

## Key features

| Doctor portal | Patient portal |
| --- | --- |
| Dashboard and linked patient list | Personal dashboard and Health ID |
| Patient profiles and manual genetic marker entry | View personal genetic results and allergies |
| Genetic report extraction from PDFs and images | Approve or decline doctor access requests |
| Gene-drug and allergy compatibility screening | View prescriptions, download HTML and print |
| PGx Risk Queue and Clinical Alerts | Daily/weekly medicine schedules and in-app reminders |
| Prescription creation and status updates | Record taken, skipped or missed doses |
| Medication schedule and adherence review | Reminder preferences and medication history |

### Pharmacogenomics and clinical alerts

The backend seeds a 100-entry gene-drug reference matrix attributed in the code to CPIC/PharmGKB. It compares recorded genetic variants and medication names using deterministic matching, checks documented allergies and selected drug-family relationships, and surfaces potential risks and missing genetic information. The alert service synchronizes findings with the PGx Risk Queue, supports review/dismissal notes and records audit events.

### Genetic report extraction

Doctors can upload genetic reports (up to 10 MB). PyMuPDF extracts text from text-based PDFs; Tesseract OCR extracts text from images. The parser identifies recognized genes, variants and phenotypes and returns extraction warnings for review. This is not a general-purpose medical profile extraction system; image-only PDFs may require conversion to images first.

### Prescription and medication adherence

Doctors enter medication details and dosage. Prescriptions are stored in the database and used to generate medication schedules. Patients can record dose status with timestamps, and doctors can review adherence. Unconfirmed doses can be flagged after a configurable window. Reminders are in-app only; no background push delivery is established. Patient prescription downloads are HTML, with browser printing (including Save as PDF where supported).

### Access control and administration

The code includes role-based doctor, patient and administrator access, bcrypt password hashing, JWT access tokens, refresh sessions, security headers, audit logs, doctor verification and administrator TOTP MFA support. Doctor-patient care links restrict clinical record access. Password recovery depends on configured email delivery.

## Architecture

```mermaid
flowchart LR
    D[Doctor portal] --> F[React + TypeScript]
    P[Patient portal] --> F
    A[Admin console] --> F
    F -->|REST /api| B[FastAPI]
    B --> C[Authentication and care access]
    B --> G[PGx and allergy screening]
    B --> R[Report extraction]
    B --> S[Prescriptions and schedules]
    C --> M[(MongoDB)]
    G --> M
    S --> M
```

## Technology stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS 4, React Router |
| UI and data fetching | Base UI, TanStack Query, Lucide, Recharts |
| Backend | Python, FastAPI, Pydantic, Uvicorn |
| Database | MongoDB, Motor, PyMongo |
| Authentication | bcrypt, PyJWT, refresh sessions, TOTP |
| Document processing | PyMuPDF, Tesseract OCR, Pillow |
| Testing | pytest, HTTPX, Playwright |
| Development | Emergent AI |

## Repository structure

```text
HealthSpectrum-main/
├── backend/
│   ├── core/          # Configuration, database and security
│   ├── models/        # MongoDB document models
│   ├── routers/       # REST API endpoints
│   ├── schemas/       # Request/response validation
│   ├── services/      # Care access, schedules, audit and authentication
│   ├── scripts/       # PGx reference and demo seeding
│   ├── tests/         # Backend tests
│   ├── manage.py      # Administrator CLI
│   ├── requirements.txt
│   └── server.py
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   ├── lib/
│   │   ├── pages/     # Doctor, patient and admin screens
│   │   └── App.tsx
│   ├── package.json
│   └── vite.config.ts
├── tests/             # Browser and end-to-end tests
└── README.md
```

## Getting started

### Prerequisites

- Python 3.11+ (use a version compatible with the pinned dependencies)
- Node.js compatible with Vite 8 (a recent Node 22 LTS release is recommended), Yarn
- Running MongoDB instance
- Tesseract OCR installed on the system and available on PATH for image extraction

Clone this repository using the GitHub **Code** button and open the repository directory in your terminal.

### 1. Configure the backend

```bash
cd backend
python -m venv .venv
source .venv/bin/activate  # Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

Create `backend/.env` with the following local-development configuration:

```dotenv
APP_ENV=development
MONGO_URL=mongodb://localhost:27017
DB_NAME=qhs
JWT_SECRET_KEY=replace_with_a_random_secret_at_least_32_characters
FRONTEND_URL=http://localhost:3000
CORS_ORIGINS=http://localhost:3000
COOKIE_SECURE=false
```

Generate a unique JWT secret with `python -c "import secrets; print(secrets.token_urlsafe(48))"`. Never commit `.env`, credentials or real patient records. Use HTTPS and secure cookies outside local development.

Start the API:

```bash
uvicorn server:app --host 127.0.0.1 --port 8001 --reload
```

The application creates MongoDB indexes and seeds the PGx reference records at startup. Optional development-only demo accounts are seeded when `SEED_DEMO_PASSWORD` is configured; use synthetic data only.

### 2. Start the frontend

In a second terminal, from the repository root:

```bash
cd frontend
yarn install
yarn dev
```

Open **http://localhost:3000**. Vite proxies `/api` requests to the backend on port 8001. For production hosting, configure a same-origin reverse proxy for the API and SPA route fallback. The frontend includes Emergent-specific development packages, which must be reachable during installation.

### 3. Register and verify a doctor

Register a doctor and a patient using the web interface. For a local demo, the administrator CLI supports doctor verification:

```bash
# From backend/, with the virtual environment active
python manage.py set-doctor-status dr@example.org verified --reason "Local synthetic demo"
```

Use the actual registered email. Real-world verification requires checking professional credentials. The CLI also supports `create-admin`, `enable-admin-mfa` and `list-users`.

## API overview

Development Swagger documentation: http://localhost:8001/api/docs

| API path prefix | Purpose |
| --- | --- |
| `/api/health` | Backend and database health |
| `/api/auth` | Registration, authentication and sessions |
| `/api/doctor` | Doctor profile and dashboard |
| `/api/patient` | Patient records and care requests |
| `/api/clinical` | Patient profiles, genetics, OCR, compatibility and care links |
| `/api/alerts` | Clinical alerts and PGx risk queue |
| `/api/prescriptions` | Prescription management |
| `/api/medicine-schedule` | Medication schedules, dose logs and preferences |
| `/api/admin` | Authorized administration |

## Suggested demo workflow

1. Register a patient and obtain their Health ID.
2. Sign in as a verified doctor, locate the patient by Health ID and request access.
3. Sign in as the patient and approve the request.
4. Open the linked patient profile as the doctor; enter or extract genetic markers and review the results.
5. Check medication compatibility and inspect clinical alerts and the PGx Risk Queue.
6. Create a prescription with doctor-entered medication instructions.
7. Sign in as the patient, review the prescription and medicine schedule, and record a dose status.
8. Return to the doctor portal to review adherence.

## Testing

With the API running against a disposable test database:

```bash
cd backend
pytest
```

Frontend checks (from the repository root):

```bash
cd frontend
yarn typecheck
yarn lint
yarn build
```

The `tests/` directory also contains Playwright configuration and browser tests. Run with the frontend and backend available, after installing the test workspace dependencies and Chromium:

```bash
cd tests
yarn install
yarn playwright install chromium
yarn playwright test
```

## Current limitations and future scope

- Clinical rules are prototype reference data; their attribution and verification flags in code do not establish independent clinical validation. The matching algorithm is simplified and is not a comprehensive genotype/phenotype interpretation engine.
- The current prescription API creates active prescriptions directly; a mandatory backend screening/approval and override workflow should be added before clinical use.
- The AI Assistant is a placeholder and the Human Body page uses simulated content.
- Native prescription PDF generation, background notifications, comprehensive document extraction, external EHR interoperability (e.g., HL7 FHIR), and production security/compliance validation are future improvements.
- The current implementation uses MongoDB. PostgreSQL migration is not implemented in this snapshot, despite older documentation mentioning it.

## Clinical and privacy disclaimer

**QHS is a hackathon research prototype, not a validated medical device or a substitute for professional clinical judgment.** It must not be used to make real prescribing decisions without independent validation. A missing alert does not establish medication safety. Existing records do not eliminate medically necessary repeat tests. Use synthetic data for demonstrations; production use requires appropriate privacy, security, consent and regulatory assessment.

Reference resources: [CPIC](https://cpicpgx.org/) and [PharmGKB](https://www.pharmgkb.org/).

## Team

**Team CodeHackers — Konkan Gyanpeeth College of Engineering (KGCE)**

*Our vision: Wherever you go, your health history goes with you.*

## License

No license file was included in the reviewed repository snapshot. The project owners should select and add a license before distributing it as open-source software.
