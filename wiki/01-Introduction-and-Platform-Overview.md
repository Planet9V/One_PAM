# 01 · Introduction and Platform Overview

## What Is Eigenia Airlock?

**Eigenia Airlock (`v2.6`)** is an open-core (**Apache-2.0**), single-tenant Privileged Access Management (PAM) control plane engineered specifically for Operational Technology (OT), Industrial Control Systems (ICS), and Critical Infrastructure — while covering standard IT infrastructure cleanly under the same audited roof.

Airlock replaces standing vendor VPNs, shared root/engineer spreadsheets, unmanaged jump boxes, and cloud-tethered legacy PAM tools with **one lightweight, sovereign control plane** that can run on:
- A single Linux server or Windows 11/WSL2 workstation
- Two **Raspberry Pi 5 (8 GB + NVMe)** nodes in Active-Passive High Availability
- An enterprise **Kubernetes** cluster (with optional **FIPS 140-3** mode)
- Offline/air-gapped **Ed25519-signed bundles** with an outbound-only `airlock-edge` substation connector

---

## Why Traditional PAM & VPNs Fail in OT

1. **OT Cannot Tolerate Blind Connection Kills:** Dropping an engineer's SSH or RDP link mid-firmware flash or protective-relay setting upload risks bricking field equipment or causing an outage. Airlock introduces **OT-Safe Soft Exits**: **Observe & Warn -> Dual Warning -> Graceful Exit Countdown -> Step-Up Freeze** (locking unsafe keystrokes while preserving equipment state).
2. **Operators Need Plain-Language Workflows, Not Database Internals:** A substation engineer or external relay technician needs three simple steps: *open or pick a work order, request time-bound access, click Connect*. Airlock `v2.6` hides infrastructure plumbing behind a **Role-Driven Workspace (`/workspace`)**, a built-in **Work Order / Ticket Desk (`/tickets`)**, and a visual **4-Stage Approval Studio (`/workflows`)**.
3. **Contractors Should Never Touch Corporate Active Directory or Hold Standing Passwords:** Airlock issues time-boxed, single-use **Guest Vendor Airlock links (`/share/[shareId]`)** tied to approved change tickets, injects credentials server-side from an **AES-256-GCM envelope vault** (or OpenBao), and rotates passwords **target-first** when the session closes.
4. **AI Governance Without Mandatory Cloud Lock-In:** Airlock integrates an **Active 3-Tier AI Sentinel** (command de-obfuscation + MITRE vector guard + multi-step kill-chain monitoring) and a **Toggleable Airlock Concierge AI** (`/concierge`) that can run 100% locally on an RTX 5060 Ti (`Ollama` / `vLLM`) or connect to cloud providers (`OpenRouter`, `Anthropic`, `OpenAI`, `Gemini`, `Azure`) — or be switched cleanly off in `/admin/settings`.
5. **No Copyleft Trap:** Built with strictly verified Apache-2.0 / MIT / BSD dependencies (`scripts/generate_sbom_and_check_licenses.py`) — zero GPLv3, AGPLv3, or SSPL runtime dependencies.

---

## Feature Evolution (`v2.1` to `v2.6`)

| Release | Theme | Headline Capabilities Shipped |
| :--- | :--- | :--- |
| **`v2.1`** | **Sovereign Hardened Core** | FastAPI async control plane, PostgreSQL 18 (`ltree` + `pgvector`), Valkey 8, 3-Tier AI Sentinel, OT-Safe Soft Exits, advisory-locked hash ledger, target-first credential rotation, HTTPS OT proxy, Historian SQL proxy |
| **`v2.2`** | **Enterprise Admin & Provider-Agnostic AI** | Full browser admin console (`/admin/*`), `/setup` first-boot wizard, `/account` Passkey/TOTP hub, CA certificate upload, universal LLM/Embedding providers |
| **`v2.3`** | **OT Field Dominance** | Outbound-only `airlock-edge` TLS/443 tunnel (zero inbound firewall ports), RFC 7643/7644 SCIM 2.0 provisioning & sub-second kill-switch, read-only Claroty/Dragos/Nozomi/NetBox/ServiceNow importers |
| **`v2.4`** | **Enterprise Procurement & Scale** | Rootless Helm chart (`deploy/helm/airlock`), Ed25519 air-gapped release bundles (`SLSA v1.0`), **FIPS 140-3** profile & KAT self-tests, SFTP AV/CDR scanner, native PostgreSQL & MSSQL wire proxy, G&T / MSSP `/fleet` dashboard |
| **`v2.5`** | **Layer-7 OT Proxy, Turnkey Lab & Commercial Sites** | Real **Layer-7 OT Proxy** (Modbus TCP, DNP3, OPC-UA, IEC 61850), Turnkey **Electric Co-op SCADA Lab** (`docker-compose.lab.yml`), dedicated commercial websites (`airlock/grid/factory/water.eigenia.nl`), interactive `/sandbox`, `/admin/leads` |
| **`v2.6`** *(Current)* | **Operator-First UX, Workflows, Email & Concierge** | Persona-segmented `/workspace`, persistent **Ticket Desk (`/tickets`)**, **4-Stage Visual Workflow Studio (`/workflows`)**, zero-dep **Outbound Email Bus** (`SMTP`/`Resend`/`SendGrid`), single-use **Guest Vendor Airlock (`/share/[shareId]`)**, and toggleable **Airlock Concierge AI (`/concierge`)** |

---

## Core Architectural Guarantee

Every human technician, external vendor, CLI user, DB client, HMI browser tab, or autonomous AI agent passes through the **same deterministic Airlock pipeline**:

> **Authenticate (Passkey/TOTP/SSO) → Authorize (Ticket + 4-Stage Workflow + 6 Policy Engines) → Broker (Zero Raw Credentials Exposed) → Guard (AI Sentinel + Layer-7 OT Filter + Soft-Exit Freeze) → Prove (Immutable Merkle Audit Ledger + Replay + Target-First Rotation)**
