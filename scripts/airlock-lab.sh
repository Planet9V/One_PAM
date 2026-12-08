#!/usr/bin/env bash
# Optional Virtual Electric Co-op SCADA Lab installer & controller.
# Supports enabling either during installation or anytime after Airlock is running:
#   ./scripts/airlock-lab.sh enable    # Start lab containers & register targets in Airlock
#   ./scripts/airlock-lab.sh disable   # Tear down lab containers (leaves Airlock DB intact)
#   ./scripts/airlock-lab.sh register  # Register lab assets into a running Airlock API
#   ./scripts/airlock-lab.sh status    # Show lab container status

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
COMPOSE_CORE="${REPO_ROOT}/docker/docker-compose.yml"
COMPOSE_LAB="${REPO_ROOT}/docker/docker-compose.lab.yml"
ENV_FILE="${REPO_ROOT}/docker/.env"

ACTION="${1:-status}"

compose_args=(-f "$COMPOSE_CORE" -f "$COMPOSE_LAB")
if [[ -f "$ENV_FILE" ]]; then
  compose_args+=(--env-file "$ENV_FILE")
fi

case "$ACTION" in
  enable|up|start)
    echo "[airlock-lab] Starting Electric Co-op Virtual SCADA Lab alongside Eigenia Airlock..."
    docker compose "${compose_args[@]}" up -d --build \
      lab-substation-rtac lab-serial-relay lab-historian-pg lab-hmi-portal lab-coop-plc lab-traffic-gen
    echo "[airlock-lab] Lab containers running:"
    echo "  - Substation SVG HMI: http://localhost:${LAB_COOP_HMI_PORT:-8089}/ui"
    echo "  - Linux RTAC SSH:     localhost:${LAB_RTAC_SSH_PORT:-2225} (user: airlock-ops)"
    echo "  - Modbus TCP PLC:     localhost:${LAB_MODBUS_PORT:-5020}"
    echo "  - DNP3 Outstation:    localhost:${LAB_DNP3_PORT:-20000}"
    echo "  - SEL-451 RFC2217:    localhost:${LAB_SERIAL_PORT:-2217}"
    echo "  - Traffic generator is registering lab targets automatically in Airlock."
    ;;
  disable|down|stop)
    echo "[airlock-lab] Stopping Electric Co-op Virtual SCADA Lab containers..."
    docker compose -f "$COMPOSE_LAB" stop \
      lab-traffic-gen lab-coop-plc lab-hmi-portal lab-historian-pg lab-serial-relay lab-substation-rtac || true
    docker compose -f "$COMPOSE_LAB" rm -f \
      lab-traffic-gen lab-coop-plc lab-hmi-portal lab-historian-pg lab-serial-relay lab-substation-rtac || true
    echo "[airlock-lab] Lab disabled."
    ;;
  register)
    echo "[airlock-lab] Registering Electric Co-op Lab assets against running Airlock API..."
    python3 "${REPO_ROOT}/docker/lab-simulators/traffic_generator.py" --register-only
    ;;
  status)
    docker compose -f "$COMPOSE_LAB" ps
    ;;
  *)
    echo "Usage: $0 {enable|disable|register|status}" >&2
    exit 2
    ;;
esac
