# 05 · Tutorials: Using Eigenia Airlock (`v2.8`)

Every user signs in at `/login` (with Passkey, TOTP, password, or enterprise SSO) and automatically lands in a tailored role workspace. These step-by-step tutorials cover **Facility Operators**, **ITIL Process Designers & Approvers**, **External Vendors**, **Auditors**, **Multi-View Exploration**, and **Airlock Concierge AI**.

---

## Tutorial 1 — Design & Watch an ITIL OT Access Process Live (`/workflows`)

**Audience:** Operations Managers, OT Leads (`priya`), Facility Managers (`elena`), and Platform Admins (`admin`).
**Goal:** Visually design a complete 2-stage vendor PLC/HMI maintenance workflow on the Draw.io-style canvas, watch it execute end-to-end in real time, and seal the audit chain on close-out.

### Part A — Design Mode (`Design` Tab)
1. Open **Approval Workflows** (`/workflows`).
2. Use the top toolbar to pick a starter template (e.g., **PLC Vendor Maintenance (Full ITIL 2-Stage)**) or drag any block from the left **ITIL Process Library** onto the canvas:
   - **1. Initiation & Intake** — require an open Work Order (`WO-...`), MFA step-up, or Break-Glass mode.
   - **2. Authorization & Routing** — stack sequential Approval Stages assigned to **Approval Groups** (`ot-lead`, `facility-manager`, `ot-security`), add a **Criticality Gate** (`min_criticality`), configure **Pending Escalation Timers**, and wire an **On Deny** branch.
   - **3. Access Window & Timer** — set default TTL, hard max cap, requester duration choice, and **Soft-Freeze on Anomaly**.
   - **4. Credential Delivery** — select delivery channels (`portal_link`, `email`, `sms`, `ephemeral_token`, `chatops`), toggle **Require 6-Digit PIN**, **Embed PIN in Email**, and **Recipient Source**.
   - **5. Target Equipment & Protocols** — drag live PLCs, HMIs, RTUs, or RDP hosts from **Live OT Equipment** directly onto the canvas (or bundle multiple devices into one card) and assign per-asset access modes (`read_only`, `guarded_l7`, `interactive`, `recorded_ssh`, `supervised_rdp`).
   - **6. Provisioning & 6-Gate Precheck** — enforce fail-closed **6-gate readiness verification** and pick the Active Sentinel mode (`observe`, `soft_freeze`, `block`).
   - **7. Notifications & SIEM** — route alerts to Slack/Teams/Email/Malcolm SIEM and select exact trigger events (`submitted`, `approved`, `denied`, `escalated`, `opened`, `closed`).
   - **8. Close-Out & Audit Seal** — enable automatic session termination, target-first credential rotation, Work Order auto-close, and Merkle audit sealing.
3. Click any card to edit its settings in the right **Card Inspector** (clean form inputs, zero JSON). Use `75% / 100% / Fit` zoom, `Horizontal / Vertical` Dagre auto-layout, Snap-to-Grid, Undo/Redo (`Ctrl+Z`/`Ctrl+Y`), or **Expand Fullscreen** (`Esc` to exit).
4. Edit **Flow Name** and **Target Zone** in the inline header bar, then click **Save Flow** (validates graph acyclicity before saving).

### Part B — Watch Live Mode (`Watch Live` Tab)
1. Switch the top toggle from **Design** to **Watch Live**.
2. Click **Launch Live Run**, choose an open Work Ticket, enter the vendor email/phone, confirm duration & reason, and click **Run Now**.
   - Watch the canvas light up in real time: **1. Initiation** turns green (`Initiated`) and **Stage 1 — OT Lead** pulses amber (`Waiting 0/1`).
3. **Approve Stage 1:** Sign in as `priya` (`Approver · ot-lead`) — or in demo sandbox mode click **Switch to Priya (OT Lead)** — and click **Approve Stage**.
   - Stage 1 turns green (`Approved 1/1 · Signed by priya`) and **Stage 2 — Facility Mgr** activates.
4. **Approve Stage 2:** Switch to `elena` (`Approver · facility-manager`) and click **Approve Stage**.
   - Stage 2 completes, **6-Gate Provisioning** runs live (`6/6 Gates`), and **Delivery Outbox** populates with the bundled `/share/{shareId}` link, 6-digit PIN, and per-channel delivery receipts.
