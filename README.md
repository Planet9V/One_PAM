# Eigenia Airlock (`One_PAM` · `v2.8`)

**AI-Guarded OT & Critical Infrastructure Privileged Access Management, Visual ITIL Process Builder & Bundled Vendor Airlock — 100% Open Source (`MPL-2.0`)**

[Capabilities Matrix](CAPABILITIES.md) · [User, Admin & Developer Wiki](wiki/Home.md) · [Operator & Approver Tutorials](wiki/05-Tutorials-Using-Airlock.md) · [System Admin Guide](wiki/06-Implementation-Guide-Airlock-with-Lab.md) · [Developer Team Guide](wiki/08-Developer-Team-Guide.md) · [Contributing](CONTRIBUTING.md) · [Home Lab Install](INSTALL_JIMS_HOME_LAB.md)

Eigenia Airlock replaces standing vendor VPNs, shared engineering spreadsheets, and unmanaged jump boxes with **one auditable, on-demand privileged access control plane** purpose-built for Operational Technology (OT) and Critical Infrastructure — spanning electric utilities, water & wastewater plants, manufacturing lines, and transit corridors.

Design visual ITIL access workflows on a Draw.io-style canvas, enforce multi-stage 4-eyes approvals with Approval Groups, verify 6 readiness gates before opening access, issue **one bundled single-use vendor link + 6-digit PIN** covering multiple PLCs/HMIs, observe sessions live with **OT-Safe Soft-Freeze** (never blindly dropping active field equipment), and seal every close-out into a tamper-evident SHA-256 / Merkle audit chain.

Paired with **`Eigenia OneWay`** (outbound-only hardware/software data diode) and **Malcolm SOC** (Zeek, Suricata, Arkime, OpenSearch), operations teams get 24/7 telemetry visibility without leaving 24/7 inbound access paths open.

---

## Start Here by Role

| Audience | What You Can Do Right Now | Recommended Guide |
| :--- | :--- | :--- |
| **Facility Operators, Approvers & Managers (Users)** | Request time-boxed maintenance access tied to work tickets, visually design & watch ITIL access flows live (`/workflows`), approve multi-stage vendor requests (`/approvals`), pause/close live sessions safely (`/sessions`), and organize assets/tickets in Kanban, Cards, List, or Icon views. | [05 · Tutorials by Persona](wiki/05-Tutorials-Using-Airlock.md) · [02 · Console Site Map](wiki/02-Site-Map-and-Console-Guide.md) |
| **System Administrators & OT Integrators** | Configure 5 live multi-sector OT virtual labs (`/admin/labs`), connect AI providers (Gemini, OpenRouter, DeepSeek, OpenAI, Anthropic, Ollama/vLLM) & Outbound Email (`/admin/settings`), manage Approval Groups & SSO/SCIM (`/admin/users`, `/admin/identity`), run 2-node Pi 5 HA or Kubernetes Helm, and verify FIPS 140-3 self-tests. | [06 · Implementation & Admin Guide](wiki/06-Implementation-Guide-Airlock-with-Lab.md) · [Home Lab Guide](INSTALL_JIMS_HOME_LAB.md) |
| **Developers & Contributors** | Explore the FastAPI + PostgreSQL 18 (`ltree` + `pgvector`) + Next.js App Router architecture, inspect live `/api/v1/capabilities` & `/docs` OpenAPI schema, add new ITIL process blocks or Concierge tools, and run full pytest/Vitest/SBOM verification suites. | [08 · Developer Team Guide](wiki/08-Developer-Team-Guide.md) · [CONTRIBUTING.md](CONTRIBUTING.md) · [CAPABILITIES.md](CAPABILITIES.md) |

---

## What's New (`v2.8` & `v2.7` Highlights)

