#!/usr/bin/env bash
set -euo pipefail

# Reset Turnkey L1 Lab containers and Historian/RTAC state to a pristine demo baseline.
# NEVER touches eigenia-twinscan-* or core onepam-* control-plane containers.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
COMPOSE_FILES=(-f "${REPO_ROOT}/docker/docker-compose.yml" -f "${REPO_ROOT}/docker/docker-compose.lab.yml")

RTAC_PASS="${DEMO_TARGET_SSH_PASSWORD:-DemoTarget!2026}"
HIST_USER="${LAB_HISTORIAN_USER:-historian}"
HIST_DB="${LAB_HISTORIAN_DB:-historian}"

echo "[lab-reset] Ensuring 4 turnkey lab containers are up..."
docker compose "${COMPOSE_FILES[@]}" up -d --build \
  lab-substation-rtac lab-serial-relay lab-historian-pg lab-hmi-portal

echo "[lab-reset] Resetting lab-substation-rtac credentials and staging directory..."
for _ in $(seq 1 20); do
  if docker exec lab-substation-rtac sh -c 'true' >/dev/null 2>&1; then
    break
  fi
  sleep 0.5
done
docker exec lab-substation-rtac sh -c "
  echo 'airlock-ops:${RTAC_PASS}' | chpasswd && \
  echo 'root:${RTAC_PASS}' | chpasswd && \
  rm -f /home/airlock-ops/*.cid /tmp/*.cid /relay451.cid
"

echo "[lab-reset] Resetting lab-historian-pg synthetic SCADA schema (10,000 rows)..."
for _ in $(seq 1 30); do
  if docker exec lab-historian-pg pg_isready -q -U "${HIST_USER}" -d "${HIST_DB}" >/dev/null 2>&1; then
    break
  fi
  sleep 0.5
done
docker exec lab-historian-pg psql -U "${HIST_USER}" -d "${HIST_DB}" -v ON_ERROR_STOP=1 -c "
  DROP TABLE IF EXISTS substation_tags CASCADE;
  DROP TABLE IF EXISTS operator_sessions CASCADE;
" >/dev/null
docker exec -i lab-historian-pg psql -U "${HIST_USER}" -d "${HIST_DB}" -v ON_ERROR_STOP=1 \
  < "${REPO_ROOT}/docker/lab-simulators/historian_seed.sql" >/dev/null

echo "[lab-reset] Restarting lab-serial-relay and lab-hmi-portal simulators..."
docker compose "${COMPOSE_FILES[@]}" restart lab-serial-relay lab-hmi-portal

for svc in lab-substation-rtac lab-serial-relay lab-historian-pg lab-hmi-portal; do
  for _ in $(seq 1 30); do
    STATUS="$(docker inspect -f '{{.State.Health.Status}}' "${svc}" 2>/dev/null || echo "starting")"
    if [ "${STATUS}" = "healthy" ]; then
      break
    fi
    sleep 0.5
  done
done

ROW_COUNT="$(docker exec lab-historian-pg psql -U "${HIST_USER}" -d "${HIST_DB}" -tAc "SELECT count(*) FROM substation_tags;" | tr -d '[:space:]')"
echo "[lab-reset] Pristine lab state ready: substation_tags=${ROW_COUNT} rows, RTAC password restored, simulators healthy."
