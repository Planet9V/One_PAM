# Install Eigenia Airlock (`v2.6`) + Virtual SCADA Lab to Jim's Home Lab

**Target Workstation:** Windows 11 + WSL2 (Ubuntu) + Docker Engine · Intel CPU · **NVIDIA Blackwell RTX 5060 Ti (16 GB VRAM)** · **192 GB RAM** · **Static Public IP**  
**Co-hosted Workloads:** **Malcolm** (OT/ICS passive network monitoring & forensics) + **Cyber Digital Twin (CDT)**  
**Goal:** Run the complete interactive **Eigenia Airlock (`v2.6`)** control plane, **Airlock Concierge AI** (on local RTX 5060 Ti GPU), and **Virtual Electric Co-op SCADA Lab** on your workstation (`demo.eigenia.nl` / `training.eigenia.nl`), while keeping **all public commercial websites (`airlock`, `grid`, `factory`, `water`) and `@eigenia.nl` email on Railway / your existing mail provider**, with **only ports `80` and `443` exposed** to the internet.

---

## 1. Hybrid Architecture & Split-DNS Plan

Keep commercial marketing pages and business email on hosted cloud infrastructure, and route live interactive demos and customer training to your high-RAM/GPU home lab static IP:

| DNS Host / Record | Type | Target / Value | Hosted Where | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `eigenia.nl` / `www.eigenia.nl` | Existing | *(unchanged)* | Existing web host | Corporate website |
| `MX`, `TXT` (`SPF` / `DKIM` / `DMARC`) | Existing | *(unchanged)* | Existing mail host | Keeps `@eigenia.nl` email working without interruption |
| `airlock.eigenia.nl` | `CNAME` | `unozy0ty.up.railway.app` | **Railway** (`airlock-web`) | Main commercial Eigenia Airlock product site |
| `grid.eigenia.nl` | `CNAME` | `vmlms6hu.up.railway.app` | **Railway** (`airlock-grid`) | Electric Co-op vertical commercial site |
| `factory.eigenia.nl` | `CNAME` | `ezkwg9v4.up.railway.app` | **Railway** (`airlock-factory`) | Critical Manufacturing vertical commercial site |
| `water.eigenia.nl` | `CNAME` | `e3eav27r.up.railway.app` | **Railway** (`airlock-water`) | Water & Wastewater Utility vertical commercial site |
| `demo.eigenia.nl` | **`A`** | **`<YOUR_STATIC_IP>`** | **Jim's Home Lab** | Live interactive Airlock + Concierge AI + Virtual SCADA Lab |
| `training.eigenia.nl` *(optional)* | **`A`** | **`<YOUR_STATIC_IP>`** | **Jim's Home Lab** | Training cohort alias on the same Airlock console |

> **Railway Cleanup Note:** Once you point `demo.eigenia.nl` (`A` record) to `<YOUR_STATIC_IP>`, remove the `demo.eigenia.nl` custom domain from the `airlock-demo` service in Railway so Railway stops attempting TLS renewal for it. You can also pause `airlock-demo`, `airlock-demo-api`, `pgvector-demo`, and Railway `lab-*` services to save cloud spend while keeping `airlock-web`, `airlock-grid`, `airlock-factory`, `airlock-water`, and `airlock-api` running.
>
> **How Subdomain Routing Works:** `web/src/lib/subdomainRouting.ts` only rewrites `grid.*`, `factory.*`, `water.*`, and `solutions.*` to landing pages. `demo.eigenia.nl` and `training.eigenia.nl` automatically serve the full Airlock Console (`/`) and Guest Vendor Airlock (`/share/[shareId]`).

---

## 2. Minimal-Exposure Firewall & Port Matrix (Production-Identical)

Never expose databases, Redis, FastAPI, Ollama, Malcolm, or raw SCADA/PLC/HMI ports to the internet. Remote users and trainers only touch Caddy TLS (`443`), which proxies authenticated sessions through Airlock's gateways.

