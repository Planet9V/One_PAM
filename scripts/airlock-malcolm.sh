#!/usr/bin/env bash
# Eigenia Airlock <-> Malcolm v26.12.0 Turnkey Docker Controller (Linux & WSL2)
#
# Default `up` launches the custom 23-container OT-Complete Malcolm profile:
#   - NO Keycloak, NO NetBox, NO NetBox-Postgres
#   - Live multi-lab bridge capture (`zeek-live` + `suricata-live` + `arkime-live`)
#   - Offline PCAP upload pipeline (`upload` + `pcap-monitor` + `zeek` + `suricata` + `arkime`)
#   - Cleartext vendor SMB/FTP/HTTP file carving & scanning (`strelka-*` + `filescan` + `freq` + `valkey*`)
#   - Airlock RFC-5424 SIEM correlation (`filebeat` :5514 + internal `malcolm-syslog` bridge alias)

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MALCOLM_DIR="${REPO_ROOT}/docker/malcolm"
STACK_DIR="${MALCOLM_DIR}/stack"
COMPOSE_BASE="${STACK_DIR}/docker-compose.yml"
COMPOSE_OVERLAY="${MALCOLM_DIR}/docker-compose.airlock-overlay.yml"
AIRLOCK_ENV="${REPO_ROOT}/docker/.env"

ACTION="${1:-status}"

OT_COMPLETE_SERVICES=(
  opensearch
  dashboards-helper
  dashboards
  logstash
  filebeat
  arkime
  arkime-live
  zeek
  zeek-live
  suricata
  suricata-live
  pcap-monitor
  upload
  valkey
  valkey-cache
  strelka-frontend
  strelka-manager
  strelka-backend
  filescan
  freq
  api
  htadmin
  nginx-proxy
)

LITE_SERVICES=(
  opensearch
  dashboards-helper
  dashboards
  logstash
  filebeat
  arkime
  arkime-live
  zeek-live
  pcap-monitor
  api
  htadmin
  nginx-proxy
)

read_airlock_env() {
  local key="$1"
  local fallback="$2"
  if [[ -f "$AIRLOCK_ENV" ]]; then
    local val
    val="$(grep -E "^${key}=" "$AIRLOCK_ENV" | tail -n1 | cut -d'=' -f2- | tr -d '\r' || true)"
    if [[ -n "$val" ]]; then
      echo "$val"
      return
    fi
  fi
  echo "$fallback"
}

set_env_kv() {
  local file="$1"
  local key="$2"
  local val="$3"
  if grep -qE "^${key}=" "$file" 2>/dev/null; then
    sed -i "s|^${key}=.*|${key}=${val}|" "$file"
  else
    echo "${key}=${val}" >> "$file"
  fi
}

