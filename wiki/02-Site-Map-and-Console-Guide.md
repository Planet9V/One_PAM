# 02 · Complete Site Map and Console Guide

This chapter documents every frontend page, RBAC role permission boundary, multi-subdomain route, and backend API router in **Eigenia Airlock (`v2.6`)**.

---

## 1. Console Navigation Architecture & RBAC Roles

Console navigation (`web/src/lib/navigation.ts`) adapts dynamically to the signed-in user's role across **9 built-in personas**:

| Role | Intended Human Persona | Primary Workspaces |
| :--- | :--- | :--- |
| **`SystemAdmin`** | Platform Administrator / OT Systems Integrator | Full platform (`*`): Assets, Vault, Users, SSO/SCIM, Settings, Workflows, Fleet, Lead Inbox |
| **`Operator`** | Controls Engineer / Substation Technician | `/workspace`, `/gateways`, `/requests`, `/tickets`, `/sessions`, `/concierge`, `/account` |
| **`Approver`** | IT Security Manager / OT Shift Lead | `/approvals` (4-eyes + Live Soft-Exit Console), `/workflows`, `/tickets`, `/sessions`, `/concierge` |
| **`Dispatcher`** | Ticket Desk / Maintenance Coordinator | `/tickets`, `/requests`, `/approvals`, `/workflows`, `/concierge` (issues single-use Vendor Passes) |
| **`TechSupport`** | Internal Support Technician | `/tickets`, `/workspace` (read-only assets), vendor pass issuance, `/concierge` |
| **`Executive`** | Facility Manager / General Manager | `/` Command Home, `/audits`, `/tickets`, `/workflows`, `/graph`, `/concierge` |
| **`SecurityAuditor`** | NERC CIP / IEC 62443 / NIS2 Compliance Auditor | `/audits`, `/sessions`, `/sentinel`, `/graph`, `/tickets` (read-only + compliance bundle exports) |
| **`VendorGuest`** | External Contractor / Relay Vendor | `/share/[shareId]` single-use Guest Vendor Airlock only |
| **`ReadOnly`** | Observer / Trainee | Read-only Home, Topology Graph, Work Orders, Session History |

---

## 2. Complete Frontend Site Map (All 29 App Router Routes)

### A. Operator, Request & Session Workspace

| Route | Menu Group / Hub | Title & Purpose | File |
| :--- | :--- | :--- | :--- |
| `/` | Home | Role-adaptive home dashboard (`RoleHomeDashboard`) & subdomain rewrite entrypoint | [`web/src/app/page.tsx`](../web/src/app/page.tsx) |
| `/workspace` | Connect → **My Systems & Terminal** | Asset inventory filter, one-click SSH/RDP/Serial/HTTPS/Historian connection launcher, embedded terminal | [`web/src/app/workspace/page.tsx`](../web/src/app/workspace/page.tsx) |
| `/gateways` | Connect → **OT Consoles & Virtual Lab** | Native DB Wire Proxy (PG/MSSQL), Layer-7 Modbus/DNP3/OPC-UA/IEC 61850 proxy, SFTP AV/CDR & Electric Co-op lab consoles | [`web/src/app/gateways/page.tsx`](../web/src/app/gateways/page.tsx) |
| `/requests` | Work Orders → **Request Access & Passes** | Time-bound JIT access requests & single-use Guest Vendor Airlock pass generation | [`web/src/app/requests/page.tsx`](../web/src/app/requests/page.tsx) |
| `/tickets` | Work Orders → **Work Orders (Ticket Desk)** | Built-in persistent ticketing desk (intake, triage, status, assignee, linked assets & emails) | [`web/src/app/tickets/page.tsx`](../web/src/app/tickets/page.tsx) |
| `/approvals` | Work Orders → **Approvals & Live Sessions** | 4-Eyes JIT approval queue + Live Authorizer Console (`Observe & Warn`, `Dual Warning`, `Graceful Exit`, `Step-Up Freeze`) | [`web/src/app/approvals/page.tsx`](../web/src/app/approvals/page.tsx) |
| `/concierge` | Header / Home → **Airlock Concierge Crew** | Toggleable multi-agent AI command center orchestrating work orders, approvals, and access checks with confirmation gates | [`web/src/app/concierge/page.tsx`](../web/src/app/concierge/page.tsx) |