| Exposure Status | Protocol / Port | Container / Service | Purpose |
| :--- | :--- | :--- | :--- |
| **OPEN (Router + Firewall)** | **TCP `443`** | `onepam-caddy` | Automatic Let's Encrypt HTTPS + WSS (`/api/backend/*`, `/ws/*`, Web UI, Proxied OT HMI, Guest Airlock `/share/*`) |
| **OPEN (Router + Firewall)** | **TCP `80`** | `onepam-caddy` | Let's Encrypt ACME HTTP-01 certificate challenge + instant `301` redirect to HTTPS `443` |
| **OPTIONAL (Only if CLI SSH demo wanted)** | **TCP `2224`** | `onepam-ssh-gateway` (`--profile gateway`) | Audited Airlock SSH-2 jump bastion (never exposes `lab-substation-rtac` directly) |
| **CLOSED (Internal Bridge / `127.0.0.1` ONLY)** | `5432`, `5439`, `6379`, `8600`, `3000`, `4600`, `11434`, `2225`, `2217`, `5020`, `20000`, `4840`, `10200`, `8088`, `8089` | PostgreSQL 18, Historian PG, Valkey, FastAPI, Next.js, Ollama, RTAC SSH, Serial, Modbus, DNP3, OPC-UA, IEC 61850, Raw HMIs | Stripped from host bindings by [`docker/docker-compose.public-demo.yml`](docker/docker-compose.public-demo.yml) |

---

## 3. Step-by-Step Workstation Install (Copy-Paste Ready)

### Step 1 — Configure WSL2 Mirrored Networking & Windows Firewall

Open **Windows PowerShell (Run as Administrator)** and write `%USERPROFILE%\.wslconfig` so WSL2 shares your Windows host network stack (`networkingMode=mirrored`) cleanly with generous memory headroom alongside Malcolm & CDT:

```powershell
@"
[wsl2]
networkingMode=mirrored
memory=128GB
processors=16
dnsTunneling=true
autoProxy=true
"@ | Set-Content -Path "$env:USERPROFILE\.wslconfig" -Encoding ASCII

wsl --shutdown
```

Still in **Admin PowerShell**, open **only TCP `443` and TCP `80`** on Windows Defender Firewall:

```powershell
New-NetFirewallRule -DisplayName "Eigenia Airlock HTTPS (443)" -Direction Inbound -Protocol TCP -LocalPort 443 -Action Allow
New-NetFirewallRule -DisplayName "Eigenia Airlock HTTP ACME (80)" -Direction Inbound -Protocol TCP -LocalPort 80 -Action Allow
```

*(Optional — run only if you plan to enable `--profile gateway` for native `ssh -p 2224` CLI demos:)*
```powershell
New-NetFirewallRule -DisplayName "Eigenia Airlock SSH Gateway (2224)" -Direction Inbound -Protocol TCP -LocalPort 2224 -Action Allow
```

On your **edge router / ISP firewall**, forward **TCP `80`** and **TCP `443`** from `<YOUR_STATIC_IP>` to your workstation's static LAN IP (e.g., `192.168.1.50`). **Forward no other ports.**

---

### Step 2 — Start Local Blackwell RTX 5060 Ti AI (Ollama)

Airlock's **Tier-2 AI Sentinel**, **Semantic Session Search**, and **Airlock Concierge** run natively on your RTX 5060 Ti (16 GB VRAM) with zero per-token cloud cost. Keep Ollama bound to localhost (`127.0.0.1:11434`, its default) — Docker containers reach it over `http://host.docker.internal:11434/v1`:

In Windows Command Prompt / PowerShell (or WSL2 Ubuntu if using Linux Ollama + NVIDIA Container Toolkit):

```bash
ollama pull qwen3:8b
ollama pull qwen3-embedding:0.6b
ollama list
```

> **VRAM Budget:** `qwen3:8b` (~5.2 GB VRAM quantized) + `qwen3-embedding:0.6b` (~0.6 GB VRAM) stay under **6 GB VRAM**, leaving ~10 GB VRAM free on your RTX 5060 Ti and 180+ GB system RAM for Malcolm and Cyber Digital Twin.

---

### Step 3 — Clone `Planet9V/One_PAM` & Generate `docker/.env` (Inside WSL2 Ubuntu)

