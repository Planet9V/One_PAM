#!/usr/bin/env bash
# Optional 100% Dockerized GRFICSv3 Chemical Plant Digital Twin + Malcolm Helper
# Usage:
#   ./scripts/airlock-ot-twin.sh enable              # Boot GRFICSv3 Chemical Plant + seed /graph
#   ./scripts/airlock-ot-twin.sh enable --full       # Also start FUXA HMI + XFCE RDP EWS profiles
#   ./scripts/airlock-ot-twin.sh seed                # Seed GRFICSv3 Purdue zone & blueprints via API
#   ./scripts/airlock-ot-twin.sh cellular-lag on     # Inject 220ms +/- 80ms cellular latency via netem
#   ./scripts/airlock-ot-twin.sh cellular-lag off    # Remove netem cellular latency shaping
#   ./scripts/airlock-ot-twin.sh disable             # Stop & remove GRFICSv3 twin containers
#   ./scripts/airlock-ot-twin.sh status              # Show twin container & Docker bridge status

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
COMPOSE_CORE="${REPO_ROOT}/docker/docker-compose.yml"
COMPOSE_TWIN="${REPO_ROOT}/docker/docker-compose.ot-twin.yml"
ENV_FILE="${REPO_ROOT}/docker/.env"

ACTION="${1:-status}"
EXTRA="${2:-}"

compose_args=(-f "$COMPOSE_CORE" -f "$COMPOSE_TWIN")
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

seed_graph_pack() {
  local api_url admin_user admin_pass
  api_url="${AIRLOCK_API_URL:-http://127.0.0.1:8600}"
  admin_user="$(read_env_var AIRLOCK_BOOTSTRAP_ADMIN_USERNAME admin)"
  admin_pass="$(read_env_var AIRLOCK_BOOTSTRAP_ADMIN_PASSWORD AirlockAdmin!2026)"
  python3 - "$api_url" "$admin_user" "$admin_pass" <<'PY'
import json, sys, urllib.request

base, user, pw = sys.argv[1].rstrip("/"), sys.argv[2], sys.argv[3]
req = urllib.request.Request(
    f"{base}/api/v1/auth/login",
    data=json.dumps({"username": user, "password": pw}).encode(),
    headers={"Content-Type": "application/json"},
    method="POST",
)
with urllib.request.urlopen(req, timeout=10) as resp:
    token = json.loads(resp.read().decode())["access_token"]

seed_req = urllib.request.Request(
    f"{base}/api/v1/graph/onboarding/seed-packs/grfics_chemical_plant",
    data=b"{}",
    headers={"Content-Type": "application/json", "Authorization": f"Bearer {token}"},
    method="POST",
)
with urllib.request.urlopen(seed_req, timeout=15) as resp:
    out = json.loads(resp.read().decode())
print("[airlock-ot-twin] Seeded /graph pack:", json.dumps(out))
PY
}

case "$ACTION" in
  enable|start|up)
    profiles=()
    if [[ "$EXTRA" == "--full" ]]; then
      profiles=(--profile twin-hmi --profile twin-ews)
    fi
    echo "[airlock-ot-twin] Starting 100% Dockerized GRFICSv3 Chemical Plant Digital Twin..."
    docker compose "${compose_args[@]}" "${profiles[@]}" up -d --build \
      grfics-chemical-plc $([[ "$EXTRA" == "--full" ]] && echo "grfics-fuxa-hmi grfics-ews-rdp" || true)
    seed_graph_pack || echo "[airlock-ot-twin] Warning: API not reachable yet; run './scripts/airlock-ot-twin.sh seed' once Airlock API is healthy." >&2
    ;;
  seed)
    seed_graph_pack
    ;;
  cellular-lag)
    target="grfics-chemical-plc"
    if docker ps --format '{{.Names}}' | grep -qx 'grfics-ews-rdp'; then
      target="grfics-ews-rdp"
    fi
    if [[ "$EXTRA" == "on" ]]; then
      echo "[airlock-ot-twin] Injecting 220ms +/- 80ms (0.5% loss) cellular latency on ${target}..."
      docker exec "$target" sh -c "tc qdisc replace dev eth0 root netem delay 220ms 80ms distribution normal loss 0.5%"
    elif [[ "$EXTRA" == "off" ]]; then
      echo "[airlock-ot-twin] Clearing tc netem shaping on ${target}..."
      docker exec "$target" sh -c "tc qdisc del dev eth0 root || true"
    else
      echo "Usage: $0 cellular-lag {on|off}" >&2
      exit 2
    fi
    ;;
  disable|stop|down)
    echo "[airlock-ot-twin] Stopping GRFICSv3 Chemical Plant containers..."
    docker compose -f "$COMPOSE_TWIN" --profile twin-hmi --profile twin-ews --profile twin-ignition stop \
      grfics-ews-rdp grfics-fuxa-hmi grfics-ignition grfics-chemical-plc || true
    docker compose -f "$COMPOSE_TWIN" --profile twin-hmi --profile twin-ews --profile twin-ignition rm -f \
      grfics-ews-rdp grfics-fuxa-hmi grfics-ignition grfics-chemical-plc || true
    ;;
  status)
    docker compose -f "$COMPOSE_TWIN" --profile twin-hmi --profile twin-ews --profile twin-ignition ps
    echo "[airlock-ot-twin] Malcolm bridge interfaces:"
    docker network ls | grep -E "airlock_net|purdue_l" || true
    ;;
  *)
    echo "Usage: $0 {enable [--full]|seed|cellular-lag on|cellular-lag off|disable|status}" >&2
    exit 2
    ;;
esac
