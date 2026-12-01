#!/usr/bin/env bash
set -euo pipefail

# Isolated PostgreSQL 18 2-Node Streaming Replication HA Failover Drill
# Compose project: -p airlock-ha-drill (ephemeral ports 5541/5542; never touches onepam-* or eigenia-twinscan-*)

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
PRIMARY_PORT="${HA_DRILL_PRIMARY_PORT:-5541}"
STANDBY_PORT="${HA_DRILL_STANDBY_PORT:-5542}"
DRILL_PASS="DrillPass!2026"
DRILL_SIGNING_KEY="airlock-ha-drill-signing-key-2026"
DRILL_DIR="$(mktemp -d)"

cleanup() {
  echo "[ha-drill] Tearing down isolated project airlock-ha-drill..."
  docker compose -p airlock-ha-drill -f "${DRILL_DIR}/compose.yml" down -v --remove-orphans >/dev/null 2>&1 || true
  rm -rf "${DRILL_DIR}"
}
trap cleanup EXIT

cat > "${DRILL_DIR}/compose.yml" <<EOF
services:
  pg-primary:
    image: pgvector/pgvector:pg18
    hostname: pg-primary
    environment:
      POSTGRES_USER: airlock
      POSTGRES_DB: airlock
      POSTGRES_PASSWORD: ${DRILL_PASS}
      POSTGRES_HOST_AUTH_METHOD: scram-sha-256
      POSTGRES_INITDB_ARGS: --auth-host=scram-sha-256
    command:
      - postgres
      - -c
      - wal_level=replica
      - -c
      - wal_log_hints=on
      - -c
      - max_wal_senders=4
      - -c
      - max_replication_slots=4
      - -c
      - hot_standby=on
      - -c
      - listen_addresses=*
    ports:
      - "127.0.0.1:${PRIMARY_PORT}:5432"
    volumes:
      - ha_drill_primary_data:/var/lib/postgresql
    networks:
      - ha_drill_net

  pg-standby:
    image: pgvector/pgvector:pg18
    hostname: pg-standby
    environment:
      POSTGRES_USER: airlock
      POSTGRES_DB: airlock
      POSTGRES_PASSWORD: ${DRILL_PASS}
    ports:
      - "127.0.0.1:${STANDBY_PORT}:5432"
    volumes:
      - ha_drill_standby_data:/var/lib/postgresql
    networks:
      - ha_drill_net

volumes:
  ha_drill_primary_data:
  ha_drill_standby_data:

networks:
  ha_drill_net:
    driver: bridge
EOF

dc() {
  docker compose -p airlock-ha-drill -f "${DRILL_DIR}/compose.yml" "$@"
}

echo "[ha-drill] Starting isolated PG18 primary on 127.0.0.1:${PRIMARY_PORT}..."
dc up -d pg-primary

PRIMARY_CID="$(dc ps -q pg-primary)"
for _ in $(seq 1 40); do
  if docker exec "${PRIMARY_CID}" psql -U airlock -d airlock -tAc "SELECT 1" >/dev/null 2>&1; then
    sleep 1
    if docker exec "${PRIMARY_CID}" psql -U airlock -d airlock -tAc "SELECT 1" >/dev/null 2>&1; then
      break
    fi
  fi
  sleep 0.5
done
docker exec "${PRIMARY_CID}" psql -U airlock -d airlock -tAc "SELECT 1" >/dev/null

echo "[ha-drill] Configuring WAL replication slot & audit_events ledger schema..."
docker exec "${PRIMARY_CID}" bash -c '
  echo "host replication all all scram-sha-256" >> "${PGDATA}/pg_hba.conf"
  psql -U airlock -d airlock -v ON_ERROR_STOP=1 -c "SELECT pg_reload_conf();"
  psql -U airlock -d airlock -v ON_ERROR_STOP=1 -c "SELECT pg_create_physical_replication_slot('\''airlock_standby_slot'\'');"
  psql -U airlock -d airlock -v ON_ERROR_STOP=1 -c "
    CREATE TABLE IF NOT EXISTS audit_events (
      id UUID NOT NULL DEFAULT gen_random_uuid(),
      occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      event_category TEXT NOT NULL,
      actor TEXT NOT NULL,
      zone TEXT NOT NULL DEFAULT '\''default'\'',
      action TEXT NOT NULL,
      target TEXT NOT NULL DEFAULT '\'''\'',
      payload JSONB NOT NULL DEFAULT '\''{}'\''::jsonb,
      prev_hash TEXT NOT NULL DEFAULT '\'''\'',
      event_hash TEXT NOT NULL,
      PRIMARY KEY (id, occurred_at)
    ) PARTITION BY RANGE (occurred_at);
    CREATE TABLE IF NOT EXISTS audit_events_default PARTITION OF audit_events DEFAULT;
  "
