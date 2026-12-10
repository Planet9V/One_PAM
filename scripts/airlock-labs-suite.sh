#!/usr/bin/env bash
# Golden 3-Sector Virtual OT Labs Suite Helper (Energy, Water, Transportation + GRFICSv3)
# Usage:
#   ./scripts/airlock-labs-suite.sh up             # Boot Energy + Water + Transit virtual sims
#   ./scripts/airlock-labs-suite.sh up-full        # Also include optional upstream companions & GRFICSv3
#   ./scripts/airlock-labs-suite.sh activate-all   # Load the 'golden_3_sector' profile via Airlock API
#   ./scripts/airlock-labs-suite.sh down           # Stop & remove multi-sector virtual lab containers
#   ./scripts/airlock-labs-suite.sh status         # Show multi-sector lab container & bridge status

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
COMPOSE_CORE="${REPO_ROOT}/docker/docker-compose.yml"
COMPOSE_LAB="${REPO_ROOT}/docker/docker-compose.lab.yml"
COMPOSE_TWIN="${REPO_ROOT}/docker/docker-compose.ot-twin.yml"
COMPOSE_MULTI="${REPO_ROOT}/docker/docker-compose.labs-multi-sector.yml"
ENV_FILE="${REPO_ROOT}/docker/.env"

ACTION="${1:-status}"

compose_args=(-f "$COMPOSE_CORE" -f "$COMPOSE_LAB" -f "$COMPOSE_MULTI")
if [[ -f "$ENV_FILE" ]]; then
  compose_args+=(--env-file "$ENV_FILE")
fi

read_env_var() {
  local key="$1"
  local fallback="$2"
  if [[ -f "$ENV_FILE" ]]; then
    local val
    val="$(grep -E "^${key}=" "$ENV_FILE" | tail -n1 | cut -d'=' -f2- || true)"
    if [[ -n "$val" ]]; then
      echo "$val"
      return
    fi
  fi
  echo "$fallback"
}

load_profile_api() {
  local profile_id="$1"
  local api_url admin_user admin_pass
  api_url="${AIRLOCK_API_URL:-http://127.0.0.1:8600}"
  admin_user="$(read_env_var AIRLOCK_BOOTSTRAP_ADMIN_USERNAME admin)"
  admin_pass="$(read_env_var AIRLOCK_BOOTSTRAP_ADMIN_PASSWORD AirlockAdmin!2026)"
  python3 - "$api_url" "$admin_user" "$admin_pass" "$profile_id" <<'PY'
import json, sys, urllib.request

base, user, pw, prof = sys.argv[1].rstrip("/"), sys.argv[2], sys.argv[3], sys.argv[4]
req = urllib.request.Request(
    f"{base}/api/v1/auth/login",
    data=json.dumps({"username": user, "password": pw}).encode(),
    headers={"Content-Type": "application/json"},
    method="POST",
)
with urllib.request.urlopen(req, timeout=10) as resp:
    token = json.loads(resp.read().decode())["access_token"]

load_req = urllib.request.Request(
    f"{base}/api/v1/admin/labs/profiles/{prof}/load",
    data=b"{}",
    headers={"Content-Type": "application/json", "Authorization": f"Bearer {token}"},
    method="POST",
)
with urllib.request.urlopen(load_req, timeout=20) as resp:
    out = json.loads(resp.read().decode())
print("[airlock-labs-suite] Loaded profile:", json.dumps(out))
PY
}

case "$ACTION" in
  up)
    echo "[airlock-labs-suite] Starting Energy, Water, and Transportation virtual OT twins..."
    docker compose "${compose_args[@]}" up -d --build lab-energy-ems lab-water-wtp lab-transit-rail
    load_profile_api "golden_3_sector" || echo "[airlock-labs-suite] Warning: API not reachable yet; load 'golden_3_sector' from /admin/labs once Airlock API is up." >&2
    ;;
  up-full)
    echo "[airlock-labs-suite] Starting all 5 virtual labs + upstream HMI/EWS companions..."
    docker compose -f "$COMPOSE_CORE" -f "$COMPOSE_LAB" -f "$COMPOSE_TWIN" -f "$COMPOSE_MULTI" \
      ${ENV_FILE:+--env-file "$ENV_FILE"} \
      --profile twin-hmi --profile twin-ews \
      --profile upstream-energy --profile upstream-transit \
      up -d --build
    load_profile_api "full_5_lab_cyber_range" || echo "[airlock-labs-suite] Warning: API not reachable yet; load 'full_5_lab_cyber_range' from /admin/labs once Airlock API is up." >&2
    ;;
  activate-all)
    load_profile_api "golden_3_sector"
    ;;
  down|stop)
    echo "[airlock-labs-suite] Stopping multi-sector virtual lab containers..."
    docker compose -f "$COMPOSE_MULTI" \
      --profile upstream-energy --profile upstream-water --profile upstream-transit \
      stop lab-transit-ews water-scadalts-companion energy-fuxa-companion \
           lab-transit-rail lab-water-wtp lab-energy-ems || true
    docker compose -f "$COMPOSE_MULTI" \
      --profile upstream-energy --profile upstream-water --profile upstream-transit \
      rm -f lab-transit-ews water-scadalts-companion energy-fuxa-companion \
            lab-transit-rail lab-water-wtp lab-energy-ems || true
    ;;
  status)
    docker compose -f "$COMPOSE_MULTI" \
      --profile upstream-energy --profile upstream-water --profile upstream-transit ps
    docker network ls | grep -E "airlock_net|purdue_l" || true
    ;;
  *)
    echo "Usage: $0 {up|up-full|activate-all|down|status}" >&2
    exit 2
    ;;
esac
