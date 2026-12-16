# ITIL OT Access Process Builder & Live Execution Studio — Design Specification

**Date:** 2026-12-16  
**Project:** Eigenia Airlock (`Planet9V/One_PAM`)  
**Status:** Ready for Final User Approval (Builder Check Completed)  
**Selected Approach:** Approach A — Structured ITIL Policy Compiler + Real Airlock Execution

---

## 1. Intent & Why

Facility operations managers, controls engineers, and OT security leads need an **effortless, readable, Draw.io-style visual canvas** to design end-to-end ITIL maintenance access processes for specific OT equipment (such as a substation PLC, chemical reactor HMI, or multi-device maintenance bundle) — and then **watch those exact access processes execute live** from request intake through authorization, pass delivery, supervised access, and auditable close-out.

Today's `VisualFlowDesigner.tsx` falls short in three ways:
1. **Unreadable scale:** The canvas is squeezed into 6 of 12 grid columns (`~680px` wide × `540px` tall), and `fitView` shrinks a wide horizontal chain down to ~25–30% zoom, making `10–11px` text unreadable.
2. **Thin block library:** Only 6 generic blocks exist (`identity`, `entry`, `approvals`, `guardrail`, `session`, `exit`), none of which capture real ITIL configuration (intake method, role/group/quorum/sequential routing, duration policies, delivery channels, multi-asset protocol scope, notifications, or close-out actions).
3. **Disconnected from live execution:** Operators cannot watch a live request/session progress card-by-card across the diagram they built, nor act directly on the active stage (approve, inspect delivery, pause/close).

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- **Draw.io-grade readability & scale:** Full-bleed workspace with collapsible Left Library and Right Card Inspector drawers, 1-click Fullscreen mode, zoom presets (`75% / 100% / Fit`), snap-to-grid, vertical or horizontal auto-layout, and large structured ITIL cards readable at `90–100%` zoom without squinting.
- **Complete 8-category ITIL OT Block Library (100% executable in v1 — zero decorative blocks):**
  1. **Initiation:** Vendor Portal Request, Operator/Dispatcher Request, Work-Order Trigger (`WO-...`), Emergency Break-Glass.
  2. **Authorization & Routing:** Approval Group Gate (`ot-lead`, `facility-manager`, `ot-security`, or any Approver), 4-Eyes Dual Approver Quorum (`2-of-N`), Sequential Multi-Stage (`Stage 1 → Stage 2`), Pending-Approval Escalation Timer, Criticality Condition (`If asset criticality >= X → require additional stage`).
  3. **Access Window & Duration:** Fixed TTL (`15m / 30m / 60m / 4h`), Requester-Selectable TTL with Hard Max Cap, Soft-Freeze Anomaly Guard.
  4. **Credential & Pass Delivery:** Email Invite + Out-of-Band 6-Digit PIN, SMS/Text Webhook Code, Single-Use Portal Link (`/share/`), Ephemeral Access Token, ChatOps DM.
  5. **Target Assets & Protocol Scope (1 or Many):** Attach 1..N PLCs/HMIs/Gateways with per-asset protocol & access mode (`HTML5 HMI · Read-Only`, `HTML5 HMI · Interactive`, `Modbus/DNP3 L7 · Guarded`, `SSH/PTY · Recorded`, `RDP · Supervised`, `SQL · Read-Only`).
  6. **Provisioning Confirmation & Guardrails:** 6-Gate Path Verification (optional fail-closed), Layer-7 AI/Protocol Sentinel Mode (`Observe / Soft-Freeze / Block`), Live Operator Watch Mode.
  7. **Notifications:** Email, Slack/Teams Webhook, In-App Ops Alert, Malcolm/SIEM RFC-5424 Syslog — triggered on `Requested`, `Approved`, `Denied`, `Escalated`, `Opened`, `Blocked`, `Closed`.
  8. **Close-Out & Audit:** Timeout/Manual Session Kill, Auto-Rotate Target Credentials, Work-Order Auto-Close with Summary, Signed Merkle Audit Evidence Seal.