' >/dev/null

echo "[ha-drill] Writing initial signed AuditChainService events to primary..."
(
  cd "${REPO_ROOT}/api"
  uv run python - <<PY
import asyncio
import asyncpg
from onepam.audits.compliance import AuditChainService

async def main() -> None:
    pool = await asyncpg.create_pool("postgresql://airlock:${DRILL_PASS}@127.0.0.1:${PRIMARY_PORT}/airlock")
    try:
        svc = AuditChainService(signing_key="${DRILL_SIGNING_KEY}")
        svc.attach_pool(pool)
        await svc.ensure_loaded_or_seed()
        for idx in range(1, 6):
            await svc.record_event(
                event_category="gateway",
                actor="drill-operator",
                zone="ot-substation",
                action="HA_PRE_BACKUP_EVENT",
                target=f"ast:relay-{idx}",
                payload={"seq": idx},
            )
        ver = svc.verify_chain()
        assert ver["valid"] is True, ver
        print(f"[ha-drill] Primary pre-backup chain verified: {ver['total_events']} events, head={ver['head_hash'][:16]}...")
    finally:
        await pool.close()

asyncio.run(main())
PY
)

echo "[ha-drill] Seeding standby via pg_basebackup -R from primary..."
dc run --rm --no-deps --entrypoint bash pg-standby -c "
  rm -rf \"\${PGDATA:?}\"/*
  mkdir -p \"\${PGDATA}\"
  PGPASSWORD='${DRILL_PASS}' pg_basebackup -h pg-primary -p 5432 -U airlock -D \"\${PGDATA}\" -Fp -Xs -P -R -S airlock_standby_slot
  echo \"primary_conninfo = 'host=pg-primary port=5432 user=airlock password=${DRILL_PASS} application_name=airlock_standby'\" >> \"\${PGDATA}/postgresql.auto.conf\"
  chown -R postgres:postgres /var/lib/postgresql
  chmod 700 \"\${PGDATA}\"
" >/dev/null

echo "[ha-drill] Starting PG18 hot-standby on 127.0.0.1:${STANDBY_PORT}..."
dc up -d pg-standby
STANDBY_CID="$(dc ps -q pg-standby)"

for _ in $(seq 1 40); do
  if docker exec "${STANDBY_CID}" pg_isready -q -U airlock -d airlock >/dev/null 2>&1; then
    IN_REC="$(docker exec "${STANDBY_CID}" psql -U airlock -d airlock -tAc "SELECT pg_is_in_recovery();" | tr -d '[:space:]')"
    if [ "${IN_REC}" = "t" ]; then
      break
    fi
  fi
  sleep 0.5
done
IN_REC="$(docker exec "${STANDBY_CID}" psql -U airlock -d airlock -tAc "SELECT pg_is_in_recovery();" 2>/dev/null | tr -d '[:space:]' || true)"
if [ "${IN_REC}" != "t" ]; then
  echo "[ha-drill] ERROR: Standby failed to enter recovery mode (got '${IN_REC}')" >&2
  dc logs pg-standby >&2 || true
  exit 1
fi

echo "[ha-drill] Writing live streaming WAL audit events to primary & verifying standby replay..."
PRE_META="$(
  cd "${REPO_ROOT}/api"
  uv run python - <<PY
import asyncio
import json
import asyncpg
from onepam.audits.compliance import AuditChainService

async def main() -> None:
    pool = await asyncpg.create_pool("postgresql://airlock:${DRILL_PASS}@127.0.0.1:${PRIMARY_PORT}/airlock")
    try:
        svc = AuditChainService(signing_key="${DRILL_SIGNING_KEY}")
        svc.attach_pool(pool)
        await svc.ensure_loaded_or_seed()
        for idx in range(1, 3):
            await svc.record_event(
                event_category="rotation",
                actor="rotator-worker",
                zone="ot-scada",
                action="HA_STREAMING_WAL_EVENT",
                target=f"ast:rtac-{idx}",
                payload={"stream_seq": idx},
            )
        ver = svc.verify_chain()
        assert ver["valid"] is True, ver
        print(json.dumps({"total_events": ver["total_events"], "head_hash": ver["head_hash"]}))
    finally:
        await pool.close()