Open your **WSL2 Ubuntu** terminal:

```bash
git clone https://github.com/Planet9V/One_PAM.git
cd One_PAM
```

Generate cryptographically strong secrets and write `docker/.env` (replace `YOUR_ADMIN_PASSWORD` and your `@eigenia.nl` SMTP credentials):

```bash
PG_PASS=$(openssl rand -base64 24 | tr -d '/+=')
REDIS_PASS=$(openssl rand -base64 24 | tr -d '/+=')
MASTER_KEY=$(python3 -c "import base64, os; print(base64.urlsafe_b64encode(os.urandom(32)).decode())")
BOOTSTRAP_TOK=$(openssl rand -hex 24)

cat > docker/.env <<EOF
# --- Core Storage & Envelope Cryptography ---
POSTGRES_USER=airlock
POSTGRES_DB=airlock
POSTGRES_PASSWORD=${PG_PASS}
REDIS_PASSWORD=${REDIS_PASS}
AIRLOCK_MASTER_KEY=${MASTER_KEY}
AIRLOCK_BOOTSTRAP_TOKEN=${BOOTSTRAP_TOK}
AIRLOCK_AUTO_MIGRATE=true

# --- Branding & Public Demo Subdomain ---
AIRLOCK_BRAND_NAME=Eigenia Airlock
AIRLOCK_ORGANIZATION_NAME=Eigenia Demo & Training Lab
AIRLOCK_PUBLIC_URL=https://demo.eigenia.nl
AIRLOCK_ALLOWED_HOSTS=["demo.eigenia.nl","training.eigenia.nl","localhost","127.0.0.1","onepam-api","api","onepam-web","web"]
AIRLOCK_CORS_ORIGINS=["https://demo.eigenia.nl","https://training.eigenia.nl"]

# --- Auth & Security Enforcement (Mandatory for Public Demo) ---
AIRLOCK_AUTH_ENFORCED=true
AIRLOCK_HSTS_ENABLED=true
AIRLOCK_DEMO_SANDBOX=true
AIRLOCK_LOGIN_MAX_ATTEMPTS=5
AIRLOCK_LOGIN_WINDOW_SECONDS=300

# --- Bootstrap Admin & Seeded Demo Personas ---
# IMPORTANT: Change AIRLOCK_BOOTSTRAP_ADMIN_PASSWORD before booting!
AIRLOCK_BOOTSTRAP_ADMIN_USERNAME=admin
AIRLOCK_BOOTSTRAP_ADMIN_PASSWORD=ReplaceWithStrongAdminPass!2026
AIRLOCK_SEED_DEMO_USERS=true
AIRLOCK_DEMO_USER_PASSWORD=OTLead!2026

# --- Local Blackwell RTX 5060 Ti AI (Ollama on Host) ---
AIRLOCK_AI_CONCIERGE_ENABLED=true
AIRLOCK_LLM_PROVIDER=ollama
AIRLOCK_LLM_BASE_URL=http://host.docker.internal:11434/v1
AIRLOCK_LLM_MODEL=qwen3:8b
AIRLOCK_EMBED_PROVIDER=ollama
AIRLOCK_EMBED_BASE_URL=http://host.docker.internal:11434/v1
AIRLOCK_EMBED_MODEL=qwen3-embedding:0.6b
AIRLOCK_EMBED_DIMENSIONS=1024

# --- Outbound Email Bus (SMTP, Resend, or SendGrid) ---
AIRLOCK_EMAIL_PROVIDER=smtp
AIRLOCK_EMAIL_FROM=airlock@eigenia.nl
AIRLOCK_SMTP_HOST=smtp.your-mail-provider.com
AIRLOCK_SMTP_PORT=587
AIRLOCK_SMTP_USERNAME=airlock@eigenia.nl
AIRLOCK_SMTP_PASSWORD=ReplaceWithSmtpPassword
AIRLOCK_SMTP_USE_TLS=true

# --- Optional: Cyber Digital Twin & SIEM ---
AIRLOCK_CDT_PROVENANCE_URL=
AIRLOCK_CDT_PROVENANCE_TOKEN=
AIRLOCK_SIEM_WEBHOOK_URL=

# --- Virtual Electric Co-op SCADA Lab (Internal Docker Network Only) ---
AIRLOCK_SECTOR_PACK=electric_coop
DEMO_TARGET_SSH_PASSWORD=DemoTarget!2026
LAB_TRAFFIC_INTERVAL_SECONDS=45
EOF

chmod 600 docker/.env
```

