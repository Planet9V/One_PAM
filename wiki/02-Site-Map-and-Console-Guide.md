# 02 · Complete Site Map and Console Guide

This chapter documents every frontend page, RBAC role & Approval Group permission boundary, the shared 5-view `CollectionExplorer`, multi-subdomain routing, and all backend API routers in **Eigenia Airlock (`v2.8`)**.

---

## 1. Console Navigation, RBAC Roles & Approval Groups

Console navigation (`web/src/lib/navigation.ts`) adapts dynamically to the signed-in user's role across **9 built-in personas**:

| Role | Intended Human Persona | Primary Workspaces |
| :--- | :--- | :--- |
| **`SystemAdmin`** | Platform Administrator / OT Systems Integrator | Full platform (`*`): Assets, Vault, 5-Lab Manager, Users & Approval Groups, SSO/SCIM, AI/Email Settings, ITIL Studio, Fleet, Lead Inbox |
| **`Operator`** | Controls Engineer / Substation Technician | `/workspace`, `/gateways`, `/requests`, `/tickets`, `/sessions`, `/concierge`, `/account` |
| **`Approver`** | OT Lead / Facility Manager / IT Security Manager | `/workflows` (`Watch Live`), `/approvals` (multi-stage + Live Soft-Exit Console), `/tickets`, `/sessions`, `/concierge` |
| **`Dispatcher`** | Ticket Desk / Maintenance Coordinator | `/tickets`, `/requests`, `/approvals`, `/workflows`, `/concierge` (issues single-use Vendor Passes) |
| **`TechSupport`** | Internal Support Technician | `/tickets`, `/workspace` (read-only assets), vendor pass issuance, `/concierge` |
| **`Executive`** | Facility Manager / General Manager | `/` Command Home, `/audits`, `/tickets`, `/workflows`, `/graph`, `/concierge` |
| **`SecurityAuditor`** | NERC CIP / IEC 62443 / NIS2 Compliance Auditor | `/audits`, `/sessions`, `/sentinel`, `/graph`, `/tickets` (read-only; vendor PINs automatically redacted as `***`) |
| **`VendorGuest`** | External Contractor / Relay Vendor | `/share/[shareId]` Bundled Multi-Asset Vendor Airlock only |
| **`ReadOnly`** | Observer / Trainee | Read-only Home, Access Map, Work Orders, Session History |

### Multi-Stage Approval Groups (`v2.8`)
In addition to strict `jit:decide` RBAC, users can belong to one or more **Approval Groups** used by sequential stages and escalation timers inside the ITIL Process Builder:
- `ot-lead` — Operational Technology / Controls Lead (seeded demo user: `priya`)
- `facility-manager` — Plant / Facility Operations Manager (seeded demo user: `elena`)
- `ot-security` — OT Security / Escalation Backup (seeded demo user: `elena`)

### Shared 5-View Collection Explorer (`CollectionExplorer`)
Operational lists (Equipment/Assets, Requests, Work Orders, Approvals, Active Sessions, Multi-Site Fleet) share a unified toolbar allowing every user to switch views without losing filters or sorting:
- **Kanban** (grouped by status/stage)
- **Cards** (rich operational detail cards)
- **List** (high-density tabular rows)
- **Small Icons** (compact tile grid)
- **Large Icons** (presentation/wallboard tiles)

---

## 2. Complete Frontend Site Map (All 35 App Router Routes)

### A. Operations, Process Studio & Live Sessions