### `v2.8` — Draw.io-Style ITIL OT Access Process Builder, Watch Live Studio & Bundled Vendor Portal
- **Full-Bleed Draw.io ITIL Process Studio (`/workflows`):** Categorized **8-stage ITIL block library** (*1. Initiation & Intake*, *2. Authorization & Routing*, *3. Access Window & Timer*, *4. Credential Delivery*, *5. Target Equipment & Protocols*, *6. Provisioning & 6-Gate Precheck*, *7. Notifications & SIEM*, *8. Close-Out & Audit Seal*) with readable `75% / 100% / Fit` zoom presets, True Fullscreen (`Esc`), `Horizontal / Vertical` Dagre layout, Snap-to-Grid, Undo/Redo, 4 one-click starter templates, and structured form inspectors (zero raw JSON).
- **Deterministic ITIL Policy Compiler & Live Execution (`Watch Live` Mode):** Compiles visual graphs into deterministic runtime policies (`api/src/onepam/workflows/compiler.py`), rejects cycles at save time (`HTTP 422`), routes sequential stages by **Approval Groups** (`ot-lead`, `facility-manager`, `ot-security`), evaluates asset criticality conditions, runs real pending-approval escalation timers, enforces fail-closed **6-gate prechecks**, and animates every card live as requests move from submission → approvals → provisioning → **Delivery Outbox** → **Merkle Close-Out**.
- **Bundled Multi-Asset Vendor Airlock (`/share/[shareId]`):** Approving a multi-asset ITIL flow mints **one scoped portal link, one 6-digit PIN, and one `airlock_vendor_token` cookie** with a live **Authorized Equipment Bundle** switcher so contractors seamlessly toggle between authorized HMIs, PLCs, SSH consoles, and RDP hosts with per-asset `read_only` / `guarded_l7` enforcement.

### `v2.7` — Operations UX Redesign, Shared 5-View Collection Explorer, Multi-Provider AI & 5 Live OT Labs
- **Unified Multi-View `CollectionExplorer` & Simplified Navigation:** Switch any operational list (Assets, Requests, Tickets, Approvals, Sessions, Fleet) across **Kanban**, **Cards**, **List**, **Small Icons**, and **Large Icons** with unified search, sorting, and filtering — backed by a streamlined sidebar tailored to facility operations.
- **5 Live Multi-Sector Virtual OT Labs (`/admin/labs`) & Client Walkthrough Tours:** Toggle and configure **Electric Energy Substation EMS**, **Water Treatment Plant (WTP)**, **Metro Transit Rail Signaling**, **GRFICSv2 Chemical Process + FUXA HMI + EWS RDP**, and **Valley Electric Co-op SCADA/PLC/RTAC/Historian** with prebuilt client briefing profiles and interactive walkthrough tours — integrated with **Malcolm SOC** (Zeek, Suricata, Arkime, OpenSearch).
- **Multi-Provider AI & LLM Configuration (`/admin/settings`):** First-class encrypted configuration for **Google Gemini**, **OpenRouter**, **DeepSeek**, **OpenAI**, **Anthropic**, **Azure OpenAI**, and local GPU **Ollama / vLLM / LM Studio** powering both Active 3-Tier Sentinel and the toggleable **Airlock Concierge AI (`/concierge`)**.

### Core Platform Foundation (`v2.4` – `v2.6`)
- **Layer-7 OT Industrial Protocol Proxy (`/gateways`):** Protocol-aware inspection for **Modbus TCP (`5020`)**, **DNP3 (`20000`)**, **OPC-UA (`4840`)**, and **IEC 61850 (`10200`)** alongside native SSH/SFTP (with ClamAV/ICAP/CDR AV scan), HTML5 Guacamole RDP/VNC, RFC 2217 Serial/Telnet, SSRF-guarded HTTPS OT portals, and native PostgreSQL/MSSQL wire proxies.
- **Zero-Dep Outbound Email Bus & Persistent Ticket Desk (`/tickets`):** Asynchronous `SMTP` / `Resend` / `SendGrid` / `Console` dispatch plus built-in work-order tracking with auto-close on ITIL session close-out.
- **Enterprise Hardening & Sovereign Packaging:** FIDO2 Passkeys + TOTP replay guard, OIDC/SAML/LDAPS/RADIUS/CAS + SCIM 2.0 instant kill-switch, AES-256-GCM / OpenBao Vault with target-first rotation, **FIPS 140-3** KAT self-tests, outbound `airlock-edge` TLS/443 tunnel, Kubernetes Helm chart, 2-node Raspberry Pi 5 ARM64 HA, and Ed25519 air-gapped bundles with CycloneDX 1.6 SBOMs.

