#!/usr/bin/env bash
set -euo pipefail

# Verified restore of Eigenia Airlock PostgreSQL 18 DB and storage volume from backup bundle.
BUNDLE="${1:-}"
PASSPHRASE="${AIRLOCK_BACKUP_PASSPHRASE:-}"
COMPOSE_FILE="$(cd "$(dirname "$0")/../docker" && pwd)/docker-compose.yml"
ENV_FILE="$(cd "$(dirname "$0")/../docker" && pwd)/.env"

if [[ -z "${BUNDLE}" || ! -f "${BUNDLE}" ]]; then
  echo "Usage: AIRLOCK_BACKUP_PASSPHRASE=... $0 <path-to-backup.tar.gz.enc>" >&2
  exit 1
fi
if [[ -z "${PASSPHRASE}" ]]; then
  echo "[airlock-restore] ERROR: AIRLOCK_BACKUP_PASSPHRASE env var must be set." >&2
  exit 1
fi

WORKDIR="$(mktemp -d)"
trap 'rm -rf "${WORKDIR}"' EXIT

openssl enc -d -aes-256-cbc -pbkdf2 -pass "env:AIRLOCK_BACKUP_PASSPHRASE" -in "${BUNDLE}" | tar -xzf - -C "${WORKDIR}"

echo "[airlock-restore] Verifying SHA-256 digests..."
(cd "${WORKDIR}" && (sha256sum -c SHA256SUMS 2>/dev/null || shasum -a 256 -c SHA256SUMS))

echo "[airlock-restore] Restoring PostgreSQL 18 database..."
docker compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" exec -T db \
  pg_restore -U "${POSTGRES_USER:-airlock}" -d "${POSTGRES_DB:-airlock}" --clean --if-exists < "${WORKDIR}/airlock_pg18.dump"

echo "[airlock-restore] Restoring encrypted storage artifacts..."
docker compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" exec -T api \
  tar -xzf - -C /var/lib/airlock/storage < "${WORKDIR}/airlock_storage.tar.gz"

echo "[airlock-restore] Restore completed cleanly."
