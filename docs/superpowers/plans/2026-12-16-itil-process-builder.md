# ITIL OT Access Process Builder & Live Execution Studio Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the cramped visual workflow editor with a full-bleed Draw.io-style ITIL OT Access Process Studio (`Design` + `Watch Live` modes) backed by a deterministic Python workflow compiler that executes multi-stage approval-group routing, bundled multi-asset vendor passes, 6-gate prechecks, Delivery Outbox + PIN redaction, and automated close-out.

**Architecture:** The backend compiles typed React Flow `itilNode` graphs into a strongly typed `CompiledWorkflowSpec` stored inside `pam_workflows.graph_json` and uses additive `pam_jit_requests`, `pam_users`, and `pam_guest_shares` columns to execute every v1 ITIL stage without breaking existing contracts. The frontend mounts a full-bleed `@xyflow/react` v12 canvas (`100%` readable default zoom, fullscreen toggle, collapsible Left Library + Right Card Inspector) with a live `Watch Live` overlay driven by `GET /api/v1/workflows/{workflow_id}/runs/{request_id}` and a bundled multi-asset switcher in `/share/[shareId]`.

**Tech Stack:** FastAPI, Python 3.14, PostgreSQL 18 (`asyncpg`), Pydantic v2, Next.js 16, React 19, TypeScript 5.8, `@xyflow/react` v12, `@dagrejs/dagre`, TanStack Query v5, Tailwind CSS 3.4, Radix UI, Vitest, Pytest.

