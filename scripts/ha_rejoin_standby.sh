#!/usr/bin/env bash
set -euo pipefail

# Fast pg_rewind re-attach of recovered former Primary as new Hot Standby.
NEW_PRIMARY_HOST="${1:?Usage: $0 <new_primary_ip> [pg_port] [pg_user]}"
PG_PORT="${2:-5432}"
PG_USER="${3:-airlock}"

echo "[airlock-ha] Halting write containers on recovering node..."
docker compose -f docker/docker-compose.yml stop api web rotator embedder guacd db || true

echo "[airlock-ha] Running pg_rewind against promoted primary ${NEW_PRIMARY_HOST}:${PG_PORT}..."
docker compose -f docker/docker-compose.yml -f docker/docker-compose.ha.yml run --rm --no-deps db \
  bash -c "pg_rewind --target-pgdata=/var/lib/postgresql/data --source-server=\"host=${NEW_PRIMARY_HOST} port=${PG_PORT} user=${PG_USER} dbname=airlock\" -P && touch /var/lib/postgresql/data/standby.signal"

docker compose -f docker/docker-compose.yml -f docker/docker-compose.ha.yml up -d db
echo "[airlock-ha] Node re-attached as hot standby cleanly."