---

## Platform Overview

### 1. Command Overview & Access-Path Mapping
Visualizes live system health alongside interactive access-path topology across users, roles, credentials, and critical infrastructure assets to eliminate standing privileges and isolate intervention choke points.

![Eigenia Airlock Command Overview](docs/screenshots/01-command-overview.png)

### 2. Modular Single-Tenant Sector Packs & Live OT Labs
Activate the exact operational pack and virtual lab profile your facility runs — Electric Cooperatives, Critical Manufacturing, Water Utilities, or Transit — persisted across restarts so unused adapters never deploy inside your perimeter.

![Modular Single-Tenant Sector Packs](docs/screenshots/02-sector-packs.png)

### 3. Native Protocol Brokers, Layer-7 OT Gateways & 2-Node HA
Broker SSH/SFTP, clientless browser RDP/VNC, legacy Serial/Telnet consoles, Modbus/DNP3/OPC-UA/IEC 61850 substations, sandboxed HTTPS web portals, and read-only masked Historian queries while maintaining Active-Passive HA failover.

![Native OT Gateways & 2-Node HA](docs/screenshots/03-ot-gateways-ha.png)

### 4. Active AI Sentinel, Digital Twin Provenance & Regulatory Proof
Inspect live commands before execution, stream to SIEM / Malcolm SOC / Eigenia Cyber Digital Twin (CDT) via signed Merkle audit batches, and export signed compliance evidence across NERC CIP, IEC 62443, AWIA/EPA, NIS2, ISO 27001, and SOC 2.

![Sentinel, AI Agent Governance & Compliance](docs/screenshots/04-sentinel-compliance.png)

---

## Platform Capabilities at a Glance

See [CAPABILITIES.md](CAPABILITIES.md) for the full capability-by-capability matrix and `/api/v1/capabilities` for the live machine-readable JSON manifest.

| Layer | Capabilities in Eigenia Airlock (`v2.8`) |
| :--- | :--- |
| **Visual ITIL Process Builder & UX** | Draw.io-style `/workflows` studio (8 ITIL categories, 4 starter templates, Fullscreen, `Design \| Watch Live` real-time execution), bundled multi-asset `/share/[shareId]` portal, shared 5-view `CollectionExplorer` (Kanban / Cards / List / Small Icons / Large Icons), Three.js Cyber Digital Twin view, 6 EU locales |
| **Control Plane & API** | Python 3.14 FastAPI async control plane (29 routers, live `/docs` Swagger + `/redoc` + `/api/v1/capabilities`), Next.js App Router UI (35 routes, TypeScript, Tailwind CSS, React Flow + Dagre) |
| **Identity, MFA & Approval Groups** | FIDO2/WebAuthn passkeys, TOTP replay guard, 9 RBAC roles + multi-stage **Approval Groups** (`ot-lead`, `facility-manager`, `ot-security`), RFC 7643/7644 SCIM 2.0 kill-switch, pinned OIDC PKCE, SAML 2.0 XMLDSig, LDAPS, RADIUS, CAS |
| **Vault & Cryptography** | AES-256-GCM envelope vault, OpenBao integration, target-first password/key rotation (Linux SSH, AD LDAPS, Cisco IE, PostgreSQL, MSSQL), optional **FIPS 140-3** profile (`PBKDF2` 600k + NIST KAT self-tests) |
| **Multi-Provider AI Sentinel & Concierge** | 3-Tier AI command Sentinel + toggleable **Airlock Concierge** + `pgvector` HNSW transcript search supporting **Google Gemini**, **OpenRouter**, **DeepSeek**, **OpenAI**, **Anthropic**, **Azure OpenAI**, and local **Ollama / vLLM / LM Studio** |
| **Protocol Gateways & OT Safety** | SSH-2/SFTP bastion (OpenSSH user certs + ClamAV/ICAP/CDR AV), HTML5 Guacamole RDP/VNC, Serial/Telnet RFC 2217, Layer-7 **Modbus/DNP3/OPC-UA/IEC 61850**, SSRF-guarded HTTPS OT proxy, native PG/MSSQL wire proxy, outbound `airlock-edge` TLS/443 tunnel, OT-Safe **Soft-Freeze** |
| **Live Industrial Labs & SOC** | 5 live Docker OT labs (Energy EMS, Water WTP, Metro Rail, GRFICSv2 Chemical + FUXA HMI + EWS RDP, Valley Electric Co-op PLC/RTAC/Historian) + **Malcolm SOC** (Zeek, Suricata, Arkime, OpenSearch) + interactive walkthrough tours |
| **Messaging, Audits & Packaging** | Outbound Email Bus (`SMTP`/`Resend`/`SendGrid`/`Console`), Delivery Outbox, advisory-locked SHA-256 + Merkle audit ledger, Syslog TLS / Splunk / Elastic / CDT, `amd64`+`arm64` Docker images, 2-node Pi 5 HA, Kubernetes Helm, Ed25519 air-gap bundles |

