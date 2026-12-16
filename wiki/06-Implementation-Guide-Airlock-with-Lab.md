# 06 · Implementation & System Administrator Guide

This guide gives **System Administrators** and **OT Systems Integrators** everything needed to size, deploy, harden, and operate **Eigenia Airlock (`v2.8`)** — including the **5-Lab Industrial OT Suite (`/admin/labs`)**, **Multi-Provider AI Settings (`/admin/settings`)**, **Approval Groups (`/admin/users`)**, **Outbound Email**, **Malcolm SOC**, and **High Availability**.

---

## 1. Deployment Topology Selector

| Scenario | Recommended Files / Command | External Ports | Minimum Hardware |
| :--- | :--- | :--- | :--- |
| **Local Workstation / Full 5-Lab Demo** | `docker compose -p airlock -f docker/docker-compose.yml -f docker/docker-compose.lab.yml --env-file docker/.env up -d --build` | `4600` (Web), `8600` (API) | 4–8 vCPU, 12–16 GB RAM, 40 GB disk |
| **Home Lab / Public Demo + SCADA Labs** | `docker-compose.yml` + `docker-compose.lab.yml` + `docker-compose.public-demo.yml` (`--profile tls --profile ops`) | **`80`, `443` ONLY** (optional `2224`) | 4+ vCPU, 16 GB RAM, 60 GB SSD *(extra RAM when co-hosting Ollama + Malcolm SOC)* |
| **Fail-Closed Single Server Production** | `docker-compose.yml` + `docker-compose.prod.yml` (`--profile rdp --profile ops`) | HTTPS proxy `:443` (+ `:2222` if native SSH used) | 4 vCPU, 8 GB RAM, 80 GB NVMe SSD |
| **Raspberry Pi 5 (Single or 2-Node HA)** | `docker-compose.yml` + `docker-compose.ha.yml` + `scripts/ha_*.sh` + `docker/keepalived/` | `:443` on Keepalived VIP (`:5432` replication private LAN only) | **2 × Pi 5 (8 GB) + NVMe SSD HAT** |
| **Kubernetes Enterprise / FIPS 140-3** | `deploy/helm/airlock` (`values.yaml`, optional `values-fips.yaml` / `values-lab.yaml`) | Ingress `:443` | K8s `1.28+`, PVC StorageClass |
| **Offline Air-Gapped Site** | `scripts/build_airgap_bundle.py --verify ...` + Docker / Helm offline import | Internal LAN HTTPS `:443` | Offline Linux host / K8s cluster |
| **Remote Substation / Plant Edge** | `docker/docker-compose.edge.yml` | **ZERO INBOUND** (outbound WSS `443` only) | 2 vCPU, 1–2 GB RAM industrial PC |

---

## 2. Day-1 System Administrator Checklist

### Step 1 — Initial Bootstrap (`/setup` or Headless API)
- Open `http://localhost:4600/setup` (or `https://<your-domain>/setup`), enter `AIRLOCK_BOOTSTRAP_TOKEN`, set a strong admin password (12+ chars, mixed case + digit + symbol), organization name, public URL, and Sector Pack.
- Enroll a **FIDO2 Passkey + TOTP** in `/account`.

### Step 2 — Configure AI & LLM Providers (`/admin/settings` → *AI & LLM Providers*)
All provider API keys are encrypted at rest in PostgreSQL (`AES-256-GCM`) and hot-reload with **zero container restarts**:
- **Google Gemini:** Select `gemini`, enter your Google AI Studio API key (`AIza...`), and pick a model (e.g., `gemini-2.5-flash` or `gemini-2.5-pro`).
- **OpenRouter:** Select `openrouter`, set base URL `https://openrouter.ai/api/v1`, paste your OpenRouter key, and choose any routed model (`qwen/qwen3-32b`, `deepseek/deepseek-chat`, Claude, GPT, etc.).
- **DeepSeek:** Select `deepseek`, set base URL `https://api.deepseek.com/v1`, paste your DeepSeek API key, and choose `deepseek-chat` or `deepseek-reasoner`.
- **OpenAI / Anthropic / Azure OpenAI:** Select the matching provider preset and paste your API key / endpoint.
- **Local Sovereign GPU (Zero Cloud):** Select `ollama` (`http://host.docker.internal:11434/v1`, `qwen3:8b` + `qwen3-embedding:0.6b`), `vllm`, or `lmstudio`.
- Toggle **Airlock Concierge AI** on or off dynamically per site policy.