asyncio.run(main())
PY
)"
EXPECTED_COUNT="$(python3 -c "import json; print(json.loads('${PRE_META}')['total_events'])")"
EXPECTED_HEAD="$(python3 -c "import json; print(json.loads('${PRE_META}')['head_hash'])")"

REPLICATED=0
for _ in $(seq 1 40); do
  STANDBY_COUNT="$(docker exec "${STANDBY_CID}" psql -U airlock -d airlock -tAc "SELECT count(*) FROM audit_events;" | tr -d '[:space:]')"
  if [ "${STANDBY_COUNT}" = "${EXPECTED_COUNT}" ]; then
    REPLICATED=1
    break
  fi
  sleep 0.25
done
if [ "${REPLICATED}" != "1" ]; then
  echo "[ha-drill] ERROR: Standby did not replicate all ${EXPECTED_COUNT} audit events (got ${STANDBY_COUNT})" >&2
  exit 1
fi

REPL_STATE="$(docker exec "${PRIMARY_CID}" psql -U airlock -d airlock -tAc "SELECT state FROM pg_stat_replication LIMIT 1;" | tr -d '[:space:]')"
echo "[ha-drill] Streaming replication verified: state=${REPL_STATE}, replicated_rows=${EXPECTED_COUNT}"

echo "[ha-drill] Simulating primary failure via docker kill + promoting standby..."
T_START="$(python3 -c 'import time; print(time.monotonic())')"
dc kill pg-primary >/dev/null
docker exec -u postgres "${STANDBY_CID}" pg_ctl promote -D /var/lib/postgresql/18/docker -w >/dev/null

PROMOTED=0
for _ in $(seq 1 60); do
  IN_REC_AFTER="$(docker exec "${STANDBY_CID}" psql -U airlock -d airlock -tAc "SELECT pg_is_in_recovery();" 2>/dev/null | tr -d '[:space:]' || true)"
  if [ "${IN_REC_AFTER}" = "f" ]; then
    PROMOTED=1
    break
  fi
  sleep 0.1
done
T_END="$(python3 -c 'import time; print(time.monotonic())')"

if [ "${PROMOTED}" != "1" ]; then
  echo "[ha-drill] ERROR: Standby promotion failed to exit recovery mode" >&2
  exit 1
fi

RTO_SECONDS="$(python3 -c "rto = ${T_END} - ${T_START}; print(f'{rto:.2f}')")"
echo "[ha-drill] Standby promoted to read-write primary in ${RTO_SECONDS}s (target <30s)"

echo "[ha-drill] Verifying AuditChainService integrity on promoted primary (0 forks/corruption)..."
(
  cd "${REPO_ROOT}/api"
  uv run python - <<PY
import asyncio
import asyncpg
from onepam.audits.compliance import AuditChainService

async def main() -> None:
    rto = float("${RTO_SECONDS}")
    assert rto < 30.0, f"RTO {rto}s exceeded 30s target"

    pool = await asyncpg.create_pool("postgresql://airlock:${DRILL_PASS}@127.0.0.1:${STANDBY_PORT}/airlock")
    try:
        svc = AuditChainService(signing_key="${DRILL_SIGNING_KEY}")
        svc.attach_pool(pool)
        await svc.ensure_loaded_or_seed()
        ver = svc.verify_chain()
        assert ver["valid"] is True, f"Audit chain tampered/forked after failover: {ver}"
        assert ver["total_events"] == int("${EXPECTED_COUNT}"), (
            f"Expected ${EXPECTED_COUNT} events, got {ver['total_events']}"
        )
        assert ver["head_hash"] == "${EXPECTED_HEAD}", (
            f"Head hash mismatch: expected ${EXPECTED_HEAD}, got {ver['head_hash']}"
        )

        # Confirm promoted primary accepts new chained audit writes cleanly
        await svc.record_event(
            event_category="system",
            actor="ha-failover-drill",
            zone="corp",
            action="HA_POST_PROMOTION_WRITE",
            target="pg18-promoted-primary",
            payload={"rto_seconds": rto},
        )
        ver_after = svc.verify_chain()
        assert ver_after["valid"] is True, ver_after
        assert ver_after["total_events"] == int("${EXPECTED_COUNT}") + 1
        print(
            f"[ha-drill] PASS: RTO={rto:.2f}s (<30s) | "
            f"pre_failover_events=${EXPECTED_COUNT} | post_promotion_events={ver_after['total_events']} | "
            f"forks=0 | chain_valid=True"
        )
    finally:
        await pool.close()

asyncio.run(main())
PY
)