### B. Activity, Auditing & AI Governance

| Route | Menu Group / Hub | Title & Purpose | File |
| :--- | :--- | :--- | :--- |
| `/sessions` | Activity & Audits → **Session History** | Live & closed SSH/RDP/Serial/HTTPS sessions, `.cast` / `.guac` replay player, `pgvector` semantic transcript search | [`web/src/app/sessions/page.tsx`](../web/src/app/sessions/page.tsx) |
| `/audits` | Activity & Audits → **Audit Trail** | Advisory-locked SHA-256 hash chain verification, CDT Merkle batches, NERC CIP / IEC 62443 / NIS2 / AWIA / SOC 2 exports | [`web/src/app/audits/page.tsx`](../web/src/app/audits/page.tsx) |
| `/sentinel` | Activity & Audits → **Security & Reports** | Active 3-Tier AI Sentinel telemetry, prompt-injection & multi-step sequence alerts, MCP agent risk controls | [`web/src/app/sentinel/page.tsx`](../web/src/app/sentinel/page.tsx) |
| `/sandbox` | Activity & Audits → **Safety Test Sandbox** | Interactive command-evaluation & red-team demo sandbox *(hidden automatically when `AIRLOCK_PRODUCTION_MODE=true`)* | [`web/src/app/sandbox/page.tsx`](../web/src/app/sandbox/page.tsx) |

### C. Workflows, Policies & Administration

| Route | Menu Group / Hub | Title & Purpose | File |
| :--- | :--- | :--- | :--- |
| `/workflows` | Workflows & Tickets → **Approval Workflows** | 4-Stage Visual Workflow Studio (`Intake` → `Policy & Gateways` → `4-Eyes Escalation` → `Execution & Rotation`) | [`web/src/app/workflows/page.tsx`](../web/src/app/workflows/page.tsx) |
| `/policies` | Workflows & Tickets → **Access Rules** | 6-Engine Policy ACL inspection & simulation (Asset Permission, Login CIDR/UTC, Asset Access, Command, Clipboard, File) | [`web/src/app/policies/page.tsx`](../web/src/app/policies/page.tsx) |
| `/graph` | Workflows & Tickets → **Access Map** | Interactive React Flow / Dagre blast-radius & minimum-choke-point privilege graph | [`web/src/app/graph/page.tsx`](../web/src/app/graph/page.tsx) |
| `/onboarding` | Workflows & Tickets → **Rollout Checklist** | Guided implementation & OT deployment checklist Kanban board | [`web/src/app/onboarding/page.tsx`](../web/src/app/onboarding/page.tsx) |
| `/admin/assets` | Systems & Vault → **Protected Systems** | `ltree` zone hierarchy, asset registry, passive OT/CMDB importers (Claroty/Dragos/Nozomi/NetBox/ServiceNow), `airlock-edge` nodes | [`web/src/app/admin/assets/page.tsx`](../web/src/app/admin/assets/page.tsx) |
| `/admin/vault` | Systems & Vault → **Credentials Vault** | AES-256-GCM / OpenBao vaulted accounts, SSH CA / host keys, manual & automated target-first rotation | [`web/src/app/admin/vault/page.tsx`](../web/src/app/admin/vault/page.tsx) |
| `/packs` | Systems & Vault → **Industry Templates** | Hot-swappable modular Sector Packs (`electric_coop`, `critical_manufacturing`, `water_utility`, `default_ci`) | [`web/src/app/packs/page.tsx`](../web/src/app/packs/page.tsx) |
| `/fleet` | Systems & Vault → **Multi-Site Fleet** | G&T Co-op / MSSP read-only rollup across 10–50 Airlock deployments with FIPS & edge status | [`web/src/app/fleet/page.tsx`](../web/src/app/fleet/page.tsx) |
| `/admin/users` | People & Access → **Users & Roles** | User directory, RBAC role assignment, email addresses for notifications, password/MFA reset & lockouts | [`web/src/app/admin/users/page.tsx`](../web/src/app/admin/users/page.tsx) |
| `/admin/identity` | People & Access → **SSO & Directories** | Pinned OIDC, SAML 2.0 XMLDSig, LDAPS, RADIUS, CAS providers + SCIM 2.0 bearer tokens | [`web/src/app/admin/identity/page.tsx`](../web/src/app/admin/identity/page.tsx) |
| `/identity` | People & Access → **Sign-In & MFA Policies** | Hardware Passkey, TOTP, lockout thresholds & SCIM kill-switch readiness | [`web/src/app/identity/page.tsx`](../web/src/app/identity/page.tsx) |
| `/admin/leads` | People & Access → **Pilot Leads** | CRM-style inbox for commercial vertical website demo requests & status tracking | [`web/src/app/admin/leads/page.tsx`](../web/src/app/admin/leads/page.tsx) |
| `/admin/settings` | Header → **Settings & System Health** | Live runtime config: AI Sentinel & Concierge toggle/providers, Email Bus (`SMTP`/`Resend`/`SendGrid` + Test Email), SIEM/ITSM/CDT, TLS CA upload, FIPS 140-3 self-test | [`web/src/app/admin/settings/page.tsx`](../web/src/app/admin/settings/page.tsx) |