> **Note on `resend` / `sendgrid`:** If you prefer an HTTP email API instead of SMTP, set `AIRLOCK_EMAIL_PROVIDER=resend` (or `sendgrid`) and `AIRLOCK_EMAIL_API_KEY=<key>` either in `docker/.env` or live inside **Admin > Settings** (`/admin/settings`).

---

### Step 4 — Enable Let's Encrypt HTTPS (`Caddyfile.public`) & Launch

Copy the public Caddy template:

```bash
cp docker/Caddyfile.public.example docker/Caddyfile.public
```

*(If you also created `training.eigenia.nl`, edit line 9 of `docker/Caddyfile.public` to `demo.eigenia.nl, training.eigenia.nl {`.)*

Start the hardened stack (`core` + `Virtual SCADA Lab` + `public-demo port lockdown` + `Caddy TLS` + `ops workers`):

```bash
docker compose \
  -f docker/docker-compose.yml \
  -f docker/docker-compose.lab.yml \
  -f docker/docker-compose.public-demo.yml \
  --profile tls \
  --profile ops \
  --env-file docker/.env \
  up -d --build
```

*(Add `--profile rdp` to enable Apache Guacamole HTML5 RDP/VNC, and `--profile gateway` only if you opened TCP `2224` on your firewall.)*

---

### Step 5 — Verify Port Lockdown, HTTPS & Live Lab

1. **Audit published host ports (must show ONLY `80` and `443` on `onepam-caddy`):**
   ```bash
   docker ps --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}"
   ```
   Confirm `onepam-api`, `onepam-web`, `onepam-db`, `onepam-redis`, `lab-coop-plc`, `lab-substation-rtac`, `lab-serial-relay`, `lab-historian-pg`, `lab-hmi-portal`, and `lab-traffic-gen` have **blank host port columns**.

2. **Check public HTTPS & health endpoint:**
   ```bash
   curl -fsS https://demo.eigenia.nl/api/backend/api/health/
   ```

3. **Sign in & verify features:**
   - Open `https://demo.eigenia.nl/login`
   - Sign in as `admin` (using `AIRLOCK_BOOTSTRAP_ADMIN_PASSWORD` from `docker/.env`) or one-click demo personas if testing role views.
   - Enroll your FIDO2 Passkey / TOTP authenticator in `/account`.
   - Open **Admin > Settings** (`/admin/settings`) -> **Outbound Email Delivery** -> click **Send Test Email** to confirm `@eigenia.nl` approval/ticket notifications deliver.
   - Open **AI Concierge** (`/concierge`) and ask: *"Show me active substation assets and recent alerts"* to verify local RTX 5060 Ti `qwen3:8b` tool execution.
   - Open **Assets / Gateways** (`/gateways` & `/workspace`) to confirm the Virtual Electric Co-op SCADA Lab targets (`lab-substation-rtac`, `lab-coop-plc`, `lab-serial-relay`, `lab-historian-pg`, `lab-hmi-portal`) are live and exclusively brokered through Airlock.

---

## 4. 100% Dockerized GRFICSv3 Chemical Plant + Malcolm & Cyber Digital Twin Guide

Pair your existing **Electric Co-op SCADA Lab** ([`docker/docker-compose.lab.yml`](docker/docker-compose.lab.yml)) with a **100% Dockerized Purdue 3/2/1/0 GRFICSv3 Chemical Plant Digital Twin** ([`docker/docker-compose.ot-twin.yml`](docker/docker-compose.ot-twin.yml)) and **Malcolm OT Forensics** on the same WSL2 host—**zero industrial PLC hardware required**.

### 4.1 Purdue Network & Forensics Topology (Zero WAN Exposure)