---

## Quick Start

### 1. Local Full Stack (Core PAM + 5 Live Industrial OT Labs)
```bash
cp docker/.env.example docker/.env
docker compose -p airlock \
  -f docker/docker-compose.yml \
  -f docker/docker-compose.lab.yml \
  --env-file docker/.env up -d --build
```
- **Web Console:** `http://localhost:4600` (or `/workflows` for the ITIL Process Studio, `/admin/labs` for the 5-Lab Manager, `/admin/settings` for AI Provider & Email config)
- **API & Interactive OpenAPI Docs:** `http://localhost:8600/docs` · `http://localhost:8600/api/v1/capabilities`
- Optional compose profiles: `--profile ops` (rotator & semantic search embedder), `--profile rdp` (Guacamole HTML5 RDP/VNC), `--profile tls` (Caddy HTTPS), `--profile storage` (SeaweedFS S3), `--profile gateway` (native SSH `:2224`), `--profile vault` (OpenBao KMS).

### 2. Hardened Production Deployment (Fail-Closed)
```bash
docker compose -p airlock \
  -f docker/docker-compose.yml \
  -f docker/docker-compose.prod.yml \
  --profile rdp --profile ops \
  --env-file docker/.env up -d --build
```

### 3. Home Lab / Public Demo (Only Ports 80 & 443 Open)
Follow [INSTALL_JIMS_HOME_LAB.md](INSTALL_JIMS_HOME_LAB.md) for Windows 11/WSL2 mirrored networking, local GPU Ollama, split DNS, and Malcolm SOC integration:
```bash
cp docker/Caddyfile.public.example docker/Caddyfile.public
docker compose -p airlock \
  -f docker/docker-compose.yml \
  -f docker/docker-compose.lab.yml \
  -f docker/docker-compose.public-demo.yml \
  --profile tls --profile ops --env-file docker/.env up -d --build
```

### 4. Raspberry Pi 5 (ARM64) HA, Kubernetes Helm, Edge & Air-Gap
- **2-Node Pi 5 Active-Passive HA:** [`docker/docker-compose.ha.yml`](docker/docker-compose.ha.yml) + [`scripts/ha_init_standby.sh`](scripts/ha_init_standby.sh) + [`docker/keepalived/`](docker/keepalived)
- **Kubernetes Helm (with optional FIPS / Lab overlays):**
  ```bash
  helm upgrade --install airlock deploy/helm/airlock -f deploy/helm/airlock/values-fips.yaml \
    --set secrets.masterKey="<base64-32-byte-key>"
  ```
- **Substation DMZ Outbound-Only Edge Tunnel:** `docker compose -f docker/docker-compose.edge.yml up -d`
- **Signed Offline Air-Gap Bundle:**
  ```bash
  api/.venv/bin/python scripts/build_airgap_bundle.py --repo-root . --output-dir dist/airlock-airgap --version 2.8.0
  api/.venv/bin/python scripts/build_airgap_bundle.py --verify dist/airlock-airgap
  ```

---

