# Eigenia Airlock (`One_PAM` · `v2.8`) — Complete Capabilities Reference

This reference maps every production capability in **Eigenia Airlock** to its **target audience**, **UI route**, **REST/WebSocket API**, and **security or OT safety guarantee**. The same summary is exposed programmatically by a running API at `GET /api/v1/capabilities`.

---

## 1. Facility Operations, Approvers & Managers (Users)

| Capability | What It Does | Console Route | Key API Endpoints |
| :--- | :--- | :--- | :--- |
| **Draw.io-Style ITIL Process Builder** | Drag-and-drop 8-stage ITIL OT access workflow designer (`Initiation`, `Authorization & Routing`, `Access Window`, `Delivery`, `Target Equipment`, `Provisioning & 6-Gate Precheck`, `Notifications`, `Close-Out & Audit Seal`) with 4 starter templates, Fullscreen mode, `75% / 100% / Fit` zoom, `Horizontal / Vertical` Dagre layout, Snap-to-Grid, and Undo/Redo. | `/workflows` (`Design` tab) | `GET/PUT /api/v1/workflows`, `POST /api/v1/workflows/validate` |
| **Watch Live Execution Studio** | Launch real access runs directly from the workflow canvas and watch each card update live (`Initiated`, `Waiting`, `Approved`, `6/6 Gates`, `Outbox`, `Sealed`) with inline **Delivery Outbox** (links, 6-digit PINs, receipts), live Soft-Freeze pause, and one-click Merkle Close-Out. | `/workflows` (`Watch Live` tab) | `GET /api/v1/workflows/{id}/runs/{req_id}`, `POST /api/v1/workflows/runs/{req_id}/retry-provisioning`, `POST /api/v1/workflows/runs/{req_id}/closeout` |
| **Multi-Stage Approval Groups & Escalation** | Enforces strict `jit:decide` RBAC combined with **Approval Group** routing (`ot-lead`, `facility-manager`, `ot-security`), no self-/double-approval, asset criticality branching (`condition_criticality`), `On Deny` routing, and real background overdue-approval escalation timers. | `/approvals`, `/workflows` | `POST /api/v1/jit/requests`, `POST /api/v1/jit/requests/{id}/decide` |
| **Live Session Monitoring & OT-Safe Soft-Freeze** | Monitor active SSH, RDP, Serial, and HTTPS OT sessions with live countdowns, activity tickers, window extensions (`+15m`), **Soft-Freeze** (locks unsafe input without dropping live PLC/HMI links), and explicit Emergency Stop. | `/sessions`, `/approvals` | `GET /api/v1/sessions/active`, `POST /api/v1/sessions/{id}/soft-freeze`, `POST /api/v1/sessions/{id}/extend`, `POST /api/v1/sessions/{id}/emergency-stop` |
| **Shared 5-View Collection Explorer** | Switch operational tables and queues seamlessly between **Kanban**, **Cards**, **List**, **Small Icons**, and **Large Icons** with instant search, sort, and facet filters. | `/workspace`, `/requests`, `/tickets`, `/approvals`, `/sessions`, `/admin/assets`, `/fleet` | Shared UI component (`CollectionExplorer.tsx`) |
| **Persistent Work Order / Ticket Desk** | Built-in work-order tracking with priority, linked assets, SLA state, approval coupling, and automatic ticket closure on ITIL run close-out (or external ITSM sync). | `/tickets` | `GET/POST /api/v1/tickets`, `POST /api/v1/tickets/{ref}/close` |
| **Role-Adaptive Workspace & Guided Tours** | Persona-specific home dashboards and guided client demo walkthroughs (Energy, Water, Manufacturing/Chemical, Transit) with plain-language controls. | `/`, `/workspace` | `GET /api/v1/meta`, `GET /api/v1/admin/labs` |
| **Airlock Concierge AI (Toggleable)** | Multi-role conversational assistant that drafts work orders, access requests, vendor passes, and security summaries with mandatory human confirmation cards before any state mutation. | `/concierge` | `POST /api/v1/concierge/sessions`, `POST /api/v1/concierge/sessions/{id}/message` |

---

## 2. External Vendors & Contractors (`VendorGuest`)

