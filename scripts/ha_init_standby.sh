#!/usr/bin/env bash
set -euo pipefail

# Bootstrap Node B as a PostgreSQL 18 Physical WAL Hot-Standby for Eigenia Airlock.
PRIMARY_HOST="${1:?Usage: $0 <primary_ip> [pg_port] [pg_user]}"
PG_PORT="${2:-5432}"
PG_USER="${3:-airlock}"
PG_DB="${POSTGRES_DB:-airlock}"
STANDBY_CONTAINER="${AIRLOCK_STANDBY_CONTAINER:-onepam-db-standby}"

if ! [[ "${PRIMARY_HOST}" =~ ^[A-Za-z0-9._:-]+$ ]]; then
  echo "[airlock-ha] ERROR: Invalid primary host '${PRIMARY_HOST}'" >&2
  exit 1
fi
if ! [[ "${PG_PORT}" =~ ^[0-9]+$ ]]; then
  echo "[airlock-ha] ERROR: Invalid PostgreSQL port '${PG_PORT}'" >&2
  exit 1
fi
if ! [[ "${PG_USER}" =~ ^[A-Za-z0-9_.-]+$ ]]; then
  echo "[airlock-ha] ERROR: Invalid PostgreSQL user '${PG_USER}'" >&2
  exit 1
fi

PGDATA="$(docker exec "${STANDBY_CONTAINER}" psql -U "${PG_USER}" -d "${PG_DB}" -tAc "SHOW data_directory" 2>/dev/null | tr -d '[:space:]' || true)"
if [ -z "${PGDATA}" ]; then
  PGDATA="/var/lib/postgresql/18/docker"
fi

echo "[airlock-ha] Stopping local write services before seeding standby (${STANDBY_CONTAINER})..."
docker compose -f docker/docker-compose.yml stop api web rotator embedder guacd || true
docker compose -f docker/docker-compose.yml -f docker/docker-compose.ha.yml --profile standby stop db-standby || true

echo "[airlock-ha] Running pg_basebackup from primary ${PRIMARY_HOST}:${PG_PORT} into PGDATA=${PGDATA}..."
docker compose -f docker/docker-compose.yml -f docker/docker-compose.ha.yml --profile standby run --rm --no-deps db-standby \
  bash -c 'mkdir -p "$4" && rm -rf "$4"/* && PGPASSWORD="${POSTGRES_PASSWORD}" pg_basebackup -h "$1" -p "$2" -U "$3" -D "$4" -Fp -Xs -P -R' \
  _ "${PRIMARY_HOST}" "${PG_PORT}" "${PG_USER}" "${PGDATA}"

echo "[airlock-ha] Starting standby PostgreSQL 18 container (${STANDBY_CONTAINER})..."
docker compose -f docker/docker-compose.yml -f docker/docker-compose.ha.yml --profile standby up -d db-standby
echo "[airlock-ha] Standby initialized cleanly. Keep write containers stopped until promotion."
