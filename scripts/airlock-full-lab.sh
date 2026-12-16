#!/usr/bin/env bash
# Master Turnkey Builder, Provisioner & E2E Verifier for Eigenia Airlock + All 5 OT Labs + Malcolm v26.12.0
#
# Usage:
#   ./scripts/airlock-full-lab.sh up         # Start Airlock + 5 Labs + 23-container Malcolm + provision + verify
#   ./scripts/airlock-full-lab.sh provision  # Provision all 5 labs, Vault creds, L7 listeners, and 6-Gate certs
#   ./scripts/airlock-full-lab.sh verify     # Exercise all lab equipment via Airlock & verify Malcolm OpenSearch
#   ./scripts/airlock-full-lab.sh status     # Show full cyber-range container & bridge status
#   ./scripts/airlock-full-lab.sh down       # Stop Malcolm + all 5 labs + Airlock

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="${REPO_ROOT}/docker/.env"
ACTION="${1:-status}"

AIRLOCK_COMPOSE=(
  docker compose -p airlock
  -f "${REPO_ROOT}/docker/docker-compose.yml"
  -f "${REPO_ROOT}/docker/docker-compose.lab.yml"
  -f "${REPO_ROOT}/docker/docker-compose.labs-multi-sector.yml"
  -f "${REPO_ROOT}/docker/docker-compose.ot-twin.yml"
  --profile ops
  --profile rdp
  --profile gateway
  --profile twin-hmi
  --profile twin-ews
  --env-file "$ENV_FILE"
)

case "$ACTION" in
  up)
    echo "[full-lab] 1/3 Building & starting Eigenia Airlock + All 5 Virtual OT Labs..."
    "${AIRLOCK_COMPOSE[@]}" up -d --build
    echo "[full-lab] 2/3 Starting 23-Container Malcolm v26.12.0 OT-Complete Stack & tapping lab bridges..."
    "${REPO_ROOT}/scripts/airlock-malcolm.sh" up
    docker restart onepam-api >/dev/null
    echo "[full-lab] 3/3 Provisioning PAM access & running E2E equipment + Malcolm OpenSearch verification..."
    python3 "${REPO_ROOT}/scripts/provision_and_verify_full_lab.py"
    ;;
  provision)
    python3 "${REPO_ROOT}/scripts/provision_and_verify_full_lab.py" --provision-only
    ;;
  verify)
    "${REPO_ROOT}/scripts/airlock-malcolm.sh" sync-bridges
    python3 "${REPO_ROOT}/scripts/provision_and_verify_full_lab.py" --verify-only
    ;;
  status)
    "${AIRLOCK_COMPOSE[@]}" ps
    echo ""
    "${REPO_ROOT}/scripts/airlock-malcolm.sh" status
    ;;
  down)
    "${REPO_ROOT}/scripts/airlock-malcolm.sh" down
    "${AIRLOCK_COMPOSE[@]}" down
    ;;
  *)
    echo "Usage: $0 {up|provision|verify|status|down}" >&2
    exit 2
    ;;
esac