- **Real Backend Execution:** A deterministic backend **Workflow Graph Compiler** compiles saved ITIL nodes/edges into an executable `CompiledWorkflowSpec` that genuinely drives Airlock's ticketing, approval-group/stage routing, bundled multi-asset vendor passes, delivery outbox/SMTP/ChatOps/SMS webhook, 6-gate check, session guard, credential rotation, and Merkle audit sealing.
- **Same-Canvas `Design | Watch Live` Mode:** Toggle the exact same canvas into **Watch Live** mode to observe any real JIT request / active session (or launch a live run directly from the canvas) with live card states (`completed`, `active`, `waiting`, `escalated`, `blocked`, `denied`, `skipped`), countdown timers, approver stamps, delivery outbox receipts, live vendor activity, and 1-click **Approve / Deny / Retry Provisioning / Pause / Close Now** directly on the active card.
- **Backward Compatibility:** Every existing saved workflow (`wf-ot-4eyes`, `wf-global-vendor-4eyes`, `wf-prod-jit-2h`, etc.) and existing API contract (`JITStatus`, `/api/v1/workflows`, `/api/v1/jit/requests`, `/api/v1/single-use/shares`) continues to work without breaking migrations.

### Non-Goals (Explicitly Deferred to v1.1+)
- **Business-Hours Calendar Window** and **Per-Gateway Idle Auto-Lock** are deferred to v1.1 and excluded from the v1 block library so every block shown on the v1 palette executes 100% faithfully.
- Arbitrary Turing-complete scripting, loops, or user-authored JS/Python expressions inside workflow nodes.
- Mandatory paid SMS carrier SDKs (Twilio/Vonage); SMS/Email/ChatOps work via configurable webhook/SMTP adapters and always record into Airlock's built-in **Delivery Outbox** so offline/air-gapped demos never fail silently.

### Anti-Goals (Failure Conditions Even If Code Works)
- Cards shrinking below readable `12px` body / `13px` header text by default on a `1280×800` laptop screen.
- Any v1 palette block whose rules are ignored by backend execution.
- Weakening production RBAC (`jit:decide` remains strictly required for approvals; requesters never self-approve in enforced mode) or leaking unmasked PINs to unauthorized roles.
- Breaking any existing pytest or Vitest tests.

---

## 3. Constraints

- **Frontend Stack:** Next.js 16, React 19, TypeScript 5.8, Tailwind CSS 3.4, `@xyflow/react` v12, `@dagrejs/dagre`, Radix UI primitives, Lucide icons. Stay native in `@xyflow/react` v12 so cards are first-class React components with live TanStack Query state and interactive controls.
- **Backend Stack:** FastAPI + Python 3.14 (`api/src/onepam/workflows/`, `api/src/onepam/accounts/`, `api/src/onepam/routes/`), PostgreSQL 18 with non-breaking `CREATE TABLE IF NOT EXISTS` / `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` schema updates.
- **Security & Air-Gap Safety:** 100% offline/air-gap safe with zero external CDN fetches; user-supplied webhook URLs validated with HTTPS-only + SSRF protection in `production_mode`; transport failures degrade cleanly to `outbox_captured` without blocking OT emergency workflows.

---

## 4. Approaches Considered

| Approach | Summary | Trade-offs | Decision |
| --- | --- | --- | --- |
| **Approach A: Structured ITIL Policy Compiler + Real Airlock Execution** | Full-bleed Draw.io-style React Flow studio + categorized 8-stage ITIL block library + deterministic backend graph compiler driving real Airlock approvals, bundled multi-asset passes, delivery outbox/SMTP/ChatOps, 6-gate checks, rotation, and live `Watch Live` run-state API. | Touches both frontend studio and backend workflow/run-state/share layer, but **100% of drawn ITIL rules truly execute and can be watched live**. | **Selected by User** |
| **Approach B: Visual Studio + Observer Layer Over Current Backend** | Same visual studio and library, but backend remains single-asset / simple 1-or-2 approver quorum; extra ITIL blocks are visual annotations only. | Faster, lower backend risk, but fails technical buyer scrutiny when editing routing, delivery, or multi-asset scope has no real execution effect. | Rejected |
| **Approach C: General-Purpose BPMN / Low-Code Script Engine** | Arbitrary DAG runtime with loops, custom scripts, and parallel joins. | High complexity and unacceptable security/audit surface in OT PAM where deterministic ITIL gates are required. | Rejected |

