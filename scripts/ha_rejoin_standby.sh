#!/usr/bin/env bash
set -euo pipefail

# Fast pg_rewind re-attach of recovered former Primary as new Hot Standby.
NEW_PRIMARY_HOST="${1:?Usage: $0 <new_primary_ip> [pg_port] [pg_user]}"
PG_PORT="${2:-5432}"
PG_USER="${3:-airlock}"
PG_DB="${POSTGRES_DB:-airlock}"
STANDBY_CONTAINER="${AIRLOCK_STANDBY_CONTAINER:-onepam-db-standby}"

if ! [[ "${NEW_PRIMARY_HOST}" =~ ^[A-Za-z0-9._:-]+$ ]]; then
  echo "[airlock-ha] ERROR: Invalid primary host '${NEW_PRIMARY_HOST}'" >&2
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
  PGDATA="$(docker exec onepam-db psql -U "${PG_USER}" -d "${PG_DB}" -tAc "SHOW data_directory" 2>/dev/null | tr -d '[:space:]' || true)"
fi
if [ -z "${PGDATA}" ]; then
  PGDATA="/var/lib/postgresql/18/docker"
fi

echo "[airlock-ha] Halting write containers on recovering node (${STANDBY_CONTAINER})..."
docker compose -f docker/docker-compose.yml stop api web rotator embedder guacd db || true
docker compose -f docker/docker-compose.yml -f docker/docker-compose.ha.yml --profile standby stop db-standby || true

echo "[airlock-ha] Running pg_rewind against promoted primary ${NEW_PRIMARY_HOST}:${PG_PORT} (PGDATA=${PGDATA})..."
docker compose -f docker/docker-compose.yml -f docker/docker-compose.ha.yml --profile standby run --rm --no-deps db-standby \
  bash -c 'pg_rewind --target-pgdata="$4" --source-server="host=$1 port=$2 user=$3 dbname=$5" -P && touch "$4/standby.signal"' \
  _ "${NEW_PRIMARY_HOST}" "${PG_PORT}" "${PG_USER}" "${PGDATA}" "${PG_DB}"

docker compose -f docker/docker-compose.yml -f docker/docker-compose.ha.yml --profile standby up -d db-standby
echo "[airlock-ha] Node re-attached as hot standby cleanly."
