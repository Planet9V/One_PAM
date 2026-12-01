# Eigenia Airlock (v2.1.0)

**AI-Guarded Privileged Access Management Built for Critical Infrastructure**

Eigenia Airlock secures contractor, engineer, and autonomous AI-agent access across electric cooperatives, critical manufacturing plants, and water utilities. Deployed fully on-premise or inside your dedicated customer cloud, it unifies multifactor identity, access-path isolation, real-wire protocol brokering, and physical-safe AI guardrails inside a slim, Apache-2.0 control plane with zero GPLv3/AGPL/SSPL dependencies and zero vendor cloud lock-in.

---

## What's New in v2.1.0 (Production Hardening & Turnkey Lab Closure)

- **Real-Wire `asyncssh` SSH/SFTP Bastion:** Native SSH/SFTP gateway with PostgreSQL 18-persisted AES-256-GCM Ed25519 host keys (`pam_gateway_host_keys`), SHA-256 host-key pinning on persistent interactive PTYs, and live SFTP extension/size quarantine with SHA-256 artifact digests.
- **External Read-Only Historian SQL Connectors:** Live query brokering for external PostgreSQL/TimescaleDB (`READ ONLY` transactions), AVEVA PI Web API, and bundled MSSQL (`python-tds`, MIT License) with AST write/DDL/multi-statement blocking and automatic sensitive-column masking.
- **Live Target Credential Rotation:** Automated verify-before-commit post-session rotation drivers for Linux SSH (`chpasswd`), Active Directory (`ldaps://` `unicodePwd`), Cisco IE (IOS-XE) / Siemens RuggedCom switches, and bundled MSSQL (`sp_password`).
- **Server-Side Guacamole Wire Filtering & Archival:** Enforces `ClipboardACL` and `FileTransferACL` directly on Apache Guacamole protocol frames in transit while archiving encrypted `.guac` session replays.
- **Fail-Closed Production Overlay (`docker/docker-compose.prod.yml`):** Enforces `AIRLOCK_PRODUCTION_MODE=true`, `AIRLOCK_AUTH_ENFORCED=true`, HSTS, disabled sandbox fallbacks, and mandatory secret/URL environment validation.
- **Turnkey Lab Kit & Live Verification (`docker/docker-compose.lab.yml`):** Additive simulator overlay (RTAC SSH/SFTP, RFC-2217 serial relay, 10,000-row PG18 Historian, HMI portal) paired with live matrix, HA failover drill, and demo reset scripts.

---

## Platform Overview

### 1. Command Overview & Access-Path Mapping
Visualizes live system health alongside interactive access-path graphs across users, roles, credentials, and critical infrastructure assets to eliminate standing privileges and isolate intervention choke points.

![Eigenia Airlock Command Overview](docs/screenshots/01-command-overview.png)

### 2. Modular Single-Tenant Sector Packs
Activate strictly the operational pack your facility runs — Electric Cooperatives, Critical & Precision Manufacturing, or Water & Wastewater Utilities — so unused services, adapters, and rules never deploy inside your security perimeter.

![Modular Single-Tenant Sector Packs](docs/screenshots/02-sector-packs.png)

### 3. Native Protocol Brokers, Masked Historian SQL & Active-Passive HA
Broker SSH/SFTP, clientless browser RDP/VNC, legacy Serial/Telnet consoles, audited HTTPS web portals, and read-only masked Historian queries while maintaining continuous Active-Passive high availability with sub-30-second failover.

![Native OT Gateways & 2-Node HA](docs/screenshots/03-ot-gateways-ha.png)

### 4. Active AI Sentinel, Digital Twin Provenance & Regulatory Proof
Inspect live commands before execution, generate tamper-evident Merkle audit batches for Eigenia Cyber Digital Twin (CDT), and export signed compliance evidence across NERC CIP, IEC 62443, AWIA/EPA, NIS2, ISO 27001, and SOC 2.

![Sentinel, AI Agent Governance & Compliance](docs/screenshots/04-sentinel-compliance.png)

---

## Key Capabilities

### Zero OT Bricking Risk (OT-Safe Soft Exits)
Controls engineers refuse security tools that drop active sessions during firmware flashes or equipment tuning. Instead of blind connection kills, Airlock enforces a structured physical-safety workflow: **Observe & Warn**, **Dual Warning** to both the remote technician and human authorizer, **Graceful Exit Countdown**, and **Step-Up Freeze** (locking unsafe input while keeping the underlying equipment link healthy).

### Broker Every Operational Protocol
Replace shared VPN jump boxes and ad-hoc tunnels with one audited control plane:
- **SSH & SFTP:** Native `asyncssh` encrypted terminal and file-transfer bastion with PG18 AES-256-GCM host keys, SHA-256 target host-key pinning, real-time command inspection, and SFTP extension/byte quarantine with SHA-256 digest logging.
- **Browser Remote Desktop (RDP & VNC):** Clientless HTML5 remote access (`guacd:1.5.5`) to Windows HMIs, engineering workstations, and operator consoles with server-side Guacamole wire clipboard/file filtering and encrypted `.guac` archival.
- **Serial & Telnet Consoles:** Interactive bridge for legacy protective relays, serial terminal servers, and remote out-of-band substation or lift-station RTUs.
- **HTTPS OT Web Portals:** Audited, SSRF-protected reverse proxy for DERMS inverter consoles, web HMIs, and network gateways, with read-only enforcement on Safety Instrumented Systems.
- **Read-Only Historian SQL:** Column-masked query brokering across PostgreSQL/TimescaleDB, AVEVA PI Web API, and MSSQL that permits read-only inspection while blocking destructive writes, schema edits, and multi-statement payloads.
- **AI Agent Governance:** Scoped short-lived authorization, prompt inspection, and multi-step sequence detection for automated operational tooling.