### D. Self-Service, Setup, Guest Airlock & Public Marketing Sites

| Route | Audience | Purpose | File |
| :--- | :--- | :--- | :--- |
| `/login` | All authenticated users | Passkey/Password/TOTP + SSO sign-in (with one-click demo personas when `AIRLOCK_SEED_DEMO_USERS=true`) | [`web/src/app/login/page.tsx`](../web/src/app/login/page.tsx) |
| `/setup` | Fresh install SystemAdmin | Bootstrap token-protected first-run wizard (organization, URL, initial sector pack, admin password/TOTP) | [`web/src/app/setup/page.tsx`](../web/src/app/setup/page.tsx) |
| `/account` | Signed-in user | Password change, FIDO2 hardware passkey enrollment, TOTP QR/verify, session revocation | [`web/src/app/account/page.tsx`](../web/src/app/account/page.tsx) |
| `/share/[shareId]` | External Vendor (`VendorGuest`) | Single-use Guest Vendor Airlock URL delivering scoped terminal/HMI access with zero standing account | [`web/src/app/share/[shareId]/page.tsx`](../web/src/app/share/[shareId]/page.tsx) |
| `/solutions` & `/solutions/[slug]` | Public Marketing Visitors | Commercial landing hub & vertical sites (`electric-coop`, `critical-manufacturing`, `water-utility`) with lead capture | [`web/src/app/solutions/[slug]/page.tsx`](../web/src/app/solutions/[slug]/page.tsx) |

---

## 3. Multi-Subdomain Routing Matrix

Handled by [`web/src/proxy.ts`](../web/src/proxy.ts) and [`web/src/lib/subdomainRouting.ts`](../web/src/lib/subdomainRouting.ts):

| Incoming Host Header (or `AIRLOCK_DEFAULT_SOLUTION_SLUG`) | Rewrite Behavior at `/` | Infrastructure Location |
| :--- | :--- | :--- |
| `grid.*`, `coop.*`, `electric-coop.*`, `airlock-grid.*` | Rewrites `/` -> `/solutions/electric-coop` | Railway (`airlock-grid`) |
| `factory.*`, `manufacturing.*`, `critical-manufacturing.*`, `airlock-factory.*` | Rewrites `/` -> `/solutions/critical-manufacturing` | Railway (`airlock-factory`) |
| `water.*`, `water-utility.*`, `airlock-water.*` | Rewrites `/` -> `/solutions/water-utility` | Railway (`airlock-water`) |
| `solutions.*`, `airlock-solutions.*` | Rewrites `/` -> `/solutions` | Railway |
| `demo.eigenia.nl`, `training.eigenia.nl`, `airlock.eigenia.nl`, `localhost` | Serves full Airlock Console at `/` (or public product hub when configured) | Railway (`airlock-web`) / Home Lab (`demo.eigenia.nl`) |

