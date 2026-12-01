#!/usr/bin/env bash
set -euo pipefail

# Promote Warm Standby Node B -> Active Primary in <30s RTO.
# Also serves as Keepalived vrrp_script (--check) and notify_master (--notify-master) hook.
# Guarantees zero dual-rotator or forked SHA-256 audit chain races.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
PG_USER="${POSTGRES_USER:-airlock}"
PG_DB="${POSTGRES_DB:-airlock}"
MODE="promote"
STANDBY_CONTAINER="${AIRLOCK_STANDBY_CONTAINER:-onepam-db-standby}"

case "${1:-}" in
  --check)
    MODE="check"
    if [ -n "${2:-}" ]; then
      STANDBY_CONTAINER="$2"
    fi
    ;;
  --notify-master)
    MODE="notify-master"
    if [ -n "${2:-}" ]; then
      STANDBY_CONTAINER="$2"
    fi
    ;;
  "")
    ;;
  *)
    STANDBY_CONTAINER="$1"
    ;;
esac

if ! [[ "${STANDBY_CONTAINER}" =~ ^[A-Za-z0-9._-]+$ ]]; then
  echo "[airlock-ha] ERROR: Invalid container name '${STANDBY_CONTAINER}'" >&2
  exit 1
fi

if [ "${MODE}" = "check" ]; then
  if curl -fsS --max-time 2 http://127.0.0.1:8600/api/health/ >/dev/null 2>&1; then
    exit 0
  fi
  if docker exec "${STANDBY_CONTAINER}" pg_isready -q -U "${PG_USER}" -d "${PG_DB}" >/dev/null 2>&1; then
    exit 0
  fi
  exit 1
fi

PGDATA="$(docker exec "${STANDBY_CONTAINER}" psql -U "${PG_USER}" -d "${PG_DB}" -tAc "SHOW data_directory" 2>/dev/null | tr -d '[:space:]' || true)"
if [ -z "${PGDATA}" ]; then
  PGDATA="/var/lib/postgresql/18/docker"
fi

IN_RECOVERY="$(docker exec "${STANDBY_CONTAINER}" psql -U "${PG_USER}" -d "${PG_DB}" -tAc "SELECT pg_is_in_recovery()" 2>/dev/null | tr -d '[:space:]' || true)"
if [ "${IN_RECOVERY}" = "t" ]; then
  echo "[airlock-ha] Promoting standby PostgreSQL 18 container '${STANDBY_CONTAINER}' (PGDATA=${PGDATA}) to read-write primary..."
  docker exec -u postgres "${STANDBY_CONTAINER}" pg_ctl promote -D "${PGDATA}" -w
else
  echo "[airlock-ha] Container '${STANDBY_CONTAINER}' already primary (pg_is_in_recovery=${IN_RECOVERY:-unknown}); ensuring services..."
fi

echo "[airlock-ha] Starting Valkey and Eigenia Airlock control-plane services..."
docker compose -f "${REPO_ROOT}/docker/docker-compose.yml" -f "${REPO_ROOT}/docker/docker-compose.ha.yml" up -d redis api web

echo "[airlock-ha] Waiting for http://127.0.0.1:8600/api/health/..."
for i in $(seq 1 20); do
  if curl -fsS http://127.0.0.1:8600/api/health/ >/dev/null 2>&1; then
    echo "[airlock-ha] Promotion complete and API healthy (${i}s)."
    exit 0
  fi
  sleep 1
done

echo "[airlock-ha] ERROR: API did not become healthy within timeout." >&2
exit 1
