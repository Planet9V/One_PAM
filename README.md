# Eigenia Airlock

**AI-Guarded Privileged Access Management Built for Critical Infrastructure**

Eigenia Airlock secures contractor, engineer, and autonomous AI-agent access across electric cooperatives, critical manufacturing plants, and water utilities. Deployed fully on-premise or inside your dedicated customer cloud, it unifies multifactor identity, access-path isolation, protocol brokering, and physical-safe AI guardrails inside a slim, easily audited control plane with zero vendor cloud lock-in.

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
- **SSH & SFTP:** Native encrypted terminal and file-transfer gateway with real-time command inspection and checksum auditing.
- **Browser Remote Desktop (RDP & VNC):** Clientless HTML5 remote access to Windows HMIs, engineering workstations, and operator consoles with no local agent required.
- **Serial & Telnet Consoles:** Interactive bridge for legacy protective relays, serial terminal servers, and remote out-of-band substation or lift-station RTUs.
- **HTTPS OT Web Portals:** Audited, route-restricted reverse proxy for DERMS inverter consoles, web HMIs, and network gateways, with read-only enforcement on Safety Instrumented Systems.
- **Read-Only Historian SQL:** Column-masked query brokering that permits read-only inspection while blocking destructive writes, schema edits, and multi-statement payloads.
- **AI Agent Governance:** Scoped short-lived authorization, prompt inspection, and multi-step sequence detection for automated operational tooling.

### Strong Multifactor Identity & Zero Standing Privilege
- **Phishing-Resistant MFA:** Native support for hardware passkeys/security keys alongside offline mobile authenticator codes with single-use replay protection.
- **Enterprise Federation:** Seamlessly connects with existing corporate directories and identity providers without duplicating user lifecycles.
- **4-Eyes JIT & Vendor Passes:** Eliminates static shared passwords with time-boxed dual-authorizer approvals, 60-second single-use Vendor Passes with verified join codes, and automatic post-session credential rotation.

### Auditability, SIEM Streaming, ITSM & High Availability
- **Enterprise SIEM Streaming:** Non-blocking real-time security telemetry that never stalls live operational sessions.
- **Cryptographic Provenance:** Tamper-evident hash-chained audit logs, encrypted session replays, and signed Merkle proof batches for connected or air-gapped Cyber Digital Twin environments.
- **Change-Ticket Integration & Break-Glass Fail-Open:** Reconciles maintenance windows against external or built-in ticketing systems and fails open safely with high-priority alerts during emergency operational outages.
- **Resilient 2-Node High Availability:** Automated warm-standby failover restores full control within 30 seconds while preventing dual-write conflicts and split audit trails.

### Partner-Delivered Deployment & Local Support
Every deployment remains single-tenant and customer-sovereign, backed by certified regional OT systems integrators and community partners who provide on-site commissioning, custom Sector Pack tailoring, and ongoing operational support.

---

## Executive Product Sheet

For a print-ready overview of protocols, multifactor identity, Sector Packs, and resilience capabilities, see the **Eigenia Airlock Executive Product Sheet**:
- [Eigenia-Airlock-Executive-One-Pager.pdf](docs/product-sheet/Eigenia-Airlock-Executive-One-Pager.pdf)

---

## Quick Start (On-Premise or Private Cloud)

1. Copy the environment configuration template and set strong local credentials:
   ```bash
   cp docker/.env.example docker/.env
   ```
2. Start the control plane:
   ```bash
   docker compose -f docker/docker-compose.yml --env-file docker/.env up -d --build
   ```
   Optional deployment profiles add background credential rotation & semantic search indexing (`--profile ops`), browser RDP/VNC (`--profile rdp`), TLS ingress (`--profile tls`), or object storage (`--profile storage`).
3. Open the Airlock Command Center in your browser:
   - **Web Console:** `http://localhost:4600`

---

## License

Licensed under the **Apache License 2.0** — see [LICENSE](LICENSE).
