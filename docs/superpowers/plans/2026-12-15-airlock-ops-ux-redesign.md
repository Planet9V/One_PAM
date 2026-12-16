# Eigenia Airlock — Facility Operations UX, Visual Access Flow & Multi-Sector Demo Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redesign Eigenia Airlock's operator console into a calm, high-contrast operational UI with a visual drag-and-drop access flow designer and inline equipment onboarding, live open-access visualization with ticket matching and real-time vendor activity monitoring, client-sector lab profile switching with per-sector interactive tours, and 100% live-verified lab and protocol connections.

**Architecture:** Keep all working FastAPI PAM, lab, protocol gateway, and Malcolm SIEM backend infrastructure intact while adding three narrow backend enhancements (a built-in `manufacturing_chemical_briefing` lab profile, demo-only virtual-lab zone seeding, and strictly scoped `airlock_vendor_token` HTTP proxy auth for single-asset HMI access). Rebuild the Next.js frontend visual foundation around solid operational surfaces and a collapsible left sidebar shell, centered on three focused new operational modules: `VisualFlowDesigner` + `AddEquipmentDrawer` (`@xyflow/react`), `LiveOpenAccessMonitor` + `LabConnectionMatrix`, and `ClientLabSwitcher` + `GrantVendorAccessDrawer` + `GuidedDemoTour`.

**Tech Stack:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v3, `@xyflow/react` + `@dagrejs/dagre`, Radix UI, TanStack React Query, Lucide React, Vitest; FastAPI, Python 3.14, Pytest; Docker Compose (Airlock + 5 Virtual OT Labs + Malcolm SIEM).

