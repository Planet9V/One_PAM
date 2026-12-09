# 06 · Implementation Guide: Eigenia Airlock with Virtual SCADA Lab

This guide covers sizing, installation topologies, day-1 configuration, identity/email wiring, and running the turnkey **Virtual Electric Co-op SCADA Lab** across workstations, Raspberry Pi 5 HA clusters, Kubernetes, and remote substation edges.

---

## 1. Deployment Topology Selector

| Scenario | Recommended Files / Command | External Ports | Minimum Hardware |
| :--- | :--- | :--- | :--- |
| **Jim's Home Lab / Public Demo + SCADA Lab** | `docker-compose.yml` + `docker-compose.lab.yml` + `docker-compose.public-demo.yml` (`--profile tls --profile ops`) | **`80`, `443` ONLY** (optional `2224`) | 4+ vCPU, 16 GB RAM, 60 GB SSD *(RTX 5060 Ti + 192 GB RAM recommended when co-hosting Ollama + Malcolm + CDT)* |
| **Local Workstation Eval** | `docker-compose.yml` + `docker-compose.lab.yml` (`--profile ops`) | `4600`, `8600`, lab local ports | 4 vCPU, 8–16 GB RAM, 40 GB disk |
| **Fail-Closed Single Server Production** | `docker-compose.yml` + `docker-compose.prod.yml` (`--profile rdp --profile ops`) | HTTPS proxy `:443` (+ `:2222` if native SSH used) | 4 vCPU, 8 GB RAM, 80 GB NVMe SSD |
| **Raspberry Pi 5 (Single or 2-Node HA)** | `docker-compose.yml` + `docker-compose.ha.yml` + `scripts/ha_*.sh` + `docker/keepalived/` | `:443` on Keepalived VIP (`:5432` replication private LAN only) | **2 × Pi 5 (8 GB) + NVMe SSD HAT** (no microSD for Postgres WAL) |
| **Kubernetes Enterprise / FIPS 140-3** | `deploy/helm/airlock` (`values.yaml`, optional `values-fips.yaml` / `values-lab.yaml`) | Ingress `:443` | K8s `1.28+`, StorageClass supporting PVCs |
| **Offline Air-Gapped Site** | `scripts/build_airgap_bundle.py --verify ...` + Docker / Helm offline import | Internal LAN HTTPS `:443` | Target offline Linux host / K8s cluster |
| **Remote Substation / Plant Edge** | `docker/docker-compose.edge.yml` | **ZERO INBOUND** (outbound WSS `443` only) | 2 vCPU, 1–2 GB RAM edge gateway / industrial PC |

---

## 2. Resource Sizing Breakdown (With & Without Lab + Local AI)

| Component Group | Steady-State RAM | Build / Peak RAM | Disk Storage | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **Core PAM** (`db`, `redis`, `api`, `web`, `caddy`) | ~0.9 – 1.3 GB | ~3.0 GB *(during `web` `npm run build`)* | ~6 GB + session recordings | Runs comfortably on 8 GB Pi 5 or 4 GB VM if prebuilt |
| **Ops & RDP Profiles** (`rotator`, `embedder`, `guacd`, optional `storage`/`vault`) | ~0.5 – 0.9 GB | ~1.0 GB | +5–20 GB object/replay storage | Enable `--profile rdp --profile ops` |
| **Virtual Electric Co-op SCADA Lab** (`6` containers) | ~0.6 – 0.9 GB | ~1.2 GB | ~3 GB (`lab_historian_pg_data` 10k rows) | Synthetic Modbus/DNP3/OPC-UA/IEC 61850 + RTAC + Relay |
| **Local GPU AI (`Ollama` on RTX 5060 Ti 16 GB)** | ~6 GB VRAM / ~2 GB RAM | ~6 GB VRAM | ~6 GB models | `qwen3:8b` + `qwen3-embedding:0.6b` |
| **Total PAM + Lab (Without Malcolm/CDT)** | **~2.0 – 3.0 GB RAM** | **~4.5 GB RAM** | **~15 GB** | Leaves >180 GB RAM on 192 GB workstation for Malcolm + CDT |

---

## 3. Day-1 Implementation Sequence (After Container Startup)

Follow [`INSTALL_JIMS_HOME_LAB.md`](../INSTALL_JIMS_HOME_LAB.md) for workstation/split-DNS installation, then run through this day-1 production/demo hardening sequence:

### Phase 1 — Initial Bootstrap (`/setup` or Headless API)
- Open `https://<your-domain>/setup` (or `http://localhost:4600/setup`), enter `AIRLOCK_BOOTSTRAP_TOKEN`, set a strong admin password (12+ chars, mixed case + digit + symbol), organization name, public URL, and initial Sector Pack (`electric_coop`, `critical_manufacturing`, or `water_utility`).
- Or execute headlessly:
  ```bash
  curl -fsS -X POST http://127.0.0.1:8600/api/v1/setup/initialize \
    -H "Content-Type: application/json" \
    -H "X-Airlock-Bootstrap-Token: $AIRLOCK_BOOTSTRAP_TOKEN" \
    -d '{"organization_name": "Valley Electric Co-op", "public_url": "https://demo.eigenia.nl", "sector_pack": "electric_coop"}'
  ```
- Sign in at `/login` and enroll a **FIDO2 Passkey + TOTP** in `/account`.

### Phase 2 — Configure Outbound Email Bus (`/admin/settings`)
1. Open **Admin > Settings** (`/admin/settings`) → **Outbound Email Delivery**.
2. Choose provider (`smtp`, `resend`, `sendgrid`, or `console` for local debug).
3. Set `From` address (e.g., `airlock@eigenia.nl`), credentials, and save (stored AES-256-GCM encrypted in PostgreSQL — **takes effect immediately with zero restart**).
4. Click **Send Test Email** to verify inbox delivery.
5. Assign real notification emails to operators/approvers under **People & Access -> Users & Roles** (`/admin/users`).

### Phase 3 — Configure AI Providers & Toggle Concierge (`/admin/settings`)
- Set **LLM Provider** (`ollama` -> `http://host.docker.internal:11434/v1` / `qwen3:8b`, or `openrouter`) and **Embeddings Provider** (`qwen3-embedding:0.6b`).
- Toggle **Airlock Concierge** (`Enable` / `Disable`) dynamically as required by site policy.

### Phase 4 — Identity Federation & SCIM 2.0 (`/admin/identity` & `/identity`)
- Configure pinned **OIDC PKCE**, **SAML 2.0 XMLDSig**, **LDAPS**, **RADIUS**, or **CAS** providers with uploaded CA trust anchors.
- Issue a **SCIM 2.0** bearer token for Microsoft Entra ID or Okta (`/scim/v2/Users`, `/scim/v2/Groups`) to enforce sub-second kill-switch revocation when staff or contractors leave.

### Phase 5 — Asset Discovery, Vault Secrets & Workflows
1. **Manual or Automated Lab Seeding:** When `docker-compose.lab.yml` is running, `lab-traffic-gen` automatically registers the Virtual SCADA Lab assets and vault credentials.
2. **Passive OT Import (`/admin/assets`):** Import **Claroty, Dragos, Nozomi, NetBox, ServiceNow CMDB, CSV, or JSON** inventories with dry-run diff preview.
3. **Target-First Rotation (`/admin/vault`):** Configure post-session rotation drivers (`linux_ssh`, `ad_ldaps`, `cisco_ie`, `postgres`, `mssql`, `openbao`).
4. **4-Stage Workflows (`/workflows`):** Define 4-eyes approval stages per asset criticality tier.

### Phase 6 — SIEM, CDT Provenance & FIPS Self-Test
- Configure **Syslog TLS (`rfc5424` OCSF/CEF/LEEF)**, **Splunk HEC**, **Elastic**, **Webhook**, or **CDT Provenance URL** in `/admin/settings`.
- If running under FIPS requirements (`AIRLOCK_FIPS_MODE=true` / `docker/api.fips.Dockerfile` / `values-fips.yaml`), run **NIST CAVP / AES-256-GCM Known-Answer Self-Tests** from `/admin/settings` (`POST /api/v1/admin/fips/self-test`).

---

## 4. Managing the Virtual Electric Co-op SCADA Lab

Control the lab cleanly before, during, or after Airlock deployment:

```bash
# Enable anytime after core stack is running
./scripts/airlock-lab.sh enable

# Check container health & local URLs
./scripts/airlock-lab.sh status

# Register lab targets into a running Airlock instance only
./scripts/airlock-lab.sh register

# Tear down lab containers without wiping Airlock DB
./scripts/airlock-lab.sh disable

# Reset tickets, lab telemetry, and sessions for a clean customer demo
bash scripts/reset_demo_scenario.sh
```

Run automated live verification matrices & drills:
```bash
# Live protocol & gateway verification matrix
cd api && uv run python ../scripts/verify_p5_live_matrix.py

# Isolated 2-Node Active-Passive HA failover drill
bash scripts/verify_ha_failover_drill.sh

# Apache-2.0 zero-copyleft SBOM license verification
python3 scripts/generate_sbom_and_check_licenses.py --repo-root . --check
```
