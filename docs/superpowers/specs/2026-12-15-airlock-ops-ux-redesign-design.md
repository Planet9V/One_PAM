# Eigenia Airlock — Facility Operations UX, Visual Access Flow & Multi-Sector Demo Redesign

**Date:** 2026-12-15  
**Repo:** `Planet9V/One_PAM` (`d:\Web_Airlock`)  
**Status:** Ready for Approval  
**Scope Size:** Project

---

## 1. Intent & Why

Eigenia Airlock (`v2.6.1`) already has a rich, working backend — 5 live virtual OT labs (Energy Substation EMS, Electric Co-op SCADA, Municipal Water Treatment WWTP, Metro Rail & EV Depot, and GRFICSv3 Chemical/Manufacturing Process Plant), real protocol brokers (HTTPS OT proxy, Layer-7 Modbus/DNP3, SSH bastion, RFC-2217 serial, PG18 Historian SQL proxy, HTML5 RDP), 4-eyes JIT approvals, built-in work tickets, single-use vendor share links (`/share/[shareId]`), live session Soft-Freeze / +15m / Emergency Stop, tamper-evident hash-chained audits, and Malcolm SIEM telemetry.

However, the current frontend feels clumsy, visually noisy, and hides Airlock's most compelling operational story:
- **Competing visual layers:** A recent uncommitted experiment layered a full-viewport photo backdrop, pointer parallax, orthographic grid, and spinning 60fps 3D wireframe canvas (`WorkstationBackdrop`) behind semi-transparent frosted glass cards (`ws-hud-glass`, `ws-chamfer`) alongside rounded pill tabs, serif editorial headers, and dark-glass slabs.
- **Excess chrome & fragmented workflows:** `AirlockShell` wraps 26 routes, a `Canvas` backdrop picker, a `WORKSTATION // ISA-101` strip, and sub-tabs across 3–4 stacked header bars.
- **Visual access design & live monitoring are disconnected:** Designing access flows to equipment (drag-and-drop visual flow + adding equipment) is buried and static (`WorkflowBuilderPanel` replaced canvas drag-and-drop with static cards), while visualizing **open** access paths, live **timeouts**, **ticket matching**, **close/pause controls**, and **what the vendor/user is actually doing right now** is scattered across separate screens (`/`, `/graph`, `/approvals`, `/sessions`, `/tickets`).
- **Client-tailored demos are buried:** Switching client lab configurations (Energy, Water, Manufacturing/Chemical, Transit, Multi-Sector) lives inside the 1,019-line `/admin/labs` page, there are no per-sector interactive tours, and presenters lack a single live view confirming every lab and protocol connection works.

**Who this is for:** People managing operations at industrial facilities — **Operations Managers, Monitors, and Approvers** — to design, provision, visualize, monitor, and audit on-demand vendor/supplier access to OT equipment with zero friction, and to demonstrate that complete lifecycle cleanly across client-specific industry labs.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
1. **Clean, calm operational UI (Option A):** Strip out the photo/grid/3D-wireframe backdrop, frosted transparency, chamfered corners, `Canvas` picker, and `WORKSTATION // ISA-101` strip. Standardize on crisp solid surfaces, clear elevation/hairlines, high contrast, consistent radii, and clean light/dark modes.
2. **Visual Drag-and-Drop Access Flow Designer & Equipment Onboarding:** Elevate visual access design to a first-class interactive `@xyflow/react` canvas where operators/managers can **add OT equipment** (select existing lab assets or register new equipment inline), **drag and drop flow blocks** (Vendor/User → Authorization Work Ticket Gate → 1-Eyes / 4-Eyes Approval Gate → Protocol Gateway & Guardrails → Target OT Equipment → Timeout & Auto-Rotate Audit Seal), configure timeouts/rules visually, and save live workflows directly to the backend.
3. **Live Open-Access Visualization, Ticket Matching & Vendor Activity Monitor:** Give operations monitors and approvers crystal-clear live visibility on Operations Home (`/`) and the Access Map (`/graph`):
   - **Visual Open vs. Closed Access State:** Active vendor/user access lights up clearly as **OPEN** (green = Supervised Active, amber = Paused Safely / Soft-Frozen, vs. calm locked/closed posture when idle).
   - **Live Timeouts & Immediate Controls:** Real-time ticking countdown per open window with 1-click **Pause Safely (Soft-Freeze)**, **Extend +15 Min**, and **Close / Revoke Access Now** controls.
   - **Authorization Work Ticket Matching:** Every open session and pending approval displays its matched **Work Order Ticket (`WO-...`)**, requester, approver(s), and scope side-by-side (highlighting any ticket mismatch/unlinked status clearly).
   - **Live "What the Vendor/User Is Doing" Feed:** Real-time activity stream showing the vendor/user's live commands, protocol actions, HMI/PLC probes, and AI Sentinel verdicts (Allowed / Flagged / Blocked) so the operations monitor and approver can watch every action in real time.
