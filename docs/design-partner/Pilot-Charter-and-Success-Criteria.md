# Eigenia Airlock v2.2.0: 30-Day Design-Partner Pilot Charter & Success Criteria

**Document Type:** Non-Intrusive DMZ / Lab Pilot Charter Template  
**Target Release:** Eigenia Airlock v2.2.0 (Apache-2.0 Control Plane)  
**Pilot Duration:** 30 Calendar Days (4 Weekly Milestones)

---

## 1. Pilot Objective & Non-Intrusive Scope

This charter governs a **30-day, non-intrusive evaluation** of Eigenia Airlock in a customer OT IDMZ, staging network, or substation/plant testbed. During the pilot:
- **Zero agent installation** is required on protective relays, RTACs, PLCs, HMIs, or historians.
- **Zero disruption to existing production control paths:** Airlock brokers access alongside existing maintenance procedures until formal cutover sign-off.
- **Single-tenant data sovereignty:** All vaults, audit ledgers, session recordings, and embeddings remain exclusively inside customer-controlled infrastructure.

---

## 2. Reference Hardware & VM Sizing

| Deployment Profile | Topology | vCPU | RAM | Storage | Network & Ports |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Pilot / Lab Single-VM** | 1x Linux VM (Ubuntu 24.04 / RHEL 9 + Docker Compose) | 4 vCPU | **16 GB RAM** | 100 GB SSD/NVMe | `4600` (Web), `8600` (API), `8443` (Caddy TLS), `2222`/`2224` (Native SSH/SFTP), outbound to pilot targets |
| **Lab Simulators Overlay** *(optional)* | Same 16 GB Single-VM (`docker-compose.lab.yml`) | Included | Included | +10 GB | `2225` (Lab RTAC), `2217` (Lab Serial), `5439` (Lab Historian PG18), `8088` (Lab HMI) |
| **Production 2-Node HA** | 2x Linux VMs: Node A (Active Primary) + Node B (Warm Standby, Keepalived VRRP) | 4–8 vCPU each | 16–32 GB RAM each | 200+ GB NVMe each | VIP floating ingress (`8443`, `2222`) + PostgreSQL 18 streaming WAL replication (`5432`) between Node A & Node B |

> **Air-Gapped / Restricted WAN Note:** Embedding (`qwen3-embedding:0.6b`) and optional Tier-2 LLM (`qwen3:8b`) run locally via Ollama on LAN/host (`AIRLOCK_EMBED_BASE_URL`); no external cloud AI API calls are required.

---

## 3. 30-Day Weekly Milestone Plan

| Week | Phase | Key Activities | Milestone Exit Artifact |
| :--- | :--- | :--- | :--- |
| **Week 1** | **Deploy & Harden** | Provision a Linux VM (4 vCPU, 16 GB RAM, sizing guidance); give the seeded demo users new passwords and the ReadOnly role; configure `docker/.env` with 32-byte `AIRLOCK_MASTER_KEY`; run CycloneDX 1.6 SBOM gate (`generate_sbom_and_check_licenses.py --check`); deploy `docker-compose.yml` + `docker-compose.prod.yml`; activate customer Sector Pack (`electric_coop`, `critical_manufacturing`, or `water_utility`). | Healthy `/api/health`, 0 SBOM violations, active Sector Pack JSON committed |
| **Week 2** | **Identity, RBAC & Target Onboarding** | Connect enterprise IdP (`OIDC PKCE`, `SAML 2.0`, `LDAPS`, or `RADIUS`) and enroll FIDO2 Passkeys / 6-digit TOTP; map 5 RBAC roles (`SystemAdmin`, `SecurityAuditor`, `Approver`, `Operator`, `ReadOnly`); register 5–10 pilot assets in `/admin/assets` & pin SSH host-key SHA-256 fingerprints; configure `AIRLOCK_HTTPS_PROXY_ALLOWED_HOSTS` & Historian DSNs. | Authenticated IdP + MFA login, populated Target Inventory Worksheet, blast-radius graph validated |
| **Week 3** | **Protocol Brokering, Sentinel & SIEM** | Execute live SSH/SFTP (`.cid` SHA-256 quarantine & `.exe` block), clientless `guacd` HTML5 RDP (`GuacPolicyEnforcer`), RFC 2217 Serial bridge, Read-Only Historian SQL masking, and Read-Only SIS HTTPS proxy tests; trigger Sentinel OT Soft-Exit (`DUAL_WARNING` -> `STEP_UP_FREEZE`); connect non-blocking SIEM (`OCSF v1.3` / `Splunk` / `Sentinel` / `Elastic` / `RFC 5424 TLS`). | Completed 10-scenario Lab Evaluation Scorecard (`docs/lab-evaluation/Airlock-Lab-Evaluation-Guide.md`), verified SIEM events |
| **Week 4** | **Break-Glass Rotation, HA Drill & Audit Sign-Off** | Verify live post-session credential rotation (`linux_ssh`, `network_ssh`, `postgres`, `ad_ldaps`) with verify-before-commit; execute 2-node HA failover drill (`ha_init_standby.sh` -> `ha_promote.sh` -> `ha_rejoin_standby.sh`) measuring `<30s` RTO and 0 audit chain forks; export signed `NERC_CIP` / `IEC62443` / `AWIA_EPA` / `NIS2` compliance bundle. | Signed Pilot Acceptance Report, measured HA RTO log, production cutover decision |