---

## 4. Backend API & WebSocket Router Map (`api/src/onepam/routes/`)

All REST endpoints are mounted under `/api/...` inside [`api/src/onepam/core/factory.py`](../api/src/onepam/core/factory.py) (proxied by Next.js `/api/backend/*` or Caddy):

| Router Module | Primary Responsibilities |
| :--- | :--- |
| `auth.py` | Login, Passkeys (WebAuthn), TOTP enroll/verify/replay-guard, SSO (OIDC/SAML/LDAPS/RADIUS/CAS), users & RBAC |
| `setup.py` | First-run bootstrap status & `/api/v1/setup/initialize` |
| `admin.py` | Diagnostics, runtime settings (`/admin/settings`), test email dispatch, CA certificate upload, key rotation |
| `assets.py` | `ltree` asset zones, asset CRUD, vault credentials, single-use Vendor Airlock pass generation & share consumption |
| `workflows.py` | Persistent Ticket Desk (`/tickets`), 4-stage Workflow Designer CRUD, 4-eyes JIT request/approval lifecycle & ChatOps |
| `concierge.py` | Toggleable Airlock Concierge multi-session AI conversations, prompt dispatch, tool preview & human confirmation execute |
| `gateways.py` | Proxied HTTPS OT Portals, Masked Historian SQL queries, Native PG/MSSQL wire proxy, Layer-7 OT proxy, SFTP AV/CDR & KoKo bridge |
| `terminal_ws.py` | Interactive WebSocket PTY (`SSH` & `RFC 2217` Serial/Telnet), real-time Sentinel command filtering & Soft-Exit control |
| `rdp_ws.py` | HTML5 WebSocket bridge to Apache `guacd` for clientless RDP/VNC + server-side vault injection |
| `sentinel.py` | Active 3-Tier Sentinel evaluation, command de-obfuscation, Soft-Exit (`Observe/Dual Warn/Freeze`), rule testing |
| `audits.py` | Tamper-evident hash-chained ledger, CDT Merkle proof batches, NERC CIP / IEC 62443 / NIS2 / AWIA / SOC 2 exports |
| `sessions.py` / `search.py` | Active/closed sessions, `.cast`/`.guac` archive downloads & `pgvector` HNSW semantic transcript search |
| `policies.py` | 6-Engine Policy ACL CRUD and live evaluation simulator |
| `graph.py` | NetworkX privilege access-path topology & minimum choke-point computation |
| `edge.py` | Outbound `airlock-edge` connector registration, WebSocket TLS/443 tunnel broker, CIDR allowlist & revocation |
| `importers.py` | Read-only Claroty, Dragos, Nozomi, NetBox, ServiceNow CMDB, CSV & JSON asset discovery sync |
| `scim.py` | RFC 7643/7644 `/scim/v2/Users` & `/Groups` provisioning + sub-second kill-switch |
| `fips.py` | FIPS 140-3 mode status & NIST CAVP / RFC 4231 / AES-256-GCM Known-Answer Self-Tests |
| `fleet.py` | Read-only 10–50 node G&T Co-op / MSSP Fleet dashboard aggregation |
| `packs.py` / `solutions.py` / `board.py` | Sector Pack hot-swapping, vertical solution catalogs + lead inbox, onboarding Kanban board |
| `mcp.py` / `blueprint.py` / `system.py` | Scoped OAuth 2.1 AI agent tokens, compliance blueprint exports, health & readiness probes |