4. **First-Class Client-Sector Demo Labs & Interactive Guided Tours:**
   - Top-bar **Client Sector Switcher** loading real backend lab profiles in 1 click:
     - **Energy & Electric Co-op** (`energy_utility_briefing`: Substation EMS + Co-op RTAC/PLC/Relay/Historian)
     - **Water & Wastewater** (`water_utility_briefing`: Municipal WWTP + OpenPLC Modbus)
     - **Manufacturing / Chemical Process** (new built-in profile `manufacturing_chemical_briefing`: GRFICSv3 Chemical Reactor HMI + OpenPLC + Engineering Workstation RDP)
     - **Transit & EV Fleet** (`transit_fleet_briefing`: Metro Rail HMI + Rail PLC + CitrineOS OCPP)
     - **Multi-Sector Executive** (`golden_3_sector` and `full_5_lab_cyber_range`)
   - **Per-Sector Interactive Guided Tour Dock** that guides presenters live across every step of the story: *Load Sector Lab & Verify Connections → Design Access Flow & Add Equipment → Match Work Ticket & Grant/Approve Vendor Pass → Watch Live Open Access, Countdown & Vendor Activity + Pause/Close → Pull Verified Compliance Audit Proof*.
5. **100% Verified Live Labs & Connections:**
   - Surface a real-time **Lab & Connection Health Matrix** showing every active lab, every OT asset, live protocol badges, real reachability + latency, 6-Gate readiness test, and working 1-click *Open HMI / Open Console / Grant Vendor Pass* actions.
   - Fix real connection defects discovered during audit — including enabling scoped `airlock_vendor_token` HTTP authentication on `/api/v1/proxy/ot/{asset_id}` so external vendor `/share/[shareId]` links genuinely open their single authorized HMI in an isolated/incognito browser!
   - Verify 100% pass across all 5 virtual OT labs, protocol proxies, Malcolm SIEM, and live browser sector walkthroughs before completion.

### Non-Goals
- Rewriting core PAM cryptographic/vault engines or weakening production RBAC separation of duties.
- Redesigning the public marketing microsites (`/solutions`, `/compare`, `/whitepaper`).
- Rewriting all deep Admin forms from scratch — they remain reachable under the sidebar's **Admin** group and inherit the clean solid design tokens and shell layout.

### Anti-Goals (Failure Conditions)
- **Fake/mocked green lights:** Every lab status, reachability badge, open-access indicator, live activity line, and tour verification check must reflect real backend state.
- **Losing visual drag-and-drop flow design:** The visual canvas for adding equipment and designing access flows must be genuinely interactive (draggable/connectable nodes + live save), not static read-only cards.
- **403 dead-ends during demos:** Demo roles and presenter flows must never hit unexplained permission errors.

---

## 3. Architectural Calls & Resolved Design Decisions

The following decisions resolve backend/frontend constraints uncovered during the design review:

1. **RBAC & Demo Persona Zones (Call: Option 1A):** Keep production RBAC strict and unchanged when `AIRLOCK_PRODUCTION_MODE=true`. Make **`SystemAdmin`** the default full-demo presenter login on `/login`, and expand **demo-seeded users only** (`AIRLOCK_SEED_DEMO_USERS=true` in `api/src/onepam/auth/store.py`) so `elena`, `marcus`, and `dana` include the 5 virtual-lab zones (`ot-energy-ems`, `ot-water-wtp`, `ot-transit-rail`, `ot-grfics-plant`, `ot-scada`, `ot-substation`, `ot-dmz`, `ot-historian`). Operations Home gracefully gates/hides controls any signed-in role isn't permitted to call (zero `403` dead-ends).
2. **4-Eyes Approval in Solo Demos (Call: Option 2A):** Keep genuine separation of duties (`approver != requester`). In the Grant Vendor Access drawer, **"Direct Supervised Pass"** immediately creates a matched Work Order (`WO-...`) + single-use `/share/[shareId]` link + 6-digit PIN in one move. **"Require 4-Eyes Approval First"** submits a real JIT request matched to the Work Order; in the Guided Tour / Approvals view, a solo presenter can approve a real pending request submitted by a colleague (`marcus`) or use a clean demo-only *"Switch to 2nd Approver (`elena`)"* handoff — proving real dual-person control without weakening security.
3. **Client Lab Profiles vs. Sector Packs (Call):** Loading a client profile in the top-bar switcher calls **`load_lab_profile` only** (never calling `POST /api/v1/packs/activate`, which wipes live lab assets and seeds unreachable RFC1918 placeholder IPs). Sector Packs remain an explicit, separate compliance/sentinel pack view under `/packs`. Operations Home KPIs and connection health reflect live active lab/reachable assets clearly.
4. **External Vendor Portal `/share/[shareId]` Scoped HTTP HMI Auth & Multi-Protocol Support (Call):** Add a narrow, strictly scoped backend fix allowing a valid `airlock_vendor_token` cookie to authenticate HTTP requests **exclusively** to its single authorized `asset_id` on `/api/v1/proxy/ot/{asset_id}` (with isolation tests ensuring a vendor token cannot read other assets or API endpoints). Upgrade `/share/[shareId]` to clearly support HMI, SSH/PTY, RFC-2217 Serial, and HTML5 RDP consoles based on the authorized asset's protocol.

---

## 4. Approaches Considered

| Approach | Summary | Trade-Offs | Decision |
| :--- | :--- | :--- | :--- |
| **1. Unified Operations Hub + Left Sidebar + Visual Flow Designer + Sector Demo Engine** | Clean solid operational UI + collapsible left sidebar; unified Operations Home with live open-access visualizer, ticket matching, and live vendor activity feed; real drag-and-drop `@xyflow/react` Access Flow Designer & Add Equipment studio; Client Sector Lab Switcher + Per-Sector Tours; 100% live lab verification. | Broadest frontend redesign + small targeted backend additions (manufacturing profile, demo-only lab zones, vendor-scoped HMI proxy auth). | **Selected** — delivers calm UX, visual flow authoring, live operations monitoring, and 100% working multi-sector demos. |
| **2. Visual Cleanup & Quick-Action Overlay Only** | Strip backdrop/glass, tighten top bar, add Grant modal to existing home. | Fastest, but keeps static workflow cards, fragmented persona views, no live open-access/activity cockpit, and no per-sector tours. | Rejected. |
| **3. Guided Wizard-Only Console** | Force primary navigation into a linear 4-step pipeline. | Good for one scripted pitch, too rigid for real daily operations monitoring, visual flow design, and non-linear Q&A. | Rejected. |

---

## 5. Detailed Design

### 5.1 Visual System Reset (`globals.css`, `Card`, `Button`, `Badge`, `AirlockPanel`)
- Remove `WorkstationBackdrop` from `AirlockShell` and `AirlockLoginPage`.
- Remove the `Canvas` dropdown menu from the header and the `WORKSTATION // ISA-101` sub-header strip.
- Replace `.ws-hud-glass`, `.ws-sheet-glass`, and `.ws-chamfer` across cards, dialogs, headers, and buttons with clean solid tokens (`bg-surface`, `bg-canvas`, `bg-subtle`, `border-hairline`, subtle `shadow-card`, `rounded-lg` / `rounded-md`).
- Standardize typography: `Inter` for UI headings/body/controls; `JetBrains Mono` strictly for timers (`29:42`), work ticket refs (`WO-2026-...`), PINs, latency (`11 ms`), and protocol ports. Remove mixed `HERO_SERIF` editorial styles from operational views.