**Spec:** [docs/superpowers/specs/2026-12-15-airlock-ops-ux-redesign-design.md](file:///d:/Web_Airlock/docs/superpowers/specs/2026-12-15-airlock-ops-ux-redesign-design.md)

## Global Constraints

- Preserve all existing uncommitted backend, Malcolm SIEM, and full-lab script additions (`api/`, `docker/malcolm/`, `scripts/`); only make additive targeted backend updates specified in Task 1.
- Never weaken production RBAC (`AIRLOCK_PRODUCTION_MODE=true`) or separation of duties (`approver != requester`); demo-user multi-lab zones apply strictly when `AIRLOCK_SEED_DEMO_USERS=true`.
- Loading a client profile in `ClientLabSwitcher` calls `load_lab_profile` only — never `POST /api/v1/packs/activate` (which wipes active lab assets and seeds unreachable placeholder IPs).
- Every lab health indicator, asset reachability latency, open-access badge, live activity feed line, and tour completion check must read real backend state — zero mocked/hardcoded green checkmarks.
- Keep all 26 `AirlockSection` routes reachable and RBAC-gated, preserve 6-locale selector (`en/nl/de/fr/it/es`) and light/dark theme toggle, and avoid `git commit`/`git push` unless explicitly requested.

## Review Focus

1. **Vendor-scoped HTTP proxy isolation:** A valid `airlock_vendor_token` for `asset_A` must succeed on `/api/v1/proxy/ot/asset_A/...`, fail with `403` on `/api/v1/proxy/ot/asset_B/...`, fail with `410` once revoked or expired, and fail with `423` on mutating requests while Soft-Frozen (pinned in Task 1).
2. **Solo-presenter 4-eyes separation of duties:** Submitting a JIT request as `admin` and attempting self-approval must never surface an unhandled error; UI must detect `req.requester === principal.username`, disable self-approve with a plain-English reason, and offer a demo-only *"Switch to Elena (2nd Approver)"* action (pinned in Task 6).
3. **Drag-and-drop flow round-trip serialization:** Moving/wiring/toggling nodes in `VisualFlowDesigner` and saving via `useUpsertWorkflowMutation` must preserve valid `WorkflowDefinition` (`nodes`, `edges`, `ttl_minutes`, `require_ticket`, `require_dual_approval`, `require_mfa_step_up`, `break_glass_auto_rotate`) and reload identically without losing custom positions (pinned in Task 5).
4. **Zero-session & offline-lab honesty:** When zero vendor sessions are open, `OperationsHome` must render *"All Facility Airlocks Closed · 0 Standing Access"* without auto-spawning hidden demo sessions; when a lab container is down or unreachable, `LabConnectionMatrix` must render an explicit amber/red offline badge rather than green (pinned in Task 6).
5. **Unmatched or missing Work Ticket highlighting:** An active session or pending approval without a linked `ticket_ref` must clearly display an amber *"No Work Ticket Linked"* warning alongside ticket-matched entries so monitors/approvers spot unlinked access immediately (pinned in Task 6).

---

### Task 1: Backend Lab Profile, Demo-Only Multi-Lab Zones & Vendor-Scoped HMI Proxy Auth

**Files:**
- Modify: `api/src/onepam/labs/catalog.py:909-988`
- Modify: `api/src/onepam/auth/store.py:141-175`
- Modify: `api/src/onepam/routes/gateways.py:120-180`
- Test: `api/tests/test_v2_7_ops_ux_and_labs.py`

**Interfaces:**
- Consumes: `verify_token` (`onepam.auth.tokens`), `get_current_principal` / `has_permission` (`onepam.auth.rbac`), `LabConfigProfile` / `LabProfileLabEntry` (`onepam.labs.catalog`).
- Produces:
  - Built-in lab profile `id="manufacturing_chemical_briefing"` in `BUILTIN_LAB_PROFILES`.
  - Expanded demo-only zone list `DEMO_LAB_ZONES` on `DEMO_USERS` (`elena`, `marcus`, `dana`, `sam`).
  - Helper `_resolve_ot_proxy_principal(asset_id: str, request: Request, state: AirlockState) -> Principal` in `api/src/onepam/routes/gateways.py` allowing scoped `airlock_vendor_token` HTTP access strictly to its authorized `asset_id`.

- [ ] **Step 1: Write the failing backend tests in `api/tests/test_v2_7_ops_ux_and_labs.py`**

Create `api/tests/test_v2_7_ops_ux_and_labs.py` asserting:
1. `test_manufacturing_chemical_briefing_profile_registered`: `"manufacturing_chemical_briefing"` exists in `BUILTIN_LAB_PROFILES`, activates `"grfics_chemical_plant"` with `preset_id="nominal_reactor"`, and keeps the other 4 labs inactive.
2. `test_demo_users_cover_virtual_lab_zones`: `elena`, `marcus`, and `dana` in `DEMO_USERS` include `"ot-energy-ems"`, `"ot-water-wtp"`, `"ot-transit-rail"`, `"ot-grfics-plant"`, `"ot-scada"`, `"ot-substation"`, `"ot-dmz"`, `"ot-historian"`.
3. `test_vendor_token_allows_authorized_asset_and_blocks_other_assets_and_frozen_or_revoked`:
   - Using FastAPI `TestClient` against the app with a mocked `https_ot_proxy.forward` returning HTTP 200:
   - Issue a guest share for `"ast:water-wtp-hmi"`, join with PIN to receive the `airlock_vendor_token` cookie.
   - `GET /api/v1/proxy/ot/ast:water-wtp-hmi/api/status` with ONLY `airlock_vendor_token` cookie returns `200`.
   - `GET /api/v1/proxy/ot/ast:energy-ems-hmi/api/status` with the same cookie returns `403`.
   - Soft-freeze the vendor guard (`vendor-{share_id}`): `POST /api/v1/proxy/ot/ast:water-wtp-hmi/api/control` returns `423`.
   - Revoke the share: `GET /api/v1/proxy/ot/ast:water-wtp-hmi/api/status` returns `410`.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd api && uv run pytest tests/test_v2_7_ops_ux_and_labs.py -v` (or `.venv\Scripts\pytest` if `uv` isn't on PATH)
Expected: FAIL (profile missing, demo zones missing, vendor HTTP proxy returns 401/403).

- [ ] **Step 3: Add `manufacturing_chemical_briefing` to `BUILTIN_LAB_PROFILES` in `api/src/onepam/labs/catalog.py`**

Append a `LabConfigProfile` entry with `id="manufacturing_chemical_briefing"`, `name="Manufacturing & Chemical Process Briefing (GRFICSv3 Reactor + EWS)"`, activating `"grfics_chemical_plant"` (`preset_id="nominal_reactor"`), `builtin=True`.

- [ ] **Step 4: Expand demo-only zones in `api/src/onepam/auth/store.py`**

Define `DEMO_LAB_ZONES = ["ot-scada", "eu-prod", "ot-energy-ems", "ot-water-wtp", "ot-transit-rail", "ot-grfics-plant", "ot-substation", "ot-dmz", "ot-historian"]` and assign it to `elena`, `marcus`, `dana`, and `sam` inside `DEMO_USERS`. Also when `AIRLOCK_SEED_DEMO_USERS` is true during `seed_defaults` / DB bootstrap, ensure existing demo rows created with only `["ot-scada", "eu-prod"]` inherit the lab zones cleanly without affecting non-demo accounts or production mode.

- [ ] **Step 5: Implement `_resolve_ot_proxy_principal` in `api/src/onepam/routes/gateways.py`**

Replace the `Depends(require_permission("assets:read"))` parameter on `proxy_ot_web_console` with `_resolve_ot_proxy_principal(asset_id, request, state)`:
- If `Authorization` header or `airlock_session` cookie is present (or `not state.settings.auth_enforced` with no `airlock_vendor_token`), resolve via `get_current_principal` and check `has_permission(principal.role, "assets:read", zones=principal.zones)`.
- Otherwise, read `airlock_vendor_token` cookie, validate via `verify_token`, require `claims.role == "VendorGuest"` and `claims.sub.startswith("vendor:")`, load `share` + `guard = state.active_session_guards.get(f"vendor-{share_id}")`, return `410` if missing/revoked/expired or `guard.phase == "EMERGENCY_STOP"`, return `403` if `share.session_id != asset_id`, return `423` if `request.method.upper() in _MUTATING_HTTP_METHODS and guard and guard.frozen`, and return a `Principal(username=share.vendor_email, role="VendorGuest", zones=[asset_zone], mfa_verified=True, authenticated=True)`. Also ensure mutating vendor requests respect `asset.read_only` (returning `403` if read-only) while allowing non-read-only supervised vendor actions when unfrozen.

- [ ] **Step 6: Run backend tests to verify they pass**

Run: `cd api && uv run pytest tests/test_v2_7_ops_ux_and_labs.py tests/test_v2_2_0_admin_and_setup.py -v`
Expected: PASS (all tests green).

---

### Task 2: Clean Operational Design System Reset & Shared Primitives

**Files:**
- Modify: `web/src/app/globals.css:7-185`
- Modify: `web/src/components/ui/card.tsx:1-52`
- Modify: `web/src/components/shared/AirlockPanel.tsx`
- Modify: `web/src/components/shared/SectionTabs.tsx:1-42`
- Modify: `web/src/components/airlock/EigeniaCard.tsx`

**Interfaces:**
- Produces: Clean solid surface primitives (`Card`, `CardHeader`, `CardTitle`, `CardDescription`, `CardContent`, `CardFooter`, `AirlockPanel`, `SectionTabs`, `EigeniaCard`) with zero backdrop blur, zero chamfered clip-paths, and crisp light/dark contrast.

- [ ] **Step 1: Inspect `AirlockPanel.tsx` and `EigeniaCard.tsx` before editing**

Read both files to confirm exact prop signatures so no consumers break.

- [ ] **Step 2: Refine operational design tokens in `web/src/app/globals.css`**

Tune dark-mode surface elevation tokens (`--bg-canvas: #0E1116`, `--bg-surface: #151921`, `--bg-subtle: #1B202A`, `--bg-input: #1E2430`, `--border-hairline: #262C38`, `--border-subtle: #1D222C`) and light-mode tokens (`--bg-canvas: #F8F7F4`, `--bg-surface: #FFFFFF`, `--bg-subtle: #F2F0EB`, `--border-hairline: #E5E1D8`). Keep `.ws-hud-glass` / `.ws-sheet-glass` mapped cleanly to solid elevated surfaces (`background: var(--bg-surface); border: 1px solid var(--border-hairline); box-shadow: var(--shadow-card);`) and neutralize `.ws-chamfer` (`clip-path: none`) as a safe fallback for any untouched deep admin component still referencing those classes.

- [ ] **Step 3: Update `Card`, `AirlockPanel`, `SectionTabs`, and `EigeniaCard`**

- `web/src/components/ui/card.tsx`: Solid `rounded-lg border border-hairline bg-surface text-primary shadow-card` with clean `p-5` inner spacing.
- `web/src/components/shared/SectionTabs.tsx`: Clean underline/segmented bar (`rounded-md` items with crisp active state `bg-surface text-primary border-hairline shadow-sm` or subtle orange bottom indicator) replacing inconsistent pills.
- `web/src/components/shared/AirlockPanel.tsx` and `EigeniaCard.tsx`: Remove glass blur, chamfered polygons, and spotlight noise; align with clean solid `rounded-lg border border-hairline bg-surface`.

- [ ] **Step 4: Run TypeScript check and existing frontend unit tests**

Run: `cd web && npx tsc --noEmit && npm test`
Expected: PASS with zero type errors.

---

### Task 3: Client Sector Demo Catalog, Per-Sector Guided Tour Engine & Navigation IA

**Files:**
- Create: `web/src/lib/sectorDemos.ts`
- Modify: `web/src/lib/navigation.ts:132-478`
- Test: `web/src/lib/__tests__/sectorDemos.test.ts`
- Modify: `web/src/lib/__tests__/navigation.test.ts`

**Interfaces:**
- Consumes: `LabEnvironment`, `LabConfigProfile` (`web/src/lib/api.ts`), `AirlockSection`, `AuthPrincipal`.
- Produces (`web/src/lib/sectorDemos.ts`):
  - `export type ClientSectorKey = "energy" | "water" | "manufacturing" | "transit" | "multi_sector"`
  - `export interface SectorDemoStep { id: string; title: string; route: string; talkingPoint: string; actionLabel: string; actionKind: "verify_labs" | "open_flow_designer" | "grant_vendor_pass" | "open_approvals" | "open_live_monitor" | "open_audit_export"; defaultVendorEmail?: string; defaultAssetId?: string; defaultReason?: string; }`
  - `export interface ClientSectorDemoConfig { key: ClientSectorKey; profileId: string; title: string; shortLabel: string; subtitle: string; complianceFramework: ComplianceFramework; labIds: string[]; primaryAssetId: string; defaultVendorEmail: string; defaultWorkSummary: string; steps: SectorDemoStep[]; }`
  - `export const CLIENT_SECTOR_DEMOS: readonly ClientSectorDemoConfig[]`
  - `export function detectActiveClientSector(labs: readonly LabEnvironment[]): ClientSectorDemoConfig`
  - `export function evaluateTourStepCompletion(stepId: string, ctx: TourLiveState): boolean`
- Produces (`web/src/lib/navigation.ts`):
  - Updated `PRIMARY_NAV_GROUPS` organized into **Operations** (`Operations Monitor`, `Access Flow Designer`, `OT Equipment & Consoles`, `Vendor Access & Tickets`, `Sessions & Audit Proof`) and **Client Demo & Labs** (`Client Labs & Profiles`, `Sector Packs`), plus `ADMIN_NAV_ITEMS` for the collapsible Admin sidebar group, while keeping all 26 `AirlockSection` entries valid and RBAC-checked.

- [ ] **Step 1: Write failing tests in `web/src/lib/__tests__/sectorDemos.test.ts` and update `web/src/lib/__tests__/navigation.test.ts`**

Assert:
- `CLIENT_SECTOR_DEMOS` contains all 5 sector configurations (`energy`, `water`, `manufacturing`, `transit`, `multi_sector`) mapped to exact backend profile IDs (`energy_utility_briefing`, `water_utility_briefing`, `manufacturing_chemical_briefing`, `transit_fleet_briefing`, `full_5_lab_cyber_range`) and each has 6 ordered steps covering lab verification, visual flow design, ticket-matched vendor grant, approval/vendor portal, live open-access monitor/pause/close, and compliance audit export.
- `detectActiveClientSector` resolves `water_treatment_wtp`-only active to `"water"`, `grfics_chemical_plant`-only active to `"manufacturing"`, `energy_substation_ems` + `electric_coop_scada` to `"energy"`, `transit_rail_depot`-only to `"transit"`, and 3+ labs active to `"multi_sector"`.
- `evaluateTourStepCompletion` returns `false` when labs are offline or zero sessions exist, and `true` only when real live state satisfies the step (e.g., reachable sector assets > 0, active guest share exists, active or paused session exists, audit chain verified).
- Navigation tests verify all 26 `AirlockSection` values remain mapped to a sidebar item or sub-tab and respect RBAC.

- [ ] **Step 2: Run Vitest to confirm tests fail**

Run: `cd web && npx vitest run src/lib/__tests__/sectorDemos.test.ts src/lib/__tests__/navigation.test.ts`
Expected: FAIL (`sectorDemos.ts` not found).

- [ ] **Step 3: Implement `web/src/lib/sectorDemos.ts` and update `web/src/lib/navigation.ts`**

Implement the exact types, 5 sector demo configs, live-state completion evaluator, and updated facility-operations navigation groups/headings/tabs.

- [ ] **Step 4: Run Vitest to verify tests pass**

Run: `cd web && npx vitest run src/lib/__tests__/sectorDemos.test.ts src/lib/__tests__/navigation.test.ts`
Expected: PASS.

---

### Task 4: Left Sidebar Shell, Top Bar, Client Lab Switcher, `+ Grant Vendor Access` Drawer, Guided Tour Dock & Clean Login

**Files:**
- Create: `web/src/context/DemoOpsContext.tsx`
- Create: `web/src/components/ops/ClientLabSwitcher.tsx`
- Create: `web/src/components/ops/GrantVendorAccessDrawer.tsx`
- Create: `web/src/components/ops/GuidedDemoTour.tsx`
- Modify: `web/src/components/AirlockShell.tsx`
- Modify: `web/src/components/AirlockLoginPage.tsx`
- Modify: `web/src/app/layout.tsx`

**Interfaces:**
- Consumes: `CLIENT_SECTOR_DEMOS`, `detectActiveClientSector`, `evaluateTourStepCompletion` (`web/src/lib/sectorDemos.ts`), `useAdminLabsQuery`, `useLoadAdminLabProfileMutation`, `useAssetsQuery`, `useAssetsReachabilityQuery`, `useCreateTicketMutation`, `useCreateGuestShareMutation`, `useSubmitJitMutation`, `useTicketsQuery`, `useWorkflowsQuery`, `useActiveSessionsQuery`, `useAuditVerifyQuery` (`web/src/hooks/useAirlockQueries.ts`).
- Produces (`web/src/context/DemoOpsContext.tsx`):
  - `DemoOpsProvider` and `useDemoOps()` providing:
    - `openGrantDrawer(prefill?: { assetId?: string; vendorEmail?: string; reason?: string; mode?: "direct" | "approval" })`
    - `openAddEquipmentDrawer(prefillZone?: string)`
    - `tourOpen: boolean`, `tourSectorKey: ClientSectorKey`, `tourStepIndex: number`, `startTour(sectorKey?: ClientSectorKey)`, `setTourStepIndex`, `closeTour`

- [ ] **Step 1: Implement `web/src/context/DemoOpsContext.tsx` and wire it in `web/src/app/layout.tsx`**

Provide shared cross-route state (persisting active tour state in `sessionStorage` so navigating from `/` → `/workflows` → `/workspace` → `/graph` → `/audits` keeps the interactive tour dock seamlessly open at the right step).

- [ ] **Step 2: Implement `web/src/components/ops/ClientLabSwitcher.tsx`**

Compact top-bar pill showing the active client sector label + green/amber count of online labs (`e.g. Energy & Co-op · 2/2 Labs Live`). Clicking opens a clean popover listing all 5 client sector profiles + Golden 3-Sector, each with a 1-click **"Load Client Lab"** button (`useLoadAdminLabProfileMutation` — never calling `activateSectorPack`), live loading spinner, automatic query invalidation (`adminLabs`, `assets`, `assetsReachability`, `topology`, `activeSessions`), and a **"Start Sector Tour"** button.

- [ ] **Step 3: Implement `web/src/components/ops/GrantVendorAccessDrawer.tsx`**

Slide-over/modal triggered from anywhere via `useDemoOps().openGrantDrawer(...)`:
- Lets operator pick **Target OT Equipment** (grouped by active facility with live green/amber reachability dot + latency + protocol badge), **Vendor/Supplier Email** (with quick sector fill chip in demo mode), **Timeout Duration** (`15m`, `30m`, `45m`, `60m`, `2h`), **Authorization Work Ticket** (create new Work Order inline OR attach to an existing open `WO-...`), **Maintenance Summary**, and **Access Mode** (*Direct Supervised Pass* vs *Require 4-Eyes Approval First*).
- Direct mode creates/links the Work Ticket + mints `/share/[shareId]` + 6-digit PIN and immediately displays the matched `WO-...` badge, copyable invite block, and **"Open Vendor Portal (New Tab)"** demo button.
- Approval mode submits a real JIT request linked to the Work Ticket and shows a direct link to approve it in 4-Eyes Approvals (with clear note if a 2nd approver must sign off).

- [ ] **Step 4: Implement `web/src/components/ops/GuidedDemoTour.tsx`**

Non-blocking bottom-right docked walkthrough card (`max-w-md`) showing active client sector badge, step counter (`Step X of 6`), plain-English presenter talking point, live-verified completion badge (`evaluateTourStepCompletion`), Back/Next controls, sector switcher shortcut, Minimize toggle, and a primary **"Go / Run Step"** button that navigates directly to the target route or opens the Grant Vendor Access / Add Equipment drawer pre-filled for that sector.

- [ ] **Step 5: Rebuild `web/src/components/AirlockShell.tsx` with the Clean Collapsible Left Sidebar & Single-Row Top Bar**

- Remove `WorkstationBackdrop`, `useWorkstationCanvas`, `Canvas` dropdown menu, and `WORKSTATION // ISA-101` header strip.
- Render collapsible left sidebar (`Operations`, `Client Demo & Labs`, collapsible `Admin`, footer user/sign-out) + responsive mobile drawer.
- Render crisp single-row `h-14` top bar with page title, `ClientLabSwitcher`, `Guided Tour` toggle, Health dot, primary **`+ Grant Vendor Access`** CTA, `⌘K` Command button, theme toggle, and locale select.
- Render inline `SectionTabs` cleanly below the top bar only when a section has multiple sub-tabs, and mount `GrantVendorAccessDrawer`, `AddEquipmentDrawer` (from Task 5), and `GuidedDemoTour` at shell level.

- [ ] **Step 6: Clean up `web/src/components/AirlockLoginPage.tsx`**

Remove `WorkstationBackdrop` and `HERO_SERIF` / glass clutter; present a calm, high-contrast centered sign-in card with **`SystemAdmin` (Full Multi-Sector Demo Presenter)** as the default selected demo persona alongside `Elena (Facility Manager)`, `Marcus (Controls Engineer)`, `Dana (Dispatcher)`, `Claire (GM)`, and `Casey (Auditor)`, plus clean collapsible manual credentials / Enterprise SSO.

- [ ] **Step 7: Verify TypeScript compilation and tests**

Run: `cd web && npx tsc --noEmit && npm test`
Expected: PASS.

---

### Task 5: Visual Drag-and-Drop Access Flow Designer & Inline Equipment Onboarding (`/workflows` & `/graph`)

**Files:**
- Create: `web/src/components/ops/AddEquipmentDrawer.tsx`
- Create: `web/src/components/ops/VisualFlowDesigner.tsx`
- Modify: `web/src/components/WorkflowBuilderPanel.tsx`
- Modify: `web/src/components/AccessPathsPreview.tsx`
- Test: `web/src/components/ops/__tests__/visualFlowDesigner.test.ts`

**Interfaces:**
- Consumes: `AirlockFlowCanvas`, `applyDagreLayout`, `useAssetsQuery`, `useCreateAssetMutation`, `useWorkflowsQuery`, `useUpsertWorkflowMutation`, `useActiveSessionsQuery`, `useTicketsQuery`, `useJitRequestsQuery`, `useSoftFreezeSessionMutation`, `useExtendSessionWindowMutation`, `useEmergencyStopSessionMutation`, `useDemoOps`.
- Produces:
  - `serializeFlowCanvasToWorkflow(draft, nodes, edges): WorkflowDefinition` & `hydrateFlowCanvasFromWorkflow(wf, assets): { nodes: Node[]; edges: Edge[] }` in `web/src/components/ops/VisualFlowDesigner.tsx` (tested for lossless round-trip!).
  - `AddEquipmentDrawer` component wired to `useCreateAssetMutation` so new OT equipment immediately joins the canvas, topology, `/workspace`, and Grant Vendor Access dropdown.
  - Upgraded `AccessPathsPreview` (`/graph`) overlaying live **OPEN / PAUSED** badges, countdown timers, matched Work Ticket pills (`WO-...`), and inline **Pause Safely / +15m / Close Access Now** popover directly on open equipment nodes.

- [ ] **Step 1: Write failing unit tests in `web/src/components/ops/__tests__/visualFlowDesigner.test.ts`**

Assert:
- `hydrateFlowCanvasFromWorkflow` builds draggable `@xyflow/react` nodes & edges for all stages + linked equipment nodes, preserving custom node `position: { x, y }` if saved in `wf.nodes`.
- `serializeFlowCanvasToWorkflow` maps dragged positions, added equipment node IDs, and toggled gates (`require_ticket`, `require_mfa_step_up`, `require_dual_approval`, `ttl_minutes`, `break_glass_auto_rotate`) back into a valid `WorkflowDefinition` payload that round-trips cleanly.

- [ ] **Step 2: Run Vitest to verify tests fail**

Run: `cd web && npx vitest run src/components/ops/__tests__/visualFlowDesigner.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `web/src/components/ops/AddEquipmentDrawer.tsx`**

Clean slide-over form for adding OT equipment inline:
- Name, Site/Zone selector (including all 5 virtual-lab zones + custom), Address (`host:port`), Primary Protocol (`HTTPS HMI`, `Modbus/DNP3 L7`, `SSH/PTY`, `RFC-2217 Serial`, `PG18 SQL`, `HTML5 RDP`), Optional Web HMI URL, Read-Only Safe Mode toggle.
- Submits via `useCreateAssetMutation`, invalidates `assets`, `assetsReachability`, and `topology`, and calls optional `onCreated(asset)` callback so `VisualFlowDesigner` immediately drops the new equipment node onto the canvas!

- [ ] **Step 4: Implement `web/src/components/ops/VisualFlowDesigner.tsx` and wire into `WorkflowBuilderPanel.tsx`**

Three-pane interactive studio:
- **Left Palette:** Draggable/clickable flow blocks (External Vendor, Controls Engineer, Work Ticket Gate, MFA Step-Up, Single/4-Eyes Approver, L7 OT Protocol Guard, Timed Window, Auto-Rotate Audit Seal) + live **Equipment Palette** listing active OT assets with a prominent **`+ Add Equipment`** button.
- **Center Interactive `@xyflow/react` Canvas:** Real drag-and-drop node placement (HTML5 drag from palette + canvas dragging), interactive handle-to-handle edge wiring (`onConnect`), Auto-Layout (`applyDagreLayout`), workflow selector + 4 quick templates, and **Save Flow** (`useUpsertWorkflowMutation`).
- **Right Node Inspector:** Configure selected gate/node parameters live, view plain-English 4-stage enforcement summary, and run a **Live Test Request** matched to an open Work Ticket.

- [ ] **Step 5: Upgrade `web/src/components/AccessPathsPreview.tsx` (`/graph`) with Live Open-Access Overlays & Controls**

Query `useActiveSessionsQuery`, `useTicketsQuery`, `useJitRequestsQuery`, and `useAssetsReachabilityQuery` inside `AccessPathsPreview`:
- Highlight any asset node that currently has an active open session with a vivid emerald border (Active) or pulsing amber border (Paused Safely), animated green/amber edges along its access path, and an inline status pill on the node (`OPEN · 28:14 · WO-...` or `PAUSED · WO-...`).
- Add **`+ Add Equipment`** and **`+ Grant Vendor Access`** buttons in the toolbar.
- When clicking an OPEN node (or any asset node), display a crisp right-side live detail panel showing matched Work Ticket, vendor identity, live activity lines, and 1-click **Pause Safely**, **+15 Min**, **Close Access Now**, or **Grant Vendor Pass**.

- [ ] **Step 6: Run Vitest to verify tests pass**

Run: `cd web && npx vitest run src/components/ops/__tests__/visualFlowDesigner.test.ts`
Expected: PASS.

---

### Task 6: Operations Monitor Home Cockpit (`/`) — Open Access, Ticket Matching, Live Vendor Activity & Lab Connection Matrix

**Files:**
- Create: `web/src/components/ops/LiveOpenAccessMonitor.tsx`
- Create: `web/src/components/ops/LabConnectionMatrix.tsx`
- Modify: `web/src/components/RoleHomeDashboard.tsx`
- Modify: `web/src/components/shared/AirlockLiveGlassCard.tsx`
- Test: `web/src/components/ops/__tests__/operationsMonitor.test.ts`

**Interfaces:**
- Consumes: `useActiveSessionsQuery`, `useAssetsQuery`, `useAssetsReachabilityQuery`, `useAdminLabsQuery`, `useAuditEventsQuery`, `useAuditVerifyQuery`, `useJitRequestsQuery`, `useTicketsQuery`, `useGuestSharesQuery`, `useSoftFreezeSessionMutation`, `useUnlockSessionGuardMutation`, `useExtendSessionWindowMutation`, `useEmergencyStopSessionMutation`, `useDecideJitMutation`, `useApplyAdminLabPresetMutation`, `useSimulateLiveGlassMutation`, `probeAdminLabStatus`, `testAccessPath`, `exportComplianceBundle`, `useDemoOps`.
- Produces:
  - Pure helper `matchSessionToTicket(session, tickets, jitRequests, guestShares)` returning `{ ticket: TicketRecord | null; share: GuestShareStatus | null; matched: boolean; approverSummary: string }`.
  - Pure helper `buildLiveActivityFeed(session, auditEvents)` combining `session.activity_ticker` + session-scoped audit events in reverse-chronological order with plain-English labels and risk tone (`allow` | `warn` | `block`).
  - `LiveOpenAccessMonitor` and `LabConnectionMatrix` rendered cleanly inside `RoleHomeDashboard` (`/`).

- [ ] **Step 1: Write failing unit tests in `web/src/components/ops/__tests__/operationsMonitor.test.ts`**

Assert:
- `matchSessionToTicket` matches an active vendor session to its open Work Order (`WO-...`) by `ticket_ref` or `(asset_id, latest open ticket)` and flags `matched: false` cleanly when no Work Ticket is linked (Review Focus #5).
- `buildLiveActivityFeed` merges `activity_ticker` entries and matching audit events, classifies blocked/frozen commands as `"block"`/`"warn"` and normal reads as `"allow"`, and returns an empty array safely when none exist.
- `summarizeLabConnectivity` counts reachable vs. unreachable assets honestly without faking offline assets as online (Review Focus #4).

- [ ] **Step 2: Run Vitest to verify tests fail**

Run: `cd web && npx vitest run src/components/ops/__tests__/operationsMonitor.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `web/src/components/ops/LiveOpenAccessMonitor.tsx`**

Two-column operational cockpit section:
- **Left column — Open Access Windows:**
  - Never auto-launches mystery sessions on empty load! When zero windows are open, shows calm **"All Facility Airlocks Closed · 0 Standing Access"** with **`+ Grant Vendor Access`** and (in demo mode) **`Start Live Demo Window`**.
  - For each open session: crisp card with **OPEN / PAUSED SAFELY** badge, target OT Equipment & Site, vendor/user identity, **Authorization Work Ticket badge** (`WO-...` green matched pill OR amber `No Work Ticket Linked` warning), live 1-second monospace **Countdown Timer** + progress bar, and 1-click **Pause Safely / Resume**, **+15 Min**, **Close Access Now** (confirmation dialog calling `useEmergencyStopSessionMutation`), and **Open Vendor Portal** (if linked to a share).
- **Right column — Live "What the Vendor / User Is Doing" Monitor:**
  - Top **Work Ticket & Authorization Match strip** (Ticket Ref, Work Scope, Approver, Allowed Window, Protocol).
  - Real-time scrolling **Activity & Command Feed** (`buildLiveActivityFeed`) showing timestamp, actor, exact command/action/protocol inspection result, and color-coded Sentinel status (`Allowed`, `Paused / Guarded`, `Blocked`), plus quick link to full session replay `/sessions` and live access map `/graph`.

- [ ] **Step 4: Implement `web/src/components/ops/LabConnectionMatrix.tsx`**

Clean facility grid showing every currently active virtual OT lab (plus a quiet banner if zero labs are active with a 1-click button to load a Client Lab Profile):
- Per active lab card: sector badge, lab name, quick scenario preset selector (`useApplyAdminLabPresetMutation`), live health probe button (`probeAdminLabStatus`), and **Verify 6-Gate Path** button (`testAccessPath`) displaying the real readiness badge (`6/6 Gates Passed · AIRLOCK-READY-...`).
- Lists every OT equipment asset belonging to that lab with live reachability dot + latency (`ms`) from `useAssetsReachabilityQuery`, protocol badge (`HTTPS HMI`, `Modbus/DNP3 L7`, `SSH/PTY`, `RFC-2217 Serial`, `PG18 SQL`, `HTML5 RDP`), and 1-click **Open HMI / Console** (`buildOtPortalProxyUrl` or `/workspace?asset=...`) and **Grant Vendor Pass** (`openGrantDrawer({ assetId })`).

- [ ] **Step 5: Rebuild `web/src/components/RoleHomeDashboard.tsx` into the Unified Operations Monitor Cockpit**

Assemble the 4 clean sections:
1. **Facility Posture Strip** (4 KPI cards: OT Equipment Online, Open Access Windows, Pending 4-Eyes Approvals, Audit Chain Integrity).
2. **`LiveOpenAccessMonitor`** (Open Access Windows + Live Vendor Activity & Ticket Match).
3. **Pending 4-Eyes Approvals Queue** (ticket-matched pending requests with inline **Approve** / **Decline**; detects `req.requester === principal?.username` and disables self-approval cleanly with a demo-only *"Switch to Elena (2nd Approver)"* button — Review Focus #2).
4. **`LabConnectionMatrix`** + **Recent Auditable Proof & Instant Compliance Export Strip** (latest 5 human-readable audit events + framework dropdown + 1-click JSON/CSV compliance export).
Also clean up `AirlockLiveGlassCard.tsx` (used in `/approvals`) to use the clean solid card styling instead of `ws-hud-glass` / `HERO_SERIF`.

- [ ] **Step 6: Run Vitest to verify tests pass**

Run: `cd web && npx vitest run src/components/ops/__tests__/operationsMonitor.test.ts`
Expected: PASS.

---

### Task 7: Focused OT Equipment & Consoles (`/workspace`) + Multi-Protocol Vendor Portal (`/share/[shareId]`)

**Files:**
- Modify: `web/src/components/WorkspacePanel.tsx`
- Modify: `web/src/app/share/[shareId]/page.tsx`
- Modify: `web/src/components/__tests__/workspacePanel.test.ts`

**Interfaces:**
- Consumes: `useDemoOps`, `AirlockTerminal`, `AirlockRdpCanvas`, `buildOtPortalProxyUrl`, `buildSerialWsUrl`, `fetchVendorShareSession`.
- Produces: Clean two-pane master-detail `/workspace` with live reachability badges, `+ Add Equipment` & `Grant Vendor Pass` shortcuts, and an upgraded `/share/[shareId]` supporting live proxied HMI (via Task 1's vendor-scoped auth), SSH/PTY, RFC-2217 Serial, and HTML5 RDP with clear countdown & host pause/close banner.

- [ ] **Step 1: Refine `web/src/components/WorkspacePanel.tsx`**

Remove all `ws-hud-glass`, `ws-chamfer`, and noisy inline card chrome; organize into a clean two-pane master-detail layout:
- Left pane (`w-80` on desktop): Search input, Site/Lab filter tabs, **`+ Add Equipment`** button, and clean equipment list grouped by facility showing live green/amber reachability dot, latency (`ms`), protocol badge, and active-session indicator.
- Right pane: Crisp focused console header (Equipment name, facility, live status, matched open session badge if active, **`Grant Vendor Pass`** button) + clean protocol console body (Live HMI + live telemetry card, Layer-7 Modbus/DNP3 probe with read-allow / write-block proof, SSH terminal, RFC-2217 Serial terminal, PG18 Historian SQL console, HTML5 RDP canvas).

- [ ] **Step 2: Upgrade `web/src/app/share/[shareId]/page.tsx`**

- Clean solid PIN unlock screen showing facility name, target OT asset, allowed duration, and *"Supervised & Audited by Eigenia Airlock"* reassurance.
- Once verified: crisp single-row top strip (Equipment name, Facility badge, live posture pill `Supervised` / `Paused Safely — Outputs Held Safe` / `Closed by Host`, monospace countdown timer, protocol action buttons) + protocol-aware workspace body supporting embedded/linked proxied HMI (using the vendor's own `airlock_vendor_token` cookie!), SSH terminal, RFC-2217 Serial terminal, and HTML5 RDP canvas when applicable.

- [ ] **Step 3: Run frontend tests and type check**

Run: `cd web && npx tsc --noEmit && npx vitest run src/components/__tests__/workspacePanel.test.ts`
Expected: PASS.

---

### Task 8: Supporting Views Visual Alignment & Unused Backdrop Cleanup

**Files:**
- Modify: `web/src/components/RequestsPanel.tsx`
- Modify: `web/src/components/ApprovalsLiveConsolePanel.tsx`
- Modify: `web/src/components/TicketDeskPanel.tsx`
- Modify: `web/src/components/AuditsExplorerPanel.tsx`
- Modify: `web/src/components/admin/AdminLabsPanel.tsx`
- Modify: `web/src/components/admin/AdminSettingsPanel.tsx`

- [ ] **Step 1: Audit and align supporting operator screens**

Scan `web/src/components/` for any remaining `ws-hud-glass`, `ws-sheet-glass`, `ws-chamfer`, `HERO_SERIF`, or `WorkstationBackdrop` references in operational panels and replace them with clean solid `Card` / `Button` / `Badge` styles. Remove the `AdminWorkstationCanvasCard` clutter from `AdminSettingsPanel.tsx` (while keeping backend settings endpoints intact so existing backend tests continue passing).

- [ ] **Step 2: Add quick links from `RequestsPanel`, `ApprovalsLiveConsolePanel`, and `TicketDeskPanel` to `+ Grant Vendor Access` and `Live Activity Monitor`**

Ensure every Work Ticket row clearly shows whether an active access window or approval is matched to it, and every pending approval shows its matched Work Ticket badge and separation-of-duties guard cleanly.

- [ ] **Step 3: Run full frontend test suite & production build**

Run: `cd web && npm test && npm run build`
Expected: All Vitest tests PASS and `next build` completes with zero errors.

---

### Task 9: Live Stack Health Fix, Docker Rebuild, 5-Lab Cyber-Range Verification & End-to-End Browser Walkthrough

**Files:**
- Inspect/fix runtime config if needed (e.g., `airlock-malcolm-zeek-live-1` health cause)
- Run verification scripts (no mocked results!)

- [ ] **Step 1: Diagnose & resolve `airlock-malcolm-zeek-live-1` unhealthy status**

Run `docker inspect` / `docker logs --tail 50 airlock-malcolm-zeek-live-1` to find the root cause of the unhealthy state and fix/restart cleanly if resolvable in-place (report clearly if it's a WSL2 network-interface limitation).

- [ ] **Step 2: Rebuild and restart `onepam-api` and `onepam-web` in Docker**

Run the project's Docker Compose rebuild for `onepam-api` and `onepam-web` so `http://localhost:4600` and `http://localhost:8600` serve the new code live, and wait until both containers report `(healthy)`.

- [ ] **Step 3: Run full backend test suite + full 5-lab live cyber-range verification**

Run:
1. `cd api && uv run pytest tests/test_v2_7_ops_ux_and_labs.py tests/test_v2_2_0_admin_and_setup.py -v`
2. `python scripts/provision_and_verify_full_lab.py` (confirming 100% pass across all 5 virtual OT labs, all HMIs, Layer-7 Modbus/DNP3 proxies, SSH, Serial, Historian SQL, SFTP AV/CDR, AI Sentinel, and Malcolm SIEM).

- [ ] **Step 4: Run live browser walkthrough across all client sectors**

Using the `browser` subagent on `http://localhost:4600`:
1. Verify clean solid Sign-In page and sign in as `SystemAdmin`.
2. Verify clean Left Sidebar + Top Bar + Operations Monitor Home (`/`) with zero backdrop/glass clutter and zero console errors.
3. Test **Client Sector Switcher** across **Energy & Co-op**, **Water**, **Manufacturing / Chemical**, **Transit & EV**, and **Full 5-Lab** — confirming real lab assets load with green live reachability + working proxied HMI links.
4. Test **Visual Drag-and-Drop Access Flow Designer** (`/workflows`): verify `@xyflow/react` nodes render cleanly, add a test equipment asset inline via `+ Add Equipment`, save a workflow, and verify Live Access Map (`/graph`).
5. Test full **Vendor Access Lifecycle**: click `+ Grant Vendor Access` → create Work Order + single-use `/share/[shareId]` link + PIN → open `/share/[shareId]` in a fresh session/tab → enter PIN → confirm proxied HMI loads cleanly → return to Operations Monitor `/` → verify **OPEN** badge, countdown timer, matched Work Ticket (`WO-...`), live vendor activity feed → click **Pause Safely**, **+15 Min**, and **Close Access Now** → inspect verified audit proof in `/audits`.
6. Restore the active lab profile to `full_5_lab_cyber_range` (or `golden_3_sector`) with all labs verified green and report final verification evidence to the user.