discover_lab_bridges() {
  local bridges=()
  local net_ids
  net_ids="$(docker network ls --format '{{.ID}} {{.Name}}' | awk '$2 ~ /(airlock_net|purdue_l1_plc|purdue_l2_hmi|purdue_l3_ops)$/ {print substr($1,1,12)}')"
  for id in $net_ids; do
    bridges+=("br-${id}")
  done
  if [[ ${#bridges[@]} -eq 0 ]]; then
    echo "docker0"
  else
    local IFS=,
    echo "${bridges[*]}"
  fi
}

apply_airlock_tuning() {
  local mode="${1:-ot-complete}"
  local mem_bytes os_heap ls_heap
  mem_bytes="$(docker info --format '{{.MemTotal}}' 2>/dev/null || echo 34359738368)"
  if (( mem_bytes >= 51539607552 )); then
    os_heap="8g"
    ls_heap="3g"
  else
    os_heap="4g"
    ls_heap="2g"
  fi

  set_env_kv "${STACK_DIR}/config/process.env" "PUID" "1000"
  set_env_kv "${STACK_DIR}/config/process.env" "PGID" "1000"
  set_env_kv "${STACK_DIR}/config/auth-common.env" "NGINX_AUTH_MODE" "basic"
  set_env_kv "${STACK_DIR}/config/auth-common.env" "ROLE_BASED_ACCESS" "false"
  set_env_kv "${STACK_DIR}/config/pcap-capture.env" "PCAP_IFACE_TWEAK" "false"
  set_env_kv "${STACK_DIR}/config/pcap-capture.env" "PCAP_ENABLE_NETSNIFF" "false"
  set_env_kv "${STACK_DIR}/config/pcap-capture.env" "PCAP_ENABLE_TCPDUMP" "false"
  set_env_kv "${STACK_DIR}/config/zeek-live.env" "ZEEK_LIVE_CAPTURE" "true"
  set_env_kv "${STACK_DIR}/config/arkime-live.env" "ARKIME_LIVE_CAPTURE" "true"
  set_env_kv "${STACK_DIR}/config/zeek.env" "ZEEK_PORTS_MODBUS" "502/tcp,5020/tcp,5021/tcp,5022/tcp,5023/tcp"
  set_env_kv "${STACK_DIR}/config/zeek.env" "ZEEK_DISABLE_BEST_GUESS_ICS" "false"

  set_env_kv "${STACK_DIR}/config/zeek-offline.env" "ZEEK_AUTO_ANALYZE_PCAP_FILES" "true"
  set_env_kv "${STACK_DIR}/config/zeek-offline.env" "ZEEK_ROTATED_PCAP" "false"
  set_env_kv "${STACK_DIR}/config/suricata-offline.env" "SURICATA_AUTO_ANALYZE_PCAP_FILES" "true"
  set_env_kv "${STACK_DIR}/config/suricata-offline.env" "SURICATA_ROTATED_PCAP" "false"
  set_env_kv "${STACK_DIR}/config/arkime-offline.env" "ARKIME_AUTO_ANALYZE_PCAP_FILES" "true"
  set_env_kv "${STACK_DIR}/config/arkime-offline.env" "ARKIME_ROTATED_PCAP" "false"

  set_env_kv "${STACK_DIR}/config/upload-common.env" "PCAP_PIPELINE_POLLING" "true"
  set_env_kv "${STACK_DIR}/config/filebeat.env" "FILEBEAT_WATCHER_POLLING" "true"
  set_env_kv "${STACK_DIR}/config/filebeat.env" "FILEBEAT_SYSLOG_TCP_LISTEN" "true"
  set_env_kv "${STACK_DIR}/config/filebeat.env" "FILEBEAT_SYSLOG_TCP_PORT" "5514"
  set_env_kv "${STACK_DIR}/config/filebeat.env" "FILEBEAT_SYSLOG_UDP_LISTEN" "true"
  set_env_kv "${STACK_DIR}/config/filebeat.env" "FILEBEAT_SYSLOG_UDP_PORT" "5514"

  set_env_kv "${STACK_DIR}/config/opensearch.env" "OPENSEARCH_JAVA_OPTS" "-server -Xmx${os_heap} -Xms${os_heap} -Xss256k -XX:-HeapDumpOnOutOfMemoryError -Djava.security.egd=file:/dev/./urandom -Dlog4j.formatMsgNoLookups=true"
  set_env_kv "${STACK_DIR}/config/logstash.env" "LS_JAVA_OPTS" "-server -Xmx${ls_heap} -Xms${ls_heap} -Xss2048k -XX:-HeapDumpOnOutOfMemoryError -Djava.security.egd=file:/dev/./urandom -Dlog4j.formatMsgNoLookups=true"

  if [[ "$mode" == "ot-complete" ]]; then
    set_env_kv "${STACK_DIR}/config/suricata-live.env" "SURICATA_LIVE_CAPTURE" "true"
    set_env_kv "${STACK_DIR}/config/zeek.env" "ZEEK_EXTRACTOR_MODE" "all"
    set_env_kv "${STACK_DIR}/config/pipeline.env" "PIPELINE_DISABLED" "false"
    set_env_kv "${STACK_DIR}/config/netbox-common.env" "NETBOX_MODE" "disabled"
    set_env_kv "${STACK_DIR}/config/logstash.env" "LOGSTASH_NETBOX_ENRICHMENT_DATASETS" ""
  elif [[ "$mode" == "full" ]]; then
    set_env_kv "${STACK_DIR}/config/suricata-live.env" "SURICATA_LIVE_CAPTURE" "true"
    set_env_kv "${STACK_DIR}/config/zeek.env" "ZEEK_EXTRACTOR_MODE" "all"
    set_env_kv "${STACK_DIR}/config/pipeline.env" "PIPELINE_DISABLED" "false"
    set_env_kv "${STACK_DIR}/config/netbox-common.env" "NETBOX_MODE" "local"
    set_env_kv "${STACK_DIR}/config/logstash.env" "LOGSTASH_NETBOX_ENRICHMENT_DATASETS" "default,ics"
  else
    set_env_kv "${STACK_DIR}/config/suricata-live.env" "SURICATA_LIVE_CAPTURE" "false"
    set_env_kv "${STACK_DIR}/config/zeek.env" "ZEEK_EXTRACTOR_MODE" "none"
    set_env_kv "${STACK_DIR}/config/pipeline.env" "PIPELINE_DISABLED" "true"
    set_env_kv "${STACK_DIR}/config/netbox-common.env" "NETBOX_MODE" "disabled"
    set_env_kv "${STACK_DIR}/config/logstash.env" "LOGSTASH_NETBOX_ENRICHMENT_DATASETS" ""
  fi
}

compose_cmd() {
  MALCOLM_HTTPS_PORT="$(read_airlock_env MALCOLM_HTTPS_PORT 9443)" \
  MALCOLM_OPENSEARCH_PORT="$(read_airlock_env MALCOLM_OPENSEARCH_PORT 9200)" \
  MALCOLM_SYSLOG_PORT="$(read_airlock_env MALCOLM_SYSLOG_PORT 5514)" \
  docker compose -p airlock-malcolm \
    --project-directory "$STACK_DIR" \
    -f "$COMPOSE_BASE" \
    -f "$COMPOSE_OVERLAY" \
    --profile malcolm \
    "$@"
}

connect_siem_bridge() {
  local fb_id nx_id net
  fb_id="$(compose_cmd ps -q filebeat 2>/dev/null || true)"
  nx_id="$(compose_cmd ps -q nginx-proxy 2>/dev/null || true)"
  for net in $(docker network ls --format '{{.Name}}' | grep -E 'airlock_net$' || true); do
    [[ -n "$fb_id" ]] && docker network connect --alias malcolm-syslog "$net" "$fb_id" 2>/dev/null || true
    [[ -n "$nx_id" ]] && docker network connect --alias malcolm-portal "$net" "$nx_id" 2>/dev/null || true
  done
}

disconnect_siem_bridge() {
  local fb_id nx_id net
  fb_id="$(compose_cmd ps -q filebeat 2>/dev/null || true)"
  nx_id="$(compose_cmd ps -q nginx-proxy 2>/dev/null || true)"
  for net in $(docker network ls --format '{{.Name}}' | grep -E 'airlock_net$' || true); do
    [[ -n "$fb_id" ]] && docker network disconnect -f "$net" "$fb_id" 2>/dev/null || true
    [[ -n "$nx_id" ]] && docker network disconnect -f "$net" "$nx_id" 2>/dev/null || true
  done
}

run_bootstrap() {
  local admin_user admin_pass https_port syslog_port
  admin_user="$(read_airlock_env MALCOLM_ADMIN_USERNAME "$(read_airlock_env AIRLOCK_BOOTSTRAP_ADMIN_USERNAME admin)")"
  admin_pass="$(read_airlock_env MALCOLM_ADMIN_PASSWORD "$(read_airlock_env AIRLOCK_BOOTSTRAP_ADMIN_PASSWORD AirlockAdmin!2026)")"
  https_port="$(read_airlock_env MALCOLM_HTTPS_PORT 9443)"
  syslog_port="$(read_airlock_env MALCOLM_SYSLOG_PORT 5514)"

  echo "[airlock-malcolm] Bootstrapping Malcolm v26.12.0 config, TLS certs, and Basic Auth..."
  docker run --rm \
    -e MALCOLM_ADMIN_USER="$admin_user" \
    -e MALCOLM_ADMIN_PASS="$admin_pass" \
    -v "${STACK_DIR}:/malcolm" \
    -w /malcolm \
    python:3.12-slim \
    bash -c '
      set -euo pipefail
      export DEBIAN_FRONTEND=noninteractive
      apt-get update -qq
      apt-get install -y -qq --no-install-recommends openssl apache2-utils >/dev/null
      pip install --quiet --root-user-action=ignore --no-cache-dir "ruamel.yaml>=0.18" "python-dotenv>=1.0" "requests>=2.31" "psutil>=5.9" "colorama>=0.4.6" "distro==1.9.0"
      useradd -M -u 1000 -s /bin/bash malcolm || true
      printf "#!/bin/sh\necho \"Docker version 27.0.0\"\n" > /usr/local/bin/docker && chmod +x /usr/local/bin/docker

      touch /malcolm/.opensearch.primary.curlrc /malcolm/.opensearch.secondary.curlrc
      touch /malcolm/opensearch/opensearch.keystore
      touch /malcolm/nginx/htpasswd /malcolm/nginx/nginx_ldap.conf /malcolm/htadmin/metadata
      cp -n /malcolm/arkime/etc/wise.ini.example /malcolm/arkime/etc/wise.ini || true
      mkdir -p /malcolm/zeek-logs/live/spool /malcolm/zeek-logs/processed /malcolm/zeek-logs/current \
               /malcolm/zeek-logs/extract_files/filescan /malcolm/zeek-logs/upload \
               /malcolm/zeek/intel/Google /malcolm/zeek/intel/Mandiant /malcolm/zeek/intel/MISP /malcolm/zeek/intel/STIX \
               /malcolm/pcap/arkime-live /malcolm/pcap/processed /malcolm/pcap/upload/tmp/spool /malcolm/pcap/upload/variants \
               /malcolm/suricata-logs/live /malcolm/opensearch/nodes
      touch /malcolm/zeek/intel/__load__.zeek /malcolm/zeek/custom/__load__.zeek

      python3 /malcolm/scripts/install.py \
        --non-interactive \
        --skip-splash \
        --configure true \
        --defaults \
        -f /malcolm/docker-compose.yml \
        -e /malcolm/config

      OPENSSL_HASH="$(openssl passwd -6 "$MALCOLM_ADMIN_PASS")"
      HTPASSWD_HASH="$(htpasswd -nbB "$MALCOLM_ADMIN_USER" "$MALCOLM_ADMIN_PASS" | cut -d: -f2)"
      ARKIME_SECRET="$(openssl rand -hex 24)"

      python3 -c "import os, sys, runpy; sys.path.insert(0, \"/malcolm/scripts\"); os.geteuid = lambda: 1000; os.getuid = lambda: 1000; runpy.run_path(\"/malcolm/scripts/control.py\", run_name=\"__main__\")" \
        -f /malcolm/docker-compose.yml \
        -e /malcolm/config \
        --auth-noninteractive \
        --auth-method basic \
        --auth-admin-username "$MALCOLM_ADMIN_USER" \
        --auth-admin-password-openssl "$OPENSSL_HASH" \
        --auth-admin-password-htpasswd "$HTPASSWD_HASH" \
        --auth-arkime-password "$ARKIME_SECRET" \
        --auth-generate-webcerts true \
        --auth-generate-fwcerts true \
        --auth-generate-netbox-passwords true \
        --auth-generate-valkey-password true \
        --auth-generate-postgres-password true \
        --auth-generate-opensearch-internal-creds true \
        --auth-generate-keycloak-db-password true

      if [[ ! -f /malcolm/nginx/certs/dhparam.pem ]]; then
        openssl dhparam -out /malcolm/nginx/certs/dhparam.pem 2048 >/dev/null 2>&1
      fi
    '

  apply_airlock_tuning "ot-complete"
  sync_bridges_only
  echo "[airlock-malcolm] Bootstrap complete."
}

sync_bridges_only() {
  local ifaces
  ifaces="$(discover_lab_bridges)"
  if [[ -f "${STACK_DIR}/config/pcap-capture.env" ]]; then
    set_env_kv "${STACK_DIR}/config/pcap-capture.env" "PCAP_IFACE" "$ifaces"
    echo "[airlock-malcolm] Configured PCAP_IFACE=${ifaces}"
  fi
}

ensure_bootstrapped() {
  if [[ ! -f "${STACK_DIR}/config/opensearch.env" || ! -f "${STACK_DIR}/nginx/certs/dhparam.pem" ]]; then
    run_bootstrap
  fi
}

case "$ACTION" in
  bootstrap)
    run_bootstrap
    ;;
  sync-bridges)
    ensure_bootstrapped
    sync_bridges_only
    connect_siem_bridge
    if compose_cmd ps -q zeek-live 2>/dev/null | grep -q .; then
      echo "[airlock-malcolm] Hot-reloading live capture sensors..."
      compose_cmd up -d zeek-live arkime-live suricata-live
    fi
    ;;
  up|up-ot)
    ensure_bootstrapped
    apply_airlock_tuning "ot-complete"
    sync_bridges_only
    echo "[airlock-malcolm] Starting 23-Container Airlock OT-Complete Malcolm Suite (No Keycloak, No NetBox)..."
    compose_cmd up -d "${OT_COMPLETE_SERVICES[@]}"
    connect_siem_bridge
    ;;
  up-lite)
    ensure_bootstrapped
    apply_airlock_tuning "lite"
    sync_bridges_only
    compose_cmd up -d "${LITE_SERVICES[@]}"
    connect_siem_bridge
    ;;
  up-ids)
    ensure_bootstrapped
    apply_airlock_tuning "lite"
    set_env_kv "${STACK_DIR}/config/suricata-live.env" "SURICATA_LIVE_CAPTURE" "true"
    sync_bridges_only
    compose_cmd up -d "${LITE_SERVICES[@]}" suricata-live
    connect_siem_bridge
    ;;
  up-full)
    ensure_bootstrapped
    apply_airlock_tuning "full"
    sync_bridges_only
    compose_cmd up -d
    connect_siem_bridge
    ;;
  down|stop)
    disconnect_siem_bridge
    compose_cmd down
    ;;
  status)
    echo "=== Monitored Airlock & Purdue Virtual Lab Bridges ==="
    docker network ls --format '{{.ID}} {{.Name}}' | awk '$2 ~ /(airlock_net|purdue_l1_plc|purdue_l2_hmi|purdue_l3_ops)$/ {printf "  %-32s -> br-%s\n", $2, substr($1,1,12)}'
    [[ -f "${STACK_DIR}/config/pcap-capture.env" ]] && grep -E "^PCAP_IFACE=" "${STACK_DIR}/config/pcap-capture.env" | sed 's/^/  Configured /'
    echo ""
    echo "=== Malcolm Containers (project: airlock-malcolm) ==="
    compose_cmd ps
    ;;
  logs)
    shift || true
    compose_cmd logs -f "$@"
    ;;
  *)
    echo "Usage: $0 {bootstrap|sync-bridges|up|up-lite|up-ids|up-full|status|logs|down}" >&2
    exit 2
    ;;
esac
