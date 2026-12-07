#!/bin/bash
# Restore local PostgreSQL after a pod restart. Data lives in /app/.pgdata (persistent); binaries/supervisor conf may need reinstalling.
set -e
command -v /usr/lib/postgresql/15/bin/postgres >/dev/null || (apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq postgresql tesseract-ocr)
pg_ctlcluster 15 main stop 2>/dev/null || true
chown -R postgres:postgres /app/.pgdata && chmod 700 /app/.pgdata
cat > /etc/supervisor/conf.d/postgres.conf <<'CONF'
[program:postgres]
command=/usr/lib/postgresql/15/bin/postgres -D /app/.pgdata -c listen_addresses=127.0.0.1 -c unix_socket_directories=/tmp
user=postgres
autostart=true
autorestart=true
priority=10
stdout_logfile=/var/log/supervisor/postgres.out.log
stderr_logfile=/var/log/supervisor/postgres.err.log
CONF
supervisorctl reread && supervisorctl update && sleep 3
cd /app/backend && /root/.venv/bin/pip install -q -r requirements.txt && /root/.venv/bin/alembic upgrade head
supervisorctl restart backend