### 5.2 Application Shell & Navigation IA (`AirlockShell.tsx`, `lib/navigation.ts`)
- **Collapsible Left Sidebar (`w-60` expanded / `w-16` collapsed / mobile drawer):**
  - **Operations**
    1. **Operations Monitor** (`/`) — Live open-access cockpit, facility posture, active labs & connections, live vendor activity monitor, ticket-matched approvals, audit proof.
    2. **Access Flow Designer** (`/workflows`) — Sub-tabs: *Visual Flow Studio* (`/workflows`), *Live Access Map* (`/graph`), *Onboarding Board* (`/onboarding`), *Policy Guardrails* (`/policies`), *AI Sentinel* (`/sentinel`).
    3. **OT Equipment & Consoles** (`/workspace`) — Sub-tabs: *Live Consoles* (`/workspace`), *Protocol Gateways* (`/gateways`).
    4. **Vendor Access & Tickets** (`/requests`) — Sub-tabs: *Passes & Requests* (`/requests`), *4-Eyes Approvals* (`/approvals`), *Work Tickets* (`/tickets`).
    5. **Sessions & Audit Proof** (`/sessions`) — Sub-tabs: *Live & Recorded Sessions* (`/sessions`), *Audit Trail & Exports* (`/audits`).
  - **Client Demo & Labs**
    - **Client Labs & Profiles** (`/admin/labs`)
    - **Sector Packs** (`/packs`)
  - **Admin** (collapsible, admin-only): Assets (`/admin/assets`), Vault (`/admin/vault`), Users (`/admin/users`), Identity & SSO (`/admin/identity`), Fleet (`/fleet`), Settings (`/admin/settings`), Leads (`/admin/leads`).
  - **Footer:** Signed-in user chip (`/account`) + Sign Out.
- **Single-Row Top Bar (`h-14`):**
  - Left: Section title + compact inline sub-tabs.
  - Right: **Client Sector Lab Switcher pill** (active profile + online lab count), **Guided Tour** button, **System Health** pill, primary CTA **`+ Grant Vendor Access`**, Command (`⌘K`), Theme toggle, Locale selector.

### 5.3 Visual Drag-and-Drop Access Flow Designer & Equipment Onboarding (`/workflows` & `/graph`)
- **Interactive Drag-and-Drop Flow Studio (`/workflows`, built on `@xyflow/react`):**
  - **Left Palette (Drag-or-Click to Add):**
    - *Access Sources:* External Vendor/Supplier, Controls Engineer, AI Agent
    - *Authorization & Guardrail Gates:* Work Ticket Required (`WO-...`), MFA Step-Up, Single Approver, 4-Eyes Dual Approver, Layer-7 OT Protocol Guard (Modbus/DNP3 Write-Block), AI Sentinel Command Inspection
    - *Session & Exit Controls:* Timed Window (`15m–120m`), Live Soft-Freeze Guard, Auto-Rotate Credentials & Seal Audit
    - *Equipment Palette + **`+ Add Equipment`** button:* Drag any live OT equipment node onto the canvas OR click **`+ Add Equipment`** to open a crisp inline Equipment Onboarding drawer (Name, Facility/Zone, Host/Address, Protocol [HTTPS HMI / Modbus / DNP3 / SSH / Serial / SQL / RDP], Read-Only Safe Mode, optional HMI URL) wired directly to `useCreateAssetMutation` so newly added equipment immediately appears on the canvas, in `/workspace`, and in the Grant Vendor Access picker!
  - **Center Interactive Canvas (`@xyflow/react`):**
    - Full drag-and-drop positioning, click-and-drag edge wiring between handles, zoom/pan/fit-view, Dagre auto-layout button, and 4 quick-start templates (*Standard OT Maintenance 4-Eyes*, *Vendor Escort Pass*, *Emergency Break-Glass*, *Read-Only Inspection*).
    - Visual node cards clearly show each gate's live rule (e.g., `Work Ticket Required`, `4-Eyes Quorum · #ot-approvals`, `45 min Timeout`, `Auto-Rotate on Close`).
  - **Right Inspector Panel:**
    - Click any node on the canvas to configure its real parameters (zone, timeout minutes, dual approval, ticket requirement, MFA step-up, auto-rotate, ChatOps channel), see the plain-English **Enforcement Preview**, click **Save Flow** (persisting nodes, edges, and rules via `useUpsertWorkflowMutation`), and **Run Live Test Request** against a real asset + Work Ticket.
- **Live Open-Access Topology Map (`/graph`, upgraded `AccessPathsPreview.tsx`):**
  - Uses the same clean `@xyflow/react` visual language to display **all facility access paths** — AND overlays real-time state from `useActiveSessionsQuery`, `useGuestSharesQuery`, `useTicketsQuery`, and `useJitRequestsQuery`:
    - **OPEN access paths** animate vividly in green (Active) or pulsing amber (Paused Safely), with a floating badge on the target equipment node showing **OPEN · `28:14` · `WO-...`**.
    - Clicking any **OPEN** equipment node opens an inline **Live Monitor & Control Popover** right on the graph: who is inside, matched Work Ticket, latest commands/actions, and 1-click **Pause Safely**, **+15 Min**, or **Close Access Now**!
    - Includes **`+ Add Equipment`** and **`+ Grant Vendor Access`** buttons directly in the map toolbar.