### Step 3 — Configure Outbound Email Bus (`/admin/settings` → *Outbound Email Delivery*)
1. Choose `smtp`, `resend`, `sendgrid`, or `console` (local debug).
2. Set `From` address and credentials, save, and click **Send Test Email**.
3. Assign notification emails on user profiles in `/admin/users`.

### Step 4 — Manage Users, RBAC Roles & Approval Groups (`/admin/users`)
- Assign users one of 9 RBAC roles (`SystemAdmin`, `Operator`, `Approver`, `Dispatcher`, `TechSupport`, `Executive`, `SecurityAuditor`, `VendorGuest`, `ReadOnly`).
- Assign **Approval Groups** (`ot-lead`, `facility-manager`, `ot-security`) to `Approver` accounts so sequential stages and escalation timers in `/workflows` route deterministically to the right leads.
- Configure SSO (`OIDC PKCE`, `SAML 2.0 XMLDSig`, `LDAPS`, `RADIUS`, `CAS`) and **SCIM 2.0** bearer tokens in `/admin/identity` for sub-second offboarding revocation.

### Step 5 — Operate the 5 Live Virtual OT Labs & Client Demo Profiles (`/admin/labs`)
Airlock includes 5 live containerized industrial labs controllable from **Admin → Virtual Labs (`/admin/labs`)**:
1. **Electric Energy Substation EMS (`lab-energy-ems`)** — Live 13.8 kV substation HMI & feeder telemetry.
2. **Water Treatment Plant (`lab-water-wtp`)** — Clearwell level, chlorine dosing & intake valve SCADA HMI.
3. **Metro Transit Rail Signaling (`lab-transit-rail`)** — Turnout interlocks & ATP consist spacing HMI.
4. **Critical Manufacturing / Chemical Process (`grfics-chemical-plc`, `grfics-fuxa-hmi`, `grfics-ews-rdp`)** — GRFICSv2 Modbus PLC, FUXA web HMI, and Engineering Workstation RDP.
5. **Valley Electric Co-op SCADA Lab (`lab-coop-plc`, `lab-substation-rtac`, `lab-serial-relay`, `lab-historian-pg`, `lab-hmi-portal`)** — Modbus/DNP3/OPC-UA/IEC 61850 PLC, SSH RTAC, RFC 2217 serial relay, PostgreSQL historian, and SVG HMI.

From `/admin/labs`, admins can:
- Probe live reachability & telemetry of every container (`Probe Status`).
- Load one-click **Client Briefing Profiles** (Energy Utility, Water Utility, Manufacturing/Chemical, Transit, or Full Multi-Sector) that synchronize active lab assets and guided walkthrough tours automatically.

### Step 6 — Asset Discovery, Vault Rotation, SIEM & Malcolm SOC
- **Passive OT Importers (`/admin/assets`):** Ingest Claroty, Dragos, Nozomi, NetBox, ServiceNow CMDB, CSV, or JSON with dry-run diff previews.
- **Target-First Vault Rotation (`/admin/vault`):** Configure `linux_ssh`, `ad_ldaps`, `cisco_ie`, `postgres`, `mssql`, or `openbao` rotation drivers.
- **SIEM, Malcolm SOC & FIPS (`/admin/settings`):** Point Syslog TLS (`rfc5424` OCSF/CEF/LEEF), Splunk HEC, Elastic, or **Malcolm SOC** (Zeek, Suricata, Arkime, OpenSearch in `docker/malcolm/`), and run **FIPS 140-3 KAT Self-Tests** (`POST /api/v1/admin/fips/self-test`).

---

## 3. Operational Scripts & Health Verification

```bash
# Check container health (all core & lab containers should report healthy)
docker ps --filter "health=unhealthy"
docker ps --filter "name=onepam-"

# Check live API readiness & machine-readable capability manifest
curl -fsS http://localhost:8600/api/health
curl -fsS http://localhost:8600/api/v1/capabilities

# Toggle or reset the virtual OT lab environment
./scripts/airlock-lab.sh status
bash scripts/reset_demo_scenario.sh

# Run verification matrices & supply-chain checks
cd api && uv run python ../scripts/verify_p5_live_matrix.py
bash scripts/verify_ha_failover_drill.sh
python3 scripts/generate_sbom_and_check_licenses.py --repo-root . --check
```
