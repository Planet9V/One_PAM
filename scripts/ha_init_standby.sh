#!/usr/bin/env bash
set -euo pipefail

# Bootstrap Node B as a PostgreSQL 18 Physical WAL Hot-Standby for Eigenia Airlock.
PRIMARY_HOST="${1:?Usage: $0 <primary_ip> [pg_port] [pg_user]}"
PG_PORT="${2:-5432}"
PG_USER="${3:-airlock}"

echo "[airlock-ha] Stopping local write services before seeding standby..."
docker compose -f docker/docker-compose.yml stop api web rotator embedder guacd || true

echo "[airlock-ha] Running pg_basebackup from primary ${PRIMARY_HOST}:${PG_PORT}..."
docker compose -f docker/docker-compose.yml -f docker/docker-compose.ha.yml run --rm --no-deps db \
  bash -c "rm -rf /var/lib/postgresql/data/* && PGPASSWORD=\"\${POSTGRES_PASSWORD}\" pg_basebackup -h '${PRIMARY_HOST}' -p '${PG_PORT}' -U '${PG_USER}' -D /var/lib/postgresql/data -Fp -Xs -P -R"

echo "[airlock-ha] Starting standby PostgreSQL 18 container..."
docker compose -f docker/docker-compose.yml -f docker/docker-compose.ha.yml up -d db
echo "[airlock-ha] Standby initialized cleanly. Keep write containers stopped until promotion."