### 5.4 Operations Monitor Home (`/`, replacing `RoleHomeDashboard`)
A single, calm, high-trust Operations Monitor & Approver cockpit:
1. **Facility Posture Strip (4 KPI Cards):**
   - **OT Equipment Online** (`X / Y reachable` across active client labs)
   - **Open Access Windows** (`N OPEN` right now, with live active/paused breakdown — `0 Standing Access` badge when closed)
   - **Pending 4-Eyes Approvals** (amber highlight when > 0, matched to Work Tickets)
   - **Audit Chain Integrity** (`Verified · N sealed events`)
2. **Live Open Access & Vendor Activity Monitor (Hero Section):**
   - **Left: Active Open Access Windows (with Live Timeouts & Controls):**
     - Each open window card clearly shows: **OPEN / PAUSED SAFELY** status pill, target OT Equipment & Site, Vendor/User identity, **Matched Authorization Work Ticket (`WO-...` + ticket title & approver)**, large tabular monospace **Countdown Timer (`42:18`)** with progress bar, and tactile 1-click controls:
       - **Pause Safely (Soft-Freeze)** / **Resume**
       - **+15 Min**
       - **Close Access Now** (immediate revoke/emergency stop with reason confirmation)
       - **Open Vendor View** (for live demo / side-by-side verification)
     - When zero windows are open, shows a crisp **"All Facility Airlocks Closed · 0 Standing Paths"** empty state with two clear buttons: **`+ Grant Vendor Access`** and **`Start Live Demo Window`** (never secretly spawning mystery sessions on page load).
   - **Right: Live "What the Vendor / User Is Doing" Feed:**
     - Streams real-time activity for the selected open window (combining `activity_ticker` from `useActiveSessionsQuery` + live session-scoped events from `useAuditEventsQuery`), displaying timestamp, actor, exact command/action/protocol frame (e.g., `Modbus FC03 Read Holding Registers → ALLOW`, `Modbus FC05 Write Coil → BLOCKED by L7 Guard`, `HMI Telemetry Inspected`, `Soft-Freeze Applied`), and color-coded Sentinel risk verdict.
     - Includes a **Work Ticket Match Card** at the top of the inspector verifying Ticket ID, Authorized Asset, Authorized Window, and Approver(s).
3. **Pending 4-Eyes Approvals & Ticket Queue:**
   - Displays every pending access request paired with its **Authorization Work Ticket**, requester, target equipment, requested duration/workflow, and 1-click **Approve** / **Decline** buttons (plus a demo-only *"Switch to 2nd Approver"* hint if the current user is the requester).
4. **Active Client Labs & Live Connection Readiness Matrix:**
   - Shows every active virtual lab (Energy EMS, Co-op SCADA, Water WWTP, Manufacturing/Chemical GRFICSv3, Transit Metro/EV) with scenario selector, live reachability + latency (`ms`), protocol badges, **Verify 6-Gate Path** button, and 1-click **Open HMI**, **Open Console**, or **Grant Vendor Pass**.
5. **Recent Auditable Proof & Instant Compliance Export:**
   - Latest verified audit events in plain English + sector compliance bundle selector (`NERC CIP`, `AWIA / EPA`, `IEC 62443`, `NIS2`, `ISO 27001`, `SOC 2`) with 1-click export.

### 5.5 Persistent `+ Grant Vendor Access` Drawer
- Reachable from the top bar everywhere and pre-filled when launched from any equipment row or map node.
- Captures: **Target OT Equipment** (with live Online badge), **Vendor Email**, **Access Timeout (`15m–2h`)**, **Authorization Work Ticket** (create new Work Order inline OR attach to an existing open `WO-...`), **Reason**, and **Mode** (*Direct Supervised Pass* vs *Require 4-Eyes Approval First*).
- On creation: displays the matched `WO-...` ref, single-use `/share/[shareId]` URL, **6-digit verification PIN**, **"Copy Invite"**, and **"Open Vendor Portal (Demo)"**.

