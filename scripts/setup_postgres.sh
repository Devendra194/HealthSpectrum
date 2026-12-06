#!/bin/bash
# Re-provision local PostgreSQL after a pod restart (packages live outside /app).
set -e
command -v pg_ctlcluster >/dev/null || (apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq postgresql tesseract-ocr)
pg_ctlcluster 15 main start || true
su postgres -c "psql -tc \"SELECT 1 FROM pg_roles WHERE rolname='qhs_app'\" | grep -q 1 || psql -c \"CREATE ROLE qhs_app LOGIN PASSWORD 'qhs_local_pw' CREATEDB;\""
su postgres -c "psql -tc \"SELECT 1 FROM pg_database WHERE datname='qhs'\" | grep -q 1 || psql -c \"CREATE DATABASE qhs OWNER qhs_app;\""
cd /app/backend && /root/.venv/bin/pip install -q -r requirements.txt && /root/.venv/bin/alembic upgrade head
sudo supervisorctl restart backend
