# 05 · Tutorials: Using Eigenia Airlock (`v2.6`)

Every user signs in at `/login` (with Passkey, TOTP, password, or enterprise SSO) and automatically lands in a tailored role workspace. These step-by-step tutorials cover all seven operational personas plus the toggleable **Airlock Concierge AI**.

---

## Tutorial 1 — Controls Engineer (`Operator`)

**Goal:** Open a work order, request time-bound substation access, and safely work on a SCADA host, HMI, protective relay, and historian without touching a raw password.

1. **Open a Work Order (`/tickets`):**
   - Click **Work Orders & Access Requests -> Work Orders** (`/tickets`).
   - Click **New Ticket**, set title (e.g., `"Substation North Feeder 4 relay check"`), select the target asset (`Valley Co-op Substation RTAC` or `Co-op Grid PLC`), choose priority, and submit.
2. **Request Time-Bound Access (`/requests`):**
   - Go to **Request Access & Passes** (`/requests`).
   - Select the target system, account role (`airlock-ops`), linked ticket, and duration (e.g., `30 minutes`), then click **Submit Request**.
   - Airlock automatically emails configured Approvers (when Email Bus is active) and pushes a ChatOps notification if configured.
3. **Connect via Airlock Gateways (`/workspace` & `/gateways`):**
   - Once approved, open **Connect -> My Systems & Terminal** (`/workspace`) or **OT Consoles & Virtual Lab** (`/gateways`).
   - **SSH Session:** Click **Open Recorded Terminal** — Airlock mints an ephemeral credential/OpenSSH certificate, connects via pinned host key, and opens an interactive WebSocket PTY.
   - **Substation SVG HMI:** Click **Launch Proxied HMI** — opens the SSRF-guarded HTTPS proxy tab (note control-plane auth headers are stripped upstream).
   - **Historian SQL:** Run read-only queries (`SELECT tag_name, value FROM substation_tags LIMIT 20`) through the Masked Historian SQL panel. Destructive DDL/DML (`DROP`, `UPDATE`) and sensitive columns are blocked/masked automatically.
   - **Protective Relay (`lab-serial-relay`):** Open the RFC 2217 Serial Bridge and send diagnostic commands (`ID`, `STA`, `STATUS`).
4. **Responding to an OT Soft-Exit Warning:**
   - If the AI Sentinel flags a high-risk sequence or an Approver intervenes, you receive a live **Dual Warning banner** inside the terminal instead of losing the link mid-change. Save state gracefully before the countdown freezes input.

---

## Tutorial 2 — IT Security Manager / Shift Approver (`Approver`)

**Goal:** Design 4-stage escalation rules, review 4-eyes JIT access requests, and intervene cleanly in a live session without risking OT bricking.

1. **Design Visual Approval Workflows (`/workflows`):**
   - Open **Workflows & Tickets -> Approval Workflows** (`/workflows`).
   - Create or edit a workflow in the **4-Stage Studio**:
     - **Stage 1 (Intake):** Ticket required? Priority filter / zone scope (`ot-scada`, `ot-substation`).
     - **Stage 2 (Policy & Gateways):** Protocol restrictions (SSH, SFTP AV/CDR, Layer-7 Modbus read-only, Historian).
     - **Stage 3 (4-Eyes & Notifications):** Minimum approvers (`1` or `2`), timeout SLA, Email / ChatOps dispatch.
     - **Stage 4 (Execution & Rotation):** Max session TTL, Sentinel enforcement mode, post-session credential rotation.
2. **Review & Approve 4-Eyes Requests (`/approvals`):**
   - Inspect requester identity, MFA state, linked ticket, blast-radius graph node, and requested window.
   - Click **Approve** (or **Deny** with reason). Both actions write cryptographically chained audit records and notify the requester via email.
3. **Live Authorizer Session Console (`/approvals`):**
   - Watch active sessions live. Instead of killing TCP sockets, use OT-Safe Soft Exits:
     - **Observe & Warn** — sends a non-intrusive advisory banner to the technician.
     - **Dual Warning** — sends a mandatory timed pause alert to both operator and authorizer.
     - **Graceful Exit Countdown** — schedules clean session closure at timer end.
     - **Step-Up Freeze** — locks further terminal input while keeping the underlying RTAC/PLC link alive for safe handoff.
4. **Inspect 6 Policy ACL Engines (`/policies` & `/admin/identity`):**
   - Verify IP CIDR, UTC maintenance windows, per-protocol ACLs, denied regex/semantic commands, RDP clipboard restrictions, and SFTP file extensions.