### Strong Multifactor Identity & Zero Standing Privilege
- **Phishing-Resistant MFA:** Native support for hardware passkeys/security keys alongside offline mobile authenticator codes with single-use replay protection.
- **Enterprise Federation:** Seamlessly connects with existing corporate directories and identity providers without duplicating user lifecycles.
- **4-Eyes JIT & Vendor Passes:** Eliminates static shared passwords with time-boxed dual-authorizer approvals, 60-second single-use Vendor Passes with verified join codes, and live post-session credential rotation (Linux SSH, AD LDAPS, Cisco IE/RuggedCom, MSSQL).

### Auditability, SIEM Streaming, ITSM & High Availability
- **Enterprise SIEM Streaming:** Non-blocking real-time security telemetry that never stalls live operational sessions.
- **Cryptographic Provenance:** Tamper-evident hash-chained audit logs, encrypted session replays, and signed Merkle proof batches for connected or air-gapped Cyber Digital Twin environments.
- **Change-Ticket Integration & Break-Glass Fail-Open:** Reconciles maintenance windows against external or built-in ticketing systems and fails open safely with high-priority alerts during emergency operational outages.
- **Resilient 2-Node High Availability:** Automated warm-standby failover restores full control within 30 seconds while preventing dual-write conflicts and split audit trails.

### Partner-Delivered Deployment & Local Support
Every deployment remains single-tenant and customer-sovereign, backed by certified regional OT systems integrators and community partners who provide on-site commissioning, custom Sector Pack tailoring, and ongoing operational support.

---

## Documentation, Field Kit & Product Sheets

- **Product Sheets:**
  - [Eigenia-Airlock-Executive-One-Pager.pdf](docs/product-sheet/Eigenia-Airlock-Executive-One-Pager.pdf) — 4-page executive overview of layers, protocols, Sector Packs, and HA resilience
  - [Eigenia-Airlock-Product-Spec-Sheet.pdf](docs/product-sheet/Eigenia-Airlock-Product-Spec-Sheet.pdf) — 2-page technical specification sheet (v2.1.0)
- **Lab Evaluation & Field Walkthroughs:**
  - [Airlock-Lab-Evaluation-Guide.md](docs/lab-evaluation/Airlock-Lab-Evaluation-Guide.md) ([PDF](docs/lab-evaluation/Airlock-Lab-Evaluation-Guide.pdf)) — turnkey lab evaluation guide, P5 protocol checks, and HA failover drill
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
   Optional deployment profiles add background credential rotation & semantic search indexing (`--profile ops`), browser RDP/VNC (`--profile rdp`), TLS ingress (`--profile tls`), SeaweedFS S3 (`--profile storage`), or OpenBao KMS (`--profile vault`).
3. Open the Airlock Command Center in your browser:
   - **Web Console:** `http://localhost:4600`

### 2. Fail-Closed Production Deployment
Use `docker/docker-compose.prod.yml` to enforce production auth, HSTS, native SSH/SFTP bastion (`:2222`), and disabled sandbox fallbacks (fails closed if `AIRLOCK_MASTER_KEY`, `AIRLOCK_BOOTSTRAP_ADMIN_PASSWORD`, `AIRLOCK_BOOTSTRAP_TOKEN`, or `AIRLOCK_PUBLIC_URL` are missing):
```bash
docker compose -f docker/docker-compose.yml -f docker/docker-compose.prod.yml --profile rdp --profile ops --env-file docker/.env up -d --build
```

### 3. Turnkey Lab Evaluation Kit & Live Verification
Bring up the synthetic OT target simulators (`lab-substation-rtac`, `lab-serial-relay`, `lab-historian-pg`, `lab-hmi-portal`) alongside the core stack:
```bash
docker compose -f docker/docker-compose.yml -f docker/docker-compose.lab.yml --env-file docker/.env up -d --build
```
Run the live protocol verification matrix, isolated 2-node PG18 Active-Passive HA failover drill, and clean demo reset:
- **Live Protocol & Gateway Matrix (P5):** `cd api && uv run python ../scripts/verify_p5_live_matrix.py` (7/7 live checks against lab containers)
- **Isolated 2-Node PG18 HA Failover Drill:** `bash scripts/verify_ha_failover_drill.sh` (verified **0.69s** failover RTO vs `<30s` target, 0 `AuditChainService` forks)
- **Reset Lab & Demo State:** `bash scripts/reset_demo_scenario.sh`
- **CycloneDX 1.6 SBOM & Zero-Copyleft License Gate:** `python3 scripts/generate_sbom_and_check_licenses.py --repo-root . --check`

---

## License

Licensed under the **Apache License 2.0** — see [LICENSE](LICENSE).
