# Eigenia Airlock (`v2.4`)

**AI-Guarded Privileged Access Management Built for Critical Infrastructure — Open-Core Apache-2.0**

[2-Page Public Technical Specification (PDF)](docs/product-sheet/Eigenia-Airlock-Product-Spec-Sheet.pdf) · [4-Page Product & Sales Brochure (PDF)](docs/product-sheet/Eigenia-Airlock-Executive-One-Pager.pdf) · [Turnkey Lab Evaluation Guide](docs/lab-evaluation/Airlock-Lab-Evaluation-Guide.md)

Eigenia Airlock secures contractor, engineer, and autonomous AI-agent access across electric cooperatives, critical manufacturing plants, and water utilities. Deployed fully on-premise or inside your dedicated customer cloud, it unifies multifactor identity, access-path isolation, real-wire protocol brokering, full enterprise administration, and physical-safe AI guardrails inside a slim, Apache-2.0 control plane with zero GPLv3, AGPL, or SSPL dependencies and zero vendor cloud lock-in.

---

## What's New in v2.4 (Enterprise Procurement, OT Field Dominance & Channel Scale)

### Wave 3 (`v2.4.0` — Enterprise Procurement & Channel Scale)
- **Kubernetes Helm Chart & Signed Air-Gapped Release Bundles:** Official rootless Helm chart ([`deploy/helm/airlock`](deploy/helm/airlock)) with a hardened FIPS overlay (`values-fips.yaml`), plus [`scripts/build_airgap_bundle.py`](scripts/build_airgap_bundle.py) generating Ed25519-signed offline bundles containing `SHA256SUMS`, SLSA v1.0 provenance, CycloneDX 1.6 SBOM, Helm charts, and Docker Compose manifests.
- **FIPS 140-3 Crypto Profile:** Configurable `AIRLOCK_FIPS_MODE` enabling FIPS-aligned PBKDF2-HMAC-SHA256 (600,000 iterations) password KDF, TLS 1.2+ AEAD cipher enforcement, runtime MD5/SHA-1 rejection, and synchronous NIST CAVP / RFC 4231 / AES-256-GCM Known-Answer Self-Tests (`/api/v1/admin/fips/self-test`) surfaced in Admin > Settings.
- **Pluggable SFTP AV/CDR Hook:** Inspects staged SFTP uploads before upstream forwarding via built-in EICAR + disguised binary CDR detection (`MZ`, ELF, Mach-O inside `.cid`/`.scd`/`.cfg`), ClamAV `zINSTREAM`, or ICAP RFC 3507 `RESPMOD`, configurable under OT Gateways (`/gateways`).
- **Native PostgreSQL & MSSQL Wire-Protocol Proxy:** Direct TCP wire proxy parsing PostgreSQL v3 (`Q`/`P`) and MSSQL TDS v7+ (`0x01`) batches from `psql`, DBeaver, or SSMS, returning protocol-native errors on blocked statements and recording per-query audit telemetry.
- **G&T Co-op & MSSP Multi-Node Fleet Dashboard (`/fleet`):** Read-only single pane of glass polling 10-50 isolated single-tenant Airlock deployments with AES-256-GCM sealed site viewer tokens, FIPS compliance tracking, and live session/edge rollups.

### Wave 2 (`v2.3.0` — OT Field Dominance)
- **Outbound-Only `airlock-edge` Reverse Tunnel:** Substation/plant DMZ connector (`docker/docker-compose.edge.yml`) dialing outbound over WebSocket TLS/443 with multiplexed TCP streams, CIDR allowlists, token rotation, and instant revocation in `/admin/assets` — zero inbound OT firewall ports required.
- **SCIM 2.0 Lifecycle & Sub-Second Kill-Switch:** RFC 7643/7644 `/scim/v2/Users` and `/scim/v2/Groups` provisioning (Microsoft Entra ID / Okta) with automated group-to-role/zone mapping and immediate revocation of JWTs (`revoked_before`), JIT grants, and active sessions.
- **Read-Only OT Discovery & CMDB Importers:** Passive ingestion from Claroty, Dragos, Nozomi, NetBox, ServiceNow CMDB, CSV, and JSON into `ltree` asset hierarchies with dry-run diff preview and audit provenance.

