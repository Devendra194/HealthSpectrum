#!/bin/bash
# Dev helper for the Emergent pod: installs PostgreSQL 15 if missing and runs it in the foreground.
# Data lives in /root/pgdata (persistent). Used by the supervisor program "postgresql".
set -e
if [ ! -x /usr/lib/postgresql/15/bin/postgres ]; then
  DEBIAN_FRONTEND=noninteractive apt-get install -y postgresql postgresql-contrib >/tmp/pg-install.log 2>&1
fi
PGBIN=/usr/lib/postgresql/15/bin
PGDATA=/root/pgdata
mkdir -p /var/run/postgresql && chown postgres:postgres /var/run/postgresql
if [ ! -f "$PGDATA/PG_VERSION" ]; then
  mkdir -p "$PGDATA" && chown postgres:postgres "$PGDATA" && chmod 700 "$PGDATA"
  su postgres -c "$PGBIN/initdb -D $PGDATA --auth-local=peer --auth-host=scram-sha-256 -E UTF8"
fi
chown -R postgres:postgres "$PGDATA"
exec su postgres -c "$PGBIN/postgres -D $PGDATA -c listen_addresses=localhost -c port=5432"
