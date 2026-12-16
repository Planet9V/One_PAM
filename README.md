# Eigenia Airlock (`One_PAM` · `v2.8`)

**AI-Guarded OT & Critical Infrastructure Privileged Access Management, Visual ITIL Process Builder & Bundled Vendor Airlock — 100% Open Source (`MPL-2.0`)**

[![License: MPL 2.0](https://img.shields.io/badge/License-MPL_2.0-E05A10.svg)](LICENSE)
[![UX Benchmark](https://img.shields.io/badge/7--Platform_UX_Score-40%2F40-16A34A.svg)](docs/whitepaper-pam-ux-benchmark/PAM-UX-and-Operations-Clarity-Whitepaper.pdf)
[![OT Protocols](https://img.shields.io/badge/Layer--7_OT-Modbus_%7C_DNP3_%7C_OPC--UA_%7C_IEC_61850-0EA5E9.svg)](CAPABILITIES.md)
[![Live Labs](https://img.shields.io/badge/Turnkey_OT_Labs-5_Sectors_%2B_Malcolm_SOC-6366F1.svg)](wiki/06-Implementation-Guide-Airlock-with-Lab.md)

[Academic UX Whitepaper (PDF)](docs/whitepaper-pam-ux-benchmark/PAM-UX-and-Operations-Clarity-Whitepaper.pdf) · [Whitepaper (HTML)](docs/whitepaper-pam-ux-benchmark/PAM-UX-and-Operations-Clarity-Whitepaper.html) · [Whitepaper (Word DOCX)](docs/whitepaper-pam-ux-benchmark/PAM-UX-and-Operations-Clarity-Whitepaper.docx) · [Capabilities Matrix](CAPABILITIES.md) · [User, Admin & Developer Wiki](wiki/Home.md) · [Contributing](CONTRIBUTING.md)

<p align="center">
  <img src="docs/screenshots/airlock-v28-hero-walkthrough.gif" alt="Eigenia Airlock v2.8 — 15-Second Operations Glass Walkthrough (Operations Monitor, OT-Safe Soft-Freeze, Draw.io ITIL Studio, Watch Live & Merkle Seal, 5-View Kanban, 40/40 Benchmark)" width="960" />
  <br />
  <sub><em>15-Second Operations Glass Walkthrough: Plant Security Pulse &amp; 5-Dot ITIL Chain → Live OT-Safe Soft-Freeze → Draw.io ITIL Studio → Watch Live &amp; Merkle Seal → 5-View Kanban Explorer → 40/40 UX Benchmark</em></sub>
</p>

---

### Why Eigenia Airlock? — Competitive Summary Verdict

> **Summary Verdict:** Across all 6 major competitors, **legacy IT PAMs** (CyberArk, Delinea, BeyondTrust) bury facility operators in vault safes, CPM statuses, 3-level folder trees, and unlabelled toolbars; **DevOps PAMs** (Teleport) deliver clean design but speak pure Kubernetes/SRE jargon; **open-source PAMs** (JumpServer) emphasize password-rotation charts; and **OT incumbents** (Claroty) simplify the surface but stop at flat request lists without visual ITIL process design, Watch Live observability, multi-asset single-PIN bundling, or OT-Safe Soft-Freeze. **Eigenia Airlock uniquely combines Teleport-grade modern UI clarity, Claroty-grade OT plain-English simplicity, and first-of-its-kind visual Draw.io ITIL process orchestration + live Soft-Freeze supervision.**

| Platform | Category | 8-Dimension Ops UX Score | Core Limitation Observed in Direct Visual Audit |
| :--- | :--- | :---: | :--- |
| **Eigenia Airlock (`v2.8`)** | **Operations Glass + Visual ITIL OT PAM (`MPL-2.0`)** | **40 / 40** | **Vault plumbing hidden; Draw.io ITIL Studio + Watch Live + Single-PIN Bundles + OT Soft-Freeze** |
| Claroty xDome (SRA) | OT Remote Access (Closed SaaS) | `27 / 40` | Flat requests; cryptic asset IDs & raw IPs; no visual ITIL builder or OT Soft-Freeze |
| Teleport | Cloud-Native / DevOps Access | `24 / 40` | Crisp UI, but pure SRE/Kubernetes jargon; no OT Layer-7 protocols or ITIL canvas |
| JumpServer v4 | Open-Source IT PAM | `21 / 40` | IT password-rotation analytics focus; chart/label clipping; no visual ITIL or Soft-Freeze |
| BeyondTrust PRA | Remote Support & Jump Console | `20 / 40` | Legacy desktop thick-client feel with dense unlabelled icon toolbars |
| Delinea Secret Server | Enterprise Password Vault | `17 / 40` | 3-tier nested folders + 9 detail tabs + micro-icons; password-checkout mental model |
| CyberArk PVWA | Legacy Enterprise Vault PAM | `15 / 40` | Dual classic/modern UI split + massive CPM reconciliation jargon drawer |

*Full 23-page peer-reviewed methodology with 12 real UI screenshots & 24 citations:* **[PDF](docs/whitepaper-pam-ux-benchmark/PAM-UX-and-Operations-Clarity-Whitepaper.pdf)** · **[HTML](docs/whitepaper-pam-ux-benchmark/PAM-UX-and-Operations-Clarity-Whitepaper.html)** · **[Microsoft Word DOCX](docs/whitepaper-pam-ux-benchmark/PAM-UX-and-Operations-Clarity-Whitepaper.docx)**

---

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

## Live Operations Glass Showcase (`v2.8`)

### 1. Operations Monitor — Plant Security Pulse, 5-Dot ITIL Chain & Plain-English Activity
See the Plant Security Pulse posture bar, live open contractor windows with an inline 5-dot ITIL governance chain (`Ticket → Stage 1 → Stage 2 → 6/6 Gates → Live`), 100% plain-English vendor activity (zero raw audit codes), sandbox `Test Anomaly → Soft-Freeze` demo trigger, and one-click Watch Live shortcuts.

![Eigenia Airlock Operations Monitor v2.8](docs/screenshots/airlock-v28-home-pulse.png)

![Eigenia Airlock OT-Safe Soft-Freeze Demo](docs/screenshots/airlock-v28-softfreeze-demo.png)

### 2. Fullscreen Draw.io-Style ITIL OT Access Process Builder (`Design` & `Watch Live`)
Drag categorized blocks across all 8 ITIL lifecycle phases, assign multi-stage Approval Groups (`ot-lead`, `facility-manager`, `ot-security`), bundle multiple PLCs/HMIs, and watch real runs animate live through 6-gate prechecks, the Delivery Outbox, and Merkle Close-Out.

![Draw.io ITIL Process Studio — Design Mode](docs/whitepaper-pam-ux-benchmark/images/airlock-02-itil-design.png)

![Draw.io ITIL Process Studio — Watch Live & Merkle Seal](docs/whitepaper-pam-ux-benchmark/images/airlock-03-itil-watch-live.png)

### 3. Live Session Supervision & OT-Safe Soft-Freeze
Monitor active contractor sessions with prominent tabular countdowns, plain-English live activity, and primary **`Pause Safely`** (OT Soft-Freeze) controls that hold equipment outputs steady instead of blindly killing live PLC/HMI links.

![Live Session Monitor & OT-Safe Soft-Freeze](docs/whitepaper-pam-ux-benchmark/images/airlock-05-approvals-live.png)

### 4. Shared 5-View Collection Explorer & Embedded `/compare` UX Benchmark
Switch operational queues across **Kanban**, **Cards**, **List**, **Small Icons**, and **Large Icons** with `Zone ▾` / `Protocol ▾` dropdown filter chips and predicate search — and inspect our 7-platform comparison live at `/compare`.

![Work Orders 5-View Kanban Collection Explorer](docs/whitepaper-pam-ux-benchmark/images/airlock-04-kanban-explorer.png)

![Embedded 7-Platform UX & Operator Clarity Benchmark](docs/whitepaper-pam-ux-benchmark/images/airlock-06-compare-ux.png)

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