| Purdue Tier | Container / Profile | Protocol & Port (Internal Docker Only) | What It Validates |
| :--- | :--- | :--- | :--- |
| **Level 3.5 DMZ** | `onepam-caddy`, `onepam-api`, `onepam-guacd` | Public **`443`/`80` ONLY** (`demo.eigenia.nl`) | Single choke point: FIDO2/4-eyes approval, L7 wire guard, SFTP CDR, Guacamole RDP |
| **Level 3.5 SOC** | **Malcolm** (`idaholab/malcolm`) + **CDT** | Passive Docker bridge SPAN (`br-*`) + TCP `5514` Syslog | Proves zero bypass to PLCs and aligns Zeek Modbus PCAPs with Airlock audit trails |
| **Level 3 Ops** | `grfics-ews-rdp` (`--profile twin-ews`) + optional `grfics-ignition` (`--profile twin-ignition`) | RDP/Webtop `3389`/`3000`, Ignition `8088` on `purdue_l3_ops` | Real graphical Engineering Workstation behind Guacamole + optional 2-hr Ignition trial |
| **Level 2 HMI** | `grfics-fuxa-hmi` (`--profile twin-hmi`) + Reactor HMI (`grfics-chemical-plc:8080`) | HTTP SCADA HMI on `purdue_l2_hmi` (`internal: true`) | Live operator Reactor HMI reached exclusively via Airlock HTTPS OT Proxy |
| **Level 1 / 0 PLC** | `grfics-chemical-plc` ([`grfics_chemical_sim.py`](docker/lab-simulators/grfics_chemical_sim.py)) | Modbus/TCP `5020` on `purdue_l1_plc` (`internal: true`) | Real MBAP/FC01/FC03/FC05/FC06 reactor physics (pressure, relief valve, overpressure trip) |

---

### 4.2 Launch the GRFICSv3 Chemical Plant Overlay (100% Docker)

Boot Airlock + Electric Co-op Lab + GRFICSv3 Chemical Plant + Hardened Caddy TLS (`80/443` only):

```bash
docker compose \
  -f docker/docker-compose.yml \
  -f docker/docker-compose.lab.yml \
  -f docker/docker-compose.ot-twin.yml \
  -f docker/docker-compose.public-demo.yml \
  --profile tls \
  --profile ops \
  --profile rdp \
  --profile twin-hmi \
  --profile twin-ews \
  --env-file docker/.env \
  up -d --build
```

*(Or use the turnkey helper script for local lab management: `./scripts/airlock-ot-twin.sh enable --full`.)*

---

### 4.3 Pre-Wired `/graph` "GRFICSv3 Chemical Plant" Zone & Blueprint Seed Pack

Once Airlock is healthy, seed the pre-wired Purdue zone (`ot-grfics-plant` + `ot-grfics-dmz`), 4 target assets (`ast:grfics-openplc`, `ast:grfics-scada-hmi`, `ast:grfics-ews`, `ast:grfics-malcolm-soc`), vaulted secrets, 6 policy ACLs, 4-stage approval workflows, JIT graph choke-point edges, and **3 repeatable AI Onboarding Wizard blueprints** in one click or CLI call:

- **From the UI:** Open `/graph` (**Access Map & Choke Points**) -> click **Load GRFICSv3 Plant** in the toolbar -> right-click **GRFICSv3 Reactor OpenPLC (Level 1)** -> click **AI Access Onboarding Wizard** -> click **Run 6-Gate Access Path Test** to mint a verifiable `AIRLOCK-READY-*` readiness certificate.
- **From CLI:**
  ```bash
  ./scripts/airlock-ot-twin.sh seed
  ```
- **API Endpoints Driven by the Pack:**
  - `GET /api/v1/graph/onboarding/seed-packs`
  - `POST /api/v1/graph/onboarding/seed-packs/grfics_chemical_plant`

---

### 4.4 Malcolm Passive Bridge Capture & SIEM Forwarding Configuration