| Route | Menu Group | Title & Purpose | File |
| :--- | :--- | :--- | :--- |
| `/` | Home | Role-adaptive home dashboard (`RoleHomeDashboard`) & subdomain rewrite entrypoint | [`web/src/app/page.tsx`](../web/src/app/page.tsx) |
| `/workspace` | Operate | Role workspace, 5-view equipment explorer, one-click SSH/RDP/Serial/HTTPS/Historian launcher | [`web/src/app/workspace/page.tsx`](../web/src/app/workspace/page.tsx) |
| `/workflows` | Operate / Design | **Draw.io-Style ITIL OT Access Process Builder & Watch Live Studio** (8 ITIL categories, 4 starter templates, Fullscreen, Delivery Outbox, Close-Out) | [`web/src/app/workflows/page.tsx`](../web/src/app/workflows/page.tsx) |
| `/approvals` | Operate | Multi-stage JIT approval queue + Live Authorizer Console (`Soft-Freeze`, `+15m Extend`, `Emergency Stop`) | [`web/src/app/approvals/page.tsx`](../web/src/app/approvals/page.tsx) |
| `/requests` | Operate | Time-bound JIT access requests & single-use / bundled Vendor Airlock pass generation | [`web/src/app/requests/page.tsx`](../web/src/app/requests/page.tsx) |
| `/tickets` | Operate | Built-in persistent Work Order / Ticket Desk (Kanban/List/Card views, SLA tracking, auto-close on ITIL close-out) | [`web/src/app/tickets/page.tsx`](../web/src/app/tickets/page.tsx) |
| `/gateways` | Operate | Native DB Wire Proxy (PG/MSSQL), Layer-7 Modbus/DNP3/OPC-UA/IEC 61850 proxy, SFTP AV/CDR & live lab consoles | [`web/src/app/gateways/page.tsx`](../web/src/app/gateways/page.tsx) |
| `/concierge` | Operate | Toggleable Airlock Concierge AI command center with human confirmation cards | [`web/src/app/concierge/page.tsx`](../web/src/app/concierge/page.tsx) |

### B. Monitoring, Auditing & Security Governance

| Route | Menu Group | Title & Purpose | File |
| :--- | :--- | :--- | :--- |
| `/sessions` | Monitor & Audit | Live & closed SSH/RDP/Serial/HTTPS sessions, `.cast` / `.guac` replay player, `pgvector` semantic search | [`web/src/app/sessions/page.tsx`](../web/src/app/sessions/page.tsx) |
| `/audits` | Monitor & Audit | Advisory-locked SHA-256 hash chain verification, CDT Merkle batches, NERC CIP / IEC 62443 / NIS2 / AWIA / SOC 2 exports | [`web/src/app/audits/page.tsx`](../web/src/app/audits/page.tsx) |
| `/sentinel` | Monitor & Audit | Active 3-Tier AI Sentinel telemetry, prompt-injection & multi-step sequence alerts, MCP agent risk controls | [`web/src/app/sentinel/page.tsx`](../web/src/app/sentinel/page.tsx) |
| `/policies` | Monitor & Audit | 6-Engine Policy ACL inspection & simulation (Asset Permission, Login CIDR/UTC, Asset Access, Command, Clipboard, File) | [`web/src/app/policies/page.tsx`](../web/src/app/policies/page.tsx) |
| `/graph` | Monitor & Audit | Interactive React Flow / Dagre blast-radius & minimum-choke-point privilege graph | [`web/src/app/graph/page.tsx`](../web/src/app/graph/page.tsx) |
| `/sandbox` | Monitor & Audit | Interactive command-evaluation & red-team demo sandbox *(hidden automatically when `AIRLOCK_PRODUCTION_MODE=true`)* | [`web/src/app/sandbox/page.tsx`](../web/src/app/sandbox/page.tsx) |

### C. System Administration, Virtual Labs & Multi-Site Scale

| Route | Menu Group | Title & Purpose | File |
| :--- | :--- | :--- | :--- |
| `/admin/labs` | Administer | **5-Lab Industrial OT Manager** (Energy EMS, Water WTP, Metro Rail, GRFICSv2 Chemical/FUXA/RDP, Valley Co-op PLC/RTAC), client demo profiles & live telemetry probes | [`web/src/app/admin/labs/page.tsx`](../web/src/app/admin/labs/page.tsx) |
| `/admin/assets` | Administer | `ltree` zone hierarchy, asset registry, passive OT/CMDB importers (Claroty/Dragos/Nozomi/NetBox/ServiceNow), `airlock-edge` nodes | [`web/src/app/admin/assets/page.tsx`](../web/src/app/admin/assets/page.tsx) |
| `/admin/vault` | Administer | AES-256-GCM / OpenBao vaulted accounts, SSH CA / host keys, manual & automated target-first rotation | [`web/src/app/admin/vault/page.tsx`](../web/src/app/admin/vault/page.tsx) |
| `/admin/users` | Administer | User directory, 9 RBAC roles, **Approval Groups**, email addresses, password/MFA resets & lockouts | [`web/src/app/admin/users/page.tsx`](../web/src/app/admin/users/page.tsx) |
| `/admin/identity` | Administer | Pinned OIDC, SAML 2.0 XMLDSig, LDAPS, RADIUS, CAS providers + SCIM 2.0 bearer tokens | [`web/src/app/admin/identity/page.tsx`](../web/src/app/admin/identity/page.tsx) |
| `/admin/settings` | Administer | **Live Runtime Settings:** Multi-provider AI keys (**Gemini, OpenRouter, DeepSeek, OpenAI, Anthropic, Azure, Ollama/vLLM**), Concierge toggle, Email Bus (`SMTP`/`Resend`/`SendGrid` + Test Email), SIEM/ITSM/CDT, CA upload, FIPS 140-3 self-test | [`web/src/app/admin/settings/page.tsx`](../web/src/app/admin/settings/page.tsx) |
| `/admin/leads` | Administer | CRM-style inbox for commercial vertical website demo requests & status tracking | [`web/src/app/admin/leads/page.tsx`](../web/src/app/admin/leads/page.tsx) |
| `/identity` | Administer | Hardware Passkey, TOTP, lockout thresholds & SCIM kill-switch readiness | [`web/src/app/identity/page.tsx`](../web/src/app/identity/page.tsx) |
| `/packs` | Administer | Hot-swappable modular Sector Packs (`electric_coop`, `critical_manufacturing`, `water_utility`, `default_ci`) | [`web/src/app/packs/page.tsx`](../web/src/app/packs/page.tsx) |
| `/fleet` | Administer | G&T Co-op / MSSP read-only rollup across 10–50 Airlock deployments with FIPS & edge status | [`web/src/app/fleet/page.tsx`](../web/src/app/fleet/page.tsx) |
| `/onboarding` | Administer | Guided implementation & OT rollout checklist Kanban board | [`web/src/app/onboarding/page.tsx`](../web/src/app/onboarding/page.tsx) |