### Wave 1 (`v2.2.1` — Provider-Agnostic AI & Hardened Core)
- **Universal LLM & Embeddings Support:** Runtime-configurable providers across Ollama, vLLM, LM Studio, OpenRouter, OpenAI, Anthropic, Gemini, Azure OpenAI, and custom OpenAI-compatible endpoints, paired with fail-closed `StoragePolicy`, structured JSON logging, and automated OpenAPI TypeScript contract validation.

### Shipped in v2.2 & v2.1
- **Full Persona-Segmented Admin Console & First-Boot Setup Wizard (`/setup`):** Dedicated administration routes (`/admin/assets`, `/admin/vault`, `/admin/users`, `/admin/identity`, `/admin/settings`) and `/account` self-service security controls.
- **Runtime Control & CA Certificate Upload:** Database-backed encrypted control-plane settings, custom CA upload, live host-key/SSH-CA rotation, interactive raw PTY SSH/SFTP bastion, HTML5 Guacamole RDP/VNC, Serial/Telnet RFC 2217 bridge, masked Historian SQL, SSRF-hardened HTTPS OT proxy, and target-first credential rotation.

---

## Platform Overview

### 1. Command Overview & Access-Path Mapping
Visualizes live system health alongside interactive access-path graphs across users, roles, credentials, and critical infrastructure assets to eliminate standing privileges and isolate intervention choke points.

![Eigenia Airlock Command Overview](docs/screenshots/01-command-overview.png)

### 2. Modular Single-Tenant Sector Packs
Activate strictly the operational pack your facility runs — Electric Cooperatives, Critical & Precision Manufacturing, or Water & Wastewater Utilities — persisted across restarts so unused services, adapters, and rules never deploy inside your security perimeter.

![Modular Single-Tenant Sector Packs](docs/screenshots/02-sector-packs.png)

### 3. Native Protocol Brokers, Masked Historian SQL & Active-Passive HA
Broker SSH/SFTP, clientless browser RDP/VNC, legacy Serial/Telnet consoles, sandboxed HTTPS web portals, and read-only masked Historian queries while maintaining continuous Active-Passive high availability with database promotion measured at 0.49 s in a single-host drill.

![Native OT Gateways & 2-Node HA](docs/screenshots/03-ot-gateways-ha.png)

### 4. Active AI Sentinel, Digital Twin Provenance & Regulatory Proof
Inspect live commands before execution, generate tamper-evident Merkle audit batches for Eigenia Cyber Digital Twin (CDT), and export signed compliance evidence across NERC CIP, IEC 62443, AWIA/EPA, NIS2, ISO 27001, and SOC 2.

![Sentinel, AI Agent Governance & Compliance](docs/screenshots/04-sentinel-compliance.png)

---

## Key Capabilities

### Zero OT Bricking Risk (OT-Safe Soft Exits)
Controls engineers refuse security tools that drop active sessions during firmware flashes or equipment tuning. Instead of blind connection kills, Airlock enforces a structured physical-safety workflow: **Observe & Warn**, **Dual Warning** to both the remote technician and human authorizer, **Graceful Exit Countdown**, and **Step-Up Freeze** (locking unsafe input while keeping the underlying equipment link healthy), managed live from the Authorizer Session Console.

### Broker Every Operational Protocol
Replace shared VPNs and ad-hoc tunnels with one audited control plane:
- **SSH & SFTP:** Native encrypted SSH-2 & SFTP bastion with raw PTY TUI support, OpenSSH user-certificate client authentication, persisted AES-256-GCM Ed25519 host keys, strict pre-auth SHA-256 target host-key pinning, real-time command inspection, dynamic SFTP ACL enforcement, and quarantine archival with SHA-256 verification.
- **Browser Remote Desktop (RDP & VNC):** Clientless HTML5 remote access via Apache Guacamole to Windows HMIs, engineering workstations, and operator consoles with server-side vault credential injection, wire clipboard/file filtering, and verified `.guac` replay downloads.
- **Serial & Telnet Consoles:** Interactive SSRF-guarded bridge for legacy protective relays, serial terminal servers, and remote out-of-band substation or lift-station RTUs.
- **HTTPS OT Web Portals:** Audited, CSP-sandboxed, SSRF-protected reverse proxy (stripping control-plane bearer tokens upstream) for DERMS inverter consoles, web HMIs, and network gateways, with read-only enforcement on Safety Instrumented Systems.
- **Read-Only Historian SQL:** Column-masked, outer-row-bounded query brokering across PostgreSQL/TimescaleDB, AVEVA PI Web API, and MSSQL that permits read-only inspection while blocking destructive writes, schema edits, dollar-quoted differentials, and multi-statement payloads.
- **AI Agent Governance:** Scoped OAuth 2.1 tokens persisted in PostgreSQL, prompt inspection, and multi-step sequence detection for automated operational tooling.