1. **Discover the Docker Linux bridge interfaces (`br-<id>`) for Airlock & GRFICSv3 Purdue zones:**
   ```bash
   docker network ls | grep -E "airlock_net|purdue_l"
   for net in $(docker network ls --format '{{.Name}}' | grep -E 'airlock_net|purdue_l'); do
     printf "%-28s -> br-%s\n" "$net" "$(docker network inspect -f '{{slice .Id 0 12}}' "$net")"
   done
   ```
   Point Malcolm's passive `pcap-capture` / Zeek `PCAP_IFACE` list at those `br-*` bridge interfaces inside WSL2 so Malcolm captures **Modbus/TCP (`5020`), DNP3 (`20000`), OPC-UA (`4840`), IEC 61850 (`10200`), SSH (`2222`), and Guacamole RDP** flows without touching host firewalls or exposing raw target ports.

2. **Forward Airlock Audit & Sentinel Telemetry to Malcolm Logstash / OpenSearch:**
   Copy the ready-made SIEM block from [`docker/malcolm/airlock-malcolm-siem.env.example`](docker/malcolm/airlock-malcolm-siem.env.example) into `docker/.env`:
   ```bash
   cat docker/malcolm/airlock-malcolm-siem.env.example >> docker/.env
   ```
   Key defaults for single-host WSL2 mirrored networking:
   ```dotenv
   AIRLOCK_SIEM_SYSLOG_HOST=host.docker.internal
   AIRLOCK_SIEM_SYSLOG_PORT=5514
   AIRLOCK_SIEM_SYSLOG_FORMAT=rfc5424
   AIRLOCK_SIEM_SYSLOG_TLS=false
   ```
   Drop [`docker/malcolm/logstash-airlock-syslog.conf`](docker/malcolm/logstash-airlock-syslog.conf) into Malcolm's custom Logstash pipeline directory (`logstash/pipelines/airlock/`) with `127.0.0.1:5514:5514` published internally on your host. Now every Airlock login, 4-eyes approval, AI Sentinel block, OT Soft-Exit freeze, and Guacamole session event lands in OpenSearch index `arkime_sessions3-airlock-*` right beside Zeek/Arkime packet sessions.

3. **Cyber Digital Twin (CDT) Merkle Provenance Streaming:**
   Set `AIRLOCK_CDT_PROVENANCE_URL=http://host.docker.internal:<CDT_PORT>/api/provenance/batches` and `AIRLOCK_CDT_PROVENANCE_TOKEN` in `docker/.env` (or **Admin > Settings**) so signed Merkle audit batches stream into your Cyber Digital Twin and display roots under **Govern > Audits** (`/audits`).

---

### 4.5 Simulate 150ms–400ms Cellular Latency (Guacamole & OT Proxy Stress Test)

Validate [Guacamole cellular timeouts](api/src/onepam/routes/rdp_ws.py) and blocked-stream teardown against realistic field LTE latency straight from WSL2:

```bash
./scripts/airlock-ot-twin.sh cellular-lag on    # Injects 220ms +/- 80ms delay + 0.5% loss via tc netem
./scripts/airlock-ot-twin.sh cellular-lag off   # Restores zero-delay loopback performance
```

---

### 4.6 Golden 3-Sector Virtual OT Labs & Admin Control Center (`/admin/labs`)

Run **Energy**, **Water**, and **Transportation** virtual OT/ICS digital twins alongside GRFICSv3 Chemical Plant and the Electric Co-op SCADA Lab—**100% containerized on internal Docker bridges (`airlock_net`, `purdue_l2_hmi`, `purdue_l1_plc`)** with live physics, interactive SVG HMIs, real Modbus/TCP + DNP3/IEC-61850/BACnet/OCPP telemetry, and Malcolm parsing:

- **Launch Golden 3-Sector Virtual Labs (`energy`, `water`, `transportation`):**
  ```bash
  ./scripts/airlock-labs-suite.sh up
  ```
- **Or launch all 5 virtual labs + optional FUXA / XFCE EWS companions on your 192 GB WSL2 host:**
  ```bash
  ./scripts/airlock-labs-suite.sh up-full
  ```