5. **Close Out & Seal:** After the contractor finishes (or immediately from the right panel), click **Complete Close-Out**.
   - Airlock terminates active vendor sessions cleanly, marks/drains vaulted credentials for rotation, auto-closes the linked Work Order, and turns **8. Close-Out** green (`Sealed`) with its SHA-256 Merkle hash.

---

## Tutorial 2 — Bundled Multi-Asset External Vendor Airlock (`/share/[shareId]`)

**Audience:** External Vendors & Contractors (`VendorGuest`) — zero VPN software, zero standing Active Directory account.

1. Open the `/share/{shareId}` URL from the **Delivery Outbox** (or email/SMS invite).
2. Enter the **6-digit verification PIN** and click **Unlock Scoped Airlock**.
   - Airlock mints a single HttpOnly `airlock_vendor_token` cookie scoped strictly to the authorized assets and zones in the bundle.
3. Use the **Authorized Equipment Bundle** switcher bar across the top to move between authorized assets (for example, `Energy Substation EMS HMI [read only]` and `Substation Feeder RTU / PLC [guarded l7]`) without re-entering a PIN.
4. Switch between **SCADA HMI**, **Terminal**, or **Desktop RDP** depending on each asset's protocols.
5. If an approver triggers **Soft-Freeze**, inputs pause safely while keeping the equipment state intact; if the window expires or the host triggers **Close-Out / Emergency Stop**, access ends immediately (`HTTP 410`).

---

## Tutorial 3 — Controls Engineer (`Operator`) Daily Workflow

1. **Open a Work Order (`/tickets`):** Click **New Ticket**, pick a target PLC/HMI/RTAC, set priority, and submit.
2. **Request Time-Bound Access (`/requests` or `/workflows`):** Link the ticket, pick duration, and submit. Approvers are notified automatically via Email Bus / ChatOps.
3. **Connect Safely (`/workspace` & `/gateways`):**
   - **Recorded SSH / Serial Terminal:** Ephemeral cert + pinned host key + live Sentinel guard.
   - **Proxied SCADA HMI:** SSRF-guarded reverse proxy with control-plane auth headers stripped.
   - **Masked Historian SQL & Native DB Proxy:** Read-only queries allowed; destructive DDL/DML blocked automatically.
4. **Navigate Your Way (`CollectionExplorer`):** On `/workspace`, `/tickets`, `/requests`, `/approvals`, `/sessions`, and `/fleet`, click the view-mode switcher to toggle between **Kanban**, **Cards**, **List**, **Small Icons**, and **Large Icons**, with instant search, sort, and filters.

---

## Tutorial 4 — Compliance Auditor (`SecurityAuditor`)

1. **Verify Hash-Chained Audit Ledger (`/audits`):** Click **Verify Chain Integrity** to recompute SHA-256 links across every auth, approval, provisioning, Sentinel, and close-out event, and inspect signed **CDT Merkle Batches**.
2. **Search & Replay Sessions (`/sessions`):** Run `pgvector` semantic transcript search across `.cast` and `.guac` archives and download SHA-256-verified evidence. *(Note: Auditor views automatically redact single-use vendor PINs as `***`.)*
3. **Export Regulatory Evidence (`/audits`):** Generate signed compliance bundles for **NERC CIP**, **IEC 62443**, **AWIA/EPA**, **NIS2**, **ISO 27001**, or **SOC 2**.

---

## Tutorial 5 — Airlock Concierge AI (`/concierge`)

1. **Configure & Toggle (`/admin/settings`):** System Admins choose **Google Gemini**, **OpenRouter**, **DeepSeek**, **OpenAI**, **Anthropic**, **Azure OpenAI**, or local GPU **Ollama / vLLM / LM Studio** and can toggle Concierge on/off with zero container restart.
2. **Ask in Plain Language:**
   - *"Open a work order to inspect `ast:energy-ems-hmi` and prepare a 30-minute maintenance request."* → Review the confirmation card and click **Confirm & Execute**.
   - *"Summarize blocked Sentinel events in the last hour."*