### Strong Multifactor Identity, Full Enterprise Admin & Zero Standing Privilege
- **Phishing-Resistant MFA:** Hardware FIDO2/WebAuthn passkeys and mobile authenticator TOTP codes with cross-node replay protection and self-service registration (`/account`).
- **Pinned Enterprise Federation:** Native SSO and directory authentication over OIDC PKCE (strict `iss`/`aud`/`state` validation), SAML 2.0 XMLDSig, LDAPS, RADIUS Challenge-Response, and CAS using administrator-pinned trust anchors.
- **Comprehensive Admin & Asset Hierarchy:** Full browser management for hierarchical `ltree` asset zones, vaulted credentials, users/roles/MFA resets, all 6 Policy ACL engines (Asset Permission, Login CIDR/UTC, Asset Access, Command Filter, Clipboard, File Transfer), and SIEM/ITSM/KMS settings that apply without a restart.
- **4-Eyes JIT & Live Rotation:** Replaces static shared passwords with time-boxed dual-authorizer approvals (browser sessions end at JIT expiry), single-use Vendor Passes with a set expiry, and target-first post-session credential rotation (Linux SSH, Active Directory LDAPS, Cisco IE/RuggedCom, PostgreSQL, MSSQL, OpenBao).

### Auditability, SIEM Streaming, ITSM & High Availability
- **Advisory-Locked Audit Chain:** Cryptographically hash-chained, tamper-evident PostgreSQL ledger safe across concurrent control-plane and worker containers.
- **Enterprise SIEM & CDT Provenance:** Non-blocking streaming to Splunk, Elastic, Microsoft Sentinel, Google Chronicle, Syslog over TLS (OCSF/CEF/LEEF), and signed Merkle proof batches for connected or air-gapped Cyber Digital Twin environments.
- **Change-Ticket Integration & Break-Glass Resilience:** Reconciles maintenance windows against ServiceNow, Jira, Notion, GitHub Issues, or built-in tickets, with full-audit OT emergency bypass when WAN connectivity drops.
- **Resilient 2-Node High Availability:** Automated streaming standby initialization and Keepalived failover restores full control within 30 seconds while preventing dual-write conflicts and split audit trails.

---

## Persona-Segmented Console & Administration

Navigation adapts automatically by operator role so engineers see workspaces they can act on, authorizers focus on live risk, auditors inspect provenance, and platform administrators manage full enterprise configuration directly in the browser:

- **Operate:** Command Overview & Access-Path Topology, My Assets & Connection Launcher (SSH/SFTP, Browser RDP/VNC, Serial/Telnet, HTTPS Web Portals, Read-Only Historian SQL), Active JIT Requests & Vendor Passes, and AI Agents & Scoped Tokens.
- **Approve & Monitor:** 4-Eyes Approval Queue, Live Authorizer Session Console (Observe & Warn, Dual Warning, Graceful Exit Countdown, Step-Up Freeze), Active Sessions & recording downloads.
- **Govern:** Tamper-Evident Audit Chain, Cyber Digital Twin (CDT) Merkle Batches, Session Recording Archives & Semantic Transcript Search, Compliance Evidence Exports, Change Tickets & Break-Glass Bypass.
- **Administer:** Asset Hierarchy & Zone Topology (`/admin/assets`), Vault Credentials & Target-First Rotation (`/admin/vault`), Users, Roles & MFA Resets (`/admin/users`), Enterprise Identity Providers & 6-Engine Policy ACLs (`/admin/identity`), and Runtime Settings, SIEM/ITSM, Sector Packs & CA certificate upload (`/admin/settings`).
- **Self-Service & First-Run Setup:** Dedicated `/account` security hub (hardware passkeys, TOTP enrollment, token sign-out) and first-run setup for bootstrap administration, organizational naming, and initial sector packs.