**Spec:** [2026-12-16-itil-process-builder-design.md](file:///d:/Web_Airlock/docs/superpowers/specs/2026-12-16-itil-process-builder-design.md)

## Global Constraints

- **Readable default scale:** Cards must stay `280px–300px` wide with `12px` body / `14px` title text at `95–100%` default zoom on `1280×800`, with a `calc(100vh - 210px)` (floor `680px`) canvas and True Fullscreen toggle (`Esc` exits).
- **Zero decorative blocks:** V1 excludes Business-Hours Calendar and Per-Gateway Idle Auto-Lock; every block in the v1 8-category library executes for real in backend logic.
- **Backward compatibility:** Preserve `JITStatus = Literal["pending", "approved", "denied", "expired", "revoked"]`, legacy `airlockWorkflow`/`flowGate` graphs, and all existing pytest/Vitest suites.
- **Strict RBAC & security hygiene:** Keep `require_permission("jit:decide")` on approvals, prevent self-approval and cross-stage double-approval, mask PINs (`"***"`) for unauthorized roles on list/run reads, and enforce HTTPS + SSRF validation on custom webhook URLs when `production_mode=True`.
- **Air-gap safe:** Zero external CDNs; unconfigured Email/SMS/ChatOps transports capture cleanly as `outbox_captured` in `delivery_receipts` without blocking OT operations.
- **No unrequested git pushes:** Commit locally per task only when requested or keep clean task boundaries; do not `git push` unless explicitly instructed.

## Review Focus

1. **Legacy workflow hydration & zero-node graphs:** Existing seeded workflows (`wf-ot-4eyes`, `wf-prod-jit-2h`, `wf-global-vendor-4eyes`) have legacy `airlockWorkflow` nodes or empty `nodes: []`; compiling and hydrating them must synthesize valid default stages without throwing or dropping `require_dual_approval`/`ttl_minutes` (tested in Tasks 1 & 5).
2. **Cross-stage 4-eyes double-approval bypass:** An `Approver` belonging to both `ot-lead` and `facility-manager` must NOT be able to approve Stage 1 and then also approve Stage 2 of the same request (tested in Task 2).
3. **Bundled multi-asset cross-asset authorization & `read_only` boundary:** A vendor unlocked with a bundled `/share/{shareId}` containing Asset A (`read_only`) and Asset B (`guarded_l7`) must be allowed on both A and B, blocked (`403`) on unbundled Asset C, and blocked (`403`) on mutations to Asset A across HTTPS HMI, Modbus/DNP3 write probe, and SSH WS (tested in Task 3).
4. **PIN leakage to read-only/auditor roles & SSRF on custom SMS webhooks:** `GET /api/v1/jit/requests` and `GET /api/v1/workflows/{id}/runs/{request_id}` called by `SecurityAuditor` or `ReadOnly` must return `"***"` for `verification_code` and redact PINs in `delivery_receipts`; custom `http://169.254.169.254/...` webhook URLs must be rejected when `production_mode=True` (tested in Task 4).
5. **6-gate fail-closed grant leakage:** When `fail_closed_on_gate_error=True` blocks provisioning (`provisioning_status="blocked"`), `WorkflowStore.has_active_approved_grant` must return `False` until `retry-provisioning` succeeds (tested in Task 4).

---

## File Structure

**Backend (Create / Modify):**
- Create: `api/src/onepam/workflows/compiler.py` — Pure `CompiledWorkflowSpec` models, `compile_workflow_graph`, `validate_workflow_graph`, and `sync_workflow_legacy_fields`.
- Create: `api/src/onepam/workflows/run_state.py` — Authoritative live node-state projection (`build_workflow_run_state`) joining compiled graph, `JITRequestOut`, `active_session_guards`, and `single_use` shares with role-based PIN redaction.
- Modify: `api/src/onepam/workflows/models.py` — Additive fields on `JITRequestIn` / `JITRequestOut` (`provisioning_status`, `target_assets`, `current_stage_index`, `stage_approvals`, `delivery_receipts`, `provisioning_report`, `closeout_report`, `step_events`, `escalated_at`).
- Modify: `api/src/onepam/auth/store.py` & `api/src/onepam/auth/rbac.py` — `approval_groups` column & field on users/principals; seed `elena` (`["facility-manager", "ot-security"]`) and `priya` (`Approver`, `["ot-lead"]`).
- Modify: `api/src/onepam/workflows/store.py`, `api/src/onepam/workflows/service.py`, `api/src/onepam/core/factory.py` — Multi-stage approval-group enforcement, criticality condition skipping, pending-approval escalation loop, 6-gate fail-closed + retry, Delivery Outbox + SSRF check, close-out rotation/ticket-close/audit-seal.
- Modify: `api/src/onepam/accounts/single_use.py`, `api/src/onepam/sentinel/session_guard.py`, `api/src/onepam/routes/assets.py`, `api/src/onepam/routes/gateways.py`, `api/src/onepam/routes/terminal_ws.py` — Bundled multi-asset `GuestShareOut`, per-asset `read_only` + `sentinel_mode` enforcement across HTTPS/Modbus/SSH.
- Modify: `api/src/onepam/routes/workflows.py` — `POST /api/v1/workflows/validate`, `GET /api/v1/workflows/{workflow_id}/runs/{request_id}`, `POST /api/v1/workflows/runs/{request_id}/retry-provisioning`, `POST /api/v1/workflows/runs/{request_id}/closeout`, and PIN redaction on list endpoints.
- Create: `api/tests/test_v2_8_itil_process_builder.py` — Full backend compiler, approval-group, escalation, bundled-share, Delivery Outbox, and live run-state tests.

**Frontend (Create / Modify):**
- Create: `web/src/components/ops/itil/itilCatalog.ts` — 8-category ITIL block registry, typed configs, readable summary formatters, and 4 starter templates.
- Create: `web/src/components/ops/itil/itilFlowModel.ts` — Hydration (legacy + ITIL), undo/redo history, Dagre `LR/TB` spacious layout (`290×156`), target-asset bundling, and canvas serialization.
- Create: `web/src/components/ops/itil/ItilNodeCard.tsx` — Large `290px` readable ITIL card component with category header, structured rows, typed handles (`In`, `Next/Approved`, `On Deny/Escalate`), and Watch Live overlays.
- Create: `web/src/components/ops/itil/ItilLibrarySidebar.tsx` — Collapsible `280px` left library (search, 8 accordions, live OT equipment drag list).
- Create: `web/src/components/ops/itil/ItilCardInspector.tsx` — Collapsible `320px` right inspector editing the selected ITIL block or displaying live run-step controls & Delivery Outbox.
- Create: `web/src/components/ops/itil/ItilWatchLiveBar.tsx` — `Design | Watch Live` run selector, inline Launch Live Run form, and live run progress header.
- Modify: `web/src/components/ops/VisualFlowDesigner.tsx` — Full-bleed Draw.io-style studio shell (`680px+`, fullscreen toggle, `75%/100%/Fit`, snap-to-grid, undo/redo, Watch Live polling).
- Modify: `web/src/lib/api.ts` & `web/src/hooks/useAirlockQueries.ts` — New API types & TanStack Query hooks for validate, run-state, retry-provisioning, and closeout.
- Modify: `web/src/app/share/[shareId]/page.tsx` — Bundled multi-asset equipment switcher under one PIN/cookie.
- Modify: `web/src/components/AirlockShell.tsx` — Add `priya` (`Priya · OT Lead`) to the non-production 1-click Demo Role Switcher.
- Create: `web/src/components/ops/itil/__tests__/itilFlowModel.test.ts` — Unit tests covering catalog, undo/redo, legacy hydration, multi-asset bundling, and live run overlay state.

---

### Task 1: Backend ITIL Workflow Graph Compiler & Validator

**Files:**
- Create: `api/src/onepam/workflows/compiler.py`
- Modify: `api/src/onepam/workflows/models.py`
- Modify: `api/src/onepam/workflows/store.py` (`upsert_workflow`)
- Modify: `api/src/onepam/routes/workflows.py` (`POST /api/v1/workflows/validate`)
- Test: `api/tests/test_v2_8_itil_process_builder.py`

**Interfaces:**
- Produces in `api/src/onepam/workflows/compiler.py`:
  - `CompiledIntakeSpec`, `ApprovalStageSpec`, `CompiledWindowSpec`, `CompiledDeliverySpec`, `CompiledAssetTarget`, `CompiledProvisioningSpec`, `NotificationRuleSpec`, `CompiledCloseoutSpec`, `CompiledWorkflowSpec`, `WorkflowValidationResult`
  - `compile_workflow_graph(workflow: WorkflowDefinition) -> CompiledWorkflowSpec`
  - `validate_workflow_graph(workflow: WorkflowDefinition) -> WorkflowValidationResult`
  - `sync_workflow_legacy_fields(workflow: WorkflowDefinition) -> WorkflowDefinition`
- Produces HTTP endpoint: `POST /api/v1/workflows/validate` (`workflows:read`) returning `WorkflowValidationResult`.

- [ ] **Step 1: Write failing compiler & validator tests**

Create `api/tests/test_v2_8_itil_process_builder.py` with tests:
- `test_compile_legacy_workflow_preserves_4eyes_and_ttl`: compiles `WorkflowDefinition(id="wf-ot-4eyes", name="Legacy", zone="ot-scada", ttl_minutes=30, require_dual_approval=True, require_ticket=True, break_glass_auto_rotate=True, nodes=[], edges=[])` and asserts `len(spec.approval_stages) == 1`, `spec.approval_stages[0].quorum == 2`, `spec.intake.require_ticket is True`, `spec.window.default_ttl_minutes == 30`, `spec.closeout.rotate_credentials is True`.
- `test_compile_itil_2stage_multi_asset_and_criticality`: compiles an 8-node `itilNode` graph with Stage 1 (`ot-lead`, `quorum=1`), Condition (`min_criticality=80`), Stage 2 (`facility-manager`, `quorum=1`, `escalation_minutes=10`, `escalation_group="ot-security"`), Target Asset Group (`ast:energy-ems-hmi` `read_only`, `ast:energy-feeder-plc` `guarded_l7`), Delivery (`email`, `sms`), Provisioning (`run_6gate_precheck=True`, `fail_closed_on_gate_error=True`, `sentinel_mode="block"`), `On Deny` notification edge, and Close-Out (`rotate_credentials=True`, `auto_close_ticket=True`). Asserts topological stage order, `min_criticality=80` attached to Stage 2, both target assets compiled, and `on_deny_notification_nodes` populated.
- `test_validate_detects_cycle_and_disconnected_node`: asserts `validate_workflow_graph` returns `valid=False` with cycle error and warning for disconnected node.

- [ ] **Step 2: Run test to verify failure**

Run in Python 3.14 Docker test runner:
`docker run --rm -v d:/Web_Airlock/api:/app -v airlock_pytest_deps:/deps -e PYTHONPATH=/deps:/app/src airlock-api python -m pytest /app/tests/test_v2_8_itil_process_builder.py -v`
Expected: FAIL (`ModuleNotFoundError: No module named 'onepam.workflows.compiler'`).

- [ ] **Step 3: Implement `api/src/onepam/workflows/compiler.py` and wire `upsert_workflow` + `/api/v1/workflows/validate`**

Implement `compile_workflow_graph`, `validate_workflow_graph`, and `sync_workflow_legacy_fields` using topological traversal (Kahn's algorithm) over `workflow.nodes` and `workflow.edges`:
- Detect cycles and unreachable/disconnected nodes cleanly.
- Map `sourceHandle == "deny"` edges to `on_deny_notification_nodes`.
- Map `condition_criticality` nodes onto downstream approval stages (`min_criticality`).
- Fall back gracefully to legacy `WorkflowDefinition` flags when no `itilNode` blocks exist.
- Call `sync_workflow_legacy_fields` inside `WorkflowStore.upsert_workflow` and store `compiled_spec` inside `graph_json` (non-breaking).
- Add `POST /api/v1/workflows/validate` in `api/src/onepam/routes/workflows.py`.

- [ ] **Step 4: Run compiler tests and verify pass**

Run: `docker run --rm -v d:/Web_Airlock/api:/app -v airlock_pytest_deps:/deps -e PYTHONPATH=/deps:/app/src airlock-api python -m pytest /app/tests/test_v2_8_itil_process_builder.py -v`
Expected: PASS (3/3).

---

### Task 2: Backend Approval Groups, Multi-Stage Routing & Escalation Timer

**Files:**
- Modify: `api/src/onepam/auth/store.py` (add `approval_groups` column/field + seed `elena` and `priya`)
- Modify: `api/src/onepam/auth/rbac.py` (include `approval_groups: list[str] = []` on `AuthPrincipal`)
- Modify: `api/src/onepam/workflows/models.py` (add additive fields to `JITRequestIn` and `JITRequestOut`)
- Modify: `api/src/onepam/workflows/store.py` (additive `ALTER TABLE pam_jit_requests`, stage-aware `submit_request_async`, `decide_request_async`, `escalate_overdue_requests`)
- Modify: `api/src/onepam/workflows/service.py` (pass caller `approval_groups`, enforce `require_mfa` when `auth_enforced=True`, handle `intake_break_glass`)
- Modify: `api/src/onepam/core/factory.py` (call `escalate_overdue_requests` inside `_jit_expiry_loop`)
- Test: `api/tests/test_v2_8_itil_process_builder.py`

**Interfaces:**
- Consumes: `compile_workflow_graph` from Task 1.
- Produces:
  - `AuthPrincipal.approval_groups: list[str]` and `UserOut.approval_groups: list[str]`
  - Demo user `priya` (`role="Approver"`, `approval_groups=["ot-lead"]`, password `DEFAULT_DEMO_USER_PASSWORD`) alongside `elena` (`approval_groups=["facility-manager", "ot-security"]`)
  - `WorkflowStore.escalate_overdue_requests(now_ts: float | None = None) -> list[JITRequestOut]`
  - Additive `JITRequestOut` fields: `target_assets`, `current_stage_index`, `stage_approvals`, `provisioning_status`, `provisioning_report`, `delivery_receipts`, `closeout_report`, `step_events`, `escalated_at`.

- [ ] **Step 1: Write failing tests for approval groups, 2-stage routing, cross-stage double-approval, criticality condition, and escalation timer**

Append to `api/tests/test_v2_8_itil_process_builder.py`:
- `test_two_stage_approval_group_routing_and_no_double_approve`:
  - Submits a JIT request against a 2-stage flow (`Stage 1: ot-lead`, `Stage 2: facility-manager`).
  - Asserts `elena` (`facility-manager` only) gets `PermissionError` / `403` on Stage 1.
  - Asserts `priya` (`ot-lead`) succeeds on Stage 1, advancing `current_stage_index == 1` while `status == "pending"`.
  - Asserts an approver in BOTH groups who approved Stage 1 gets rejected on Stage 2 (no cross-stage self-doubling).
  - Asserts `elena` succeeds on Stage 2 and transitions `status == "approved"`.
- `test_criticality_condition_skips_stage2_for_low_criticality_asset`: asserts asset with `criticality=50` skips Stage 2 (`min_criticality=80`) and approves after Stage 1, while `criticality=90` requires Stage 2.
- `test_pending_approval_escalation_unlocks_escalation_group`: advances timestamp past `escalation_minutes`, runs `escalate_overdue_requests`, asserts `escalated_at` is set, `step_events` records `escalated`, and a user in `escalation_group` (`ot-security`) can now approve Stage 1.
- `test_require_mfa_enforced_when_auth_enforced`: asserts `auth_enforced=True` + `mfa_verified=False` raises `PermissionError` when `intake.require_mfa=True`, while `auth_enforced=False` records `demo_bypass` in `step_events`.

- [ ] **Step 2: Run tests to verify failure**

Run pytest on `api/tests/test_v2_8_itil_process_builder.py` — Expected: FAIL.

- [ ] **Step 3: Implement Approval Groups, multi-stage persistence/enforcement, and escalation timer**

- Add `approval_groups JSONB NOT NULL DEFAULT '[]'::jsonb` to `pam_users` in `AUTH_SCHEMA_STATEMENTS`, hydrate on `UserOut` & `AuthPrincipal`, seed `elena` with `["facility-manager", "ot-security"]` and `priya` (`Approver`) with `["ot-lead"]`.
- Add additive columns to `pam_jit_requests` in `WORKFLOW_SCHEMA_STATEMENTS` (`ALTER TABLE pam_jit_requests ADD COLUMN IF NOT EXISTS ...`) and hydrate in `_row_to_jit_request` / `persist_request`.
- Update `submit_request_async` to compile the workflow, evaluate `min_criticality` against resolved target asset criticality (from `asset_store`), initialize `stage_approvals`, clamp `ttl_minutes` to `window.max_ttl_minutes`, and append intake `step_events`.
- Update `decide_request_async` to validate active stage `approval_groups` (allowing `SystemAdmin` `*` or `escalation_group` when escalated), reject duplicate approvers across stages, advance `current_stage_index`, and record `On Deny` step event on denial.
- Add `escalate_overdue_requests` and hook it into `_jit_expiry_loop` in `api/src/onepam/core/factory.py`.

- [ ] **Step 4: Run tests and verify pass**

Run pytest on `api/tests/test_v2_8_itil_process_builder.py` + `api/tests/test_v2_7_ops_ux_and_labs.py` + `api/tests/test_v2_2_0_admin_and_setup.py`.
Expected: ALL PASS.

---

### Task 3: Backend Bundled Multi-Asset Shares & Gateway `read_only` / `sentinel_mode` Enforcement

**Files:**
- Modify: `api/src/onepam/accounts/single_use.py` (`GuestShareOut`, `issue_guest_share_async`, PG schema `bundled_assets`, `sentinel_mode`)
- Modify: `api/src/onepam/sentinel/session_guard.py` (`sentinel_mode: Literal["observe", "soft_freeze", "block"] = "soft_freeze"`, `allowed_asset_modes: dict[str, str]`)
- Modify: `api/src/onepam/routes/assets.py` (`join_guest_share`, `get_vendor_share_session`, asset check for bundled shares)
- Modify: `api/src/onepam/routes/gateways.py` (`_resolve_ot_proxy_principal` bundled-asset lookup + `guard.read_only` on HTTPS HMI & Modbus/DNP3 write probe)
- Modify: `api/src/onepam/routes/terminal_ws.py` (block terminal command input when `guard.read_only` is True)
- Test: `api/tests/test_v2_8_itil_process_builder.py`

**Interfaces:**
- Consumes: `CompiledAssetTarget` from Task 1.
- Produces:
  - `GuestShareOut.bundled_assets: list[dict[str, Any]]` (each `{asset_id, asset_name, zone, protocol, access_mode}`) and `GuestShareOut.sentinel_mode: str`
  - `issue_guest_share_async(..., bundled_assets=..., sentinel_mode=...)`
  - `GET /api/v1/single-use/shares/{share_id}/session` returns `bundled_assets` and per-asset `access_mode`
  - `SessionGuardStateMachine.sentinel_mode` & `SessionGuardStateMachine.is_asset_read_only(asset_id: str) -> bool`.

- [ ] **Step 1: Write failing tests for bundled multi-asset shares, single-cookie switching, and cross-gateway `read_only` / `sentinel_mode` enforcement**

Append to `api/tests/test_v2_8_itil_process_builder.py`:
- `test_bundled_multi_asset_share_single_cookie_and_acl`:
  - Issues one share bundling Asset A (`read_only`) and Asset B (`guarded_l7`).
  - Joins once with 6-digit PIN (`airlock_vendor_token` cookie set once).
  - Asserts `GET /api/v1/single-use/shares/{id}/session` lists both bundled assets.
  - Asserts proxy GET succeeds for Asset A and Asset B, fails `403` for unbundled Asset C, and POST mutation to Asset A returns `403` (`read_only`).
- `test_sentinel_mode_observe_vs_block`: asserts `SessionGuardStateMachine` with `sentinel_mode="observe"` logs high-risk command without freezing, while `sentinel_mode="block"` transitions immediately to `EMERGENCY_STOP`.

- [ ] **Step 2: Run tests to verify failure**

Run pytest on `api/tests/test_v2_8_itil_process_builder.py` — Expected: FAIL.

- [ ] **Step 3: Implement bundled shares and gateway enforcement**

- Add `bundled_assets JSONB NOT NULL DEFAULT '[]'::jsonb` and `sentinel_mode TEXT NOT NULL DEFAULT 'soft_freeze'` to `pam_guest_shares` (`ADD COLUMN IF NOT EXISTS`) and `GuestShareOut`.
- Update `join_guest_share` to store `allowed_asset_modes` and `sentinel_mode` on `SessionGuardStateMachine`.
- Update `_resolve_ot_proxy_principal` (`routes/gateways.py`) and Modbus/DNP3 write probe endpoint to authorize any `asset_id` in the share's `bundled_assets` and check `guard.is_asset_read_only(asset_id)` (HTTP `403` on writes).
- Update `routes/terminal_ws.py` to return a clear read-only block notice and reject command dispatch when `guard.is_asset_read_only(asset_id)` is True.

- [ ] **Step 4: Run tests and verify pass**

Run pytest on `api/tests/test_v2_8_itil_process_builder.py` + `api/tests/test_v2_1_1_p0_rdp_and_acl.py` + `api/tests/test_v2_7_ops_ux_and_labs.py`.
Expected: ALL PASS.

---

### Task 4: Backend 6-Gate Precheck, Delivery Outbox + PIN Redaction, Close-Out & Live Run-State API

**Files:**
- Create: `api/src/onepam/workflows/run_state.py`
- Modify: `api/src/onepam/workflows/service.py` (`provision_approved_request`, `dispatch_delivery_outbox`, `closeout_jit_request`, SSRF webhook helper, PIN redaction helper)
- Modify: `api/src/onepam/workflows/store.py` (`has_active_approved_grant` checks `provisioning_status != "blocked"`)
- Modify: `api/src/onepam/routes/workflows.py` (wire provisioning on final approval, PIN redaction on list endpoints, add `GET /api/v1/workflows/{workflow_id}/runs/{request_id}`, `POST /api/v1/workflows/runs/{request_id}/retry-provisioning`, `POST /api/v1/workflows/runs/{request_id}/closeout`)
- Test: `api/tests/test_v2_8_itil_process_builder.py`

**Interfaces:**
- Consumes: Task 1 compiler, Task 2 stages, Task 3 bundled shares.
- Produces HTTP endpoints:
  - `GET /api/v1/workflows/{workflow_id}/runs/{request_id}` (`workflows:read`) → `WorkflowRunStateOut(request, compiled_spec, node_states, active_sessions, delivery_receipts)`
  - `POST /api/v1/workflows/runs/{request_id}/retry-provisioning` (`jit:decide`) → `JITRequestOut`
  - `POST /api/v1/workflows/runs/{request_id}/closeout` (`jit:decide` or `sessions:connect`) → `JITRequestOut`

- [ ] **Step 1: Write failing tests for 6-gate fail-closed + retry, Delivery Outbox + PIN redaction + SSRF, close-out automation, and live run-state**

Append to `api/tests/test_v2_8_itil_process_builder.py`:
- `test_6gate_fail_closed_blocks_grant_and_retry_recovers`: simulates failing 6-gate check with `fail_closed_on_gate_error=True`; asserts `status == "approved"`, `provisioning_status == "blocked"`, `issued_share_id == ""`, `has_active_approved_grant(...) is False`; then runs `retry-provisioning` with passing probe and asserts `provisioning_status == "passed"` and bundled pass minted.
- `test_delivery_outbox_capture_pin_redaction_and_ssrf_guard`:
  - Approves a flow with `delivery_email_pin` + `delivery_sms_code`; asserts `delivery_receipts` records structured `outbox_captured` receipts.
  - Calls `GET /api/v1/jit/requests` and `GET /api/v1/workflows/{id}/runs/{req_id}` as `SecurityAuditor` and asserts `verification_code == "***"` and PIN redacted in `delivery_receipts`, while `Approver` sees the actual 6-digit PIN.
  - Asserts `production_mode=True` rejects `http://169.254.169.254/latest` in `sms_webhook_url`.
- `test_closeout_rotates_closes_ticket_and_seals_audit`: calls `POST /api/v1/workflows/runs/{id}/closeout`; asserts active guard popped, rotation job queued, linked built-in work ticket transitioned to `closed`, and `closeout_report["audit_event_hash"]` populated.
- `test_live_run_state_maps_every_node_status`: calls `GET /api/v1/workflows/{id}/runs/{req_id}` at pending, approved/active, and closed phases and asserts `node_states[node_id].status` transitions `waiting -> active -> completed` with accurate `available_actions`.

- [ ] **Step 2: Run tests to verify failure**

Run pytest on `api/tests/test_v2_8_itil_process_builder.py` — Expected: FAIL.

- [ ] **Step 3: Implement `run_state.py`, provisioning/delivery/close-out service functions, and routes**

- Implement `provision_approved_request` (runs real 6-gate check via `test_access_path` when enabled, mints bundled pass via Task 3 `issue_guest_share_async` for both external `vendor_email` and internal operator requester passes, dispatches Email/ChatOps/SMS webhook with SSRF validation in `production_mode`, records `delivery_receipts`).
- Implement `redact_request_for_principal(req, principal)` masking `verification_code` and receipt PINs when caller is not `SystemAdmin`, `Approver`, or `req.requester`.
- Implement `closeout_jit_request` (terminates active guards for the run's share/assets, triggers `state.rotator`, closes linked ticket via `state.ticket_provider`, appends Merkle audit event).
- Implement `build_workflow_run_state` in `api/src/onepam/workflows/run_state.py` returning per-node live `status`, `badge`, `detail`, `timestamp`, `metrics`, and `available_actions`.

- [ ] **Step 4: Run full backend test suite and verify pass**

Run pytest across `test_v2_8_itil_process_builder.py`, `test_v2_7_ops_ux_and_labs.py`, `test_v2_2_0_admin_and_setup.py`, and `test_v2_1_1_p0_rdp_and_acl.py`.
Expected: ALL PASS.

---

### Task 5: Frontend ITIL 8-Category Catalog, Flow Model, Undo/Redo, Layout & API Hooks

**Files:**
- Create: `web/src/components/ops/itil/itilCatalog.ts`
- Create: `web/src/components/ops/itil/itilFlowModel.ts`
- Modify: `web/src/lib/api.ts` (additive types & functions: `validateWorkflow`, `fetchWorkflowRunState`, `retryWorkflowProvisioning`, `closeoutWorkflowRun`, bundled share fields)
- Modify: `web/src/hooks/useAirlockQueries.ts` (`useWorkflowRunStateQuery`, `useValidateWorkflowMutation`, `useRetryProvisioningMutation`, `useCloseoutRunMutation`)
- Test: `web/src/components/ops/itil/__tests__/itilFlowModel.test.ts`

**Interfaces:**
- Produces in `itilCatalog.ts`:
  - `ItilCategory` (`"initiation" | "approval" | "window" | "delivery" | "target" | "provisioning" | "notification" | "closeout"`)
  - `ITIL_CATEGORIES`, `ITIL_BLOCK_CATALOG` (all v1 executable blocks, zero v1.1 deferred blocks), `ITIL_STARTER_TEMPLATES` (4 templates)
  - `summarizeItilNode(data: ItilNodeData): Array<{ label: string; value: string }>`
- Produces in `itilFlowModel.ts`:
  - `ItilNodeData`, `FlowHistoryState`, `pushFlowHistory`, `undoFlowHistory`, `redoFlowHistory`
  - `applyItilDagreLayout(nodes, edges, direction: "LR" | "TB")` (`nodeWidth: 290`, `nodeHeight: 156`, `nodesep: 64`, `ranksep: 110`)
  - `hydrateItilCanvasFromWorkflow(workflow, assets)` (handles both `itilNode` and legacy `airlockWorkflow`/`flowGate`)
  - `appendAssetToTargetNode(nodes, targetNodeId, asset)`
  - `serializeItilCanvasToWorkflow(workflowMeta, nodes, edges)`.

- [ ] **Step 1: Write failing Vitest unit tests in `web/src/components/ops/itil/__tests__/itilFlowModel.test.ts`**

Test:
- All 8 ITIL categories exist in `ITIL_CATEGORIES` and no deferred `window_business_hours` or `window_idle_guard` blocks appear in `ITIL_BLOCK_CATALOG`.
- All 4 `ITIL_STARTER_TEMPLATES` hydrate cleanly with non-overlapping Dagre coordinates (`>= 290px` horizontal clearance in `LR` mode).
- Legacy `wf-ot-4eyes` workflow hydrates cleanly into readable `itilNode` cards without losing `ttl_minutes`, `require_dual_approval`, or `break_glass_auto_rotate`.
- `appendAssetToTargetNode` deduplicates assets and sets sensible default `access_mode` (`read_only` for HTTP HMI, `guarded_l7` for Modbus/DNP3, `recorded_ssh` for SSH).
- `pushFlowHistory` / `undoFlowHistory` / `redoFlowHistory` caps at 25 entries and restores snapshots cleanly.

- [ ] **Step 2: Run Vitest to verify failure**

Run: `cd d:\Web_Airlock\web; npx vitest run src/components/ops/itil/__tests__/itilFlowModel.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `itilCatalog.ts`, `itilFlowModel.ts`, `api.ts` endpoints, and `useAirlockQueries.ts` hooks**

Implement exact interfaces above matching backend schemas from Tasks 1–4.

- [ ] **Step 4: Run Vitest & `tsc --noEmit` to verify pass**

Run: `cd d:\Web_Airlock\web; npx tsc --noEmit && npx vitest run src/components/ops/itil/__tests__/itilFlowModel.test.ts`
Expected: PASS (exit 0).

---

### Task 6: Frontend Draw.io-Style Full-Bleed Studio UI, Large Readable Cards, Collapsible Library & Card Inspector

**Files:**
- Create: `web/src/components/ops/itil/ItilNodeCard.tsx`
- Create: `web/src/components/ops/itil/ItilLibrarySidebar.tsx`
- Create: `web/src/components/ops/itil/ItilCardInspector.tsx`
- Modify: `web/src/components/ops/VisualFlowDesigner.tsx` (assemble full-bleed studio with Design mode controls, fullscreen, zoom presets `75%/100%/Fit`, `LR/TB`, snap-to-grid, undo/redo, validation banner, keyboard shortcuts)

**Interfaces:**
- Consumes: `itilCatalog.ts`, `itilFlowModel.ts` from Task 5.
- Produces: upgraded `<VisualFlowDesigner />` exported at the existing import path `web/src/components/ops/VisualFlowDesigner.tsx`.

- [ ] **Step 1: Implement `ItilNodeCard.tsx`**

Build a large, crisp `w-[290px]` React Flow custom node (`type: "itilNode"`):
- `32px` colored category header bar with icon, step label, and category pill (`11px` uppercase).
- `14px` bold title + up to 3 `12px` structured key-value summary rows (never truncated into unreadable blur).
- Typed handles: left target (`In`), right primary source (`Next` / `Approved`), and bottom secondary source (`id="deny"`, labeled `Deny / Escalate`) on Approval and Condition cards.
- Live status overlay slot (`completed`, `active`, `waiting`, `escalated`, `blocked`, `denied`, `skipped`) + quick hover Duplicate/Delete buttons in Design mode.

- [ ] **Step 2: Implement `ItilLibrarySidebar.tsx` and `ItilCardInspector.tsx`**

- `ItilLibrarySidebar`: collapsible (`280px` ↔ `40px` rail), search box, 8 collapsible ITIL category accordions with colored dots, draggable + click-to-add cards, and searchable Live OT Equipment list with live reachability dots + `+ Add Equipment` trigger.
- `ItilCardInspector`: collapsible (`320px`), auto-opens on card selection; clean category-specific form controls for all 8 ITIL block types (Approval Group checkboxes `ot-lead`/`facility-manager`/`ot-security`, quorum, escalation timer, criticality threshold, TTL cap, Delivery channels + SMS webhook, Target Assets multi-device picker with per-asset `access_mode` selector, 6-gate precheck + sentinel mode, Notifications triggers, Close-Out toggles).

- [ ] **Step 3: Upgrade `VisualFlowDesigner.tsx` to full-bleed Draw.io-style canvas**

- Minimum height `min-h-[680px] h-[calc(100vh-210px)]`, True Fullscreen mode (`fixed inset-0 z-50 bg-canvas`, `Esc` exits).
- Default viewport sets readable `0.95` zoom focused on the first stage (never squashed to `25%`), with toolbar buttons for `75%`, `100%`, `Fit`, `LR / TB`, `Snap Grid`, `Undo / Redo`, `Auto-Layout`, `Validate`, `Fullscreen`, and `Save Flow`.
- Supports dropping an equipment item directly onto a `target_asset_group` node (appending it to the bundle) OR onto empty canvas (creating a new Target Assets card).
- Keyboard shortcuts: `Ctrl+Z` / `Ctrl+Y`, `Delete`/`Backspace` on selected node/edge, `Esc` exit fullscreen.

- [ ] **Step 4: Run `tsc --noEmit` and Vitest suite**

Run: `cd d:\Web_Airlock\web; npx tsc --noEmit && npm test`
Expected: ALL PASS.

---

### Task 7: Frontend `Watch Live` Canvas Mode, Bundled `/share/[shareId]` Switcher, Demo Role `priya`, Docker Rebuild & Live E2E Verification

**Files:**
- Create: `web/src/components/ops/itil/ItilWatchLiveBar.tsx`
- Modify: `web/src/components/ops/VisualFlowDesigner.tsx` (integrate `Design | Watch Live` mode, 2s run-state polling, live Delivery Outbox & 1-click Approve/Deny/Retry/Pause/Close/Close-Out card inspector actions)
- Modify: `web/src/app/share/[shareId]/page.tsx` (render Bundled Multi-Asset Equipment Switcher under 1 PIN/cookie + per-asset Read-Only / Guarded L7 badge)
- Modify: `web/src/components/AirlockShell.tsx` (add `priya` — `Priya · OT Lead (Stage 1 Approver)` to `DEMO_ROLE_OPTIONS` for instant 2-stage demos)

**Interfaces:**
- Consumes: Task 4 backend endpoints, Task 5 hooks, Task 6 studio.

- [ ] **Step 1: Implement `ItilWatchLiveBar.tsx` and wire `Watch Live` mode into `VisualFlowDesigner.tsx`**

- Prominent `Design | Watch Live` toggle in the top toolbar.
- In `Watch Live`:
  - Select any existing JIT request for the workflow OR click **Launch Live Run** (inline form pre-filled from the flow's target assets, selectable TTL clamped to `max_ttl_minutes`, work ticket, vendor email/phone).
  - Polls `useWorkflowRunStateQuery(workflowId, requestId)` every `2000ms` and overlays `node_states` live onto every card and traversed edge (emerald for completed, pulsing orange for active/waiting, red for blocked/denied).
  - Right drawer in Watch Live displays active step details, **Delivery Outbox** receipts (Email/SMS/Portal link + 6-digit PIN + Copy Invite + Open Vendor Portal), live session countdown/commands, and 1-click **Approve / Deny / Switch to Stage 1 or Stage 2 Demo Approver / Retry Provisioning / Pause / Close Access Now / Complete Close-Out**.

- [ ] **Step 2: Upgrade `web/src/app/share/[shareId]/page.tsx` with Bundled Multi-Asset Switcher and add `priya` to `AirlockShell.tsx`**

- When `session.bundled_assets` has 2+ devices, render a clean top Equipment Switcher bar (`Asset 1 · Read-Only HMI`, `Asset 2 · Guarded Modbus L7`) so the vendor switches devices inside the same unlocked portal under one cookie.
- Add `{ username: "priya", shortLabel: "Priya · OT Lead", fullLabel: "Priya — OT Lead (Stage 1 Approver)", defaultPassword: "OTLead!2026" }` to `DEMO_ROLE_OPTIONS` in `AirlockShell.tsx`.

- [ ] **Step 3: Run full frontend & backend test suites and rebuild Docker (`api` + `web`)**

- Frontend: `cd d:\Web_Airlock\web; npx tsc --noEmit && npm test`
- Backend: Python 3.14 Docker pytest on `test_v2_8_itil_process_builder.py`, `test_v2_7_ops_ux_and_labs.py`, `test_v2_2_0_admin_and_setup.py`, `test_v2_1_1_p0_rdp_and_acl.py`
- Docker rebuild: `docker compose -p airlock -f d:\Web_Airlock\docker\docker-compose.yml -f d:\Web_Airlock\docker\docker-compose.lab.yml --env-file d:\Web_Airlock\docker\.env up -d --build --no-deps api web`
- Verify `docker ps --filter "health=unhealthy"` returns empty.

- [ ] **Step 4: Live Chromium E2E Verification (`http://localhost:4600`)**

Verify end-to-end in live Chromium:
1. Open `/workflows`: confirm full-bleed readable canvas at `~100%` zoom, collapsible Library & Inspector, Fullscreen toggle, and dragging/editing ITIL blocks + 2 OT assets (`EMS HMI` Read-Only + `Feeder PLC` Guarded L7).
2. Save the 2-stage flow, switch to **Watch Live**, click **Launch Live Run** with a work ticket & vendor email.
3. Verify `elena` is rejected on Stage 1 (`ot-lead`), switch to `priya` (`OT Lead`) → click **Approve** on Stage 1 → switch to `elena` (`Facility Manager`) → click **Approve** on Stage 2 → watch Provisioning (6-gate) and Delivery Outbox light up green with `/share/` link + 6-digit PIN.
4. Open the bundled `/share/{shareId}` link, unlock with the 6-digit PIN, switch between Asset 1 (live SCADA HMI Read-Only) and Asset 2 under the single cookie.
5. Return to **Watch Live** → click **Complete Close-Out** → confirm session closes, ticket closes, rotation job queues, and Close-Out card turns green with Merkle hash.
