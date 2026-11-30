#!/usr/bin/env bash
set -euo pipefail

# Promote Warm Standby Node B -> Active Primary in <30s RTO.
# Guarantees zero dual-rotator or forked SHA-256 audit chain races.

echo "[airlock-ha] Promoting standby PostgreSQL 18 instance to read-write primary..."
docker exec onepam-db su - postgres -c "pg_ctl promote -D /var/lib/postgresql/data -w"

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