---

## 4. Target Asset Inventory Worksheet (v2.2.0 Schema)

Populate one row per pilot asset matching the exact v2.2.0 `AssetOut` / `pam_assets` schema (`api/src/onepam/assets/store.py`):

| `id` | `node_id` | `name` | `address` (`host:port`) | `zone` | `protocols` | `platform` | `criticality` (0–100) | `read_only` | `http_url` | `serial_host` : `serial_port` | `historian_engine` / `historian_dsn_ref` | `ssh_host_key_fingerprint` (`SHA256:...`) | `rotation_protocol` + `rotation_meta` |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `ast:sub-rtac-01` | `node-substation` | *Example: Substation 4 RTAC* | `172.30.20.11:22` | `ot-substation` | `["SSH/SFTP","HTTPS OT Proxy"]` | `SEL-RTAC` | `100` | `false` | `https://172.30.20.11` | `—` | `—` | `SHA256:<pinned_ed25519_fp>` | `linux_ssh` (`{"ssh_port":22,"sudo":true}`) |
| `ast:relay-451-01` | `node-substation` | *Example: Feeder 1 Relay* | `172.30.20.41:2217` | `ot-substation` | `["Serial/Telnet (RFC 2217)"]` | `Protective Relay` | `100` | `false` | `—` | `172.30.20.41:2217` | `—` | `—` | `—` |
| `ast:scada-hmi-01` | `node-ems` | *Example: Plant / EMS HMI* | `172.30.10.20:3389` | `ot-ems` | `["RDP (guacd)"]` | `Windows/SCADA` | `100` | `false` | `—` | `—` | `—` | `—` | `ad_ldaps` (`{"ldaps_url":"ldaps://...","target_dn":"CN=..."}`) |
| `ast:hist-pg-01` | `node-l3` | *Example: Timescale Historian* | `172.31.12.40:5432` | `ot-l3-mes` | `["PostgreSQL 18"]` | `PostgreSQL` | `85` | `true` | `—` | `—` | `postgresql` / `acc:hist-ro` | `—` | `postgres` (`{"target_dsn":"..."}`) |
| `ast:sis-view-01` | `node-l1` | *Example: Safety SIS Viewer* | `172.31.99.5:443` | `ot-l1-sis` | `["HTTPS OT Proxy"]` | `Safety Instrumented System` | `100` | `true` | `https://172.31.99.5` | `—` | `—` | `—` | `—` |
| `ast:sw-ie-01` | `node-ot-dmz` | *Example: Substation IE Switch* | `172.30.5.10:22` | `ot-dmz` | `["SSH/SFTP"]` | `Cisco IE` | `90` | `false` | `—` | `—` | `—` | `SHA256:<pinned_fp>` | `network_ssh` (`{"vendor":"cisco_ie"}`) |
| ` ` | ` ` | ` ` | ` ` | ` ` | ` ` | ` ` | ` ` | ` ` | ` ` | ` ` | ` ` | ` ` | ` ` |
| ` ` | ` ` | ` ` | ` ` | ` ` | ` ` | ` ` | ` ` | ` ` | ` ` | ` ` | ` ` | ` ` | ` ` |

