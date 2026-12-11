# Eigenia Airlock (`v2.6`)

**AI-Guarded Privileged Access Management & Data Diode Architecture for Critical Infrastructure — 100% Open Source (`MPL-2.0`)**

[Install to Jim's Home Lab](INSTALL_JIMS_HOME_LAB.md) · [Documentation Wiki & Training](wiki/Home.md) · [2-Page Technical Specification (PDF)](docs/product-sheet/Eigenia-Airlock-Product-Spec-Sheet.pdf) · [4-Page Sales Brochure (PDF)](docs/product-sheet/Eigenia-Airlock-Executive-One-Pager.pdf) · [Lab Evaluation Guide](docs/lab-evaluation/Airlock-Lab-Evaluation-Guide.md) · [Contributing](CONTRIBUTING.md)

Eigenia Airlock secures contractor, engineer, and autonomous AI-agent access across electric cooperatives, critical manufacturing plants, transit corridors, and water utilities. Deployed fully on-premise or in dedicated single-tenant environments (Docker, `2 × Raspberry Pi 5` redundant rack HA, redundant x86 servers, your cloud tenant, or dedicated isolated cloud), it unifies multifactor identity, access-path isolation, Layer-7 OT & IT protocol brokering, visual approval workflows, built-in ticketing, and physical-safe AI guardrails inside a transparent **`MPL-2.0`** codebase with **zero hidden proprietary code**, full **CycloneDX 1.6 SBOMs**, and **proactive AI-assisted dependency updates**.

Paired with **`Eigenia OneWay`** — our complementary unidirectional data diode for 24/7 outbound-only telemetry — operators get continuous 24/7 monitoring and Malcolm SOC visibility without leaving 24/7 inbound access paths open.

---

## What's New in v2.6 & v2.5

### `v2.6.0` — Operator-First Workspace, Ticketing, Visual Workflows, Email Bus & Concierge AI
- **Role-Driven Workspace (`/workspace`) & Plain-Language Navigation:** Persona-tailored dashboards and focused navigation for **Controls Engineers**, **IT Security Managers**, **External Vendors**, **Ticket Desk**, **Facility / General Managers**, and **Auditors** — shielding users from internal infrastructure jargon.
- **Built-In Persistent Ticket Desk (`/tickets`) & 4-Stage Visual Workflow Studio (`/workflows`):** Native change-ticket intake, SLA tracking, and interactive 4-stage approval/escalation designer (Intake → Gateways/Policy → 4-Eyes Approver → Target Execution & Rotation) backed by PostgreSQL (`alembic/versions/0016_v2_6_0_tickets_email_concierge.py`).
- **Zero-Dep Outbound Email Bus (`SMTP` / `Resend` / `SendGrid` / `Console`):** Built-in asynchronous notification engine sending ticket updates, 4-eyes approval alerts, and single-use vendor invites with per-user addresses (`/admin/users`) and live **Test Email** verification in `/admin/settings`.
- **Single-Use Guest Vendor Airlock (`/share/[shareId]`):** Time-boxed, scope-locked contractor portal delivering zero-VPN access directly from approved change tickets without creating standing directory accounts.
- **Toggleable Airlock Concierge AI (`/concierge`):** Conversational multi-role operational assistant powered by local GPU **Ollama / vLLM** (`qwen3:8b`, `qwen3-embedding:0.6b`) or cloud **OpenRouter**, capable of orchestrating tickets, approvals, and access checks with strict human confirmation gates — and cleanly toggleable on/off in **Admin > Settings**.

### `v2.5.0` — Layer-7 OT Industrial Protocol Proxy, Turnkey SCADA Lab & Commercial Vertical Sites
- **Layer-7 OT Industrial Protocol Proxy (`/gateways`):** Real protocol-aware read/write inspection for **Modbus TCP (`5020`)**, **DNP3 (`20000`)**, **OPC-UA (`4840`)**, and **IEC 61850 (`10200`)** alongside native SSH/SFTP, HTML5 RDP/VNC, Serial/Telnet, HTTPS OT portals, and PG/MSSQL wire proxies.
- **Turnkey Electric Co-op Virtual SCADA Lab (`docker/docker-compose.lab.yml`):** Optional `Valley Electric Co-op · Substation North` simulator (`lab-coop-plc`, `lab-substation-rtac`, `lab-serial-relay`, `lab-historian-pg`, `lab-hmi-portal`, `lab-traffic-gen`) toggleable at install time or post-deploy via `./scripts/airlock-lab.sh`.
- **Multi-Subdomain Vertical Marketing Sites & Lead Inbox:** Dedicated commercial sites (`airlock.eigenia.nl`, `grid.eigenia.nl`, `factory.eigenia.nl`, `water.eigenia.nl`), interactive browser demo (`/sandbox`), and `/admin/leads`.

### `v2.4.0` — Enterprise Procurement, OT Field Dominance & Channel Scale
- **Kubernetes Helm Chart (`deploy/helm/airlock`) & Ed25519-Signed Air-Gapped Release Bundles (`scripts/build_airgap_bundle.py`)** with SLSA v1.0 provenance and CycloneDX 1.6 zero-copyleft SBOM gating.
- **FIPS 140-3 Crypto Profile (`/api/v1/admin/fips/self-test`):** Configurable `AIRLOCK_FIPS_MODE` with PBKDF2-HMAC-SHA256 (600k iterations), TLS 1.2+ AEAD enforcement, and synchronous NIST CAVP / AES-256-GCM Known-Answer Self-Tests.
- **Pluggable SFTP AV/CDR Hook:** Inspects staged SFTP uploads via built-in EICAR + binary CDR detection (`MZ`/ELF/Mach-O inside `.cid`/`.scd`/`.cfg`), ClamAV `zINSTREAM`, or ICAP RFC 3507 `RESPMOD`.
- **Native PostgreSQL & MSSQL Wire-Protocol Proxy + G&T Co-op / MSSP Fleet Dashboard (`/fleet`):** Live query inspection for `psql`/DBeaver/SSMS plus 10–50 site read-only fleet rollups.
- **Outbound `airlock-edge` Reverse Tunnel, SCIM 2.0 Kill-Switch & Passive OT Importers:** Zero-inbound WebSocket TLS/443 substation connector, Entra/Okta RFC 7643/7644 lifecycle with sub-second session revocation, and read-only Claroty/Dragos/Nozomi/NetBox/ServiceNow CMDB ingestion.

---

## Platform Overview

### 1. Command Overview & Access-Path Mapping
Visualizes live system health alongside interactive access-path topology across users, roles, credentials, and critical infrastructure assets to eliminate standing privileges and isolate intervention choke points.

![Eigenia Airlock Command Overview](docs/screenshots/01-command-overview.png)

### 2. Modular Single-Tenant Sector Packs
Activate strictly the operational pack your facility runs — Electric Cooperatives, Critical & Precision Manufacturing, or Water & Wastewater Utilities — persisted across restarts so unused services, adapters, and rules never deploy inside your security perimeter.

![Modular Single-Tenant Sector Packs](docs/screenshots/02-sector-packs.png)

### 3. Native Protocol Brokers, Layer-7 OT Gateways & 2-Node HA
Broker SSH/SFTP, clientless browser RDP/VNC, legacy Serial/Telnet consoles, Modbus/DNP3/OPC-UA/IEC 61850 substations, sandboxed HTTPS web portals, and read-only masked Historian queries while maintaining Active-Passive HA failover.

![Native OT Gateways & 2-Node HA](docs/screenshots/03-ot-gateways-ha.png)

### 4. Active AI Sentinel, Digital Twin Provenance & Regulatory Proof
Inspect live commands before execution, stream to SIEM or Eigenia Cyber Digital Twin (CDT) via signed Merkle audit batches, and export signed compliance evidence across NERC CIP, IEC 62443, AWIA/EPA, NIS2, ISO 27001, and SOC 2.

![Sentinel, AI Agent Governance & Compliance](docs/screenshots/04-sentinel-compliance.png)

---

## Persona-Segmented Console & Site Map Summary

Navigation adapts automatically by operator role (see the complete 29-page site map in [wiki/02-Site-Map-and-Console-Guide.md](wiki/02-Site-Map-and-Console-Guide.md)):

- **Operate:** Role Workspace (`/workspace`), Access Topology (`/graph`), My Requests & Guest Passes (`/requests`), Built-in Ticket Desk (`/tickets`), Airlock Concierge AI (`/concierge`), OT Gateways & Virtual Lab Launcher (`/gateways`).
- **Approve & Design:** 4-Stage Visual Workflow Studio (`/workflows`), 4-Eyes Approval Queue & Live Authorizer Console (`/approvals`), Active Sessions & Recording Replays (`/sessions`).
- **Govern & Audit:** Tamper-Evident Audit Chain, CDT Merkle Batches & Regulatory Evidence Exports (`/audits`), Active AI Sentinel Sandbox (`/sentinel`), 6-Engine Policy ACLs (`/policies`).
- **Administer & Scale:** Asset Hierarchy (`/admin/assets`), Vault & Target-First Rotation (`/admin/vault`), Users, Roles & MFA Resets (`/admin/users`), Enterprise SSO & SCIM (`/admin/identity`), Runtime Settings, Email Bus & Concierge Toggle (`/admin/settings`), Lead Inbox (`/admin/leads`), Sector Packs (`/packs`), G&T / MSSP Multi-Site Fleet (`/fleet`).
- **Self-Service, Setup & Commercial:** `/account` (Passkeys & TOTP), `/setup` (first-boot wizard), `/share/[shareId]` (single-use Vendor Airlock), and `/solutions/[slug]` (vertical product websites).

---

## Platform Specification at a Glance

| Layer | Capabilities in Airlock `v2.6` |
| :--- | :--- |
| **Control Plane & UI** | FastAPI async control plane + Next.js App Router UI (TypeScript, Tailwind CSS, React Flow, **Three.js** WebGL for interactive **Eigenia Cyber Digital Twin** 3D facility walkthroughs, 6 EU locales), role-first `/workspace`, 4-stage `/workflows`, `/tickets`, `/concierge`, and `/fleet` multi-node rollup |
| **Identity, MFA & Federation** | FIDO2/WebAuthn passkeys, TOTP with replay guard, RFC 7643/7644 SCIM 2.0 instant kill-switch, pinned OIDC PKCE, SAML 2.0 XMLDSig, LDAPS, RADIUS, CAS, and single-use Guest Vendor Airlock (`/share`) |
| **Vault & Cryptography** | AES-256-GCM envelope vault, OpenBao integration, automated target-first password/key rotation (Linux SSH, AD LDAPS, Cisco IE, PostgreSQL, MSSQL), and optional **FIPS 140-3** profile (`PBKDF2` 600k + KAT self-tests) |
| **AI Sentinel, Concierge & Search** | 3-Tier AI command Sentinel + toggleable **Airlock Concierge** + `pgvector` HNSW transcript embeddings supporting local **Ollama / vLLM / LM Studio** or cloud **OpenRouter / OpenAI / Anthropic / Gemini / Azure** |
| **Database & Discovery** | PostgreSQL 18 (`ltree` zone trees + advisory-locked hash ledger), Valkey 8 session coordination, and read-only Claroty/Dragos/Nozomi/NetBox/ServiceNow/CSV/JSON importers |
| **Protocol Gateways** | SSH-2/SFTP bastion (OpenSSH user certs + ClamAV/ICAP/CDR AV scan), HTML5 Guacamole RDP/VNC, Serial/Telnet RFC 2217, Layer-7 **Modbus/DNP3/OPC-UA/IEC 61850**, SSRF-guarded HTTPS OT proxy, native PG/MSSQL wire proxy, and outbound `airlock-edge` TLS/443 tunnel |
| **Messaging, SIEM & HA** | Zero-dep Outbound Email Bus (`SMTP`, `Resend`, `SendGrid`, `Console`), ChatOps webhooks, Syslog TLS / Splunk / Elastic / Sentinel / Chronicle / CDT Merkle batches, and 2-node Active-Passive HA (x86 & **Raspberry Pi 5 ARM64**) |
| **Supply Chain & Packaging** | Official `linux/amd64` + `linux/arm64` Docker images, Kubernetes Helm chart (`deploy/helm/airlock`), Ed25519 air-gapped release bundles (`SLSA v1.0`), and CycloneDX zero-copyleft license gating |

---

## Documentation, Wiki, Training & Field Kit

- **Wiki & Onboarding Portal:** [wiki/Home.md](wiki/Home.md)
  - [Introduction & Platform Overview](wiki/01-Introduction-and-Platform-Overview.md)
  - [Complete Site Map & Console Guide](wiki/02-Site-Map-and-Console-Guide.md)
  - [System Architecture, Sequence & ER Diagrams](wiki/03-System-Architecture-and-Diagrams.md)
  - [Network Diagrams: Production OT, Home Lab Split-DNS, SCADA Lab & HA](wiki/04-Network-Diagrams-Airlock-and-Labs.md)
  - [Tutorials: Using Airlock by Persona](wiki/05-Tutorials-Using-Airlock.md)
  - [Implementation Guide (Airlock + Virtual Lab + Pi 5 HA)](wiki/06-Implementation-Guide-Airlock-with-Lab.md)
  - [Role-Based Training Curriculum (4 Certification Tracks)](wiki/07-Training-Curriculum.md)
  - [Developer Team Onboarding & Architecture Guide](wiki/08-Developer-Team-Guide.md) · [CONTRIBUTING.md](CONTRIBUTING.md)
- **Home Lab Install Directions:** [INSTALL_JIMS_HOME_LAB.md](INSTALL_JIMS_HOME_LAB.md)
- **Brochures & Lab Evaluation:**
  - [Eigenia-Airlock-Product-Spec-Sheet.pdf](docs/product-sheet/Eigenia-Airlock-Product-Spec-Sheet.pdf) — 2-page technical specification (`v2.6`)
  - [Eigenia-Airlock-Executive-One-Pager.pdf](docs/product-sheet/Eigenia-Airlock-Executive-One-Pager.pdf) — 4-page executive & sales brochure (`v2.6`)
  - [Airlock-Lab-Evaluation-Guide.md](docs/lab-evaluation/Airlock-Lab-Evaluation-Guide.md) ([PDF](docs/lab-evaluation/Airlock-Lab-Evaluation-Guide.pdf)) — 60-minute hands-on OT/CISO evaluation protocol (`v2.6`)
  - [Walkthroughs (15m Exec / 30m CISO / 45m OT Engineer)](docs/walkthroughs/01-Executive-Board-Preview-15min.md) · [Design-Partner Pilot Charter](docs/design-partner/Pilot-Charter-and-Success-Criteria.md)

---

## Quick Start (Development, Home Lab, Production, Pi 5 HA & Helm)

### 1. Standard Local Stack
```bash
cp docker/.env.example docker/.env
docker compose -f docker/docker-compose.yml --env-file docker/.env up -d --build
```
Open `http://localhost:4600` (or `/setup` on a clean install). Optional profiles: `--profile ops` (rotator & semantic search embedder), `--profile rdp` (Guacamole HTML5 RDP/VNC), `--profile tls` (Caddy HTTPS), `--profile storage` (SeaweedFS S3), `--profile gateway` (native SSH `:2224`), `--profile vault` (OpenBao KMS).

### 2. Jim's Home Lab / Hardened Public Demo (Only Ports 80 & 443 Open)
Follow [INSTALL_JIMS_HOME_LAB.md](INSTALL_JIMS_HOME_LAB.md) for Windows 11/WSL2 mirrored networking, RTX 5060 Ti local Ollama (`qwen3:8b`), split DNS (`demo.eigenia.nl` on static IP while keeping commercial sites & email on Railway), and Malcolm/CDT integration:
```bash
cp docker/Caddyfile.public.example docker/Caddyfile.public
docker compose \
  -f docker/docker-compose.yml \
  -f docker/docker-compose.lab.yml \
  -f docker/docker-compose.public-demo.yml \
  --profile tls --profile ops --env-file docker/.env up -d --build
```

### 3. Fail-Closed Production Deployment
```bash
docker compose -f docker/docker-compose.yml -f docker/docker-compose.prod.yml --profile rdp --profile ops --env-file docker/.env up -d --build
```

### 4. Optional Virtual Electric Co-op SCADA Lab (Install-Time or Post-Deploy)
```bash
# Install alongside core stack
docker compose -f docker/docker-compose.yml -f docker/docker-compose.lab.yml --env-file docker/.env up -d --build

# Or toggle anytime after deployment
./scripts/airlock-lab.sh enable
./scripts/airlock-lab.sh status
./scripts/airlock-lab.sh disable
```
For Kubernetes pass `-f deploy/helm/airlock/values-lab.yaml`. Run verification drills anytime:
```bash
cd api && uv run python ../scripts/verify_p5_live_matrix.py
bash scripts/verify_ha_failover_drill.sh
bash scripts/reset_demo_scenario.sh
python3 scripts/generate_sbom_and_check_licenses.py --repo-root . --check
```

### 5. Raspberry Pi 5 (ARM64) & 2-Node Active-Passive HA
All core containers publish `linux/arm64` images. Use `2 × Raspberry Pi 5 (8 GB + NVMe SSD HAT)` with [`docker/docker-compose.ha.yml`](docker/docker-compose.ha.yml), [`scripts/ha_init_standby.sh`](scripts/ha_init_standby.sh), and [`docker/keepalived/`](docker/keepalived) for automated PostgreSQL 18 WAL streaming replication and VRRP VIP failover.

### 6. Kubernetes Helm, Outbound Edge & Signed Air-Gap Bundle
```bash
# Helm (with optional FIPS overlay)
helm upgrade --install airlock deploy/helm/airlock -f deploy/helm/airlock/values-fips.yaml \
  --set secrets.masterKey="<base64-32-byte-key>"

# Substation DMZ outbound-only reverse tunnel
docker compose -f docker/docker-compose.edge.yml up -d

# Ed25519-signed offline release bundle
api/.venv/bin/python scripts/build_airgap_bundle.py --repo-root . --output-dir dist/airlock-airgap --version 2.6.0
api/.venv/bin/python scripts/build_airgap_bundle.py --verify dist/airlock-airgap
```

---

## Default Accounts & First Run

| User | Role | Default Password | Where to Change | Created When |
| :--- | :--- | :--- | :--- | :--- |
| `admin` (`AIRLOCK_BOOTSTRAP_ADMIN_USERNAME`) | SystemAdmin (all zones) | `AirlockAdmin!2026` (`AIRLOCK_BOOTSTRAP_ADMIN_PASSWORD`) | `/setup` or `/account` | Once when `pam_users` is empty |
| `elena` | Approver (`ot-scada`, `eu-prod`) | `OTLead!2026` (`AIRLOCK_DEMO_USER_PASSWORD`) | `/admin/users` | Only when `AIRLOCK_SEED_DEMO_USERS=true` |

With `AIRLOCK_PRODUCTION_MODE=true`, the API refuses to start if `AIRLOCK_SEED_DEMO_USERS=true`, if the bootstrap admin password is the default above, or if `AIRLOCK_BOOTSTRAP_TOKEN` is unchanged. See [wiki/06-Implementation-Guide-Airlock-with-Lab.md](wiki/06-Implementation-Guide-Airlock-with-Lab.md) for scripted headless setup and day-1 hardening.

---

## License & Attribution

Licensed under the **Mozilla Public License Version 2.0 (`MPL-2.0`)** — see [LICENSE](LICENSE), [NOTICE](NOTICE), [TRADEMARKS.md](TRADEMARKS.md), and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Zero hidden proprietary code.