- **Full Admin Control at `/admin/labs` (Systems & Vault -> Virtual Labs):**
  - **Activate / Deactivate** any of the 5 labs on demand (automatically wires/cleans PG18 assets, Vault creds, 6 policy ACLs, 4-stage workflows, `/graph` Purdue DMZ choke points, and repeatable blueprints).
  - **Inject Live Process Values:** Adjust feeder MW load, LTC tap position, WAN latency, clearwell volume, chlorine mg/L dosing, metro train speeds, turnout switch `SW-101`, ATP interlocks, and OCPP EV charger curtailment limits.
  - **Load Scenario Presets & Multi-Lab Profiles:** One-click switch between `Golden 3-Sector Executive Demo`, `Energy Utility Briefing (Peak Load)`, `Water Utility Drill (Chlorine Overdose)`, `Transit Authority Drill (Switch Hijack)`, and `Full 5-Lab Cyber Range`, or save/export/import custom JSON snapshots.
  - **Test & Launch:** Run the **6-Gate PAM Readiness Test** or open any lab's live SVG HMI directly through Airlock's HTTPS OT Proxy from `/admin/labs`.

---

## 5. Day-2 Operations, Reset & Upgrades

- **Update Home Lab to latest GitHub `main`:**
  ```bash
  cd ~/One_PAM
  git pull origin main
  docker compose -f docker/docker-compose.yml -f docker/docker-compose.lab.yml -f docker/docker-compose.public-demo.yml --profile tls --profile ops --env-file docker/.env up -d --build
  ```
- **Reset demo tickets, sessions, and lab telemetry before a customer call:**
  ```bash
  bash scripts/reset_demo_scenario.sh
  ```
- **Temporarily turn Virtual SCADA Lab off/on without touching Airlock database:**
  ```bash
  ./scripts/airlock-lab.sh disable
  ./scripts/airlock-lab.sh enable
  ```
- **Backup & Restore PostgreSQL 18 + Vault state:**
  ```bash
  bash scripts/backup_airlock.sh
  ```

---

## 6. Appendix: Running Airlock on Raspberry Pi 5 (Single Node & 2-Node HA)

**Yes — Airlock runs natively on Raspberry Pi 5 (ARM64) and supports 2-Node Active-Passive HA out of the box.**

- **Architecture Fit:** Every core image (`python:3.14-slim-trixie`, `node:22-alpine`, `pgvector/pgvector:pg18`, `valkey/valkey:8-alpine`, `caddy:2-alpine`) publishes official `linux/arm64` containers.
- **Recommended Hardware:** **2 × Raspberry Pi 5 (8 GB RAM) + NVMe M.2 SSD HAT** running 64-bit Raspberry Pi OS or Ubuntu Server 24.04 ARM64. *(Do not run PostgreSQL 18 WAL on microSD cards; use NVMe.)*
- **AI Routing:** Set `AIRLOCK_LLM_BASE_URL=http://<HOME_LAB_LAN_IP>:11434/v1` (your RTX 5060 Ti) or OpenRouter instead of running an 8B model on the Pi CPU.

### 2-Node Active-Passive Redundancy Setup

```bash
# On Primary Pi 5 (Node A)
docker compose -f docker/docker-compose.yml -f docker/docker-compose.ha.yml --profile tls --env-file docker/.env up -d --build

# On Standby Pi 5 (Node B) — streams PostgreSQL 18 synchronous WAL; write containers stay stopped
echo "AIRLOCK_HA_PRIMARY_IP=<NODE_A_IP>" >> docker/.env
./scripts/ha_init_standby.sh <NODE_A_IP>

# Manual promotion drill or emergency failover on Node B
./scripts/ha_promote.sh

# Rejoin recovered Node A as new standby
./scripts/ha_rejoin_standby.sh <NODE_B_IP>
```

For automated VRRP floating-VIP failover between the two Pi 5s, configure [`docker/keepalived/`](docker/keepalived) on the same LAN subnet. Full HA & Pi 5 instructions are also documented in [wiki/06-Implementation-Guide-Airlock-with-Lab.md](wiki/06-Implementation-Guide-Airlock-with-Lab.md).