### D. Self-Service, Setup, Bundled Vendor Portal & Public Content

| Route | Audience | Purpose | File |
| :--- | :--- | :--- | :--- |
| `/login` | All users | Passkey/Password/TOTP + SSO sign-in (with one-click demo personas in sandbox mode) | [`web/src/app/login/page.tsx`](../web/src/app/login/page.tsx) |
| `/setup` | Fresh install SystemAdmin | Bootstrap token-protected first-run wizard | [`web/src/app/setup/page.tsx`](../web/src/app/setup/page.tsx) |
| `/account` | Signed-in user | Password change, FIDO2 hardware passkey enrollment, TOTP QR/verify, session revocation | [`web/src/app/account/page.tsx`](../web/src/app/account/page.tsx) |
| `/share/[shareId]` | External Vendor (`VendorGuest`) | **Bundled Multi-Asset Vendor Airlock** — single 6-digit PIN + cookie + Authorized Equipment Bundle switcher (HMI, Terminal, RDP) | [`web/src/app/share/[shareId]/page.tsx`](../web/src/app/share/[shareId]/page.tsx) |
| `/solutions`, `/solutions/[slug]`, `/compare`, `/whitepaper`, `/airlock/whitepaper` | Public / Evaluators | Commercial vertical sites (`electric-coop`, `critical-manufacturing`, `water-utility`), PAM comparison, and executive whitepapers | `web/src/app/solutions/*`, `web/src/app/compare/page.tsx`, `web/src/app/whitepaper/page.tsx` |
| `/api/backend/[...path]` | Internal Proxy | Next.js streaming API proxy forwarding auth & vendor cookies to FastAPI | [`web/src/app/api/backend/[...path]/route.ts`](../web/src/app/api/backend/[...path]/route.ts) |

---

## 3. Multi-Subdomain Routing Matrix

Handled by [`web/src/proxy.ts`](../web/src/proxy.ts) and [`web/src/lib/subdomainRouting.ts`](../web/src/lib/subdomainRouting.ts):

| Incoming Host Header (or `AIRLOCK_DEFAULT_SOLUTION_SLUG`) | Rewrite Behavior at `/` | Infrastructure Location |
| :--- | :--- | :--- |
| `grid.*`, `coop.*`, `electric-coop.*`, `airlock-grid.*` | Rewrites `/` -> `/solutions/electric-coop` | Railway (`airlock-grid`) |
| `factory.*`, `manufacturing.*`, `critical-manufacturing.*`, `airlock-factory.*` | Rewrites `/` -> `/solutions/critical-manufacturing` | Railway (`airlock-factory`) |
| `water.*`, `water-utility.*`, `airlock-water.*` | Rewrites `/` -> `/solutions/water-utility` | Railway (`airlock-water`) |
| `solutions.*`, `airlock-solutions.*` | Rewrites `/` -> `/solutions` | Railway |
| `demo.eigenia.nl`, `training.eigenia.nl`, `airlock.eigenia.nl`, `localhost` | Serves full Airlock Console at `/` | Railway / Home Lab / Local Docker |