## Default Demo & Bootstrap Accounts

| User | Role | Approval Groups | Default Password | Created When |
| :--- | :--- | :--- | :--- | :--- |
| `admin` (`AIRLOCK_BOOTSTRAP_ADMIN_USERNAME`) | `SystemAdmin` (all zones) | `*` (all) | `AirlockAdmin!2026` (`AIRLOCK_BOOTSTRAP_ADMIN_PASSWORD`) | Once when `pam_users` is empty |
| `priya` | `Approver` (OT Lead) | `["ot-lead"]` | `OTLead!2026` (`AIRLOCK_DEMO_USER_PASSWORD`) | Only when `AIRLOCK_SEED_DEMO_USERS=true` |
| `elena` | `Approver` (Facility Mgr) | `["facility-manager", "ot-security"]` | `OTLead!2026` (`AIRLOCK_DEMO_USER_PASSWORD`) | Only when `AIRLOCK_SEED_DEMO_USERS=true` |
| `marcus` | `Operator` (Controls Engineer) | `[]` | `OTLead!2026` (`AIRLOCK_DEMO_USER_PASSWORD`) | Only when `AIRLOCK_SEED_DEMO_USERS=true` |

With `AIRLOCK_PRODUCTION_MODE=true`, the API refuses to start if `AIRLOCK_SEED_DEMO_USERS=true`, if the bootstrap admin password is unchanged, or if `AIRLOCK_BOOTSTRAP_TOKEN` is still the default. See [wiki/06-Implementation-Guide-Airlock-with-Lab.md](wiki/06-Implementation-Guide-Airlock-with-Lab.md) for day-1 production hardening.

---

## Documentation, Wiki & Field Kit

- **Capabilities Reference:** [CAPABILITIES.md](CAPABILITIES.md)
- **Wiki & Role Portal:** [wiki/Home.md](wiki/Home.md)
  - [01 · Introduction & Platform Overview](wiki/01-Introduction-and-Platform-Overview.md)
  - [02 · Complete Site Map & Console Guide](wiki/02-Site-Map-and-Console-Guide.md)
  - [03 · System Architecture, Sequence & ER Diagrams](wiki/03-System-Architecture-and-Diagrams.md)
  - [04 · Network Diagrams (Production OT, Home Lab, SCADA Lab & HA)](wiki/04-Network-Diagrams-Airlock-and-Labs.md)
  - [05 · Tutorials: Using Airlock by Persona (Operators, Approvers, Vendors, Auditors)](wiki/05-Tutorials-Using-Airlock.md)
  - [06 · Implementation & System Administrator Guide](wiki/06-Implementation-Guide-Airlock-with-Lab.md)
  - [07 · Role-Based Training Curriculum (4 Certification Tracks)](wiki/07-Training-Curriculum.md)
  - [08 · Developer Team Guide & Extension Recipes](wiki/08-Developer-Team-Guide.md) · [CONTRIBUTING.md](CONTRIBUTING.md)
- **Architecture Specs & Plans:** [ITIL Process Builder Spec](docs/superpowers/specs/2026-12-16-itil-process-builder-design.md) · [Ops UX Redesign Spec](docs/superpowers/specs/2026-12-15-airlock-ops-ux-redesign-design.md)
- **Product Sheets & Evaluation Kit:** [2-Page Tech Spec PDF](docs/product-sheet/Eigenia-Airlock-Product-Spec-Sheet.pdf) · [4-Page Executive Brochure PDF](docs/product-sheet/Eigenia-Airlock-Executive-One-Pager.pdf) · [60-Min Lab Evaluation Guide](docs/lab-evaluation/Airlock-Lab-Evaluation-Guide.md) · [Field Walkthroughs](docs/walkthroughs/01-Executive-Board-Preview-15min.md)

---

## License & Attribution

Licensed under the **Mozilla Public License Version 2.0 (`MPL-2.0`)** — see [LICENSE](LICENSE), [NOTICE](NOTICE), [TRADEMARKS.md](TRADEMARKS.md), and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Zero hidden proprietary code; zero GPLv3/AGPL/SSPL runtime dependencies.