### 5.6 Client-Sector Lab Switcher & Per-Sector Interactive Guided Tours
- **Backend addition (`api/src/onepam/labs/catalog.py`):** Add built-in profile **`manufacturing_chemical_briefing`** (`grfics_chemical_plant` with `nominal_reactor` preset) alongside `energy_utility_briefing`, `water_utility_briefing`, `transit_fleet_briefing`, `golden_3_sector`, and `full_5_lab_cyber_range`.
- **Client Sector Switcher (Top Bar):** 1-click loading of any client sector profile via `useLoadAdminLabProfileMutation`, automatically refreshing active labs, equipment reachability, and switching the **Guided Demo Tour** to match that client sector.
- **Per-Sector Interactive Guided Tour Dock (`GuidedDemoTour`):**
  - Tailored 6-step walkthroughs for **Energy & Co-op**, **Water**, **Manufacturing / Chemical**, **Transit & EV**, and **Multi-Sector Executive**, covering the full story:
    1. **Load & Verify Client Lab** — confirms all sector OT equipment and protocol proxies are live & green.
    2. **Design Access Flow & Add Equipment** — opens the visual drag-and-drop Flow Designer (`/workflows`) to show/edit gates, timeouts, and equipment onboarding.
    3. **Match Work Ticket & Grant Vendor Pass** — opens `+ Grant Vendor Access` pre-filled with a realistic sector maintenance scenario + Work Order.
    4. **Approve & Open Vendor Portal** — demonstrates 4-eyes sign-off and opens `/share/[shareId]` so the audience sees the zero-VPN supplier experience (and working proxied HMI / console).
    5. **Monitor Open Access, Live Activity & Pause/Close** — returns to Operations Monitor (`/`) and Live Access Map (`/graph`) to watch the open window, ticking timeout, live vendor activity feed, and test **Pause Safely**, **+15 Min**, or **Close Access Now**.
    6. **Seal & Export Compliance Audit Proof** — shows the tamper-evident hash chain and exports the sector's compliance bundle (`NERC CIP` / `AWIA EPA` / `IEC 62443` / `NIS2`).
  - Every step has a plain-English presenter talking point, real-state verification checkmark, and a 1-click **"Go / Run Step"** button.

### 5.7 Supporting Core Views & 100% Live Verification
- **OT Equipment & Consoles (`/workspace`):** Clean master-detail asset sidebar (live reachability dot, latency, protocol badge) + focused console pane (Live HMI + telemetry, Layer-7 Modbus/DNP3 probe, SSH terminal, RFC-2217 serial, PG18 Historian SQL, HTML5 RDP) + `+ Add Equipment` and `Grant Vendor Pass` shortcuts; decompose `WorkspacePanel.tsx` into focused subcomponents.
- **External Vendor Portal (`/share/[shareId]`):** Crisp zero-jargon PIN unlock card + full-bleed supervised workspace showing countdown, matched Work Ticket, live host status (`Supervised` / `Paused Safely by Facility Manager` / `Closed by Host`), and working HMI / SSH / Serial / RDP access via the new vendor-scoped HTTP proxy fix.
- **Sign-In Screen (`AirlockLoginPage.tsx`):** Clean solid operational sign-in card with `SystemAdmin` as the primary demo presenter launch and clear persona buttons for switching roles.
- **End-to-End Live Verification Plan:**
  - Fix any unhealthy containers (inspect `airlock-malcolm-zeek-live-1`), rebuild `onepam-api` and `onepam-web` in Docker, run backend `pytest` + frontend `vitest` + `next build`, run `scripts/provision_and_verify_full_lab.py` (target: 100% pass across all 5 labs & protocols + Malcolm SIEM), and execute a live browser walkthrough across every sector profile confirming every HMI, console, drag-and-drop flow, open-access monitor, vendor `/share/[shareId]` portal, and audit export works with zero errors.

---

## 6. What's Left to the Builder

- Component file structure and decomposition (splitting `WorkspacePanel.tsx`; authoring `OperationsHome.tsx`, `VisualFlowDesigner.tsx`, `AddEquipmentDrawer.tsx`, `GrantVendorAccessDrawer.tsx`, `LiveActivityMonitor.tsx`, `ClientLabSwitcher.tsx`, `GuidedDemoTour.tsx`, `LabConnectionMatrix.tsx`).
- Exact Tailwind spacing/color refinements within the clean solid light/dark palette.
- Unit tests (`vitest` + `pytest`) covering the new flow designer serialization, sector tour catalog, lab profile (`manufacturing_chemical_briefing`), demo-only zone seeding, and vendor-scoped HTTP proxy isolation.