---

## Tutorial 3 — External Vendor / Contractor (`VendorGuest`)

**Goal:** Give a third-party vendor temporary, scope-locked access with **zero standing AD account** and **zero VPN software**.

1. **Issuer (`Dispatcher`, `TechSupport`, `Operator`, or `SystemAdmin`):**
   - On `/requests` (or `/admin/vault`), generate a **Single-Use Vendor Pass** linked to a ticket and target asset (`15m–4h` TTL).
   - If Email Bus is configured, Airlock emails the one-time share link to the vendor; otherwise copy `/share/<shareId>`.
2. **Vendor Consumption (`/share/[shareId]`):**
   - Vendor opens `https://demo.eigenia.nl/share/<shareId>` in any modern browser.
   - Airlock validates single-use expiration, opens a tightly scoped browser terminal or proxied HMI inside that session only, records keystrokes/`.cast` or `.guac`, scans any SFTP file transfer via AV/CDR (`EICAR` / disguised binary detection), and burns the pass immediately on exit or expiry.

---

## Tutorial 4 — Ticket Desk & Facility / General Manager (`Dispatcher`, `Executive`)

- **Ticket Desk (`/tickets`):** Triage incoming change tickets (`Open` -> `In Progress` -> `Approved` -> `Closed`), filter by zone/priority, assign owners, verify change-window overlap, and trigger email updates.
- **Facility / General Manager (`/` & `/graph` & `/fleet`):**
  - Open `/` (`RoleHomeDashboard`) for plain-language operational readiness: active maintenance windows, open vendor passes, zero-standing-privilege compliance %, and incident summary — zero postgres/container jargon.
  - Open **Access Map** (`/graph`) to visualize which single choke points protect critical substations.
  - Use **Multi-Site Fleet** (`/fleet`) (for Co-op G&Ts / MSSPs) to inspect 10–50 plants from one read-only screen.

---

## Tutorial 5 — Compliance Auditor (`SecurityAuditor`)

**Goal:** Prove continuous compliance for NERC CIP, IEC 62443, AWIA/EPA, NIS2, ISO 27001, or SOC 2.

1. **Verify Hash-Chained Audit Ledger (`/audits`):**
   - Click **Verify Chain Integrity** to recompute SHA-256 links across every logged API, auth, workflow, Sentinel, and session event.
   - Inspect **Cyber Digital Twin (CDT) Merkle Batches** for signed batch roots.
2. **Search & Replay Sessions (`/sessions`):**
   - Run **Semantic Transcript Search** (`pgvector`) across recorded SSH `.cast` and Guacamole `.guac` sessions (e.g., `"relay settings backup"` or `"DROP TABLE"`), then replay exact keystrokes or download SHA-256-verified recordings.
3. **Export Regulatory Bundles (`/audits`):**
   - Select framework (`NERC CIP`, `IEC 62443`, `NIS2`, `AWIA`, `ISO 27001`, `SOC 2`) and download the signed compliance evidence package.

---

## Tutorial 6 — Using the Toggleable Airlock Concierge AI (`/concierge`)

**What It Does:** Multi-role conversational operational assistants that prepare work orders, access requests, vendor passes, policy checks, and troubleshooting summaries — always showing a **confirmation card** before performing any state change.

1. **Toggle On/Off (`/admin/settings`):**
   - Only `SystemAdmin` can enable or disable **Airlock Concierge** (`AIRLOCK_AI_CONCIERGE_ENABLED`). When disabled, the UI removes `/concierge` entry points and the API returns `503 Concierge disabled` while deterministic UI workflows continue running normally.
2. **Choose Local GPU vs Cloud OpenRouter (`/admin/settings`):**
   - **Local Blackwell RTX 5060 Ti:** Provider `ollama`, URL `http://host.docker.internal:11434/v1`, Model `qwen3:8b`.
   - **Cloud OpenRouter:** Provider `openrouter`, URL `https://openrouter.ai/api/v1`, Model `qwen/qwen3-32b` (or Claude/GPT via OpenRouter), API Key saved encrypted in DB.
3. **Example Multi-Turn Concierge Prompts:**
   - *"Open a medium-priority work order to inspect `lab-substation-rtac` relay baselines and prepare a 30-minute access request for me."* -> Review the tool action card and click **Confirm & Execute**.
   - *"Create a 45-minute single-use Vendor Airlock pass for Schneider field support tied to my latest ticket."*
   - *"Summarize blocked Sentinel events in the last hour."*
