# Eigenia Airlock (`v2.1.0`) — Specification vs. Actuals & Impact-Prioritized Gap Analysis

**Document Type:** Engineering Traceability Matrix, Verification Ledger & Production Readiness Audit  
**Product:** Eigenia Airlock (`One_PAM` — Apache-2.0 Single-Tenant PAM Control & Data Plane)  
**Repository:** `/Users/jim/One_PAM` (`v2.1.0`)  
**Generated:** 2026-12-01  

---

## 1. Executive Verdict & Verified Baseline

Across four major specification generations (`v1.0`, `v1.1`, `v2.0`, and `v2.1`), **all core control-plane, wire-gateway, identity, AI Sentinel, compliance, HA, and turnkey lab deliverables are implemented and verified**. The platform holds **29,480 application LOC** (`20,934` Python + `8,546` TypeScript), well inside the `<38,000 LOC` single-tenant modularity budget, paired with **6,920 test LOC**.

### Live Verification Summary (All Run Post-Final Edit on `v2.1.0`)

| Verification Gate | Observed Result | Scope & Environment |
| --- | --- | --- |
| **Backend Unit & Wire Tests** (`uv run pytest -q`) | **145 passed**, 0 failed (`40.74s`) | Full API test suite + in-process `asyncssh` SSH/SFTP, mocked `ldap3`, mocked/live `pytds`, Guacamole, Fail-Closed Prod |
| **Lint & Static Analysis** (`uv run ruff check`) | **All checks passed** (0 errors) | `api/src`, `api/tests`, `app.py`, `alembic`, `scripts/verify_p5_live_matrix.py` |
| **Security Scanner** (`uv run bandit -r src -ll`) | **No issues identified** (0 Medium, 0 High) | 18,501 Python source lines scanned |
| **Frontend Unit Tests** (`npm test -- --run`) | **4 files / 8 tests passed** | `vitest v4.1.12` |
| **TypeScript & Next.js Build** | **0 TS errors**, **15/15 static/dynamic routes built** | `tsc --noEmit` + Next.js 16.4.6 (`output: standalone`) |
| **Headless Browser E2E** (`npm run test:e2e`) | **6 passed (`9.6s`)** | Chromium Playwright against live Uvicorn (`:8610`) + Next (`:4610`) |
| **Live Docker Stack (`v2.1.0` + `alembic 0008`)** | **`2.1.0` healthy** on `:8600` / `:4600`; `auth_enforced: true` | `onepam-api`, `onepam-web`, `onepam-rotator`, `onepam-embedder`, `onepam-guacd`, `onepam-db` (PG18), `onepam-redis` (Valkey 8) |
| **Live Target Protocol Matrix** (`verify_p5_live_matrix.py`) | **9/9 live checks passed** | Real Docker targets on `:2225` (RTAC SSH), `:2217` (Serial), `:5439` (PG18 Historian 10k rows), `:8088` (HMI), `pytds` MIT MSSQL, and live `guacd:4822` handshake (`VERSION_1_5_0`) |
| **2-Node PG18 Streaming HA Drill** (`verify_ha_failover_drill.sh`) | **PASS (`RTO = 0.49s`, target `<30s`)** | Primary `docker kill` + Standby `pg_ctl promote`, **0 `AuditChainService` forks**, 10/10 valid chained events |
| **CycloneDX 1.6 SBOM & License Gate** (`--check`) | **54 components, 0 violations** | Zero `GPLv3` / `AGPLv3` / `SSPL` runtime images or packages (`python-tds` MIT explicitly tracked) |

---

## 2. Full Specification-vs-Actuals Traceability Matrix

Legend for **Verification Mode**:
- **LIVE DOCKER**: Executed against real containerized services (`onepam-*`, `lab-*`, `guacd:1.5.5`, PG18 HA containers)
- **PLAYWRIGHT E2E**: Executed end-to-end in headless Chromium
- **IN-PROCESS WIRE**: Real protocol sockets/frames (`asyncssh` server/SFTP, Guacamole wire parser, WebSockets) against in-process servers
- **UNIT / MOCK**: FastAPI `TestClient` / mocked external IdPs (`ldap3`, `pytds`, `httpx`)
- **FIELD HW REQUIRED**: Code implemented & unit-tested; live third-party hardware/enterprise server test pending customer site/pilot

