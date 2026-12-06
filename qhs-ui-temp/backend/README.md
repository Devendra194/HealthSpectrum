# QHS Backend — Authentication module

FastAPI + SQLAlchemy 2 (async) + Alembic + PostgreSQL.

## Layout
```
backend/
  server.py            FastAPI app, CORS, /api router, Swagger at /api/docs
  core/config.py       settings from env (.env)
  core/database.py     async engine, session dependency, declarative Base
  core/security.py     bcrypt hashing, JWT create/decode, reset-token hashing
  core/rate_limit.py   in-memory login / forgot-password throttles
  models/user.py       ORM: User, PasswordResetToken, RevokedToken
  schemas/             Pydantic request/response models (no password_hash ever)
  deps.py              get_current_user, require_role(...)
  routers/auth.py      /api/auth/*
  routers/dashboard.py /api/doctor/dashboard, /api/patient/dashboard (RBAC examples)
  services/email.py    Emergent managed email (reset emails)
  alembic/             migrations
  manage.py            admin CLI (approve-doctor, deactivate-user, list-users)
```
Future modules (patients, genetics, prescriptions, reminders, CDS): add `models/<x>.py`,
`schemas/<x>.py`, `routers/<x>.py`, include the router in `server.py`, and create an Alembic revision.

## Setup
```bash
# 1. PostgreSQL
sudo -u postgres psql -c "CREATE ROLE qhs_app LOGIN PASSWORD '<strong-password>';"
sudo -u postgres psql -c "CREATE DATABASE qhs OWNER qhs_app;"
# 2. Env
cp .env.example .env   # fill DATABASE_URL, JWT_SECRET, CORS_ORIGINS, APP_URL
# 3. Deps + migrations
pip install -r requirements.txt
alembic upgrade head
# 4. Run
uvicorn server:app --host 0.0.0.0 --port 8001 --reload
```
New migration: `alembic revision --autogenerate -m "add patients"` then `alembic upgrade head`.

## Approving doctors
`python manage.py approve-doctor dr.name@example.com`

## Admin accounts
Admins cannot self-register and cannot be created from the panel.
```bash
python manage.py create-admin ops@example.com --name "Ops Admin" --phone "+1 555 000 0000"   # emails + prints a 24h set-password link
python manage.py admin-link ops@example.com                                                 # fresh link
```
Admin UI: `/admin/login`. Admin API: `/api/admin/*` (see Swagger `/api/docs`).
