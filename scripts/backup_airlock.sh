#!/usr/bin/env bash
set -euo pipefail

# Encrypted backup of Eigenia Airlock PostgreSQL 18 DB and AES-256-GCM storage volume.
BACKUP_DIR="${1:-./backups}"
PASSPHRASE="${AIRLOCK_BACKUP_PASSPHRASE:-}"
COMPOSE_FILE="$(cd "$(dirname "$0")/../docker" && pwd)/docker-compose.yml"
ENV_FILE="$(cd "$(dirname "$0")/../docker" && pwd)/.env"

if [[ -z "${PASSPHRASE}" ]]; then
  echo "[airlock-backup] ERROR: AIRLOCK_BACKUP_PASSPHRASE env var must be set." >&2
  exit 1
fi

mkdir -p "${BACKUP_DIR}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
WORKDIR="$(mktemp -d)"
trap 'rm -rf "${WORKDIR}"' EXIT

echo "[airlock-backup] Dumping PostgreSQL 18 database..."
docker compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" exec -T db \
  pg_dump -U "${POSTGRES_USER:-airlock}" -Fc "${POSTGRES_DB:-airlock}" > "${WORKDIR}/airlock_pg18.dump"

echo "[airlock-backup] Archiving /var/lib/airlock/storage..."
docker compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" exec -T api \
  tar -czf - -C /var/lib/airlock/storage . > "${WORKDIR}/airlock_storage.tar.gz"

(cd "${WORKDIR}" && sha256sum airlock_pg18.dump airlock_storage.tar.gz > SHA256SUMS 2>/dev/null || shasum -a 256 airlock_pg18.dump airlock_storage.tar.gz > SHA256SUMS)

OUT_FILE="${BACKUP_DIR}/eigenia-airlock-backup-${STAMP}.tar.gz.enc"
tar -czf - -C "${WORKDIR}" . | openssl enc -aes-256-cbc -pbkdf2 -salt -pass "env:AIRLOCK_BACKUP_PASSPHRASE" -out "${OUT_FILE}"

echo "[airlock-backup] Encrypted backup written: ${OUT_FILE}"