---

## Platform Specification at a Glance

| Layer | Capabilities in Airlock `v2.4` |
| :--- | :--- |
| **Control Plane & UI** | Asynchronous FastAPI service and Next.js operator console built with TypeScript, Tailwind CSS, and React Flow topology mapping under Apache-2.0 licensing, plus G&T Co-op / MSSP Multi-Node Fleet Dashboard (`/fleet`) |
| **Identity & MFA** | Phishing-resistant FIDO2/WebAuthn passkeys, TOTP MFA with replay protection, RFC 7643/7644 SCIM 2.0 provisioning & instant kill-switch, and pinned OIDC PKCE, SAML XMLDSig, LDAPS, RADIUS, and CAS federation |
| **Vault & Cryptography** | Envelope encryption (`AES-256-GCM`), optional **FIPS 140-3** profile (`PBKDF2-HMAC-SHA256` 600k + KAT self-tests), and OpenBao integration with automated target-first rotation |
| **Database & Search** | Transactional PostgreSQL with `ltree` asset zone hierarchies, read-only Claroty/Dragos/Nozomi/NetBox/ServiceNow/CSV/JSON importers, `pgvector` HNSW transcript embeddings, and provider-agnostic AI endpoints (Ollama, vLLM, OpenRouter, OpenAI, Anthropic, Gemini, Azure) |
| **Encrypted Storage** | Encrypted session archive storage on PostgreSQL / SeaweedFS S3-compatible object storage with SHA-256 verification and Asciinema / Guacamole replay streaming |
| **Protocol Gateways** | Native SSH-2/SFTP bastion with pluggable AV/CDR hook (built-in/ClamAV/ICAP), outbound-only `airlock-edge` TLS/443 tunnel, native PostgreSQL/MSSQL wire-protocol proxy, Apache Guacamole RDP/VNC, Serial/Telnet bridge, SSRF-hardened HTTPS proxy, and masked Historian SQL |
| **Observability & HA** | Non-blocking SIEM streaming (OCSF/CEF/LEEF), OpenTelemetry spans, signed CDT Merkle batches, and 2-node Active-Passive streaming replication with Keepalived failover |
| **Security & Supply Chain** | Kubernetes Helm chart (`deploy/helm/airlock`), Ed25519-signed air-gapped release bundles with SLSA v1.0 provenance, rootless containers, dropped Linux capabilities, and verified CycloneDX zero-copyleft SBOM gating |

---

## Documentation, Field Kit & Product Sheets

- **Product Sheets:**
  - [Eigenia-Airlock-Executive-One-Pager.pdf](docs/product-sheet/Eigenia-Airlock-Executive-One-Pager.pdf) — 4-page executive product & sales brochure (`v2.2`)
  - [Eigenia-Airlock-Product-Spec-Sheet.pdf](docs/product-sheet/Eigenia-Airlock-Product-Spec-Sheet.pdf) — 2-page public technical specification sheet (`v2.2`)
- **Lab Evaluation & Field Walkthroughs:**
  - [Airlock-Lab-Evaluation-Guide.md](docs/lab-evaluation/Airlock-Lab-Evaluation-Guide.md) ([PDF](docs/lab-evaluation/Airlock-Lab-Evaluation-Guide.pdf)) — turnkey lab evaluation guide, protocol checks, and HA failover drill
  - [01-Executive-Board-Preview-15min.md](docs/walkthroughs/01-Executive-Board-Preview-15min.md) — 15-minute Executive & Board architecture preview
  - [02-CISO-Compliance-Deep-Dive-30min.md](docs/walkthroughs/02-CISO-Compliance-Deep-Dive-30min.md) — 30-minute CISO governance, Sentinel, SIEM & CDT walkthrough
  - [03-OT-Controls-Engineer-Lab-45min.md](docs/walkthroughs/03-OT-Controls-Engineer-Lab-45min.md) — 45-minute OT Controls Engineer hands-on lab
  - [Pilot-Charter-and-Success-Criteria.md](docs/design-partner/Pilot-Charter-and-Success-Criteria.md) — design-partner pilot charter, scope, and production acceptance criteria