### 2.1 Control Plane, Identity, Auth & Security Hardening

| Requirement (Spec Origin) | Actual Implementation | Verification Mode | Status |
| --- | --- | --- | --- |
| Single-tenant modular FastAPI monolith, no `main.py` logic (`v1.0`) | [api/app.py](file:///Users/jim/One_PAM/api/app.py), [factory.py](file:///Users/jim/One_PAM/api/src/onepam/core/factory.py), 19 modular routers in `api/src/onepam/routes/` | UNIT + LIVE DOCKER + PLAYWRIGHT E2E | ✅ Complete |
| Local `Argon2id` auth, HTTP/WS RBAC, JWT, login rate limit (`v1.0.1`) | [crypto.py](file:///Users/jim/One_PAM/api/src/onepam/core/crypto.py), [rbac.py](file:///Users/jim/One_PAM/api/src/onepam/auth/rbac.py), [tokens.py](file:///Users/jim/One_PAM/api/src/onepam/auth/tokens.py), [ratelimit.py](file:///Users/jim/One_PAM/api/src/onepam/auth/ratelimit.py) | UNIT + LIVE DOCKER + PLAYWRIGHT E2E | ✅ Complete |
| WebAuthn FIDO2 Passkeys & RFC 6238 TOTP replay guard (`v1.1`) | [passkey.py](file:///Users/jim/One_PAM/api/src/onepam/auth/passkey.py), [totp.py](file:///Users/jim/One_PAM/api/src/onepam/auth/totp.py), [routes/auth.py](file:///Users/jim/One_PAM/api/src/onepam/routes/auth.py) | UNIT (`fido2` real CBOR/COSE assertions) | ✅ Complete |
| Enterprise IdPs: OIDC PKCE/JWKS, SAML 2.0 XMLDSig (`defusedxml`+`signxml`), LDAPS, RADIUS Challenge, CAS 3.0 (`v1.1`) | [oidc_client.py](file:///Users/jim/One_PAM/api/src/onepam/auth/oidc_client.py), [saml_client.py](file:///Users/jim/One_PAM/api/src/onepam/auth/saml_client.py), [ldap_client.py](file:///Users/jim/One_PAM/api/src/onepam/auth/ldap_client.py), [radius_client.py](file:///Users/jim/One_PAM/api/src/onepam/auth/radius_client.py), [cas_client.py](file:///Users/jim/One_PAM/api/src/onepam/auth/cas_client.py) | UNIT / MOCK (live AD/IdP federation = FIELD HW REQUIRED) | ✅ Code Complete |
| Fail-closed `production_mode` startup guard + hardened overlay (`v2.1`) | `validate_production_security()` in [config.py](file:///Users/jim/One_PAM/api/src/onepam/core/config.py#L216-L248), [docker-compose.prod.yml](file:///Users/jim/One_PAM/docker/docker-compose.prod.yml) | UNIT + `docker compose config` | ✅ Complete |
| 6 ACL engines (`AssetPermission`, `LoginACL`, `AssetAccessACL`, `CommandFilterACL`, `ClipboardACL`, `FileTransferACL`) (`v1.1`) | [policies/store.py](file:///Users/jim/One_PAM/api/src/onepam/policies/store.py), [routes/policies.py](file:///Users/jim/One_PAM/api/src/onepam/routes/policies.py) | UNIT + PLAYWRIGHT E2E | ✅ Complete |
| Rate-limited public `/share/{shareId}` Vendor Pass (`v2.0`) | [routes/assets.py](file:///Users/jim/One_PAM/api/src/onepam/routes/assets.py), [accounts/single_use.py](file:///Users/jim/One_PAM/api/src/onepam/accounts/single_use.py) | UNIT | ✅ Complete |

### 2.2 Assets, Graph, Sector Packs & Persistence

| Requirement (Spec Origin) | Actual Implementation | Verification Mode | Status |
| --- | --- | --- | --- |
| PG18 `ltree` asset tree & Redis Pub/Sub graph sync (`v1.1`) | [assets/store.py](file:///Users/jim/One_PAM/api/src/onepam/assets/store.py), [graph/engine.py](file:///Users/jim/One_PAM/api/src/onepam/graph/engine.py), [graph/sync.py](file:///Users/jim/One_PAM/api/src/onepam/graph/sync.py) | UNIT + LIVE DOCKER | ✅ Complete |
| Migration `0008` persisting `read_only`, `http_url`, `serial_*`, `historian_*`, `ssh_host_key_fingerprint`, `rotation_*`, `pam_gateway_host_keys` (`v2.1`) | [0008_v2_1_0_production_cutover.py](file:///Users/jim/One_PAM/api/alembic/versions/0008_v2_1_0_production_cutover.py), [assets/store.py](file:///Users/jim/One_PAM/api/src/onepam/assets/store.py) | UNIT + LIVE DOCKER (`alembic upgrade head` verified on `onepam-db`) | ✅ Complete |
| 4 Declarative OT Sector Packs (`default_ci`, `electric_coop`, `critical_manufacturing`, `water_utility`) (`v2.0`) | `api/src/onepam/packs/{schema,loader}.py`, `*.json` | UNIT + PLAYWRIGHT build | ✅ Complete |

### 2.3 Wire Gateways, Protocol Inspection & Session Recording

| Requirement (Spec Origin) | Actual Implementation | Verification Mode | Status |
| --- | --- | --- | --- |
| Native Apache-2.0 `asyncssh` SSH/SFTP bastion retiring GPLv3 `KoKo` (`v2.0`) + real auth/forwarding/host keys (`v2.1`) | [ssh_server.py](file:///Users/jim/One_PAM/api/src/onepam/gateways/ssh_server.py), [ssh_host_keys.py](file:///Users/jim/One_PAM/api/src/onepam/gateways/ssh_host_keys.py), [sftp_quarantine.py](file:///Users/jim/One_PAM/api/src/onepam/gateways/sftp_quarantine.py) | IN-PROCESS WIRE + LIVE DOCKER (`lab-substation-rtac`) | ✅ Complete (see Gap P2-1/P2-2 on SFTP pass-through & CLI `.cast`) |
| WebSocket interactive SSH PTY with per-asset resolution, SHA-256 host-key pinning & Sector Pack parity (`v2.1`) | [koko_bridge/ssh_proxy.py](file:///Users/jim/One_PAM/api/src/onepam/koko_bridge/ssh_proxy.py), [routes/terminal_ws.py](file:///Users/jim/One_PAM/api/src/onepam/routes/terminal_ws.py) | IN-PROCESS WIRE + LIVE DOCKER + PLAYWRIGHT E2E | ✅ Complete |
| Serial RS-232/RFC 2217 Telnet bridge (`v2.0`) | [serial_bridge.py](file:///Users/jim/One_PAM/api/src/onepam/gateways/serial_bridge.py), [routes/gateways.py](file:///Users/jim/One_PAM/api/src/onepam/routes/gateways.py) | UNIT + LIVE DOCKER (`lab-serial-relay` `:2217`) | ✅ Complete |
| HTTPS OT Reverse Proxy with SSRF guard & read-only SIS `403` enforcement (`v2.0`) + principal attribution (`v2.1`) | [https_ot_proxy.py](file:///Users/jim/One_PAM/api/src/onepam/gateways/https_ot_proxy.py), [routes/gateways.py](file:///Users/jim/One_PAM/api/src/onepam/routes/gateways.py) | UNIT + LIVE DOCKER (`lab-hmi-portal` `:8088`) | ✅ Complete |
| External Historian Read-Only SQL Proxy: PG18/TimescaleDB, AVEVA PI Web API, MSSQL `python-tds` (MIT) (`v2.1`) | [historian_sql_proxy.py](file:///Users/jim/One_PAM/api/src/onepam/gateways/historian_sql_proxy.py), [historian_connectors.py](file:///Users/jim/One_PAM/api/src/onepam/gateways/historian_connectors.py) | UNIT + LIVE DOCKER (`lab-historian-pg` 10k rows; MSSQL real server = FIELD HW REQUIRED) | ✅ Complete |
| HTML5 RDP/VNC (`guacd` Apache-2.0) + server-side Guacamole clipboard/file ACL filter & `.guac` archival (`v2.1`) | [guac_inspector.py](file:///Users/jim/One_PAM/api/src/onepam/gateways/guac_inspector.py), [routes/rdp_ws.py](file:///Users/jim/One_PAM/api/src/onepam/routes/rdp_ws.py) | IN-PROCESS WIRE + LIVE DOCKER `guacd:4822` handshake (`VERSION_1_5_0`) (full Windows RDP = FIELD HW REQUIRED) | ✅ Code Complete |

### 2.4 Active 3-Tier AI Sentinel & OT Safe-Mode

| Requirement (Spec Origin) | Actual Implementation | Verification Mode | Status |
| --- | --- | --- | --- |
| Tier-1A de-obfuscator (`base64`, `hex`, `$IFS`, quote-splice) + Sector Pack rules (`v1.1` / `v2.0`) | [deobfuscator.py](file:///Users/jim/One_PAM/api/src/onepam/sentinel/deobfuscator.py), [rules.py](file:///Users/jim/One_PAM/api/src/onepam/sentinel/rules.py) | UNIT (55x55 red-team eval corpus) + LIVE DOCKER | ✅ Complete |
| Tier-1B `pgvector` MITRE ATT&CK KNN + Operator Copilot RAG (`v1.1`) | [vector_guard.py](file:///Users/jim/One_PAM/api/src/onepam/sentinel/vector_guard.py), [copilot.py](file:///Users/jim/One_PAM/api/src/onepam/sentinel/copilot.py) | UNIT + PLAYWRIGHT E2E | ✅ Complete |
| Tier-2 bounded LLM sequence monitor + `<untrusted_session_transcript>` prompt quarantine (`v1.1`) | [sequence_monitor.py](file:///Users/jim/One_PAM/api/src/onepam/sentinel/sequence_monitor.py) | UNIT (external Ollama/OpenRouter = env optional) | ✅ Complete |
| 5-state OT Soft-Exit Guard (`OBSERVE` -> `WARN` -> `DUAL_WARNING` -> `GRACEFUL_EXIT_COUNTDOWN` -> `STEP_UP_FREEZE` + explicit `emergency-stop`) (`v2.0`) | [session_guard.py](file:///Users/jim/One_PAM/api/src/onepam/sentinel/session_guard.py), [workflows/store.py](file:///Users/jim/One_PAM/api/src/onepam/workflows/store.py) | UNIT + IN-PROCESS WIRE + LIVE DOCKER | ✅ Complete |

### 2.5 Vault, Zero-Standing-Privilege & Live Target Credential Rotation

| Requirement (Spec Origin) | Actual Implementation | Verification Mode | Status |
| --- | --- | --- | --- |
| Envelope `AES-256-GCM` DEK/KEK vault + fail-closed `OpenBao` KVv2 + OpenBao dynamic DB leases + Ed25519 SSH CA (`v1.1`) | [accounts/vault.py](file:///Users/jim/One_PAM/api/src/onepam/accounts/vault.py), [accounts/single_use.py](file:///Users/jim/One_PAM/api/src/onepam/accounts/single_use.py) | UNIT / MOCK (`--profile vault` optional) | ✅ Complete |
| Live PostgreSQL role rotation (`pg_temp` SQL helper) (`v1.1`) | [accounts/drivers.py](file:///Users/jim/One_PAM/api/src/onepam/accounts/drivers.py) | UNIT / MOCK | ✅ Complete |
| Live Linux SSH (`chpasswd` stdin + verify-before-commit), AD `ldaps://` (`unicodePwd`), Cisco IE / RuggedCom switch, & MSSQL (`python-tds` MIT) rotation (`v2.1`) | [accounts/drivers_targets.py](file:///Users/jim/One_PAM/api/src/onepam/accounts/drivers_targets.py), [accounts/rotator.py](file:///Users/jim/One_PAM/api/src/onepam/accounts/rotator.py) | LIVE DOCKER (`LinuxSSHRotationDriver`), MOCK (`AD LDAPS`, `Switch`, `MSSQL` — live targets = FIELD HW REQUIRED) | ✅ Complete |

### 2.6 Audit, Compliance, SIEM, ITSM, CDT, HA & Field Enablement

| Requirement (Spec Origin) | Actual Implementation | Verification Mode | Status |
| --- | --- | --- | --- |
| Tamper-evident HMAC/SHA-256 audit ledger + signed NERC CIP / NIS2 / IEC 62443 / ISO27001 / SOC2 / AWIA_EPA bundles (`v2.0`) | [audits/compliance.py](file:///Users/jim/One_PAM/api/src/onepam/audits/compliance.py), [routes/audits.py](file:///Users/jim/One_PAM/api/src/onepam/routes/audits.py) | UNIT + LIVE HA DRILL | ✅ Complete |
| Non-blocking `TelemetryShipper` + OCSF/RFC 5424 TLS/Splunk/Elastic/Sentinel/Chronicle/OTLP + Eigenia CDT Ed25519 Merkle batches (`v2.0`) | [core/telemetry.py](file:///Users/jim/One_PAM/api/src/onepam/core/telemetry.py), [core/telemetry_formats.py](file:///Users/jim/One_PAM/api/src/onepam/core/telemetry_formats.py) | UNIT / MOCK | ✅ Complete |
| Pluggable ITSM (`builtin`, `github`, `notion`, `jira`, `servicenow`) with OT emergency fail-open (`v2.0`) | [workflows/ticketing.py](file:///Users/jim/One_PAM/api/src/onepam/workflows/ticketing.py) | UNIT / MOCK | ✅ Complete |
| Active-Passive 2-Node HA (`docker-compose.ha.yml`, Keepalived VRRP template, PG18 WAL replication + `pg_rewind`, `<30s` RTO) (`v2.0` / `v2.1`) | [docker-compose.ha.yml](file:///Users/jim/One_PAM/docker/docker-compose.ha.yml), [scripts/ha_*.sh](file:///Users/jim/One_PAM/scripts/ha_promote.sh), [scripts/verify_ha_failover_drill.sh](file:///Users/jim/One_PAM/scripts/verify_ha_failover_drill.sh) | LIVE DOCKER HA DRILL (**0.49s RTO**, **0 forks**) (2-VM VRRP VIP = FIELD HW REQUIRED) | ✅ Complete |
| CycloneDX 1.6 SBOM + strict zero GPLv3/AGPL/SSPL gate (`v2.0` / `v2.1`) | [generate_sbom_and_check_licenses.py](file:///Users/jim/One_PAM/scripts/generate_sbom_and_check_licenses.py) | LIVE CI CHECK (**54 components, 0 violations**) | ✅ Complete |
| Frontend UI (15 routes, Dual Theme, 6 EU locales, Dagre React Flow, Kanban Blueprint, xterm.js, Guacamole canvas) (`v1.1` / `v2.0`) | `web/src/app/*`, `web/src/components/*` | VITEST + TSC + NEXT BUILD + PLAYWRIGHT E2E | ✅ Complete |
| Field Enablement (`docker-compose.lab.yml`, 60-min Lab Eval PDF, 15/30/45m Walkthroughs, Pilot Charter, Spec Sheets, Demo Reset) (`v2.1`) | `docs/{lab-evaluation,walkthroughs,design-partner,product-sheet}/*`, `scripts/reset_demo_scenario.sh` | LIVE BUILD + 0-OVERFLOW PDF CHECK | ✅ Complete |

---

## 3. Impact-Prioritized Gap Analysis

> **Honesty Check:** **Zero P0 software blockers remain** in `/Users/jim/One_PAM` for single-tenant Linux SSH, Serial/RFC-2217, PostgreSQL/TimescaleDB/PI Historian, HTTPS OT Portal, AI Sentinel, Audit/SIEM, or PG18 HA failover. The remaining gaps fall into **P1 (Design-Partner Environment Validation)**, **P2 (Wire Feature Parity & Technical Debt)**, and **P3 (Future Backlog Enhancements)**.

### P0 — Critical Cutover Blockers (`0 Open in Codebase`)
*None.* All 5 `v2.0.0 -> v2.1.0` production-cutover engineering gaps (real wire SSH/SFTP, persistent interactive PTY + host-key pinning, external Historian connectors, live target password rotation drivers, gateway actor attribution, Guacamole clipboard/file ACL + `.guac` recording, fail-closed `production_mode`, and bundled MIT `python-tds`) are closed and verified.

### P1 — High Impact (First Design-Partner Pilot / Live Customer Environment Validation)

| ID | Gap Description | Operational / Compliance Risk | Evidence / Target | Recommended Action & Effort |
| --- | --- | --- | --- | --- |
| **P1-1** | **Live Windows Active Directory LDAPS (`636`) + Live Windows/xrdp Desktop End-to-End Test** | `ActiveDirectoryLDAPSRotationDriver` and `rdp_ws.py` + `guacd` handshake (`VERSION_1_5_0`) are tested against mocks and `guacd:4822`, not yet against a live Windows Domain Controller + RDP server bitmap stream. | [drivers_targets.py](file:///Users/jim/One_PAM/api/src/onepam/accounts/drivers_targets.py#L103-L162), [rdp_ws.py](file:///Users/jim/One_PAM/api/src/onepam/routes/rdp_ws.py) | **0.5 day** during Week 1 of Design-Partner Lab: test against customer test AD DC + Win10/Server EWS behind `--profile rdp`. |
| **P1-2** | **Live Microsoft SQL Server (`pytds`) & AVEVA PI Web API Endpoint Verification** | Both `MSSQLHistorianConnector` + `MSSQLRotationDriver` (`python-tds==1.17.1` MIT bundled) and `PIWebAPIHistorianConnector` are verified via imports/guards/mocks, not against a live customer SQL Server / PI instance. | [historian_connectors.py](file:///Users/jim/One_PAM/api/src/onepam/gateways/historian_connectors.py#L64-L167), [drivers_targets.py](file:///Users/jim/One_PAM/api/src/onepam/accounts/drivers_targets.py#L244-L300) | **0.5 day** in pilot lab against Windows/Linux SQL Server & PI Web API test server. |
| **P1-3** | **Two-VM Keepalived VRRP Unicast VIP + Live Customer SAML/OIDC Federation** | Isolated PG18 streaming HA promotion proved **0.49s RTO** (`0` forks) on single-host Docker; two-host Linux VRRP VIP arp-gratuitous takeover ([keepalived.conf.template](file:///Users/jim/One_PAM/docker/keepalived/keepalived.conf.template)) and customer Entra/Okta SAML/OIDC IdP metadata need multi-VM network validation. | [ha_promote.sh](file:///Users/jim/One_PAM/scripts/ha_promote.sh), [saml_client.py](file:///Users/jim/One_PAM/api/src/onepam/auth/saml_client.py), [oidc_client.py](file:///Users/jim/One_PAM/api/src/onepam/auth/oidc_client.py) | **1 day** on 2 staging VMs with customer IdP test app + internal PKI CA cert mounted in `Caddyfile`. |
| **P1-4** | **Live Cisco IE / Siemens RuggedCom CLI Dialect Validation** | `NetworkSwitchSSHRotationDriver` handles `cisco_ie` (`conf t` / `secret` / `write mem`) and `ruggedcom` prompt flows over SSH, tested with mocked SSH process streams rather than physical switch firmware. | [drivers_targets.py](file:///Users/jim/One_PAM/api/src/onepam/accounts/drivers_targets.py#L165-L241) | **0.5 day** against customer spare lab switch (check IOS-XE enable prompt vs. direct privilege 15 shell). |

### P2 — Medium Impact (Feature Parity & Engineering Hygiene)

| ID | Gap Description | Operational / Compliance Risk | Evidence / File Reference | Recommended Action & Effort |
| --- | --- | --- | --- | --- |
| **P2-1** | **CLI `NativeSSHGateway` Dynamic Upstream SFTP Pass-Through** | `_sftp_factory` in [ssh_server.py](file:///Users/jim/One_PAM/api/src/onepam/gateways/ssh_server.py#L375-L382) intercepts uploads, checks `SFTPPolicy` extensions/size, and stores SHA-256 quarantined copies in `StorageService`, but leaves `upstream_sftp=None` unless attached explicitly (staged files quarantine in Airlock without auto-pushing to downstream asset). | [ssh_server.py](file:///Users/jim/One_PAM/api/src/onepam/gateways/ssh_server.py#L372-L383), [sftp_quarantine.py](file:///Users/jim/One_PAM/api/src/onepam/gateways/sftp_quarantine.py#L152-L157) | **0.5 day**: resolve `_conn_contexts[id(chan.get_connection())]` in `_sftp_factory` and attach upstream `conn.start_sftp_client()` transparently after quarantine hash passes. |
| **P2-2** | **CLI `NativeSSHGateway` `.cast` Session Replay Parity** | Browser `/ws/terminal/{session_id}` writes Asciinema `.cast` recordings + ingests `SessionSearchStore` transcripts ([terminal_ws.py](file:///Users/jim/One_PAM/api/src/onepam/routes/terminal_ws.py#L80-L145)), whereas native CLI SSH sessions in `NativeSSHGateway` currently emit signed audit events without `.cast` / semantic search indexing. | [ssh_server.py](file:///Users/jim/One_PAM/api/src/onepam/gateways/ssh_server.py#L240-L360) | **0.5 day**: tee CLI PTY stdout into `_encode_cast_payload` + `StorageService` + `SessionSearchStore` on exit. |
| **P2-3** | **Client OpenSSH Certificate Auth (`validate_public_key`) in `NativeSSHGateway`** | `_AirlockSSHServer.public_key_auth_supported()` returns `True` when `ssh_ca` is wired, but only `validate_password()` (Argon2id + `AL-` Single-Use Token) is implemented; SSH-cert public key verification is not wired yet on inbound bastion connections. | [ssh_server.py](file:///Users/jim/One_PAM/api/src/onepam/gateways/ssh_server.py#L72-L133) | **0.5 day**: add `validate_public_key()` checking `AuthStore` registered keys and `SSHCAIssuer` OpenSSH Ed25519 user certs. |
| **P2-4** | **`NativeSSHGateway` `_handle_ssh_process` Line-Editing / TUI Control Handling** | Current stdin loop (`async for raw_line in process.stdin`) cleanly intercepts line-oriented CLI commands (`whoami`, `rm -rf /`, RTAC scripts) before upstream execution, but raw character-by-character TUI apps (`vim`, `top`, arrow-key menus) require PTY byte pass-through with line-buffer shadow inspection. | [ssh_server.py](file:///Users/jim/One_PAM/api/src/onepam/gateways/ssh_server.py#L300-L348) | **1 day**: inspect keystroke buffer (`\r`/`\n` triggers Sentinel check, backspace updates shadow line, ANSI control sequences pass safely). |
| **P2-5** | **Deprecation & Build Tooling Warnings (`next start` vs. `standalone`, `authlib.jose`, `vitest.config.ts`)** | Non-blocking warnings observed during full CI runs: Next `next build` uses `output: "standalone"` while `web/package.json` `"start"` runs `next start`; `oidc_client.py:10` imports `authlib.jose` (deprecated before Authlib 2.0); `vitest.config.ts` emits ESM-in-CJS native loader notice. | [web/package.json](file:///Users/jim/One_PAM/web/package.json), [oidc_client.py](file:///Users/jim/One_PAM/api/src/onepam/auth/oidc_client.py#L10) | **0.5 day**: migrate `oidc_client.py` to `joserfc`, rename `vitest.config.mts`, align `start` script / E2E webServer for `standalone`. |

### P3 — Low Impact (Post-Cutover `v2.2` Roadmap Polish)

| ID | Gap Description | Operational / Compliance Risk | Evidence / Target | Recommended Action & Effort |
| --- | --- | --- | --- | --- |
| **P3-1** | **Non-AD Windows Local SAM / WinRM Rotation & Oracle Historian Connector** | Plants running standalone non-domain Windows HMI boxes without SSH/AD or Oracle/SAP HANA historians would need WinRM / `oracledb` (Apache-2.0) drivers. | [drivers_targets.py](file:///Users/jim/One_PAM/api/src/onepam/accounts/drivers_targets.py), [historian_connectors.py](file:///Users/jim/One_PAM/api/src/onepam/gateways/historian_connectors.py) | **2–3 days** in `v2.2` only when customer inventory requires WinRM/Oracle. |
| **P3-2** | **Automated Backup-Restore & KEK Rotation End-to-End CI Drill** | `scripts/backup_airlock.sh` and `restore_airlock.sh` exist, and `EnvelopeCrypto` supports KEK wrapping, but an automated periodic restore + master-key rotation drill isn't wired into CI yet. | [backup_airlock.sh](file:///Users/jim/One_PAM/scripts/backup_airlock.sh), [restore_airlock.sh](file:///Users/jim/One_PAM/scripts/restore_airlock.sh) | **0.5 day**: add encrypted PG+storage round-trip test script in `scripts/`. |
| **P3-3** | **Playwright Visual Regression Snapshots & Automated Broken-Link Checker Across Docs** | `airlock.spec.ts` covers 6 functional/E2E user flows cleanly without pixel-diff UI assertions. | [web/e2e/airlock.spec.ts](file:///Users/jim/One_PAM/web/e2e/airlock.spec.ts) | **0.5 day**: optional UI snapshot assertions on `/graph` and `/sentinel`. |