---

## 4. Backend API & WebSocket Router Map (29 Modules in `api/src/onepam/routes/`)

All REST endpoints are mounted inside [`api/src/onepam/core/factory.py`](../api/src/onepam/core/factory.py) with live interactive docs at `/docs` (Swagger UI) and `/redoc`:

| Router Module | Primary Responsibilities |
| :--- | :--- |
| `system.py` | `/api/health`, `/api/v1/meta`, **`GET /api/v1/capabilities`** (machine-readable platform manifest), `/api/v1/ha/status` |
| `workflows.py` | **ITIL Process Builder** (`GET/PUT /api/v1/workflows`, `POST /api/v1/workflows/validate`), **Watch Live Run State** (`GET /api/v1/workflows/{id}/runs/{req_id}`), **6-Gate Retry & Close-Out** (`retry-provisioning`, `closeout`), multi-stage JIT requests/decisions, persistent Ticket Desk, ChatOps |
| `labs.py` | **5-Lab Manager** (`/api/v1/admin/labs`): lab catalog, live probes, start/stop/preset actions, client demo profile switching |
| `auth.py` | Login, Passkeys (WebAuthn), TOTP enroll/verify/replay-guard, SSO (OIDC/SAML/LDAPS/RADIUS/CAS), users, RBAC & **Approval Groups** |
| `setup.py` | First-run bootstrap status & `/api/v1/setup/initialize` |
| `admin.py` | Diagnostics, encrypted runtime settings (`/admin/settings` — AI providers, Email Bus, SIEM/CDT), test email dispatch, CA cert upload, key rotation |
| `assets.py` | `ltree` asset zones, asset CRUD, vault credentials, **Bundled Multi-Asset Vendor Airlock** share issuance, PIN join, session resume & revocation |
| `concierge.py` | Toggleable Airlock Concierge multi-session AI conversations, tool preview & human confirmation execute |
| `gateways.py` | Proxied HTTPS OT Portals (multi-asset vendor scope + read-only enforcement), Masked Historian SQL, Native PG/MSSQL wire proxy, Layer-7 OT proxy, SFTP AV/CDR & KoKo bridge |
| `terminal_ws.py` | Interactive WebSocket PTY (`SSH` & `RFC 2217` Serial/Telnet), vendor guard reuse, real-time Sentinel command filtering & Soft-Exit control |
| `rdp_ws.py` | HTML5 WebSocket bridge to Apache `guacd` for clientless RDP/VNC + server-side vault injection + vendor guard reuse |
| `sentinel.py` | Active 3-Tier Sentinel evaluation, command de-obfuscation, Soft-Exit (`Observe/Dual Warn/Freeze`), rule testing |
| `audits.py` | Tamper-evident hash-chained ledger, CDT Merkle proof batches, NERC CIP / IEC 62443 / NIS2 / AWIA / SOC 2 exports |
| `sessions.py` / `search.py` | Live active sessions (role-scoped PIN masking), Soft-Freeze/Extend/Emergency-Stop controls, `.cast`/`.guac` archive downloads & `pgvector` HNSW semantic search |
| `policies.py` | 6-Engine Policy ACL CRUD and live evaluation simulator |
| `graph.py` | NetworkX privilege access-path topology & minimum choke-point computation |
| `edge.py` | Outbound `airlock-edge` connector registration, WebSocket TLS/443 tunnel broker, CIDR allowlist & revocation |
| `importers.py` | Read-only Claroty, Dragos, Nozomi, NetBox, ServiceNow CMDB, CSV & JSON asset discovery sync |
| `scim.py` | RFC 7643/7644 `/scim/v2/Users` & `/Groups` provisioning + sub-second kill-switch |
| `fips.py` | FIPS 140-3 mode status & NIST CAVP / RFC 4231 / AES-256-GCM Known-Answer Self-Tests |
| `fleet.py` | Read-only 10–50 node G&T Co-op / MSSP Fleet dashboard aggregation |
| `packs.py` / `solutions.py` / `board.py` | Sector Pack hot-swapping, vertical solution catalogs + lead inbox, onboarding Kanban board |
| `mcp.py` / `blueprint.py` / `koko.py` / `koko_handshake.py` | Scoped OAuth 2.1 AI agent tokens, compliance blueprint exports, external gateway bridges |