| Capability | What It Does | Console Route | Key API Endpoints |
| :--- | :--- | :--- | :--- |
| **Zero-VPN Bundled Multi-Asset Vendor Airlock** | One time-boxed `/share/{shareId}` URL, one 6-digit PIN, and one HttpOnly `airlock_vendor_token` cookie granting access to a bundle of authorized PLCs, HMIs, SSH consoles, or RDP jump hosts with a live **Authorized Equipment Bundle** switcher. | `/share/[shareId]` | `POST /api/v1/single-use/shares/join`, `GET /api/v1/single-use/shares/{id}/session` |
| **Per-Asset Access Mode & Sentinel Guard** | Enforces per-asset `read_only`, `guarded_l7`, `interactive`, `recorded_ssh`, or `supervised_rdp` scope plus Active Sentinel mode (`observe`, `soft_freeze`, `block`) across HTTP OT proxy, WebSocket terminal, and Guacamole RDP. | `/share/[shareId]` | `/api/v1/proxy/ot/{asset_id}/*`, `/ws/terminal/*`, `/ws/rdp/*` |
| **Zero Credential Exposure** | Vaulted target passwords and ephemeral SSH CA certificates are decrypted and injected strictly server-side; contractors never see raw passwords or hold standing directory accounts. | Server-side | `api/src/onepam/accounts/vault.py`, `single_use.py` |

---

## 3. OT & IT Protocol Gateways

| Protocol / Gateway | Capabilities & Safety Controls | Console Route | Port / Endpoint |
| :--- | :--- | :--- | :--- |
| **Layer-7 OT Industrial Proxy** | Protocol-aware read/write inspection for **Modbus TCP**, **DNP3**, **OPC-UA**, and **IEC 61850** with function-code filtering and read-only enforcement. | `/gateways` | `5020`, `20000`, `4840`, `10200` · `/api/v1/gateways/ot-l7/*` |
| **Native SSH-2 / SFTP Bastion & Web PTY** | OpenSSH ephemeral user certificates, pinned host keys, live AI Sentinel command interception, asciicast `.cast` recording, and SFTP AV/CDR scanning (EICAR, disguised `MZ`/ELF/Mach-O inside `.cid`/`.scd`/`.cfg`, ClamAV `zINSTREAM`, ICAP RFC 3507). | `/workspace`, `/gateways` | `:2224` (native SSH), `/ws/terminal/{session_id}` |
| **HTML5 Clientless RDP / VNC** | Browser-native Apache `guacd` proxy with server-side credential injection, clipboard/file ACLs, `.guac` session recording, and Soft-Freeze input lock. | `/workspace`, `/share/[shareId]` | `/ws/rdp/{session_id}` |
| **Legacy Serial / Telnet (RFC 2217)** | Browser terminal bridge to protective relays, RTUs, and serial console servers with full recording and Sentinel checks. | `/gateways` | `/ws/serial/{session_id}` |
| **SSRF-Guarded HTTPS OT Portal Proxy** | Scoped reverse proxy for SCADA HMIs and web panels (strips control-plane auth headers, enforces vendor asset scope & read-only POST blocking, resolves custom HMI subpaths). | `/workspace`, `/share/[shareId]` | `/api/v1/proxy/ot/{asset_id}/{path}` |
| **Historian SQL & Native DB Wire Proxy** | Masked read-only Historian SQL console plus native PostgreSQL & MSSQL wire-protocol inspection for `psql`, DBeaver, and SSMS. | `/gateways` | `/api/v1/gateways/historian/*`, `/api/v1/gateways/db-wire/*` |
| **Outbound `airlock-edge` Reverse Tunnel** | Zero-inbound WebSocket TLS/443 connector for remote substations and air-gapped plant DMZs with CIDR allowlisting and instant revocation. | `/admin/assets` | `/api/v1/edge/*` |

---

## 4. Security, Compliance & Active AI Governance

| Capability | What It Does | Console Route | Key API Endpoints |
| :--- | :--- | :--- | :--- |
| **3-Tier Active AI Sentinel** | Tier-1 de-obfuscator (base64/hex/IFS/alias bypasses) + Tier-2 `pgvector` MITRE ICS/ATT&CK semantic guard + Tier-3 multi-step kill-chain sequence monitor with OT Soft-Exit transitions. | `/sentinel`, `/sandbox` | `POST /api/v1/sentinel/evaluate` |
| **6-Engine Policy ACLs** | Deterministic evaluation across Asset Permissions, Login CIDR/UTC Windows, Asset Access, Command ACLs, Clipboard ACLs, and File Transfer ACLs. | `/policies` | `/api/v1/policies/*` |
| **Tamper-Evident Hash Ledger & CDT Merkle Batches** | Advisory-locked PostgreSQL SHA-256 hash chain with full verification, signed Cyber Digital Twin (CDT) Merkle roots, and compliance bundle exports (**NERC CIP**, **IEC 62443**, **AWIA/EPA**, **NIS2**, **ISO 27001**, **SOC 2**). | `/audits` | `GET /api/v1/audits/verify`, `GET /api/v1/audits/export`, `POST /api/v1/audits/cdt-flush` |
| **Access-Path Topology & Choke-Point Graph** | NetworkX blast-radius and minimum-choke-point analysis rendered in React Flow / Dagre. | `/graph` | `GET /api/v1/graph/topology` |
| **Semantic Session Replay & Search** | `.cast` and `.guac` archive playback with SHA-256 verified downloads and `pgvector` HNSW natural-language transcript search. | `/sessions` | `GET /api/v1/sessions`, `POST /api/v1/search/semantic` |
| **FIPS 140-3 Crypto Profile & Self-Tests** | Optional `AIRLOCK_FIPS_MODE=true` enforcing PBKDF2-HMAC-SHA256 (600k iterations), TLS 1.2+ AEAD, and synchronous NIST CAVP / AES-256-GCM Known-Answer Self-Tests. | `/admin/settings` | `POST /api/v1/admin/fips/self-test` |

