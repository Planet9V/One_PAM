# 01 · Introduction and Platform Overview

## What Is Eigenia Airlock?

**Eigenia Airlock (`One_PAM` · `v2.8`)** is an open-source (**`MPL-2.0`**), single-tenant Privileged Access Management (PAM) control plane and **Visual ITIL OT Access Process Builder** engineered specifically for Operational Technology (OT), Industrial Control Systems (ICS), and Critical Infrastructure — while covering IT infrastructure cleanly under the same audited roof.

Airlock replaces standing vendor VPNs, shared root/engineer spreadsheets, unmanaged jump boxes, and cloud-tethered legacy PAM tools with **one lightweight, sovereign control plane** that can run on:
- A single Linux server or Windows 11/WSL2 workstation
- Two **Raspberry Pi 5 (8 GB + NVMe)** nodes in Active-Passive High Availability
- An enterprise **Kubernetes** cluster (with optional **FIPS 140-3** mode)
- Offline/air-gapped **Ed25519-signed bundles** with an outbound-only `airlock-edge` substation connector

---

## Why Traditional PAM & VPNs Fail in OT

1. **OT Cannot Tolerate Blind Connection Kills:** Dropping an engineer's SSH or RDP link mid-firmware flash or protective-relay setting upload risks bricking field equipment or causing an outage. Airlock enforces **OT-Safe Soft Exits**: **Observe & Warn → Dual Warning → Graceful Exit Countdown → Step-Up Freeze** (locking unsafe keystrokes while preserving equipment state).
2. **Facility Teams Need Visual, Auditable Processes — Not Scripting:** Operations managers and security leads can visually design end-to-end vendor access flows in the **Draw.io-style ITIL Process Studio (`/workflows`)** — dragging categorized blocks for intake, multi-stage Approval Groups, access windows, credential delivery, multi-asset PLC/HMI bundles, 6-gate prechecks, notifications, and close-out — and then switch to **Watch Live** to observe every step execute in real time.
3. **Contractors Should Never Hold Standing Directory Accounts or Multiple Logins:** Approving a multi-asset maintenance bundle mints **one scoped Vendor Airlock link (`/share/[shareId]`), one 6-digit PIN, and one session cookie** with an **Authorized Equipment Bundle** switcher. Vault credentials are injected strictly server-side and rotated **target-first** on close-out.
4. **AI Governance Without Vendor Lock-In:** Airlock integrates an **Active 3-Tier AI Sentinel** and a toggleable **Airlock Concierge AI (`/concierge`)** with encrypted runtime configuration in `/admin/settings` for **Google Gemini**, **OpenRouter**, **DeepSeek**, **OpenAI**, **Anthropic**, **Azure OpenAI**, and local GPU **Ollama / vLLM / LM Studio** — or can be switched cleanly off.
5. **No Copyleft Trap:** Licensed under **`MPL-2.0`** with zero GPLv3, AGPLv3, or SSPL runtime dependencies (`scripts/generate_sbom_and_check_licenses.py`).

---

## Feature Evolution (`v2.1` to `v2.8`)

| Release | Theme | Headline Capabilities Shipped |
| :--- | :--- | :--- |
| **`v2.1`** | **Sovereign Hardened Core** | FastAPI async control plane, PostgreSQL 18 (`ltree` + `pgvector`), Valkey 8, 3-Tier AI Sentinel, OT-Safe Soft Exits, advisory-locked hash ledger, target-first credential rotation, HTTPS OT proxy, Historian SQL proxy |
| **`v2.2`** | **Enterprise Admin & Provider-Agnostic AI** | Full browser admin console (`/admin/*`), `/setup` first-boot wizard, `/account` Passkey/TOTP hub, CA certificate upload, universal LLM/Embedding providers |
| **`v2.3`** | **OT Field Dominance** | Outbound-only `airlock-edge` TLS/443 tunnel (zero inbound firewall ports), RFC 7643/7644 SCIM 2.0 provisioning & sub-second kill-switch, read-only Claroty/Dragos/Nozomi/NetBox/ServiceNow importers |
| **`v2.4`** | **Enterprise Procurement & Scale** | Rootless Helm chart (`deploy/helm/airlock`), Ed25519 air-gapped release bundles (`SLSA v1.0`), **FIPS 140-3** profile & KAT self-tests, SFTP AV/CDR scanner, native PostgreSQL & MSSQL wire proxy, G&T / MSSP `/fleet` dashboard |
| **`v2.5`** | **Layer-7 OT Proxy, Turnkey Lab & Commercial Sites** | Real **Layer-7 OT Proxy** (Modbus TCP, DNP3, OPC-UA, IEC 61850), Turnkey **Electric Co-op SCADA Lab** (`docker-compose.lab.yml`), dedicated commercial websites (`airlock/grid/factory/water.eigenia.nl`), interactive `/sandbox`, `/admin/leads` |
| **`v2.6`** | **Operator-First UX, Ticketing, Email & Concierge** | Persona-segmented `/workspace`, persistent **Ticket Desk (`/tickets`)**, zero-dep **Outbound Email Bus** (`SMTP`/`Resend`/`SendGrid`), single-use **Guest Vendor Airlock (`/share/[shareId]`)**, and toggleable **Airlock Concierge AI (`/concierge`)** |
| **`v2.7`** | **Ops UX, 5-Lab Suite, Multi-Provider AI & Multi-View Explorer** | Operations UX redesign, **5 Live Multi-Sector Virtual OT Labs (`/admin/labs`)** + client demo profiles & walkthrough tours + **Malcolm SOC**, first-class **Gemini / OpenRouter / DeepSeek** AI provider config, and shared 5-view **`CollectionExplorer`** (Kanban, Cards, List, Small Icons, Large Icons) |
| **`v2.8`** *(Current)* | **Draw.io ITIL Process Builder, Watch Live & Bundled Vendor Portal** | Full-bleed **Draw.io-style ITIL OT Access Process Builder** (8 categories, 4 starter templates, Fullscreen, `75%/100%/Fit` zoom), deterministic policy compiler (`compiler.py`), **Approval Groups** (`priya` / `elena`) + criticality branching + escalation timers, fail-closed **6-gate precheck**, **Delivery Outbox**, **Bundled Multi-Asset `/share/[shareId]`** equipment switcher, and Merkle **Close-Out** |

---

## Core Architectural Guarantee

Every human technician, external vendor, CLI user, DB client, HMI browser tab, or autonomous AI agent passes through the **same deterministic Airlock pipeline**:

> **Authenticate (Passkey/TOTP/SSO) → Authorize (Ticket + Compiled ITIL Workflow + Approval Groups + 6 Policy Engines) → Verify (6-Gate Readiness Precheck) → Broker (Bundled Zero-Credential Access) → Guard (AI Sentinel + Layer-7 OT Filter + Soft-Exit Freeze) → Seal (Ticket Auto-Close + Target-First Rotation + Immutable Merkle Audit Ledger)**