---

## 5. Finalized Decisions & Engineering Calls

### User-Approved Decisions
1. **Bundled Multi-Asset Vendor Portal (`1A`):** When a flow grants access to multiple devices (e.g., Substation HMI + Feeder PLC), Airlock issues **one bundled `/share/{shareId}` link + one 6-digit PIN** with an equipment switcher inside the vendor portal (`/share/[shareId]`). This eliminates browser cookie collisions across tabs and gives the vendor a single clean invite.
2. **Approval Group Tags Under Strict `jit:decide` RBAC (`2A`):** Keep `require_permission("jit:decide")` strictly intact (`Approver` and `SystemAdmin` only). Add **Approval Group tags** (`approval_groups: list[str]`, e.g., `["ot-lead"]`, `["facility-manager"]`, `["ot-security"]`) on users in `auth_store` (seeding demo personas — e.g., `elena` as `facility-manager`, plus a second demo approver such as `priya` as `ot-lead` — so 2-stage sequential approvals work out of the box without weakening RBAC). `SystemAdmin` (`*`) can always satisfy any approval group.
3. **V1 100% Real Execution Scope (`3A`):** All 8 ITIL categories execute for real in v1, including:
   - `condition_criticality` (`min_criticality`) conditional approval routing,
   - `On Deny` edge routing to notification/close-out blocks,
   - real pending-approval escalation timer (checked by `_jit_expiry_loop` in `core/factory.py`, advancing escalation group + firing escalation notification + recording a live `step_event`),
   - **Deferred to v1.1 (not in v1 palette):** Business-Hours Calendar and Per-Gateway Idle Auto-Lock.