---

## 5. Production Cutover Sign-Off Criteria

Production cutover from pilot to enforced IDMZ operation requires **100% Pass** across all mandatory gates below:

| Gate ID | Category | Quantitative Acceptance Criterion | Verification Method | Owner | Pass / Fail |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **G-01** | **Fail-Closed Posture** | `docker-compose.prod.yml` boots with `AIRLOCK_PRODUCTION_MODE=true`, `AIRLOCK_AUTH_ENFORCED=true`, `AIRLOCK_SANDBOX_FALLBACK_ENABLED=false`; unauthenticated API/WS requests return `401`/`4401`; the seeded demo users have new passwords and the ReadOnly role. | Startup logs + unauthenticated `curl` check | CISO / SecOps | `[ ]` |
| **G-02** | **Supply-Chain License Gate** | CycloneDX 1.6 SBOM reports `0` forbidden license/image violations (`GPLv3`/`AGPL`/`SSPL`). | `scripts/generate_sbom_and_check_licenses.py --check` | CISO / AppSec | `[ ]` |
| **G-03** | **Identity & 4-Eyes JIT** | Passkey/TOTP + corporate IdP verified; dual-approval (`wf-ot-4eyes`) blocks self-approval; single-use tokens reject replay with HTTP `410`. | Live workflow & `/api/v1/single-use/consume` test | IAM / OT Lead | `[ ]` |
| **G-04** | **OT Safe-Mode Soft-Exit** | High-risk OT commands trigger `DUAL_WARNING` -> `STEP_UP_FREEZE` (`input_locked=true`, `allow_hard_kill=false`) with zero dropped equipment links. | Live terminal & serial bridge test | OT Controls Lead | `[ ]` |
| **G-05** | **Protocol Brokers & Read-Only** | SSH/SFTP SHA-256 quarantine blocks `.exe`/`.ps1`; Historian SQL masks sensitive columns & returns `403` on writes; Read-Only SIS HTTPS proxy returns `403` on `POST`/`PUT`/`PATCH`/`DELETE`. | 10-Scenario Scorecard Scenarios 4, 6, 7, 8 | OT Controls Lead | `[ ]` |
| **G-06** | **Live Rotation Safety** | Post-session rotation (`linux_ssh` / `network_ssh` / `ad_ldaps` / `postgres`) passes verify-before-commit before updating vault; zero locked-out accounts. | `GET /api/v1/vault/rotations` + re-login check | OT Systems Admin | `[ ]` |
| **G-07** | **Audit, SIEM & Compliance** | `GET /api/v1/audits/verify` reports valid chain with 0 breaks; SIEM receives OCSF/RFC 5424 events within 5s with zero session stall; signed compliance bundle exported. | `/api/v1/audits/verify`, `/export`, SIEM query | Internal Audit / SOC | `[ ]` |
| **G-08** | **2-Node HA Failover RTO** | Standby promotion (`ha_promote.sh`) restores API `/api/health` in **<30 seconds** with 0 forked audit links and 0 dual-rotator executions, run as a two-VM drill on the customer's hosts. | Timed two-VM failover drill + `pg_rewind` rejoin test | Infrastructure Lead | `[ ]` |

### Formal Pilot Sign-Off

| Role | Name & Title | Signature | Date |
| :--- | :--- | :--- | :--- |
| **Customer CISO / Security Sponsor** | | | |
| **Customer OT / Controls Engineering Lead** | | | |
| **Eigenia / Certified Partner Lead** | | | |