---

## 5. System Administration, Multi-Provider AI & Virtual Labs

| Capability | What It Does | Console Route | Key API Endpoints |
| :--- | :--- | :--- | :--- |
| **5 Live Multi-Sector Virtual OT Labs** | Start, stop, tune parameters, load presets, and apply client demo profiles across **Energy Substation EMS**, **Water Treatment WTP**, **Metro Transit Rail**, **GRFICSv2 Chemical + FUXA HMI + EWS RDP**, and **Valley Electric Co-op SCADA/PLC/RTAC/Historian**. | `/admin/labs` | `GET /api/v1/admin/labs`, `POST /api/v1/admin/labs/{id}/action`, `POST /api/v1/admin/labs/profiles/{id}/load` |
| **Multi-Provider AI & LLM Configuration** | Encrypted PostgreSQL runtime settings (zero-restart hot reload) supporting **Google Gemini**, **OpenRouter**, **DeepSeek**, **OpenAI**, **Anthropic**, **Azure OpenAI**, and local **Ollama / vLLM / LM Studio**, plus toggleable Concierge AI. | `/admin/settings` | `GET/PUT /api/v1/admin/settings` |
| **Outbound Email Bus & Delivery Outbox** | Zero-dependency `SMTP`, `Resend`, `SendGrid`, or `Console` delivery with live **Test Email** verification and SSRF-guarded SMS/Webhook delivery receipts. | `/admin/settings`, `/workflows` | `POST /api/v1/admin/settings/test-email` |
| **Users, RBAC Roles, Approval Groups & MFA** | Manage 9 RBAC roles, Approval Group memberships, Passkey/TOTP resets, lockouts, and per-user notification emails. | `/admin/users`, `/account` | `/api/v1/users/*`, `/api/v1/auth/*` |
| **Enterprise SSO, Directories & SCIM 2.0** | Pinned OIDC PKCE, SAML 2.0 XMLDSig, LDAPS, RADIUS, CAS, custom CA cert uploads, and RFC 7643/7644 SCIM 2.0 sub-second kill-switch revocation. | `/admin/identity`, `/identity` | `/api/v1/scim/v2/*`, `/api/v1/auth/sso/*` |
| **Asset Registry, Passive Importers & Vault Rotation** | `ltree` zone trees, read-only Claroty/Dragos/Nozomi/NetBox/ServiceNow/CSV/JSON importers, AES-256-GCM / OpenBao vault, and target-first credential rotation (`linux_ssh`, `ad_ldaps`, `cisco_ie`, `postgres`, `mssql`). | `/admin/assets`, `/admin/vault` | `/api/v1/assets/*`, `/api/v1/importers/*`, `/api/v1/vault/*` |
| **Multi-Site Fleet, Sector Packs & Malcolm SOC** | G&T / MSSP 10–50 site rollup, hot-swappable Sector Packs, and full Malcolm SOC network visibility (Zeek, Suricata, Arkime, OpenSearch). | `/fleet`, `/packs` | `/api/v1/fleet/*`, `/api/v1/packs/*` |

---

## 6. Developer & Integrator Capabilities

- **Self-Documenting OpenAPI 3.1 Control Plane:** Interactive Swagger UI at `/docs`, ReDoc at `/redoc`, OpenAPI JSON at `/openapi.json`, and machine-readable capability manifest at `GET /api/v1/capabilities`.
- **End-to-End Type Safety:** Automatic FastAPI → TypeScript contract generation (`scripts/generate_openapi_types.py` → `web/src/lib/openapi.generated.ts`) verified by `tsc --noEmit` and 30 Vitest test suites (`99` tests).
- **Deterministic Async Test Harness:** FastAPI `TestClient` + `pytest-asyncio` suites runnable cleanly inside Docker without host Python dependency drift (`api/tests/`).
- **MCP OAuth 2.1 AI Agent Governance:** Scoped short-lived tokens and Sentinel inspection for autonomous MCP agents (`/api/v1/mcp/*`).
- **Sovereign Supply Chain (`MPL-2.0`):** Automated CycloneDX 1.6 SBOM + zero-copyleft runtime dependency checker (`scripts/generate_sbom_and_check_licenses.py`), `amd64` + `arm64` Dockerfiles, Kubernetes Helm chart (`deploy/helm/airlock`), and Ed25519 air-gapped bundle builder.