---

## Quick Start (Development, Production & Turnkey Lab)

### 1. Standard Local Stack
1. Copy the environment configuration template and set strong local credentials:
   ```bash
   cp docker/.env.example docker/.env
   ```
2. Start the control plane:
   ```bash
   docker compose -f docker/docker-compose.yml --env-file docker/.env up -d --build
   ```
   Optional deployment profiles add background credential rotation & semantic search indexing (`--profile ops`), browser RDP/VNC (`--profile rdp`), TLS ingress (`--profile tls`), SeaweedFS S3 (`--profile storage`), standalone native SSH bastion (`--profile gateway`), or OpenBao KMS (`--profile vault`).
3. Open the Airlock Command Center, or `/setup` on a fresh install (see [Default Accounts & First Run](#default-accounts--first-run) for the default sign-in):
   - **Web Console:** `http://localhost:4600`

### 2. Fail-Closed Production Deployment
Use `docker/docker-compose.prod.yml` to enforce production auth, HSTS, native SSH/SFTP bastion (`:2222`), disabled sandbox fallbacks, `no-new-privileges:true`, dropped Linux capabilities, and mandatory secret/URL validation:
```bash
docker compose -f docker/docker-compose.yml -f docker/docker-compose.prod.yml --profile rdp --profile ops --env-file docker/.env up -d --build
```

### 3. Optional Virtual Electric Co-op SCADA Lab (Install-Time or Post-Deploy)
Eigenia Airlock ships an optional zero-copyleft **Electric Co-op Substation SCADA Lab** (`Valley Electric Co-op · Substation North`) featuring:
- **`lab-coop-plc`** — Real 60 Hz 69kV/13.8kV grid physics exposing **Modbus TCP (`5020`)**, **DNP3 (`20000`)**, **OPC-UA (`4840`)**, **IEC 61850 (`10200`)**, and a visual **SVG Single-Line SCADA HMI (`8089`)** guarded by Airlock's Layer-7 OT Proxy and HTTPS OT Portal Proxy.
- **`lab-substation-rtac`** — Real Alpine Linux SSH host (`2225`, `airlock-ops`) seeded with `/opt/substation/` relay `.cid` and NERC CIP-010 SHA-256 baseline files.
- **`lab-serial-relay` & `lab-historian-pg`** — RFC-2217 SEL-451 protective relay console (`2217`) and PostgreSQL Historian (`5439`).
- **`lab-traffic-gen`** — Automatically registers the lab assets & vault credentials in Airlock, opens a live read-only Layer-7 Modbus proxy, and continuously generates realistic polling + red-team security events for Sentinel AI and Audit Explorer.

Enable **during initial install** OR **anytime after Airlock is deployed**:
```bash
# Install-time (alongside core stack)
docker compose -f docker/docker-compose.yml -f docker/docker-compose.lab.yml --env-file docker/.env up -d --build

# Or bolt on / remove anytime after deployment
./scripts/airlock-lab.sh enable
./scripts/airlock-lab.sh status
./scripts/airlock-lab.sh disable
```
For Kubernetes, pass `-f deploy/helm/airlock/values-lab.yaml`. Run the live protocol verification matrix, isolated 2-node Active-Passive HA failover drill, and clean demo reset:
- **Live Protocol & Gateway Matrix:** `cd api && uv run python ../scripts/verify_p5_live_matrix.py`
- **Isolated 2-Node HA Failover Drill:** `bash scripts/verify_ha_failover_drill.sh`
- **Reset Lab & Demo State:** `bash scripts/reset_demo_scenario.sh`
- **CycloneDX SBOM & Zero-Copyleft License Gate:** `python3 scripts/generate_sbom_and_check_licenses.py --repo-root . --check`

### 4. Kubernetes Helm, Outbound Edge & Signed Air-Gap Bundle
- **Helm Chart Deployment (Standard or FIPS 140-3):**
  ```bash
  helm upgrade --install airlock deploy/helm/airlock -f deploy/helm/airlock/values-fips.yaml \
    --set secrets.masterKey="<base64-32-byte-key>"
  ```
- **Outbound `airlock-edge` OT Connector:**
  ```bash
  docker compose -f docker/docker-compose.edge.yml up -d
  ```
- **Signed Offline Air-Gap Bundle:**
  ```bash
  api/.venv/bin/python scripts/build_airgap_bundle.py --repo-root . --output-dir dist/airlock-airgap --version 2.4.0
  api/.venv/bin/python scripts/build_airgap_bundle.py --verify dist/airlock-airgap
  ```

---

## Default Accounts & First Run

Every new install starts with one documented administrator account, created from the install settings the first time the API starts on an empty database. Demo personas exist only when the demo switch is on.

| User | Role | Default password | Where to change it | Created when |
|---|---|---|---|---|
| `admin` (`AIRLOCK_BOOTSTRAP_ADMIN_USERNAME`) | SystemAdmin, all zones | `AirlockAdmin!2026` (`AIRLOCK_BOOTSTRAP_ADMIN_PASSWORD`) | Setup wizard (`/setup`), or My Account (`/account`) after sign-in | Every install, once, when `pam_users` is empty |
| `elena` | Approver, zones `ot-scada` and `eu-prod` | `OTLead!2026` (`AIRLOCK_DEMO_USER_PASSWORD`) | Admin > Users (`/admin/users`) | Only with `AIRLOCK_SEED_DEMO_USERS=true`, once per database |

- **Bootstrap token:** `AIRLOCK_BOOTSTRAP_TOKEN` (development default `airlock-bootstrap-token-dev`) unlocks the setup wizard until first-run setup is recorded.
- **Demo switch:** `AIRLOCK_SEED_DEMO_USERS` is `true` in `docker/docker-compose.yml` (development, and the lab overlay that runs on top of it) and `false` in `docker/docker-compose.prod.yml`. With `AIRLOCK_PRODUCTION_MODE=true` the API refuses to start if it is `true`, if the admin password is the default above, or if the bootstrap token is the default.
- **Forced change:** while the admin still uses the default password, sign-in sends it to the password form on `/account` first.
- **Deleting stays deleted:** the admin is created only on an empty database and demo personas only once, so a renamed or removed account does not come back on restart.
- **Upgrading from v2.2.0:** v2.2.0 created `elena` with the published password on every install, production included. After the upgrade, with the demo switch off, that account can no longer sign in with `OTLead!2026` and the API logs a warning at startup. Delete it in Admin > Users, or set it a new password there to keep it. An install that already had users counts as set up, so the wizard stays closed.

### First run

1. Start the stack (Quick Start above). For production, set `AIRLOCK_BOOTSTRAP_ADMIN_PASSWORD` (12 characters or more, with upper and lower case, a digit and a symbol) and `AIRLOCK_BOOTSTRAP_TOKEN` (16 characters or more) in `docker/.env` first.
2. Choose a path. Both end with setup recorded as complete; after that `POST /api/v1/setup/initialize` answers `409`.
   - **Guided install (web):** open `http://localhost:4600/setup`. Enter the bootstrap token, keep or change the admin username, set a new admin password (or choose "Keep the Current Password"), the organization name, the public URL and the sector pack, and optionally generate the TOTP QR. Submit, then sign in at `/login`.
   - **Headless install (scripted):** the admin from the install settings can sign in straight away. Record setup without changing its password:
     ```bash
     curl -fsS -X POST http://localhost:8600/api/v1/setup/initialize \
       -H "Content-Type: application/json" \
       -H "X-Airlock-Bootstrap-Token: $AIRLOCK_BOOTSTRAP_TOKEN" \
       -d '{"organization_name": "Example Co-op", "public_url": "https://airlock.example.org", "sector_pack": "electric_coop"}'
     ```
     Add `"admin_password": "..."` to set a new password in the same call.
3. Sign in as the admin. If it still uses the default password, set a new one on `/account`.
4. On `/account`, turn on the 6-digit authenticator (scan the QR from the wizard or generate one, then enter a code) and register a passkey.
5. Connect your identity provider in Admin > Identity (`/admin/identity`), add assets in Admin > Assets (`/admin/assets`) and their privileged accounts in Admin > Vault (`/admin/vault`). The sector pack can be changed later in Sector Packs (`/packs`).

---

## License

Licensed under the **Apache License 2.0** — see [LICENSE](LICENSE).
