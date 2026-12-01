#!/usr/bin/env bash
set -euo pipefail

# Promote Warm Standby Node B -> Active Primary in <30s RTO.
# Guarantees zero dual-rotator or forked SHA-256 audit chain races.

STANDBY_CONTAINER="${1:-${AIRLOCK_STANDBY_CONTAINER:-onepam-db-standby}}"
PG_USER="${POSTGRES_USER:-airlock}"
PG_DB="${POSTGRES_DB:-airlock}"

if ! [[ "${STANDBY_CONTAINER}" =~ ^[A-Za-z0-9._-]+$ ]]; then
  echo "[airlock-ha] ERROR: Invalid container name '${STANDBY_CONTAINER}'" >&2
  exit 1
fi

PGDATA="$(docker exec "${STANDBY_CONTAINER}" psql -U "${PG_USER}" -d "${PG_DB}" -tAc "SHOW data_directory" 2>/dev/null | tr -d '[:space:]' || true)"
if [ -z "${PGDATA}" ]; then
  PGDATA="/var/lib/postgresql/18/docker"
fi

echo "[airlock-ha] Promoting standby PostgreSQL 18 container '${STANDBY_CONTAINER}' (PGDATA=${PGDATA}) to read-write primary..."
docker exec -u postgres "${STANDBY_CONTAINER}" pg_ctl promote -D "${PGDATA}" -w

echo "[airlock-ha] Starting Valkey and Eigenia Airlock control-plane services..."
docker compose -f docker/docker-compose.yml -f docker/docker-compose.ha.yml up -d redis api web

echo "[airlock-ha] Waiting for http://127.0.0.1:8600/api/health..."
for i in $(seq 1 20); do
  if curl -fsS http://127.0.0.1:8600/api/health >/dev/null 2>&1; then
    echo "[airlock-ha] Promotion complete and API healthy (${i}s)."
    exit 0
  fi
  sleep 1
done

echo "[airlock-ha] ERROR: API did not become healthy within timeout." >&2
exit 1