### Builder Engineering Calls (Marked for Review)
4. **PIN Redaction & Webhook SSRF Hygiene *(Engineering Call)*:**
   - Outbound emails default to `include_pin=False` (keeping the 6-digit PIN out-of-band unless the flow's Delivery card explicitly enables `embed_pin_in_email` in non-production/demo mode).
   - On `GET /api/v1/jit/requests` and `GET /api/v1/workflows/{id}/runs/{request_id}`, `verification_code` and PINs inside `delivery_receipts` are masked as `"***"` for roles other than `SystemAdmin`, `Approver`, or the request's host/issuer.
   - Per-card `sms_webhook_url` and `notify_chatops.target` default to Airlock's admin-configured ChatOps/email settings; custom per-card URLs are validated for HTTPS-only and SSRF/private-IP blocking whenever `production_mode=True`.
5. **6-Gate Fail-Closed State Without Breaking `JITStatus` *(Engineering Call)*:**
   - Keep `JITStatus` unchanged as `Literal["pending", "approved", "denied", "expired", "revoked"]`.
   - Add `provisioning_status: Literal["not_started", "passed", "blocked"] = "not_started"` on `JITRequestOut`.
   - When `fail_closed_on_gate_error=True` and 6-gate precheck fails after final approval, set `provisioning_status="blocked"`, do NOT mint passes, and gate `WorkflowStore.has_active_approved_grant` to require `provisioning_status != "blocked"`.
   - Provide `POST /api/v1/workflows/runs/{request_id}/retry-provisioning` (`jit:decide` permission) so an operator can fix the lab/network issue and retry provisioning directly from the Watch Live card without re-running approvals.
6. **Initiation Controls Precedence *(Engineering Call)*:**
   - `require_mfa`: enforced on `create_jit_request` and `decide_jit_request` when `auth_enforced=True` (checking `principal.mfa_verified`); in local/demo mode (`auth_enforced=False`), passes with an explicit `demo_bypass` note in `step_events`.
   - `ticket_provider`: bound to Airlock's active configured ITSM provider (`state.ticket_provider`), displaying the active provider badge on the Initiation card rather than faking unconfigured adapters.
   - `intake_break_glass`: uses `verify_with_ot_break_glass` (allowing emergency runs without a pre-existing open ticket while keeping `require_mfa` when `auth_enforced=True`, and automatically forcing `rotate_credentials=True` + SIEM alert on close-out).

---

## 6. Architecture & Detailed Design

### 6.1 Frontend — Draw.io-Style ITIL Process Studio (`web/src/components/ops/itil/`)

Keep [VisualFlowDesigner.tsx](file:///d:/Web_Airlock/web/src/components/ops/VisualFlowDesigner.tsx) as the exported entry point mounted by `/workflows` while decomposing the studio cleanly under `web/src/components/ops/itil/`.

#### A. Layout & Readability (Solving "Too Small & Doesn't Scale")
- **Full-bleed canvas container:** Minimum height `calc(100vh - 210px)` (floor `680px`), expandable to **True Fullscreen** (`fixed inset-0 z-50 bg-canvas`) via a toolbar button (`Esc` exits).
- **Collapsible Side Drawers:**
  - **Left: ITIL Process Library (`280px`, collapsible to `40px` rail):** Instant search input, 8 collapsible category accordions with colored badges, plus a searchable **Live OT Equipment** list (live green/red reachability dots & protocol chips; draggable onto the canvas or onto an existing Target Assets card).
  - **Right: Card Inspector (`320px`, auto-opens on card selection, collapsible):** Clean form editing ONLY the selected card's ITIL fields, updating the card face live.
- **Readable Default Scale:**
  - Opens at **`95–100%` zoom** anchored cleanly on the start of the flow instead of compressing everything to `28%`.
  - Toolbar controls: `Design | Watch Live` toggle, zoom presets (`75%`, `100%`, `Fit`), `LR / TB` orientation toggle, `Snap to Grid` (`16px`), `Undo / Redo` (20+ steps), `Auto-Layout` (Dagre with `nodeWidth: 290`, `nodeHeight: 156`, `nodesep: 64`, `ranksep: 110`), `Fullscreen`, and `Save Flow`.
- **Large Structured ITIL Cards (`280px–300px` wide):**
  - Colored top header bar (`32px`) with category icon, step index, and category badge.
  - Readable `14px` bold title + `2–3` structured key-value summary rows (`12px` high-contrast text).
  - Typed connection handles: left input (`In`), right primary output (`Next` / `Approved`), and bottom secondary output (`On Deny` / `On Escalate`) on Approval and Condition cards.
  - Hover/selection quick actions: Duplicate and Delete.

#### B. V1 8-Category ITIL Block Catalog (`itilCatalog.ts`)

| Category | V1 Block Types | Configurable Fields (`data.config`) |
| --- | --- | --- |
| **1. Initiation** | `intake_vendor_portal`, `intake_operator`, `intake_work_order`, `intake_break_glass` | `channel`, `require_ticket` (`bool`), `require_mfa` (`bool`), `break_glass` (`bool`) |
| **2. Authorization & Routing** | `approval_group_gate`, `approval_4eyes`, `approval_sequential`, `approval_escalation`, `condition_criticality` | `approval_groups` (`string[]`, e.g. `["ot-lead"]`, `["facility-manager"]`), `quorum` (`1\|2\|3`), `stage_order` (`int`), `escalation_minutes` (`int`), `escalation_group` (`string`), `min_criticality` (`int`, for condition card) |
| **3. Access Window & Duration** | `window_fixed_ttl`, `window_selectable_ttl`, `window_soft_freeze` | `default_ttl_minutes` (`int`), `max_ttl_minutes` (`int`), `allow_requester_choice` (`bool`), `soft_freeze_on_anomaly` (`bool`) |
| **4. Credential & Pass Delivery** | `delivery_email_pin`, `delivery_sms_code`, `delivery_portal_link`, `delivery_ephemeral_token`, `delivery_chatops` | `channels` (`("email"\|"sms"\|"portal_link"\|"ephemeral_token"\|"chatops")[]`), `require_pin` (`bool`), `embed_pin_in_email` (`bool`, default `false`), `recipient_source` (`"vendor_email"\|"requester"`), `sms_webhook_url` (`string`) |
| **5. Target Assets & Protocol Scope** | `target_asset_group` (plus dragging any live OT asset creates/appends to a target card) | `targets`: array of `{ asset_id, asset_name, zone, protocol, access_mode }` (`"read_only"\|"guarded_l7"\|"interactive"\|"recorded_ssh"\|"supervised_rdp"`) |
| **6. Provisioning & Guardrails** | `prov_6gate_check`, `prov_sentinel_guard`, `prov_live_watch` | `run_6gate_precheck` (`bool`), `fail_closed_on_gate_error` (`bool`), `sentinel_mode` (`"observe"\|"soft_freeze"\|"block"`), `require_live_monitor` (`bool`) |
| **7. Notifications** | `notify_email`, `notify_chatops`, `notify_ops_alert`, `notify_siem_malcolm` | `channel` (`"email"\|"slack_teams"\|"ops_banner"\|"siem_syslog"`), `target` (channel/email/webhook), `events` (`("requested"\|"approved"\|"denied"\|"escalated"\|"opened"\|"blocked"\|"closed")[]`) |
| **8. Close-Out & Audit** | `closeout_auto_kill`, `closeout_rotate_creds`, `closeout_close_ticket`, `closeout_audit_seal` | `terminate_on_expiry` (`bool`), `rotate_credentials` (`bool`), `auto_close_ticket` (`bool`), `seal_merkle_audit` (`bool`) |

#### C. 4 Ready-to-Use Starter Templates
1. **PLC Vendor Maintenance (Full ITIL 2-Stage):** Work Order → Stage 1 (`ot-lead`) → Stage 2 (`facility-manager`, 4-Eyes) → 45m Selectable Window → Email + 6-Digit PIN Delivery → Bundled Multi-Asset (EMS HMI Read-Only + Feeder PLC Modbus L7 Guarded) → 6-Gate Check + Soft-Freeze → Ops & Malcolm SIEM Notify → Auto-Rotate + Ticket Close + Merkle Seal.
2. **Substation Read-Only Diagnostic (Fast 1-Approver):** Operator Request + Ticket → 1-Approver Gate (`facility-manager`) → 30m Fixed Window → Portal Link + PIN → Substation EMS HMI (`read_only`) → Audit Seal.
3. **Emergency Break-Glass Fault Response:** Break-Glass Intake → Criticality Condition (`>= 80`) → 1-Approver + Escalation (10m) + SIEM Alert → 15m Hard Cap → Ephemeral Portal Pass → Target PLC → Mandatory Credential Rotation + Post-Incident Audit Seal.
4. **Multi-Asset Plant Maintenance Bundle:** Work Order → 4-Eyes Dual Approver → 120m Window → Email + ChatOps Delivery → 3-Asset Bundle (HMI Read-Only + PLC Guarded L7 + Historian SQL Read-Only) → 6-Gate Precheck + Sentinel Guard → Close-Out Suite.

#### D. `Design | Watch Live` Mode & Bundled Vendor Portal
- **Watch Live Bar:** Pick any recent/active JIT request for the workflow or click **Launch Live Run** (opens a pre-filled inline drawer with the flow's target assets, selectable TTL clamped to `max_ttl_minutes`, work-order ref, vendor email/phone).
- **Live Canvas Overlays (polled every `2s` while Watch Live is active):**
  - Every card updates live from `GET /api/v1/workflows/{workflow_id}/runs/{request_id}`:
    - **Completed** (emerald check + timestamp + real output badge)
    - **Active / Waiting** (pulsing orange + live status, e.g., `Waiting on facility-manager (1/2)` or `Active · 27:42 left`)
    - **Escalated** (amber + escalated group)
    - **Blocked / Denied** (red + reason)
    - **Pending / Skipped** (neutral)
  - Direct actions on the active card / live right inspector: **Approve / Deny** (with 1-click demo approver switcher in non-production mode), **Retry Provisioning**, **Inspect Delivery Outbox & Copy Invite / Open Vendor Portal**, **Pause (Soft-Freeze) / Close Access Now**, and **Complete Close-Out**.
- **Bundled Multi-Asset Vendor Portal (`/share/[shareId]`):**
  - When a share carries `bundled_assets` (1..N `{asset_id, name, protocol, access_mode}`), `/share/[shareId]` unlocks all bundled assets under **one 6-digit PIN and one `airlock_vendor_token` cookie** and displays a crisp top **Equipment Switcher** bar showing each device's name, protocol, and access mode (`Read-Only` / `Guarded L7` / `Interactive`)!

---

### 6.2 Backend — Deterministic Compiler, Execution Engine & Live Run-State API

#### A. Workflow Graph Compiler (`api/src/onepam/workflows/compiler.py`)
Pure deterministic `compile_workflow_graph(workflow: WorkflowDefinition) -> CompiledWorkflowSpec`:
- Handles both new ITIL block nodes (`type: "itilNode"`) and legacy nodes (`airlockWorkflow` / `flowGate`) seamlessly.
- Compiles topological approval stages (`ApprovalStageSpec(stage_index, node_id, label, approval_groups, quorum, escalation_minutes, escalation_group, min_criticality)`), `On Deny` notification targets, window policy, delivery config, multi-asset `CompiledAssetTarget` list, provisioning config (`run_6gate_precheck`, `fail_closed_on_gate_error`, `sentinel_mode`), notification rules, and close-out actions.
- Syncs legacy top-level `WorkflowDefinition` fields (`ttl_minutes`, `require_dual_approval`, `require_ticket`, `require_mfa_step_up`, `break_glass_auto_rotate`) on `PUT /api/v1/workflows` and persists `compiled_spec` inside `pam_workflows.graph_json`.
- Exposes `POST /api/v1/workflows/validate` returning structured errors/warnings (e.g., cycles, disconnected nodes, missing target asset).

#### B. Approval Groups, Bundled Multi-Asset Shares & Gateway Enforcement
1. **Approval Groups (`api/src/onepam/auth/store.py` & `auth/models.py`):**
   - Add `approval_groups: list[str] = []` on `UserAccount` / `AuthPrincipal` (PG `ALTER TABLE pam_users ADD COLUMN IF NOT EXISTS approval_groups JSONB NOT NULL DEFAULT '[]'::jsonb`).
   - Seed demo users with groups (`elena`: `["facility-manager", "ot-security"]`, `priya` as a second demo `Approver` with `["ot-lead"]`, `admin`: `["*"]`).
   - Keep `require_permission("jit:decide")` on `/jit/requests/{id}/decide`; inside `decide_jit_request_with_effects`, check that the caller matches the active stage's `approval_groups` (or has `*` / `escalation_group` if escalated) and enforce 4-eyes separation of duties across stages.
2. **Bundled Multi-Asset `GuestShareOut` (`api/src/onepam/accounts/single_use.py` & `routes/assets.py`):**
   - Add `bundled_assets: list[dict[str, Any]] = []` and `sentinel_mode: str = "soft_freeze"` on `GuestShareOut` (PG `ALTER TABLE pam_guest_shares ADD COLUMN IF NOT EXISTS bundled_assets JSONB NOT NULL DEFAULT '[]'::jsonb, ADD COLUMN IF NOT EXISTS sentinel_mode TEXT NOT NULL DEFAULT 'soft_freeze'`).
   - In `join_guest_share`, instantiate `SessionGuardStateMachine` with per-asset `read_only` and `sentinel_mode` (`observe` logs without freezing; `soft_freeze` pauses on critical; `block` terminates immediately).
   - Authorize `_resolve_ot_proxy_principal` (`routes/gateways.py`) and vendor asset endpoints (`routes/assets.py`) to accept any `asset_id` listed in the share's `bundled_assets` under the single `airlock_vendor_token` cookie, enforcing `guard.read_only` on both HTTPS HMI mutations and Modbus/DNP3 L7 write probes (`routes/gateways.py`), and blocking writes in `routes/terminal_ws.py` when `guard.read_only` is True.
3. **Escalation Timer, Provisioning, Delivery Outbox & Close-Out (`workflows/service.py`, `core/factory.py`, `routes/workflows.py`):**
   - Additive PG columns on `pam_jit_requests` (`ADD COLUMN IF NOT EXISTS`): `target_assets JSONB`, `current_stage_index INT`, `stage_approvals JSONB`, `provisioning_status TEXT`, `provisioning_report JSONB`, `delivery_receipts JSONB`, `closeout_report JSONB`, `step_events JSONB`, `escalated_at TIMESTAMPTZ`.
   - Extend `_jit_expiry_loop` (30s interval in `core/factory.py`) to check pending requests whose active stage has `escalation_minutes > 0` and has elapsed: marks stage escalated, unlocks `escalation_group`, dispatches `escalated` notification, and appends a `step_event`.
   - On final approval:
     - Runs 6-gate precheck if enabled (`fail_closed_on_gate_error=True` sets `provisioning_status="blocked"` without minting passes; retryable via `POST /api/v1/workflows/runs/{request_id}/retry-provisioning`).
     - Mints one bundled pass via `issue_guest_share_async` (for vendor portal / email / SMS / token delivery; works for both external `vendor_email` and internal operator requester passes).
     - Dispatches configured delivery channels (Email Bus, ChatOps, SMS webhook if configured) and records structured receipts in `delivery_receipts` (`delivered` vs `outbox_captured`), applying PIN redaction rules on read endpoints.
   - On session close or `POST /api/v1/workflows/runs/{request_id}/closeout`:
     - Terminates active session guards for the run, triggers real credential rotation (`state.rotator`) if configured, closes linked work ticket (`state.ticket_provider`) if `auto_close_ticket=True`, seals Merkle audit event, and stores `closeout_report`.
4. **Live Run-State Endpoint (`GET /api/v1/workflows/{workflow_id}/runs/{request_id}`):**
   - Computes authoritative `node_states: dict[str, NodeRunState]` joining the compiled graph, `JITRequestOut`, live `active_session_guards`, and `single_use` share state, with role-appropriate PIN redaction and `available_actions` per active node.

---

## 7. Verification & Testing Strategy

- **Backend (`pytest` in Python 3.14 Docker):**
  - Compiler tests: legacy 4-node hydration, 2-stage approval compilation, `Criticality >= X` condition inclusion/skipping, `On Deny` routing, cycle/disconnect validation.
  - Execution tests: `ApprovalGroup` 403 enforcement & 2-stage progression (`priya` Stage 1 → `elena` Stage 2 → Approved), pending escalation timer unlocking `escalation_group`, 6-gate fail-closed (`provisioning_status="blocked"` blocking `has_active_approved_grant`) + retry recovery, bundled multi-asset pass minting + single-cookie access to 2 assets + `read_only` enforcement across HTTP HMI / Modbus L7 / SSH WS, PIN masking for non-approver roles, Delivery Outbox capture, close-out rotation + ticket auto-close + Merkle hash, and `GET /api/v1/workflows/{id}/runs/{request_id}`.
- **Frontend (`Vitest` + `tsc --noEmit` + `next build`):**
  - `itilFlowModel.test.ts`: 8-category catalog instantiation, summary rendering, undo/redo, Dagre layout spacing, legacy flow migration, and live `node_states` overlay rendering.
- **Live Browser E2E (`http://localhost:4600/workflows` & `/share/[shareId]`):**
  - Full-bleed readable canvas at `100%` zoom + fullscreen toggle on `1280×800`, dragging ITIL blocks & 2 OT assets, editing Inspector, saving, switching to **Watch Live**, launching a live run → approving Stage 1 (`priya`) & Stage 2 (`elena`) → viewing Delivery Outbox → opening bundled `/share/` portal and switching between Asset 1 (Read-Only HMI) and Asset 2 (Modbus L7 PLC) under one PIN → closing access and watching Close-Out turn green with Merkle seal.

---

## 8. Left to the Builder

- Exact Tailwind utility classes and Lucide icon selections for each of the 8 ITIL categories (matching Airlock's solid dark/light ISA-101 palette).
- Exact keyboard shortcuts (`Ctrl+Z`/`Ctrl+Y` undo/redo, `Delete`/`Backspace` remove selection, `F` fit view, `Esc` exit fullscreen).
- Exact sub-component decomposition under `web/src/components/ops/itil/`.
- Exact PG additive migration helpers in `api/src/onepam/workflows/store.py`, `api/src/onepam/auth/store.py`, and `api/src/onepam/accounts/single_use.py`.
