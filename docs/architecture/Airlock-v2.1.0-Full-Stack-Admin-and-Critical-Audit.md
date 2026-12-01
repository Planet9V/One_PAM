# Eigenia Airlock (`v2.1.0`) — Full-Stack Architecture, Admin Readiness & Critical Forensic Audit

**Document Type:** Master Engineering & Security Audit Report  
**Product:** Eigenia Airlock (`One_PAM` — Apache-2.0 Single-Tenant IT/OT PAM Control & Data Plane)  
**Repository:** `/Users/jim/One_PAM` (`v2.1.0`)  
**Audit Date:** 2026-12-01  
**Synthesized From:** Independent Read-Only Audits of Full-Stack Architecture, Security/Systems Root-Cause Analysis, and Installer/Admin/PG18/UI/UX Readiness  

---

## Executive Summary & Blunt Readiness Verdict

### The Contradiction: `"0 Open P0s"` vs. 7 Real Cutover Blockers
The prior baseline document ([Airlock-v2.1.0-Spec-vs-Actuals-and-Gap-Analysis.md](file:///Users/jim/One_PAM/docs/architecture/Airlock-v2.1.0-Spec-vs-Actuals-and-Gap-Analysis.md)) concluded that **"Zero P0 software blockers remain"** based on passing unit tests, lint/security scans, a 6-test Playwright run, a 9-check lab matrix, and a single-host HA drill. Line-by-line forensic inspection of the runtime code, Docker Compose topologies, WebSocket handlers, PG18 persistence stores, and Next.js admin UI **refutes that conclusion**:

1. **7 Real Hidden P0 Production-Cutover Blockers (`P0-1`–`P0-7`)** exist in `v2.1.0`, spanning unauthenticated SAML 2.0 / OIDC authentication bypasses (`P0-1`), a non-functional HTML5 RDP/VNC stub (`P0-2`), cross-container split-brain state & audit hash-chain forks between `onepam-api`, `onepam-rotator`, and `onepam-ssh-gateway` (`P0-3`), gateway policy/JIT/MFA enforcement bypasses & a dead JIT expiry reaper (`P0-4`), ephemeral in-memory SSH user CA keys + `known_hosts=None` MITM + OpenBao target desync (`P0-5`), an OT break-glass `TypeError` 500 crash + production host-header lockout + 6 silently ignored env vars + Passkey `rp_id="localhost"` (`P0-6`), and unbounded RAM OOM in `StorageService._memory_blobs` + restart state loss + broken `ha_promote.sh` container/PGDATA paths (`P0-7`).
2. **Severe Enterprise/OT Administration & UX Gaps** block real operator and administrator self-service:
   - **Zero UI** exists to create/edit/delete protected assets (`pam_assets` / `pam_asset_nodes`, including all 9 `v2.1.0` OT fields), vaulted credentials (`pam_accounts`), local users (`pam_users`), IdP connectors (`pam_auth_providers`), or runtime control-plane settings.
   - **Operators are locked out of single-use access brokering** in `/workspace` when `auth_enforced=true` because `Operator` lacks `vault:read` while the UI requires `GET /api/v1/vault/accounts` to enable `Issue 1-Use Access`.
   - **WebSocket routing fails behind TLS/prod topologies** (`AirlockTerminal.tsx` hardcodes `:8600` directly, which is bound to `127.0.0.1` in `docker-compose.prod.yml`), and **65+ operational settings** remain static boot-time environment variables with **6 misnamed/unimplemented variables** in `docker/.env.example` and `docker/docker-compose.yml`.

### Verified `v2.1.0` Baseline Benchmarks (What Passes vs. What It Actually Proves)
| Verification Gate | Observed Result | What It Proves vs. What It Masked |
| --- | --- | --- |
| **Backend Tests** (`cd api && uv run pytest -q`) | **145 passed**, 0 failed (4 warnings) | Core Python modules, crypto, SQL guards, and mocked/in-process flows pass; mocked `ldap3`, `pytds`, `guacd`, and single-process `TestClient` masked cross-container split-brain and SAML/OIDC trust-anchor bypasses. |
| **Static Lint & Security** (`ruff check`, `bandit -r src -ll`) | **0 ruff errors**; **0 Medium/High Bandit issues** (18,501 Python LOC) | Clean syntax and zero flagged static sink patterns; static analyzers cannot detect logic/auth design flaws (`P0-1`, `P0-4`) or OOM caches (`P0-7`). |
| **Frontend Tests & Build** (`vitest`, `tsc`, `next build`) | **4 files / 8 vitest passed**; **0 TS errors**; **15/15 routes built** | Compiles cleanly, but minimal test depth missed the `AirlockRdpCanvas` stub (`P0-2`), `ClipboardACL` `max_chars` vs `max_bytes` mismatch, and `Operator` RBAC deadlocks. |
| **Playwright E2E** (`npm run test:e2e`) | **6 passed** | Verifies smoke navigation and basic auth flows against local `:8610`/`:4610`; does not exercise live RDP bitmaps, OIDC/SAML login, or non-admin RBAC operator flows. |
| **Live P5 Target Matrix** (`verify_p5_live_matrix.py`) | **9/9 live checks passed** | Proves real wire SSH/SFTP (`.cid` quarantine, `.exe` block), PTY host-key pinning, Linux `chpasswd` rotation, RFC-2217 Serial freeze, PG18 Historian masking, HTTPS OT SSRF/SIS block, `pytds`, and `guacd:4822` `select` handshake (`VERSION_1_5_0`). Did not test full Guacamole RDP `connect`/display rendering. |
| **PG18 Streaming HA Drill** (`verify_ha_failover_drill.sh`) | **PASS (`0.49s` PG18 HA RTO**, target `<30s`, 0 audit forks) | Proves PG18 WAL replication + `pg_ctl promote` mechanics in an isolated `airlock-ha-drill` project, whereas the production `scripts/ha_promote.sh` and `docker-compose.ha.yml` target mismatched container names and PGDATA paths (`P0-7`). |
| **CycloneDX 1.6 SBOM & License Gate** (`--check`) | **54 components, 0 violations** | Verified clean Apache-2.0 / permissive supply chain (`26 PyPI`, `22 npm`, `6 containers`) with zero `GPLv3` / `AGPLv3` / `SSPL` dependencies. |
| **Tracked Codebase Footprint** | **228 files / 38,711 total LOC** | `api/src` (`100` files, `20,934` LOC), `api/tests` (`44` files, `6,789` LOC), `api/alembic` (`9` files, `584` LOC), `web/src` (`62` files, `8,633` LOC), `web/e2e` (`1` file, `131` LOC), `scripts` (`9` files, `1,282` LOC), `docker/lab-simulators` (`3` files, `358` LOC). |

> **Blunt Readiness Verdict:** Eigenia Airlock `v2.1.0` has a strong architectural core (Apache-2.0 license hygiene, PG18 `pgvector`/`ltree`/partitioned `audit_events`, AES-256-GCM DEK/KEK envelope crypto, active 3-tier Sentinel, and turnkey lab simulators) and is **ready for controlled lab demonstrations**. It is **NOT ready for utility/OT production cutover** until **`P0-1` through `P0-7` are remediated (`v2.1.1`)** and the missing administrative, RBAC, and WebSocket proxy controls are delivered (`v2.2.0`).

---

## Section 1 — Full-Stack Product Specification Backing Dataset

### 1.1 Runtime & Infrastructure Container Matrix
Source files: [docker-compose.yml](file:///Users/jim/One_PAM/docker/docker-compose.yml), [docker-compose.prod.yml](file:///Users/jim/One_PAM/docker/docker-compose.prod.yml), [docker-compose.ha.yml](file:///Users/jim/One_PAM/docker/docker-compose.ha.yml), [docker-compose.lab.yml](file:///Users/jim/One_PAM/docker/docker-compose.lab.yml), [api.Dockerfile](file:///Users/jim/One_PAM/docker/api.Dockerfile), [web.Dockerfile](file:///Users/jim/One_PAM/docker/web.Dockerfile), [Caddyfile](file:///Users/jim/One_PAM/docker/Caddyfile), [keepalived.conf.template](file:///Users/jim/One_PAM/docker/keepalived/keepalived.conf.template), [THIRD_PARTY_NOTICES.md](file:///Users/jim/One_PAM/THIRD_PARTY_NOTICES.md).

| Service (`Container`) | Compose File / Profile | Base Image / Build | License | Exposed / Internal Ports | Volumes | Healthcheck |
| --- | --- | --- | --- | --- | --- | --- |
| `db` (`onepam-db`) | `docker-compose.yml` (core); overridden in `ha.yml` | `pgvector/pgvector:pg18` | PostgreSQL License | Internal `5432`; `ha.yml:22` exposes `${PG_REPLICATION_PORT:-5432}:5432` | `airlock_pg_data:/var/lib/postgresql`, `./init-db:/docker-entrypoint-initdb.d:ro` | `pg_isready -q -U airlock -d airlock` (`10s/5s/6/15s`) |
| `db-standby` (`onepam-db-standby`) | `ha.yml:24-43` (`standby`) | `pgvector/pgvector:pg18` | PostgreSQL License | Internal `5432` | `airlock_pg_standby_data:/var/lib/postgresql` | `pg_isready -q -U airlock -d airlock` (`10s/5s/6`) |
| `redis` (`onepam-redis`) | `docker-compose.yml:23-38` (core) | `valkey/valkey:8-alpine` | BSD-3-Clause | Internal `6379` (`--save "" --appendonly no`) | `airlock_valkey_data:/data` | `valkey-cli -a ... ping \| grep -q PONG` (`10s/5s/6/10s`) |
| `api` (`onepam-api`) | `docker-compose.yml:40-117` (core); `prod.yml:6-21` | `docker/api.Dockerfile` (`python:3.14-slim-trixie`, non-root `airlock`) | Apache-2.0 | `${API_PORT:-8600}:8600` (`prod.yml`: `127.0.0.1:${API_PORT:-8600}:8600`, `${SSH_PORT:-2222}:2222`) | `airlock_storage:/var/lib/airlock/storage` | `urllib.request.urlopen('http://127.0.0.1:8600/api/health/')` (`10s/5s/6/15s`) |
| `web` (`onepam-web`) | `docker-compose.yml:119-136` (core); `prod.yml:23-25` | `docker/web.Dockerfile` (`node:22-alpine` standalone, non-root `nextjs:1001`) | Apache-2.0 | `${WEB_PORT:-4600}:3000` (`prod.yml`: `127.0.0.1:${WEB_PORT:-4600}:3000`) | None | None |
| `ssh-gateway` (`onepam-ssh-gateway`) | `docker-compose.yml:138-159` (`gateway`) | `docker/api.Dockerfile` (`python -m onepam.gateways.ssh_server`) | Apache-2.0 (`EPL-2.0` `asyncssh`) | `${SSH_PORT:-2224}:2222` | None | None |
| `storage` (`onepam-seaweedfs`) | `docker-compose.yml:161-174` (`storage`) | `chrislusf/seaweedfs:latest` (`server -s3 -s3.port=9000`) | Apache-2.0 | Internal `9000` | `airlock_minio_data:/data` | None |
| `vault` (`onepam-openbao`) | `docker-compose.yml:176-183` (`vault`) | `openbao/openbao:latest` | MPL-2.0 | Internal `8200` | None | None |
| `rotator` (`onepam-rotator`) | `docker-compose.yml:185-209` (`ops`) | `docker/api.Dockerfile` (`python -m onepam.accounts.rotator`) | Apache-2.0 | None | None | None |
| `embedder` (`onepam-embedder`) | `docker-compose.yml:211-232` (`ops`) | `docker/api.Dockerfile` (`python -m onepam.search.worker`) | Apache-2.0 | None | None | None |
| `guacd` (`onepam-guacd`) | `docker-compose.yml:234-241` (`rdp`) | `guacamole/guacd:1.5.5` | Apache-2.0 | Internal `4822` | None | None |
| `caddy` (`onepam-caddy`) | `docker-compose.yml:243-258` (`tls`) | `caddy:2-alpine` | Apache-2.0 | `${TLS_PORT:-8443}:8443` | `./Caddyfile:/etc/caddy/Caddyfile:ro`, `airlock_caddy_data:/data` | None |
| `target-ssh` (`onepam-target-ssh`) | `docker-compose.yml:260-271` (`demo-targets`) | `docker/demo-target.Dockerfile` (`alpine:3.21` + `openssh-server`) | MIT / BSD | Internal `2222` | None | None |
| `lab-substation-rtac` | `lab.yml:9-34` (overlay/standalone) | `docker/demo-target.Dockerfile` | MIT / BSD | `${LAB_RTAC_SSH_PORT:-2225}:2222` | None | `/dev/tcp/127.0.0.1/2222` (`5s/3s/6/3s`) |
| `lab-serial-relay` | `lab.yml:36-53` | `docker/lab-simulators/lab-sim.Dockerfile` (`python:3.14-alpine`) | PSF-2.0 / Apache-2.0 | `${LAB_SERIAL_PORT:-2217}:2217` | None | TCP connect `127.0.0.1:2217` (`5s/3s/6/3s`) |
| `lab-historian-pg` | `lab.yml:55-76` | `pgvector/pgvector:pg18` | PostgreSQL License | `${LAB_HISTORIAN_PORT:-5439}:5432` | `lab_historian_pg_data`, `./lab-simulators/historian_seed.sql` | `pg_isready` (`5s/3s/8/5s`) |
| `lab-hmi-portal` | `lab.yml:78-95` | `docker/lab-simulators/lab-sim.Dockerfile` (`python:3.14-alpine`) | PSF-2.0 / Apache-2.0 | `${LAB_HMI_PORT:-8088}:8080` | None | `urlopen('http://127.0.0.1:8080/api/status')` (`5s/3s/6/3s`) |

- **Networking & Volumes:** Bridge network `airlock_net`. Declared volumes: `airlock_pg_data`, `airlock_valkey_data`, `airlock_storage`, `airlock_koko_data` (unused legacy declaration in `docker-compose.yml:277`), `airlock_minio_data`, `airlock_caddy_data`, `airlock_pg_standby_data` (`ha.yml:46`), and `lab_historian_pg_data` (`lab.yml:98`).
- **TLS / VRRP / HA:** `docker/Caddyfile:1-19` terminates TLS (`local_certs` / `tls internal` on `:8443`), strips `/api/backend` to `api:8600`, forwards `/ws/*` to `api:8600`, and routes `/` to `web:3000`. `docker/keepalived/keepalived.conf.template:1-36` defines unicast VRRP (`virtual_router_id 51`, `advert_int 1`, priority `110`/`90`) tracking `http://127.0.0.1:8600/api/health` (`interval 3`, `fall 3`, `rise 2`).
- **Resource Posture:** Zero Compose `deploy.resources`, `cpus`, or `mem_limit` caps are configured. Runtime bounds are enforced in-app: `asyncpg` pool `min_size=2, max_size=15` (`core/db.py:18-19`), standalone workers `min_size=1, max_size=3`, `TelemetryShipper(max_queue=4096)` (`core/telemetry.py:450`), `_MAX_GUAC_RECORDING_BYTES=16 MiB` (`routes/rdp_ws.py:17`), and `SFTPPolicy.max_upload_bytes=25 MiB` (`gateways/sftp_quarantine.py:35`).
- **Operational Scripts (`scripts/*.sh`):** `backup_airlock.sh` / `restore_airlock.sh` (`pg_dump -Fc` + `tar` of `/var/lib/airlock/storage`, `SHA256SUMS`, `openssl enc -aes-256-cbc -pbkdf2 -salt`); `ha_init_standby.sh`, `ha_promote.sh`, `ha_rejoin_standby.sh` (`pg_basebackup -Fp -Xs -P -R`, `pg_ctl promote`, `pg_rewind`); `verify_ha_failover_drill.sh` (isolated `-p airlock-ha-drill` on ports `5541`/`5542`); `reset_demo_scenario.sh`.

### 1.2 Backend Stack, Middleware, Workers & 19-Router API Surface
- **Runtime & Dependencies (`api/pyproject.toml:1-65`, `api/app.py:1-5`):** Python `>=3.14`, `uvicorn app:app` on `:8600`, FastAPI `>=0.115.0`, SQLAlchemy `[asyncio]>=2.0.38`, `asyncpg>=0.30.0`, `pydantic>=2.10.0`, `pydantic-settings>=2.7.0`, `alembic>=1.14.0`, `pgvector>=0.3.6`, `redis>=5.2.0`, `asyncssh>=2.19.0`, `cryptography>=44.0.0`, `argon2-cffi>=23.1.0`, `authlib>=1.4.0`, `fido2>=1.2.0`, `pyotp>=2.9.0`, `pyrad>=2.4`, `ldap3>=2.9.1`, `defusedxml>=0.7.1`, `signxml>=4.0.0`, `python-tds>=1.15.0`, `httpx>=0.28.0`, `networkx>=3.4.2`, and OpenTelemetry (`opentelemetry-*>=1.45.2`).
- **Middleware Stack (`api/src/onepam/core/factory.py:389-397, 418`):** Outer-to-inner order: `CORSMiddleware` (`allow_origins=cfg.cors_origins`, explicit methods/headers) -> `TrustedHostMiddleware` (`allowed_hosts`, rejects `*` in `config.py:199`) -> `SecurityHeadersMiddleware` (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, conditional HSTS) + `FastAPIInstrumentor` OTel when `AIRLOCK_OTEL_ENDPOINT` / `AIRLOCK_OTEL_LOGS_ENDPOINT` are set.
- **Lifespan Tasks (`factory.py:237-350`):** (1) `SessionSearchStore.start()` + `ensure_schema()` + `seed_if_empty()`, attaching `asyncpg.Pool` to 14 stores across 13 idempotent schema/seed steps (`L266-286`); (2) `graph_engine.materialize_from_stores(...)` (`L296`) + Redis pub/sub invalidation subscriber (`onepam-graph-sync`, `L311`); (3) `onepam-jit-reaper` 30s asyncio loop (`L315-328`); (4) `telemetry_shipper.start()` (`onepam-siem-shipper`, `L329`); (5) conditional `native_ssh_gateway.start()` when `AIRLOCK_NATIVE_SSH_GATEWAY_ENABLED=true` (`L330-331`).
- **Standalone Worker Entrypoints:** `python -m onepam.accounts.rotator` (`accounts/rotator.py:224-267`, 30s PG18 poll + 3-attempt retry), `python -m onepam.search.worker` (`search/worker.py:160-181`, Redis Stream `airlock:embeddings:jobs` / `GROUP airlock-embedders`), and `python -m onepam.gateways.ssh_server` (`gateways/ssh_server.py:514-606`, standalone `asyncssh` bastion on `:2222`).
- **RBAC Matrix (`auth/rbac.py:14-67, 125-271`):** 5 roles (`SystemAdmin` `*`, `SecurityAuditor` 11 perms, `Approver` 7 perms, `Operator` 12 perms, `ReadOnly` 5 perms) via `require_permission(...)`, `PrincipalDep`, `authenticate_websocket(...)`, plus service auth (`require_koko_service_auth`, `verify_koko_ws_auth`, `verify_bootstrap_token`, `verify_agent_token`). When `AIRLOCK_AUTH_ENFORCED=false` and no token is sent, `get_current_principal` / `authenticate_websocket` return an unauthenticated dev `SystemAdmin` fallback; `AIRLOCK_PRODUCTION_MODE=true` forces `auth_enforced=true` (`config.py:217-252`).

#### Complete 19-Router API Surface Inventory (117 Route Registrations)
| Router Module | Prefix | GET | POST | PUT | DELETE | WS | API_ROUTE | Total | Auth / RBAC Coverage |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| `routes/system.py` | `""` | 4 | 0 | 0 | 0 | 0 | 0 | 4 | 1 (`assets:read` on `/api/v1/ha/status`); 3 public (`/api/health`, `/api/health/`, `/api/v1/meta`) |
| `routes/auth.py` | `/api/v1/auth` | 4 | 15 | 0 | 0 | 0 | 0 | 19 | 7 (`PrincipalDep` ×5, `auth:manage` ×2); 12 login/IdP/SAML metadata/logout entrypoints |
| `routes/assets.py` | `/api/v1` | 6 | 8 | 0 | 1 | 0 | 0 | 15 | 13 (`assets:read/write`, `vault:read/write/rotate`, `single_use:issue/consume`); 2 public guest-share (`shares/{id}`, `shares/join`) |
| `routes/workflows.py` | `/api/v1` | 3 | 4 | 1 | 0 | 0 | 0 | 8 | 8/8 (`workflows:read/write`, `jit:request/decide`) |
| `routes/policies.py` | `/api/v1/policies` | 2 | 6 | 0 | 0 | 0 | 0 | 8 | 8/8 (`assets:read/write`, `auth:manage`) |
| `routes/audits.py` | `""` | 5 | 1 | 0 | 0 | 0 | 0 | 6 | 4 (`audits:read/export`); 2 public (`/api/v1/audits/cdt-public-key`, `/metrics`) |
| `routes/sessions.py` | `/api/v1/sessions` | 2 | 4 | 0 | 0 | 0 | 0 | 6 | 6/6 (`sessions:read/ingest`, `ApproveDep`/`jit:decide` ×3) |
| `routes/mcp.py` | `""` | 2 | 3 | 0 | 0 | 0 | 0 | 5 | 3 (`mcp:manage` + `verify_agent_token`); 2 OAuth discovery/token (`/.well-known/oauth-authorization-server`, `/api/v1/mcp/token`) |
| `routes/board.py` | `/api/v1/board` | 1 | 2 | 0 | 1 | 0 | 0 | 4 | 4/4 (`board:read/write`) |
| `routes/graph.py` | `/api/v1/graph` | 1 | 3 | 0 | 0 | 0 | 0 | 4 | 4/4 (`graph:read/write`) |
| `routes/sentinel.py` | `/api/v1/sentinel` | 1 | 3 | 0 | 0 | 0 | 0 | 4 | 4/4 (`sentinel:read/evaluate`) |
| `routes/gateways.py` | `""` | 1 | 1 | 0 | 0 | 1 | 1 | 4 | 4/4 (`assets:read` ×3 incl. 5-method `API_ROUTE`, `authenticate_websocket` on `/ws/serial/{session_id}`) |
| `routes/search.py` | `/api/v1/search` | 1 | 2 | 0 | 0 | 0 | 0 | 3 | 3/3 (`search:query/reindex`) |
| `routes/packs.py` | `/api/v1/packs` | 2 | 1 | 0 | 0 | 0 | 0 | 3 | 3/3 (`assets:read/write`) |
| `routes/blueprint.py` | `/api/v1/blueprint` | 1 | 1 | 0 | 0 | 0 | 0 | 2 | 2/2 (`blueprint:export/import`) |
| `routes/terminal_ws.py` | `""` | 0 | 0 | 0 | 0 | 2 | 0 | 2 | 2/2 (`authenticate_websocket`, `verify_koko_ws_auth`) |
| `routes/rdp_ws.py` | `""` | 0 | 0 | 0 | 0 | 1 | 0 | 1 | 1/1 (`authenticate_websocket`) |
| `koko_bridge/router.py` | `""` | 5 | 8 | 0 | 0 | 0 | 0 | 13 | 12 (`require_koko_service_auth` ×11, `verify_bootstrap_token` ×1); 1 public (`/api/v1/settings/public/`) |
| `koko_bridge/handshake.py` | `/api/v1` | 5 | 1 | 0 | 0 | 0 | 0 | 6 | 6/6 (`require_koko_service_auth`; `/users/profile/` & `/users/users/profile/` share handler) |
| **TOTAL (19 modules)** | — | **46** | **63** | **1** | **2** | **4** | **1** | **117** | **96 guarded / 21 public-or-auth-entry** |

### 1.3 Data, PostgreSQL 18 & Cryptographic Layer
- **Extensions (`docker/init-db/01-extensions.sql`, `search/store.py:30-32`):** `vector` (pgvector 1024-dim HNSW `vector_cosine_ops`), `ltree` (GiST hierarchy index), `pgcrypto` (`gen_random_uuid()`).
- **Alembic History (`0001`–`0008`):** `0001_initial_airlock_schema` -> `0002_phase1_identity_assets_vault` -> `0003_phase2_workflows_board_graph` -> `0004_phase3_sentinel_mcp_compliance` -> `0005_full_persistence_tables` -> `0006_v1_1_0_full_spec_closure` -> `0007_v1_2_0_schema_hygiene` (migrates `policy_rules` -> `pam_policy_acls`, drops `policy_rules` & `pam_threat_signatures`) -> `0008_v2_1_0_production_cutover` (adds 9 OT/historian/host-key/rotation columns to `pam_assets` + creates `pam_gateway_host_keys`).

#### Canonical PG18 Runtime Table Inventory (24 Tables + Monthly Partitions)
1. `pam_sessions` (`0001`, `search/store.py:34`) — `vector(1024)` + generated `tsvector` + HNSW + GIN + `(asset_zone, protocol, max_risk_score, started_at DESC)`
2. `pam_session_events` (`0001`, `search/store.py:68`) — `vector(1024)` + generated `tsvector` + HNSW + GIN + `(session_id, seq_num)`
3. `pam_search_documents` (`0001`, `search/store.py:94`) — `vector(1024)` + generated `tsvector` + HNSW + GIN
4. `audit_events` + `audit_events_default` + monthly `audit_events_YYYY_MM` partitions (`0001`, `search/store.py:116-132`, `core/db.py:47-100`) — `PARTITION BY RANGE (occurred_at)`
5. `pam_users` (`0002`, `auth/store.py:20`) — Argon2id `password_hash`, encrypted TOTP secret, `recovery_hashes`
6. `pam_auth_providers` (`0002`, `auth/store.py:34`) — OIDC/SAML/LDAPS/RADIUS/CAS provider configs
7. `pam_passkeys` (`0002`, `auth/store.py:49`) — WebAuthn credential IDs, COSE/PEM keys, monotonic `sign_count`
8. `pam_asset_nodes` (`0002`, `assets/store.py:17`) — `ltree` `path` + GiST index
9. `pam_assets` (`0002` + `0008`, `assets/store.py:29`) — includes `v2.1.0` `read_only`, `http_url`, `serial_host`, `serial_port`, `historian_engine`, `historian_dsn_ref`, `ssh_host_key_fingerprint`, `rotation_protocol`, `rotation_meta`
10. `stored_files` (`0002` + `0006`, `storage/service.py:207`) — `id`, `object_key`, `storage_uri`, `sha256`, `size_bytes`, `encrypted`, `storage_backend`, `blob_b64 TEXT`
11. `pam_board_cards` (`0003`, `board/store.py:19`)
12. `pam_board_links` (`0003`, `board/store.py:37`)
13. `pam_workflows` (`0003`, `workflows/store.py:18`)
14. `pam_jit_requests` (`0003`, `workflows/store.py:30`)
15. `pam_mcp_clients` (`0004`, `0004_phase3_sentinel_mcp_compliance.py:22`) *(created in schema, unused at runtime; see `P0-7`)*
16. `pam_accounts` (`0005`, `accounts/vault.py:345`) — `vault_backend`, `secret_ref`, `secret_version`, `rotation_pending`
17. `pam_single_use_tokens` (`0005`, `accounts/single_use.py:92`)
18. `pam_rotation_jobs` (`0005`, `accounts/rotator.py:69`)
19. `koko_access_keys` (`0006`, `koko_bridge/signatures.py:45`)
20. `pam_guest_shares` (`0006`, `accounts/single_use.py:115`)
21. `threat_signatures` (`0006`, `sentinel/vector_guard.py:106`) — `vector(1024)` + HNSW (`idx_threat_signatures_embedding_hnsw`)
22. `runbook_chunks` (`0006`, `sentinel/copilot.py:119`) — `vector(1024)` + HNSW (`idx_runbook_chunks_embedding_hnsw`)
23. `pam_policy_acls` (`0007`, `policies/store.py:112`) — unified store for 6 ACL engines
24. `pam_gateway_host_keys` (`0008`, `gateways/ssh_host_keys.py:17`) — encrypted Ed25519 host private keys + SHA-256 fingerprints

*(Note: `alembic_version` is managed by Alembic; `policy_rules` and `pam_threat_signatures` were dropped in `0007`; `pam_password_history` is referenced in `auth/store.py:471,498` but has **no DDL** in `AUTH_SCHEMA_STATEMENTS` or Alembic.)*

#### Cryptographic Primitives & Storage Tiers
- **AES-256-GCM DEK/KEK (`core/crypto.py:47-117`):** `EnvelopeCrypto` wraps a random 256-bit DEK per secret using the 32-byte `AIRLOCK_MASTER_KEY` KEK, 12-byte random nonces (`dn`, `cn`), and domain-bound AAD (`onepam:vault:{path}`, `onepam:file:{object_key}`, `onepam:totp:{username}`, `onepam:ssh-host-key:{key_id}`) into `v1:` envelopes.
- **Argon2id (`core/crypto.py:15-19, 119-151`):** `argon2-cffi` `PasswordHasher(time_cost=3, memory_cost=65536, parallelism=2)` for `pam_users` passwords and 8 TOTP recovery codes (`auth/totp.py:71-75`).
- **Ed25519 (`accounts/vault.py:152-300`, `gateways/ssh_host_keys.py:61-154`, `core/telemetry_formats.py:161-251`):** Ephemeral OpenSSH `ssh-ed25519-cert-v01@openssh.com` CA (`SSHCAIssuer`), persistent encrypted gateway host keys (`HostKeyStore`), and `eigenia.cdt.provenance.v1` batch signing.
- **HKDF-SHA256 (`core/telemetry_formats.py:173-179`):** Derives 32-byte CDT Ed25519 seed from `AIRLOCK_MASTER_KEY` (`salt=b"eigenia-airlock-cdt-v1"`, `info=b"cdt-provenance-ed25519"`).
- **HMAC-SHA256 (`auth/tokens.py:54-132`, `audits/compliance.py:410`, `core/telemetry.py:94, 296`, `workflows/chatops.py:26`, `koko_bridge/signatures.py:92`, `storage/service.py:35-127`):** HS256 JWTs (`sha256("onepam:jwt:v1:" + master_key)`), signed compliance exports (`bundle_hmac_sha256`), SIEM/ChatOps `X-Airlock-Signature`, Microsoft Sentinel `SharedKey`, KoKo request signatures, and AWS SigV4 S3 requests.
- **SHA-256 (`audits/compliance.py:100-126`, `core/telemetry_formats.py:146-158`, `mcp/oauth.py:99`):** Canonical hash-chained `audit_events` (`GENESIS_HASH="0"*64`), domain-separated binary Merkle tree (`\x00` leaf / `\x01` internal), S256 PKCE, and SFTP/recording integrity hashes.

### 1.4 Protocol, Identity, Telemetry, Sector Pack & Rotation Matrix
- **Brokered Protocols:**
  - **Native SSH/SFTP Bastion:** `NativeSSHGateway` (`gateways/ssh_server.py`, `asyncssh`, `operator@asset` / `operator+asset`, Argon2id / single-use / SSH CA auth, `AirlockSFTPQuarantineServer` blocking `.exe/.dll/.ps1/.bat/.cmd/.vbs/.msi` + SHA-256 quarantine).
  - **WebSocket PTY:** `/ws/terminal/{session_id}` (`routes/terminal_ws.py`) -> `SSHTargetProxy` (`koko_bridge/ssh_proxy.py`, SHA-256 host-key pinning, persistent PTY) -> Active 3-Tier Sentinel (Tier-1A de-obfuscation + OT Safe Mode, Tier-1B `ThreatVectorGuard` pgvector HNSW, Tier-2 `BoundedSequenceMonitor` + `SessionGuardStateMachine`), Asciinema v2 `.cast` recording, sandbox fallback disabled when `production_mode=true`.
  - **HTML5 RDP/VNC:** `/ws/rdp/{session_id}` (`routes/rdp_ws.py`) -> `guacd:4822` via `GuacPolicyEnforcer` (`gateways/guac_inspector.py`) enforcing `ClipboardACL` & `FileTransferACL` on wire opcodes + `.guac` recording (`<=16 MiB`). *(Note: server handshake/browser canvas is currently stubbed; see `P0-2`.)*
  - **Serial / Telnet RFC-2217:** `/ws/serial/{session_id}` (`routes/gateways.py:140-224`, `gateways/serial_bridge.py`) -> `RFC2217Codec` + `SerialConsoleBridge` with Sentinel + OT Soft-Exit freeze.
  - **HTTPS OT Portal Reverse Proxy:** `/api/v1/proxy/ot/{asset_id}/{subpath}` (`routes/gateways.py:77-112`, `gateways/https_ot_proxy.py`) -> `HTTPSOTPortalProxy` with SSRF guard (`validate_ot_proxy_url`), hop-by-hop header/cookie stripping, `read_only` / `ot-l1-sis` `403` block on `POST/PUT/PATCH/DELETE`, and audit logging.
  - **External Historian Read-Only SQL Proxy:** `/api/v1/proxy/historian/{asset_id}/query` (`routes/gateways.py:115-137`, `gateways/historian_sql_proxy.py`, `historian_connectors.py`) -> `HistorianSQLGuard` (single `SELECT`/`WITH`/`EXPLAIN`, blocks 25+ mutating verbs & stacked queries), connectors for PostgreSQL/TimescaleDB (`asyncpg` `readonly=True` tx), AVEVA PI Web API (`GET /piwebapi/streamsets/value`), and MSSQL (`python-tds` `READ UNCOMMITTED`), plus `***MASKED***` column redaction.
- **Identity & MFA Providers:** Local Argon2id (`auth/store.py`), OIDC + S256 PKCE + JWKS (`auth/oidc_client.py`), SAML 2.0 `defusedxml` + `signxml` XMLDSig (`auth/saml_client.py`), LDAPS primary/failover + AD group-to-role mapping (`auth/ldap_client.py`), RADIUS UDP 1812 Access-Request/Challenge MFA (`auth/radius_client.py`), CAS 2.0/3.0 `serviceValidate` (`auth/cas_client.py`), FIDO2/WebAuthn Passkeys with `sign_count` clone guard (`auth/passkey.py`), RFC 6238 TOTP with 30s replay guard + 8 recovery codes (`auth/totp.py`), Redis/memory `LoginRateLimiter` (`auth/ratelimit.py`), and OAuth 2.1 PKCE + RFC 8707 MCP agent governance (`mcp/oauth.py`).
- **SIEM / Telemetry / Provenance Sinks (`core/telemetry.py`, `core/telemetry_formats.py`):** Non-blocking `TelemetryShipper` fanning out to `WebhookSIEMSink` (OCSF v1.3 + HMAC), `SyslogTLSSink` (`rfc5424` / `cef` / `leef` over TLS/TCP), `SplunkHECSink` (OCSF), `ElasticHTTPSink` (OCSF), `MicrosoftSentinelSink` (Log Analytics SharedKey HMAC), `GoogleChronicleSink` (SecOps OCSF), OpenTelemetry OTLP HTTP traces/logs, Prometheus `/metrics`, and `CDTProvenanceSink` (`eigenia.cdt.provenance.v1` SHA-256 binary Merkle root + Ed25519 signature, `/api/v1/audits/cdt-public-key`, `/api/v1/audits/cdt-flush`).
- **ITSM Providers (`workflows/ticketing.py`):** `builtin`, `github`, `notion`, `jira` (v3), and `servicenow` (maintenance window enforcement), plus OT break-glass keyword bypass (`emergency`, `outage`, `trip`, `fault`, `blackout`, `break-glass`).
- **4 Sector Packs (`api/src/onepam/packs/*.json`):**
  1. `default_ci` (*Critical Infrastructure Baseline*): 4 assets, 6 safe zones, 5 high-risk zones, 0 extra rules, `NIS2`/`ISO27001`/`SOC2`.
  2. `electric_coop` (*Electric Cooperative Community Pack*): 7 assets, 6 zones (`ot-substation`, `ot-ems`, `ot-derms`, `ot-dmz`, `ot-ami`, `ot-scada`), 2 extra rules, `NERC_CIP` (`CIP-003-9 R2`, `CIP-005-7 R2`, `CIP-010-4 R1`, `CIP-015`).
  3. `critical_manufacturing` (*Critical & Precision Manufacturing Pack*): 5 assets, 5 Purdue L0–L4 zones (`ot-l1-sis`, `ot-l2-plc`, `ot-l3-mes`, `ot-l35-dmz`, `ot-scada`), 1 extra rule, `IEC62443` (`SR 1.1`, `SR 2.8`, `SR 3.1`).
  4. `water_utility` (*Water & Wastewater Utilities Pack*): 4 assets, 5 zones (`ot-wtp`, `ot-wwtp`, `ot-rtu`, `ot-dmz`, `ot-scada`), 1 extra rule, `AWIA_EPA` (`AWIA §1433`, `CYB-4`) + `IEC62443` (`SR 2.10`).
- **Credential Rotation Drivers (`accounts/drivers.py`, `accounts/drivers_targets.py`):** 8 target `RotationDriver`s (`local_vault`, `postgres_role`, `openbao_kv2`, `ssh_ca`, `linux_ssh` via `chpasswd` + verify-before-commit, `ad_ldaps` `unicodePwd` over TLS, `network_ssh` for Cisco IE IOS-XE & Siemens RuggedCom ROS, `mssql` via `python-tds` `sp_password`) + `OpenBaoDynamicDBDriver` (dynamic DB leases & revocation).

### 1.5 Frontend Stack & Supply Chain BOM
- **Frontend Stack (`web/package.json`, `web/next.config.ts`, `web/tailwind.config.ts`):** `next ^16.0.0` (`output: "standalone"`, `images.unoptimized: true`), `react ^19.1.0`, `typescript ^5.8.3`, `@tanstack/react-query ^5.90.12`, `tailwindcss ^3.4.17` (`tailwindcss-animate`), `@radix-ui/*` (`collapsible`, `dialog`, `select`, `separator`, `slot`, `tabs`, `tooltip`), `lucide-react ^0.511.0`, `@xyflow/react ^12.11.6` + `@dagrejs/dagre ^3.1.4`, `@xterm/xterm ^6.0.0` + `@xterm/addon-fit ^0.11.0`, `guacamole-common-js ^1.6.0`, `@simplewebauthn/browser ^14.0.0`, `qrcode ^1.5.4`.
- **Frontend Security & BFF (`web/next.config.ts:16-36`, `web/src/app/api/backend/[...path]/route.ts:1-99`):** `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, CSP (`connect-src 'self' ws: wss: http://localhost:8600 http://127.0.0.1:8600`), and Next.js `/api/backend/[...path]` proxy forwarding `authorization`/`cookie`/`set-cookie` to `AIRLOCK_API_INTERNAL_URL`.
- **CycloneDX 1.6 SBOM & License Gate (`python3 scripts/generate_sbom_and_check_licenses.py --repo-root /Users/jim/One_PAM --check`):** **54 components, 0 violations** (`exit 0`):
  - **26 PyPI:** `23 Permissive`, `1 EPL-2.0` (`asyncssh`), `1 LGPL-3.0-only` (`ldap3`), `1 MIT` (`python-tds`).
  - **22 npm:** `21 MIT`, `1 Apache-2.0` (`guacamole-common-js`).
  - **6 containers:** `3 Apache-2.0` (`seaweedfs`, `guacd`, `caddy`), `1 PostgreSQL` (`pgvector:pg18`), `1 BSD-3-Clause` (`valkey:8-alpine`), `1 MPL-2.0` (`openbao:latest`).
  - **Aggregate License Distribution (`54`):** `23 Permissive`, `22 MIT`, `4 Apache-2.0`, `1 EPL-2.0`, `1 LGPL-3.0-only`, `1 PostgreSQL`, `1 BSD-3-Clause`, `1 MPL-2.0`.

---

## Section 2 — Forensic Root-Cause Analysis of P0, P1 & P2 Gaps

### 2.1 Summary of the 7 Hidden P0 Production-Cutover Blockers
| ID | Hidden P0 Blocker | Exact Evidence (`file:line`) | Est. Effort |
| --- | --- | --- | --- |
| **P0-1** | **SAML 2.0 & OIDC Auth Bypass (Caller-Supplied Trust Anchors)** | `api/src/onepam/routes/auth.py:108-124,572-635`; `auth/oidc_client.py:55-69,108-110` | **0.5 day** |
| **P0-2** | **HTML5 RDP/VNC (`rdp_ws.py` + `AirlockRdpCanvas.tsx`) Non-Functional Stub** | `api/src/onepam/routes/rdp_ws.py:25-138`; `web/src/components/shared/AirlockRdpCanvas.tsx:46-93,122-132` | **1.5–2 days** |
| **P0-3** | **Cross-Container Split-Brain & Audit Hash-Chain Fork (`api` <-> `rotator` / `ssh-gateway`)** | `audits/compliance.py:162-233,255-341`; `accounts/rotator.py:167,224-264`; `accounts/vault.py:331,368-380,467-478`; `accounts/single_use.py:231`; `gateways/ssh_server.py:541-545,571-587`; `docker/docker-compose.yml:138-159` | **1.5 days** |
| **P0-4** | **Gateway Policy/JIT/MFA Enforcement Bypass & Dead JIT Reaper** | `routes/terminal_ws.py:158-167`; `routes/rdp_ws.py:36-45,76`; `routes/gateways.py:86,123,153-158`; `gateways/ssh_server.py:103-134,372-382`; `policies/store.py:288-325`; `core/factory.py:315-327`; `workflows/store.py:384-432` | **1.5 days** |
| **P0-5** | **Ephemeral In-Memory SSH CA, `known_hosts=None` MITM, & OpenBao Target Desync** | `accounts/vault.py:157-158`; `koko_bridge/ssh_proxy.py:55-56,109`; `accounts/drivers_targets.py:68,221`; `accounts/drivers.py:110-121,202-203` | **1 day** |
| **P0-6** | **OT Break-Glass Crash (`TypeError`), Prod Host-Header Lockout, Env-Var Drift, Passkey `rp_id="localhost"`** | `routes/workflows.py:77-82`; `docker/docker-compose.yml:53,82,89-94`; `docker/.env.example:53,60-65`; `core/factory.py:131`; `auth/passkey.py:72,135` | **0.5 day** |
| **P0-7** | **Unbounded `StorageService._memory_blobs` OOM + Restart State Loss + HA Promote Script Mismatch** | `storage/service.py:194,229-263,277`; `routes/packs.py:54-90`; `mcp/oauth.py:56-82`; `auth/totp.py:45-47`; `auth/store.py:471,498`; `scripts/ha_promote.sh:8`; `docker/docker-compose.ha.yml:24-36` | **1 day** |

---

### 2.2 Detailed P0 Root-Cause Analyses (`P0-1`–`P0-7`)

#### P0-1: SAML 2.0 & OIDC Auth Bypass (Caller-Supplied Trust Anchors)
- **(a) Why It Is Open:** Rapid `v1.1` IdP prototyping placed test-harness parameters (`idp_x509_cert_pem`, `token_endpoint`, `jwks_uri`) directly onto public HTTP login request schemas rather than resolving them from server-side persisted provider configuration.
- **(b) Exact Technical Root Cause:** `SAMLACSRequest` (`api/src/onepam/routes/auth.py:118-124`, line 123) accepts `idp_x509_cert_pem` from the unauthenticated caller and passes it directly into `VerifiedSAMLValidator` (`routes/auth.py:605-635`, line 621). Similarly, `OIDCCallbackRequest` (`routes/auth.py:108-115`, lines 114–115) accepts caller-supplied `token_endpoint` and `jwks_uri` (`routes/auth.py:572-602`, lines 590–591), and `LiveOIDCAuthenticator.exchange_and_verify` (`auth/oidc_client.py:55-69, 108-110`) calls `claims.validate()` without validating `iss` or `aud` (`client_id`).
- **(c) Real Utility/Plant Cutover Failure Mode:** Any unauthenticated external or DMZ attacker can mint a self-signed SAML assertion with their own certificate to obtain an `Operator` JWT for any user, or supply an attacker-controlled `token_endpoint` / `jwks_uri` returning `groups: ["Airlock-Admins"]` to mint a `SystemAdmin` (`zones=["*"]`) JWT — **total authentication and privilege bypass**.
- **(d) Exact Surgical Fix & Effort:** **0.5 day** — Persist pinned `idp_x509_cert_pem`, `token_endpoint`, `jwks_uri`, and `issuer` inside `AuthProviderConfig` (`auth/connectors.py:22-35`) and `pam_auth_providers`; strip those fields from `SAMLACSRequest` and `OIDCCallbackRequest`; enforce `iss` and `aud == client_id` checks inside `oidc_client.py:109-110`.

#### P0-2: HTML5 RDP/VNC (`rdp_ws.py` + `AirlockRdpCanvas.tsx`) Non-Functional Stub
- **(a) Why It Is Open:** `v2.1.0` replaced KoKo with `guacd:1.5.5`, proved `guacd:4822` responds to a raw `select` instruction (`verify_p5_live_matrix.py`), and unit-tested `GuacPolicyEnforcer` opcode filtering, while deferring the actual Guacamole connection/credential handshake and browser display client.
- **(b) Exact Technical Root Cause:** `api/src/onepam/routes/rdp_ws.py:25-138` opens a raw TCP socket to `guacd:4822` and pipes browser WebSocket text (`_browser_to_guacd`) without ever calling `state.asset_store.get_asset(asset_id)` or `state.vault_store.reveal_secret()`, and never executes Guacamole's `select` -> `args` -> `size`/`audio`/`video`/`image`/`connect` handshake. On the frontend, `web/src/components/shared/AirlockRdpCanvas.tsx:46-93, 122-132` imports `guacamole-common-js`, executes `void Guac.WebSocketTunnel;` (line 51), opens a plain `WebSocket` that never calls `ws.send(...)`, and renders static text in `<div ref={displayRef}>`.
- **(c) Real Utility/Plant Cutover Failure Mode:** Operators clicking an RDP/VNC SCADA HMI (`ast:scada-hmi`) see `"ready"` in the UI badge while the canvas remains permanently blank; no RDP or VNC session ever connects to the target Windows HMI/EWS.
- **(d) Exact Surgical Fix & Effort:** **1.5–2 days** — In `rdp_ws.py`, resolve the target `asset` and vaulted credentials server-side, execute the `guacd` `select`/`args`/`connect` handshake before bridging frames, and instantiate `Guacamole.WebSocketTunnel` + `Guacamole.Client` into `displayRef` in `AirlockRdpCanvas.tsx`.

#### P0-3: Cross-Container Split-Brain & Audit Hash-Chain Fork (`api` <-> `rotator` / `ssh-gateway`)
- **(a) Why It Is Open:** Domain stores were originally written as in-memory single-process caches (`_events`, `_accounts`, `_tokens`) hydrated once at startup (`ensure_schema_*`) for single-process `TestClient` tests, then deployed across separate worker containers (`onepam-api`, `onepam-rotator`, `onepam-ssh-gateway`) in `docker-compose.yml`.
- **(b) Exact Technical Root Cause:**
  1. `AuditChainService` (`audits/compliance.py:162-233, 255-341`) uses no `asyncio.Lock` or PostgreSQL advisory lock and mutates `self._events` before DB `INSERT`; `onepam-rotator` (`accounts/rotator.py:167, 224-264`, lines 232, 251) hydrates `audit_events` once at boot and never refreshes, causing `prev_hash` to fork on every rotation event.
  2. `VaultAccountStore.reveal_secret()` (`accounts/vault.py:331, 368-380, 467-478`) reads only boot-time `self._accounts` — never reloading PG18 after `onepam-rotator` updates `secret_ref` (`vault.py:489`).
  3. `SingleUseAccessManager.consume_token()` (`accounts/single_use.py:231`) raises `KeyError` if `token_id` is absent from in-memory `self._tokens` (never queries `pam_single_use_tokens` on cache miss).
  4. `docker/docker-compose.yml:138-159` (`ssh-gateway`) omits `AIRLOCK_DATABASE_URL`, `AIRLOCK_REDIS_URL`, `AIRLOCK_BOOTSTRAP_ADMIN_PASSWORD`, and `AIRLOCK_OPENBAO_*`; `gateways/ssh_server.py:541-545, 571-587` suppresses the DB startup error, leaving `pool=None` and `audit_callback=None`.
- **(c) Real Utility/Plant Cutover Failure Mode:** (1) After the very first Break-Glass rotation by `onepam-rotator`, `GET /api/v1/audits/verify` reports a permanent hash-chain fork (`broken_at_index`), invalidating NERC CIP / NIS2 compliance evidence; (2) `onepam-api` keeps authenticating to targets with stale pre-rotation passwords; (3) standalone `onepam-ssh-gateway` rejects `AL-` tokens and authenticates with dev defaults with zero audit logging.
- **(d) Exact Surgical Fix & Effort:** **1.5 days** — Wrap `AuditChainService.record_event` in `pg_advisory_xact_lock` reading the latest `event_hash` from PG18 inside the same transaction as `INSERT` (plus `asyncio.Lock`); make `VaultAccountStore.reveal_secret()` and `SingleUseAccessManager.consume_token()` read/update PG18 as source of truth; pass full DB/Redis/OpenBao/Bootstrap env vars to `ssh-gateway` and wire `AuditChainService` in `ssh_server.py:_serve_forever`.

#### P0-4: Gateway Policy/JIT/MFA Enforcement Bypass & Dead JIT Reaper
- **(a) Why It Is Open:** The 6 Policy ACL engines (`policies/store.py`) and `WorkflowStore` JIT approvals (`workflows/store.py`) were wired into `GraphEngine` and HTTP CRUD endpoints, while live gateways were wired only to coarse `require_permission` / `authenticate_websocket` checks and legacy `koko_*` tracking dicts.
- **(b) Exact Technical Root Cause:**
  1. `routes/terminal_ws.py:158-167`, `routes/rdp_ws.py:36-45`, and `gateways/ssh_server.py:125` only verify `sessions:connect` + zone; `routes/gateways.py:86, 123, 153-158` only checks `assets:read`. None check `workflow_store` for an approved, unexpired JIT request when `AssetAccessACL` requires approval/ticket, nor `principal.mfa_verified` when `require_step_up_mfa=True` (`rdp_ws.py:76` merely emits a JSON hint), nor `AssetPermissionRule` `ltree`/action rules (`policies/store.py:288-325`).
  2. `gateways/ssh_server.py:103-134` accepts `AL-` tokens without RBAC/zone checks, and `_sftp_factory` (`ssh_server.py:372-382`) uses static `self.sftp_policy` instead of `policy_store.file_acls` (`file-ot-restricted` `allow_upload=False`).
  3. `_jit_expiry_loop` (`core/factory.py:315-327`) calls `reap_expired_grants(koko_active_sessions=..., koko_kill_queue=...)` (`workflows/store.py:384-432`, lines 418–425), which `terminal_ws.py`, `rdp_ws.py`, and `NativeSSHGateway` never populate or poll.
- **(c) Real Utility/Plant Cutover Failure Mode:** Operators can bypass 4-eyes approval, ITSM change tickets, and step-up MFA by connecting directly to `/ws/terminal`, `/ws/rdp`, or native SSH; `ReadOnly` users can open interactive Serial relay consoles (`/ws/serial`) and mutate non-`read_only` OT web consoles (`/api/v1/proxy/ot`); OT SFTP uploads bypass `FileTransferACL`; expired JIT grants never terminate active sessions.
- **(d) Exact Surgical Fix & Effort:** **1.5 days** — Introduce a shared `authorize_session_access(principal, asset, action)` gate enforcing `AssetPermissionRule`, `AssetAccessACL` (`mfa_verified`, active approved `JITRequestOut`), and per-zone `FileTransferACL` in `_sftp_factory`; change `gateways.py:86,156` to `sessions:connect` (and `assets:write` on mutating HTTP proxy methods); wire active WS/SSH session registries + `SessionGuardStateMachine` into `_jit_expiry_loop`.

#### P0-5: Ephemeral In-Memory SSH CA, `known_hosts=None` MITM, & OpenBao Target Desync
- **(a) Why It Is Open:** `HostKeyStore` (`gateways/ssh_host_keys.py`) persisted *server* host keys in migration `0008`, but `SSHCAIssuer` (`accounts/vault.py:157-158`) remained an in-memory `v1.1` generator; `SSHTargetConfig` defaulted `known_hosts=None` for targets lacking fingerprints; `select_rotation_driver` prioritized `OpenBaoVault` before asset rotation protocols.
- **(b) Exact Technical Root Cause:** `SSHCAIssuer.__init__()` (`accounts/vault.py:157-158`) invokes `Ed25519PrivateKey.generate()` on every process start. `SSHTargetProxy.connect()` (`koko_bridge/ssh_proxy.py:109`) and `drivers_targets.py:68, 221` pass `known_hosts=None`, while `verify_host_key_fingerprint` (`ssh_proxy.py:55-56`) is a no-op when `ssh_host_key_fingerprint` is empty. Additionally, `select_rotation_driver` (`accounts/drivers.py:110-121, 202-203`) selects `OpenBaoKV2RotationDriver` whenever `OpenBaoVault` is active and `asset.rotation_protocol` is unset, writing a new password only to OpenBao (`drivers.py:120`) without changing the target OS/device password.
- **(c) Real Utility/Plant Cutover Failure Mode:** Any API restart invalidates `TrustedUserCAKeys` across all plant Linux servers; SSH connections to targets lacking explicit fingerprints silently accept arbitrary MITM host keys; enabling OpenBao breaks Break-Glass login on any asset without an explicit `rotation_protocol`.
- **(d) Exact Surgical Fix & Effort:** **1 day** — Persist `SSHCAIssuer` private key encrypted in `pam_gateway_host_keys` (`id="ssh-user-ca"`); enforce TOFU or pinned `known_hosts` fail-closed in `production_mode` when fingerprint is blank; remove or restrict the `OpenBaoKV2RotationDriver` fallback so target drivers always execute first and sync back to `VaultAccountStore` (OpenBao).

#### P0-6: OT Break-Glass Crash (`TypeError`), Prod Host-Header Lockout, Env-Var Drift, & Passkey `rp_id="localhost"`
- **(a) Why It Is Open:** `v2.0`/`v2.1` configuration fields (`cdt_provenance_url`, `siem_syslog_format`, provider-specific `ticket_*`, `public_url`) outpaced `docker-compose.yml`/`.env.example` and `factory.py`; `routes/workflows.py` called `record_event` with an outdated signature uncovered by non-emergency unit tests.
- **(b) Exact Technical Root Cause:**
  1. `routes/workflows.py:77-82` calls `audit_service.record_event(actor=..., action=..., target=..., detail=...)` — missing required `event_category` & `zone` kwargs and passing invalid `detail=` (`audits/compliance.py:294-303`) -> **`TypeError` (HTTP 500)** whenever `ver.break_glass_bypass` is `True`.
  2. `docker/docker-compose.yml:53` hardcodes `AIRLOCK_ALLOWED_HOSTS: '["localhost","127.0.0.1","onepam-api","api","onepam-web","web"]'` -> `TrustedHostMiddleware` (`factory.py:390`) rejects real customer FQDNs with **HTTP 400**.
  3. `docker/docker-compose.yml:82, 89-94` & `docker/.env.example:53, 60-65` use `AIRLOCK_CDT_INGEST_URL`, `AIRLOCK_SIEM_FORMAT`, and `AIRLOCK_TICKET_{BASE_URL,TOKEN,PROJECT_OR_DB}`, all silently dropped by `AirlockSettings` (`extra="ignore"`, `config.py:52`), while omitting `AIRLOCK_MINIO_*`, `AIRLOCK_GUACD_*`, `AIRLOCK_HTTPS_PROXY_ALLOWED_HOSTS`, `AIRLOCK_OT_ZONES`, and `AIRLOCK_TICKET_ENFORCE_VALIDATION`.
  4. `core/factory.py:131` initializes `PasskeyManager(allowed_origins=cfg.cors_origins)` without `rp_id`, leaving `rp_id="localhost"` (`auth/passkey.py:72, 135`).
- **(c) Real Utility/Plant Cutover Failure Mode:** Real-world OT emergency ITSM fail-open crashes with 500; production domain deployment fails with `400 Invalid host header`; MinIO/CDT/Jira/ServiceNow/Syslog-format env configs are silently ignored; FIDO2 WebAuthn Passkeys fail on every non-localhost domain.
- **(d) Exact Surgical Fix & Effort:** **0.5 day** — Fix the `record_event` signature in `workflows.py:77-82`; parameterize `AIRLOCK_ALLOWED_HOSTS` & `AIRLOCK_CORS_ORIGINS` and align all Compose/env names with `AirlockSettings`; pass `rp_id=urlparse(cfg.public_url).hostname or "localhost"` into `PasskeyManager` (`factory.py:131`).

#### P0-7: Unbounded `StorageService._memory_blobs` OOM + Restart State Loss + HA Promote Mismatch
- **(a) Why It Is Open:** Stores added PG18 persistence incrementally while retaining in-memory dictionaries for zero-DB unit tests, and HA operational scripts retained pre-v2.1 container names and PG17 PGDATA paths.
- **(b) Exact Technical Root Cause:**
  1. `StorageService` (`storage/service.py:194, 229-263, 277`) loads every `stored_files.blob_b64` into RAM at startup and retains every `.cast`/`.guac`/SFTP upload in `_memory_blobs` indefinitely (with ~2.37× `latin-1`/`utf-8` + double-base64 expansion).
  2. `activate_sector_pack` (`routes/packs.py:54-90`) mutates `asset_store` & `settings` in memory only (lost on restart); `MCPOAuthManager` (`mcp/oauth.py:56-82`) has no PG18 persistence despite `pam_mcp_clients` in migration `0004` and hardcodes `RESOURCE_URI`; `ReplayGuardedTOTP._consumed_steps` (`auth/totp.py:45-47`) is in-memory only; `pam_password_history` (`auth/store.py:471, 498`) is never created in `AUTH_SCHEMA_STATEMENTS` or Alembic `0001..0008`.
  3. `scripts/ha_promote.sh:8` runs `docker exec onepam-db ... pg_ctl promote -D /var/lib/postgresql/data`, whereas `docker/docker-compose.ha.yml:24-36` names the standby `onepam-db-standby` and mounts `/var/lib/postgresql` (PG18 stores data in `/var/lib/postgresql/18/docker` and has no automated `pg_basebackup` standby entrypoint).
- **(c) Real Utility/Plant Cutover Failure Mode:** `onepam-api` OOM-crashes as `.guac`/SFTP recordings accumulate; Sector Pack activation, MCP OAuth clients, and TOTP replay guards reset on restart; `ha_promote.sh` fails on a live 2-node standby (`No such container: onepam-db` / invalid PGDATA).
- **(d) Exact Surgical Fix & Effort:** **1 day** — Remove `_memory_blobs` retention from `StorageService` (fetch/stream encrypted bytes from PG18/disk/S3 on demand); persist active pack + pack assets + MCP clients + `pam_password_history` DDL + TOTP replay steps (Redis/PG18); fix `ha_promote.sh` container/PGDATA path and standby bootstrap entrypoint.

---

### 2.3 Detailed P1 Root-Cause Analyses (`P1-1`–`P1-4`: Pilot / Target Environment Validation)

- **P1-1: Live Windows Active Directory LDAPS (`636`) + Windows/xrdp E2E**
  - *(a) Why Open:* No live Windows DC / xrdp lab container in the OSS/Apache-2.0 stack; mocked `ldap3` and `guacd:4822` handshake tests masked implementation gaps.
  - *(b) Exact Root Cause:* Beyond `P0-2` (`rdp_ws.py` / `AirlockRdpCanvas.tsx`), `ActiveDirectoryLDAPSRotationDriver.rotate()` (`accounts/drivers_targets.py:140-159`) binds as `bind_dn or target_dn` using **`account.id`'s own `current_secret`** instead of a separate `reconciler_account_id` secret (unlike `LinuxSSHRotationDriver:52-55`).
  - *(c) Failure Mode:* Non-admin AD service accounts cannot reset their own `unicodePwd` via `MODIFY_REPLACE` without extended directory permissions, and configuring `bind_dn` fails bind because `bind_dn` is paired with the target account's password.
  - *(d) Surgical Fix & Effort:* **0.5 day** (AD driver fix, plus **1.5–2 days** for `P0-2` RDP) — Add `reconciler_account_id` support to `ActiveDirectoryLDAPSRotationDriver` and validate against a customer AD DC + xrdp/Windows target.

- **P1-2: Live MSSQL (`pytds`) & AVEVA PI Web API Endpoint Verification**
  - *(a) Why Open:* Proprietary/Windows server dependencies were excluded from the Docker lab; unit tests mocked `pytds` and `httpx`.
  - *(b) Exact Root Cause:* `PIWebAPIHistorianConnector.execute_readonly()` (`gateways/historian_connectors.py:103-107`) sends SQL `SELECT ...` as `?q={sql}` to `/piwebapi/streamsets/value` (which in AVEVA PI Web API requires `webId`, not SQL `q=`). `MSSQLRotationDriver` (`accounts/drivers_targets.py:302-305`) uses deprecated `EXEC sp_password` without TLS (`cafile`/`validate_host`) in `pytds.connect`, and `ExternalPostgresHistorianConnector` (`historian_connectors.py:51`) fetches unbounded rows before `mask_sensitive_rows` slices `max_rows`.
  - *(c) Failure Mode:* Real AVEVA PI Web API queries return HTTP 400; MSSQL instances enforcing TLS or `ALTER LOGIN` policies reject `sp_password`; large PG historian queries risk API OOM.
  - *(d) Surgical Fix & Effort:* **1 day** — Map PI Web API queries to `/piwebapi/search/query` + `/streamsets/value` by `webId` (or PI SQL Commander); migrate `MSSQLRotationDriver` to `ALTER LOGIN` with TLS parameters; wrap PG historian SQL in `SELECT * FROM ({sql}) AS _q LIMIT {max_rows}`.

- **P1-3: Two-VM Keepalived VRRP Unicast VIP + Live Customer SAML/OIDC Federation**
  - *(a) Why Open:* Single-host Docker HA drill (`verify_ha_failover_drill.sh`) validated PG18 promotion locally (`0.49s` RTO), while multi-VM VRRP ARP takeover and live Entra/Okta federation require external VMs/IdPs.
  - *(b) Exact Root Cause:* Beyond `P0-1` (SAML/OIDC bypasses) and `P0-7` (`ha_promote.sh` container/PGDATA mismatch), `docker/docker-compose.ha.yml:24-36` lacks a standby `pg_basebackup` entrypoint and `keepalived` integration into `ha_promote.sh`.
  - *(c) Failure Mode:* Multi-VM failover leaves `onepam-db-standby` uninitialized or unpromoted; Entra/Okta encrypted SAML assertions or OIDC `nonce` checks are untested.
  - *(d) Surgical Fix & Effort:* **1 day** on 2 staging VMs after `P0-1` and `P0-7` fixes.

- **P1-4: Live Cisco IE / Siemens RuggedCom CLI Dialect Validation**
  - *(a) Why Open:* No physical industrial switch firmware in CI; `NetworkSwitchSSHRotationDriver` was tested via mocked `create_process` streams.
  - *(b) Exact Root Cause:* `accounts/drivers_targets.py:227-232` blind-writes `configure terminal` / `username ...` / `write memory` without reading shell prompts (`>` vs `#` enable elevation), handling `[confirm]` prompts, or checking stdout/stderr for `% Invalid input`.
  - *(c) Failure Mode:* Switches landing in user EXEC mode (`>`) or prompting on `write memory` silently drop NVRAM persistence (new password lost on switch power-cycle, or rotation fails).
  - *(d) Surgical Fix & Effort:* **0.5 day** — Add a prompt-aware expect loop (`>`, `#`, `[confirm]`) + error-string check against a spare lab switch.

---

### 2.4 Detailed P2 Root-Cause Analyses (`P2-1`–`P2-5` & Hygiene Findings)

- **P2-1: CLI `NativeSSHGateway` Dynamic Upstream SFTP Pass-Through**
  - *(a) Why Open:* `v2.1` focused on SFTP upload quarantine + extension blocking (`sftp_quarantine.py`); downstream SFTP relay wiring was deferred.
  - *(b) Exact Root Cause:* `_sftp_factory` (`gateways/ssh_server.py:372-382`) leaves `upstream_sftp=None` and never resolves `_conn_contexts[id(chan.get_connection())]` or `PolicyStore.file_acls` (plus `ssh_server.py:378` hardcodes `session_id="native-sftp"`).
  - *(c) Failure Mode:* CLI `sftp` uploads quarantine inside Airlock without reaching the target PLC/RTAC, and all SFTP `get`/downloads fail with `SFTPNoSuchFile` (`sftp_quarantine.py:139`).
  - *(d) Surgical Fix & Effort:* **0.5 day** — Resolve `(operator, asset_id)` in `_sftp_factory`, enforce `FileTransferACL`, open `conn.start_sftp_client()` via `open_upstream_proxy`, and close upstream on SFTP channel close.

- **P2-2: CLI `NativeSSHGateway` `.cast` Session Replay Parity**
  - *(a) Why Open:* Browser `/ws/terminal` (`routes/terminal_ws.py:58-145`) implemented `.cast` + `search_store.ingest_session`, whereas `NativeSSHGateway` was built for wire command filtering + `SFTP_FILE_QUARANTINED` audits.
  - *(b) Exact Root Cause:* `_handle_ssh_process` (`gateways/ssh_server.py:238-349`) lacks frame timing capture, `_encode_cast_payload` + `storage_service.put_bytes_async`, `search_store.ingest_session`, and audit events for `OBSERVE` commands.
  - *(c) Failure Mode:* Native SSH/CLI sessions produce no `.cast` replay and are invisible in semantic session search (`SessionSearchStore`), creating a compliance blind spot between CLI and browser sessions.
  - *(d) Surgical Fix & Effort:* **0.5 day** — Tee PTY I/O in `_handle_ssh_process` into a shared `_finalize_terminal_session` helper.

- **P2-3: Client OpenSSH Certificate Auth (`validate_public_key`) in `NativeSSHGateway`**
  - *(a) Why Open:* `SSHCAIssuer` minted OpenSSH user certs for downstream targets; inbound bastion auth only wired password / `AL-` token verification.
  - *(b) Exact Root Cause:* `_AirlockSSHServer.public_key_auth_supported` (`gateways/ssh_server.py:77-78`) returns `True` when `ssh_ca is not None`, but `validate_public_key()` is absent.
  - *(c) Failure Mode:* Operators using `-i cert.pub` SSH client auth are rejected after advertising pubkey support.
  - *(d) Surgical Fix & Effort:* **0.5 day** — Implement `validate_public_key()` verifying user certs via persisted `SSHCAIssuer.verify_certificate()` + `AuthStore` RBAC/zone/JIT checks.

- **P2-4: `NativeSSHGateway` `_handle_ssh_process` Line-Editing / TUI Control Handling**
  - *(a) Why Open:* Line-oriented `async for raw_line in process.stdin` was chosen so Tier-1A Sentinel could inspect complete commands pre-execution.
  - *(b) Exact Root Cause:* `gateways/ssh_server.py:305-337` blocks on newline-delimited `process.stdin`, preventing raw PTY byte forwarding.
  - *(c) Failure Mode:** Interactive TUI tools (`vi`, `top`, `nmtui`, arrow-key history, `Ctrl+C`) hang or misbehave over native CLI SSH.
  - *(d) Surgical Fix & Effort:* **1 day** — Switch to a raw character/chunk read loop with a shadow line buffer + ANSI escape passthrough, gating Sentinel evaluation on `\r`/`\n`.

- **P2-5: Deprecation, Build Tooling & Schema Hygiene Warnings**
  - *(a) Why Open:* Cosmetic CI warnings and frontend/backend schema drift deferred once builds/tests passed.
  - *(b) Exact Root Cause:* `web/next.config.ts:4` sets `output: "standalone"` while `web/package.json:11` uses `"start": "next start -p 3000"`; `api/src/onepam/auth/oidc_client.py:10` imports `authlib.jose` (deprecated in Authlib); `web/vitest.config.ts` uses `.ts` instead of `.mts`; `web/src/lib/api.ts:727` types `ClipboardACL` as `max_chars` whereas `policies/models.py:71` returns `max_bytes` (rendering `max=undefined` in `PolicyAclsPanel.tsx:222`).
  - *(c) Failure Mode:* Runtime/CI deprecation warnings, standalone `npm start` mismatch, and broken `ClipboardACL` UI limit display.
  - *(d) Surgical Fix & Effort:* **0.5 day** — Migrate `oidc_client.py` to `joserfc`, rename `vitest.config.mts`, align `web/package.json` `start` with `node .next/standalone/server.js`, and align `ClipboardACL` `max_bytes` across `api.ts` and `PolicyAclsPanel.tsx`.

---

## Section 3 — Installer, Administrator & PG18 / File-Storage Configuration Audit

### 3.1 Four-Bucket Configuration & Operational Matrix (Buckets A–D)

#### Bucket (A): Persisted in PG18 AND Admin-Configurable via UI
| Item | PG18 Table / Store | API Endpoint(s) | Admin UI Location & Scope Gaps |
| --- | --- | --- | --- |
| Onboarding Kanban Cards & Links | `pam_board_cards`, `pam_board_links` (`board/store.py:19-44`) | `GET /api/v1/board/blueprint`, `POST /api/v1/board/cards`, `DELETE /api/v1/board/cards/{id}`, `POST /api/v1/board/reset` (`routes/board.py:43-107`) | `OnboardingKanbanBoard.tsx` (`/`, `/onboarding`). **Gap:** `board/cards` syncs `assets` column cards into `AssetStore` with hardcoded `platform="Linux"` & synthetic `address`, overwriting nothing on edit (`routes/board.py:61-77`). |
| Client Blueprint Bundle (Board, Workflows, Assets, Runbooks) | `pam_board_*`, `pam_workflows`, `pam_assets` (`routes/blueprint.py:32-85`) | `GET /api/v1/blueprint/export`, `POST /api/v1/blueprint/import` | Export/Import buttons in `OnboardingKanbanBoard.tsx:180-217`. **Gap:** `OperatorCopilot.replace_runbooks()` (`copilot.py:249-267`) updates `_indexed` in memory ONLY — does NOT re-persist to `runbook_chunks` in PG18. |
| Visual Approval Workflows (DAG) | `pam_workflows` (`workflows/store.py:18-28`) | `GET /api/v1/workflows`, `PUT /api/v1/workflows` (`routes/workflows.py:24-44`) | `WorkflowBuilderPanel.tsx` (`/workflows`, `/graph`). **Gap:** UI can only append stages (`ADD_STAGE`) + save; cannot create new workflows, edit `ttl_minutes`, `require_dual_approval`, `break_glass_auto_rotate`, `chatops_channel`, or delete stages/edges. |
| JIT Elevation Requests & Decisions | `pam_jit_requests` (`workflows/store.py:30-46`) | `GET /api/v1/jit/requests`, `POST /api/v1/jit/requests`, `POST /api/v1/jit/requests/{id}/decide` (`routes/workflows.py:47-142`) | `WorkflowBuilderPanel.tsx:254-361`. **Gap:** UI hardcodes `requester: "marco"`, `approver: "approver-N"` / `"soc-lead"`, `asset_id` (`ast:scada-hmi`/`ast:pg-core`), omits `ticket_ref`. |
| Command Filter ACLs | `pam_policy_acls` (`acl_kind='command'`, `policies/store.py:112-122`) | `GET /api/v1/policies`, `POST /api/v1/policies/command-acls` (`routes/policies.py:24-90`) | `PolicyAclsPanel.tsx:35-110` (`/policies`). **Gap:** Create-only form; no edit, toggle `enabled`, priority, or delete. |
| Operator TOTP Enrollment | `pam_users` (`totp_encrypted_secret`, `totp_enabled`, `recovery_hashes`, `auth/store.py:20-31`) | `POST /api/v1/auth/totp/enroll`, `POST /api/v1/auth/totp/verify` (`routes/auth.py:311-359`) | `IdentityAuthPanel.tsx:52-130` (`/identity`). **Gap:** Self/admin enroll only; no admin MFA reset/disable or recovery code regeneration UI. |
| Single-Use Vendor Guest Shares | `pam_guest_shares` (`accounts/single_use.py:115-126`) | `POST /api/v1/single-use/shares`, `GET /api/v1/single-use/shares/{id}`, `POST /api/v1/single-use/shares/join` | `SessionsRdpAndShareToolbox` (`/sessions`), `OnboardingKanbanBoard` (`Vendor Pass`). **Gap:** `DELETE /api/v1/single-use/shares/{share_id}` (`routes/assets.py:222`) has **no UI**; `/shares` list endpoint doesn't exist. |
| Single-Use Access Tokens / SSH CA / Break-Glass | `pam_single_use_tokens` + Redis (`accounts/single_use.py:92-102`) | `POST /api/v1/single-use/issue`, `POST /api/v1/single-use/consume` | `WorkspacePanel.tsx:116-197`. **Gap:** Hardcodes `username="marco"` and `protocol`; no token listing/revocation UI. |
| Break-Glass Rotation Trigger & History | `pam_rotation_jobs`, `pam_accounts.rotation_pending` (`accounts/rotator.py:69-79`) | `GET /api/v1/vault/rotations`, `POST /api/v1/vault/rotations/drain` (`routes/assets.py:266-283`) | `WorkspacePanel.tsx:200-222` (summary count + Drain button). **Gap:** No job log table, no error details view, no per-account manual rotation trigger. |
| Session Transcripts & Recordings | `pam_sessions`, `pam_session_events`, `pam_search_documents`, `stored_files` (`search/store.py:34-114`, `storage/service.py:207-218`) | `GET /api/v1/sessions`, `GET /api/v1/sessions/{id}`, `POST /api/v1/search/query`, `POST /api/v1/search/reindex` | `SessionSearchPanel.tsx` (`/`, `/sessions`). **Gap:** Cannot play `.guac` recordings or download/decrypt `.cast`/quarantined files; `GET /api/v1/storage/files` has no UI. |
| Audit Chain & Compliance Exports | `audit_events` (partitioned, `search/store.py:116-132`) | `GET /api/v1/audits/verify`, `GET /api/v1/audits/export` (`routes/audits.py:28-46`) | `ComplianceMcpPanel.tsx:152-189` (`/sentinel`). **Gap:** `GET /api/v1/audits/events` (full event viewer) has **no UI**; export renders 3-line summary, not downloadable JSON/PDF. |

#### Bucket (B): Persisted in PG18 via API ONLY (Zero Admin UI)
| Item | PG18 Table / Store | API Endpoint(s) | Gap / Impact |
| --- | --- | --- | --- |
| Protected Assets & Hierarchy (`ltree` + all v2.1 OT fields) | `pam_asset_nodes`, `pam_assets` (`assets/store.py:17-62`) | `GET /api/v1/assets/tree`, `GET /api/v1/assets`, `POST /api/v1/assets` (`routes/assets.py:43-84`) | **Critical:** Zero UI to create/edit/delete `pam_asset_nodes` or `pam_assets`. None of the 9 v2.1 fields (`read_only`, `http_url`, `serial_host`, `serial_port`, `historian_engine`, `historian_dsn_ref`, `ssh_host_key_fingerprint`, `rotation_protocol`, `rotation_meta`) appear in any UI form or in `AssetItem` (`web/src/lib/api.ts:331-341`). |
| Vaulted Target Accounts & Secrets | `pam_accounts` (`accounts/vault.py:345-357`) | `GET /api/v1/vault/accounts`, `POST /api/v1/vault/accounts`, `POST /api/v1/vault/dynamic-db/{role}` (`routes/assets.py:87-114,235-253`) | Zero UI to create/update/rotate/delete vaulted accounts or mint OpenBao dynamic DB leases. `WorkspacePanel` only reads `accounts[0]` implicitly. |
| 5 of 6 Policy ACL Engines | `pam_policy_acls` (`policies/store.py:112-241`) | `POST /api/v1/policies/{asset-permissions,login-acls,access-acls,clipboard-acls,file-acls}` (`routes/policies.py:38-110`) | Read-only cards in `PolicyAclsPanel.tsx:118-251`; **no UI forms** for `AssetPermission`, `LoginACL`, `AssetAccessACL`, `ClipboardACL`, `FileTransferACL` (even though `upsertLoginAcl`/`upsertClipboardAcl` exist in `api.ts:760-789`). Also `ClipboardACL` schema mismatch (`max_bytes` vs `max_chars`). |
| Enterprise IdP Connectors (LDAP, RADIUS, OIDC, SAML, CAS) | `pam_auth_providers` (`auth/store.py:34-46`) | `GET /api/v1/auth/providers`, `POST /api/v1/auth/providers`, `POST /api/v1/auth/oidc/{pkce,callback}`, `GET /api/v1/auth/saml/metadata`, `POST /api/v1/auth/{saml/acs,ldap/login,radius/login,cas/login}` (`routes/auth.py:452-663`) | `IdentityAuthPanel.tsx:132-166` is read-only; zero UI to add/edit/enable/disable IdP connectors, test LDAPS/OIDC bind, or log in with SSO/LDAP/RADIUS/CAS on `/login`. |
| FIDO2 WebAuthn Passkeys | `pam_passkeys` (`auth/store.py:49-57`) | `POST /api/v1/auth/passkey/challenge`, `POST /api/v1/auth/passkey/register`, `GET /api/v1/auth/passkey/{username}` (`routes/auth.py:362-449`) | `/login` has Passkey **Sign-In** (`AirlockLoginPage.tsx:197-206`), but **zero UI to register/list/delete Passkeys**. |
| Local User Passwords & History | `pam_users` + `pam_password_history` (`auth/store.py:459-504`) | None exposed (`rotate_local_password()` exists only as a store method; `pam_password_history` is not created in `AUTH_SCHEMA_STATEMENTS` L18-59) | No API or UI for password rotation or user lifecycle. |
| Encrypted Stored Files Index | `stored_files` (`storage/service.py:207-227`) | `GET /api/v1/storage/files` (`routes/assets.py:256-263`) | No UI to inspect/download/verify `.cast`, `.guac`, or `quarantine/` artifacts; no download endpoint. |
| Native SSH Gateway Host Keys | `pam_gateway_host_keys` (`gateways/ssh_host_keys.py:16-25`) | None exposed (auto-generated once on boot by `HostKeyStore.load_or_create_ed25519`) | No UI/API to view or rotate gateway SSH host key fingerprint. |
| KoKo Component AccessKeys | `koko_access_keys` (`koko_bridge/signatures.py:45-50`) | `POST /api/v1/terminal/terminal-registrations/` | Legacy KoKo component keys; no UI to list/revoke. |
| Raw Audit Event Ledger | `audit_events` (`audits/compliance.py:162-341`) | `GET /api/v1/audits/events` (`routes/audits.py:18-25`) | Endpoint exists, zero UI consumer. |
| OT Session Guard Live Controls | In-memory `active_session_guards` + `koko_kill_queue` (not PG18) | `POST /api/v1/sessions/{id}/{pause-exit,unlock,emergency-stop}`, `POST /api/v1/jit/reap` | **No Admin/Authorizer UI** to view frozen/countdown OT sessions, pause exit, unlock after MFA, or confirm `emergency-stop`. |
| Privilege Graph Shadow Import & JIT Convert | In-memory `AccessGraphEngine` + Redis pub/sub | `POST /api/v1/graph/convert-jit`, `POST /api/v1/graph/import-shadow` (`routes/graph.py:68-97`) | `convertEdgeToJitApi` is in `api.ts:512-517` but unused in `AccessPathsPreview.tsx`; `import-shadow` has no UI. |

#### Bucket (C): Static Environment Variable / File-Only at Boot (NOT in PG18, Requires Container Restart, No UI)
Every `AirlockSettings` field (`api/src/onepam/core/config.py:55-162`) plus Compose/env variables (`docker/.env.example`, `docker/docker-compose*.yml`):

1. **Branding & Tenancy (`config.py:55-61`):** `AIRLOCK_BRAND_NAME`, `AIRLOCK_TAGLINE`, `AIRLOCK_TENANT_MODE` (`"single"`), `AIRLOCK_ORGANIZATION_NAME`, `AIRLOCK_SUPPORTED_LOCALES`.
2. **HTTP Security & Network Binding (`config.py:62-67, 80-84, 94-97`, `docker-compose*.yml`):** `AIRLOCK_ALLOWED_HOSTS` (hardcoded in `docker-compose.yml:53`), `AIRLOCK_CORS_ORIGINS`, `AIRLOCK_VERIFY_SSL`, `AIRLOCK_LOG_LEVEL`, `AIRLOCK_AUTH_ENFORCED`, `AIRLOCK_PRODUCTION_MODE`, `AIRLOCK_SANDBOX_FALLBACK_ENABLED`, `AIRLOCK_HSTS_ENABLED`, `AIRLOCK_PUBLIC_URL`, `AIRLOCK_LOGIN_MAX_ATTEMPTS`, `AIRLOCK_LOGIN_WINDOW_SECONDS`, plus Compose vars `WEB_PORT`, `API_PORT`, `SSH_PORT`, `WEB_PROXY_PORT`, `TLS_PORT`, `API_BIND_ADDR`, `WEB_BIND_ADDR`, `AIRLOCK_API_INTERNAL_URL`, `NEXT_PUBLIC_API_WS_URL`.
3. **Bootstrap & Master Cryptography (`config.py:68-70, 85-88`, `.env.example:4-12`):** `AIRLOCK_DATABASE_URL` (`POSTGRES_USER`, `POSTGRES_DB`, `POSTGRES_PASSWORD`), `AIRLOCK_REDIS_URL` (`REDIS_PASSWORD`), `AIRLOCK_MASTER_KEY` (KEK), `AIRLOCK_BOOTSTRAP_ADMIN_USERNAME`, `AIRLOCK_BOOTSTRAP_ADMIN_PASSWORD`, `AIRLOCK_BOOTSTRAP_TOKEN`, `AIRLOCK_STORAGE_DIR` (`/var/lib/airlock/storage`), `AIRLOCK_HA_PRIMARY_IP`, `PG_REPLICATION_PORT`.
4. **Local/Remote LLM & Qwen3 Embeddings (`config.py:71-79, 89-92`):** `AIRLOCK_EMBED_BASE_URL`, `AIRLOCK_EMBED_MODEL`, `AIRLOCK_EMBED_API_KEY`, `AIRLOCK_EMBED_DIMENSIONS`, `AIRLOCK_EMBED_TIMEOUT_SECONDS`, `AIRLOCK_EMBED_QUERY_INSTRUCT`, `AIRLOCK_LLM_BASE_URL`, `AIRLOCK_LLM_MODEL`, `AIRLOCK_LLM_API_KEY`, `AIRLOCK_LLM_TIMEOUT_SECONDS`.
5. **Vault, Rotation & Legacy SSH Target (`config.py:93, 98-107`):** `AIRLOCK_ROTATOR_INTERVAL_SECONDS` (passed to `rotator`, omitted on `api`), `AIRLOCK_OPENBAO_URL`, `AIRLOCK_OPENBAO_TOKEN`, `AIRLOCK_OPENBAO_MOUNT`, `AIRLOCK_POSTGRES_TARGET_DSN`, `AIRLOCK_SSH_PROXY_ENABLED`, `AIRLOCK_SSH_TARGET_HOST`, `AIRLOCK_SSH_TARGET_PORT`, `AIRLOCK_SSH_TARGET_USERNAME`, `AIRLOCK_SSH_TARGET_PASSWORD`, `AIRLOCK_SSH_CONNECT_TIMEOUT_SECONDS`.
6. **Object Storage — SeaweedFS S3 / MinIO (`config.py:110-114`, `docker-compose.yml:169-170`):** `AIRLOCK_MINIO_ENDPOINT`, `AIRLOCK_MINIO_ACCESS_KEY`, `AIRLOCK_MINIO_SECRET_KEY`, `AIRLOCK_MINIO_BUCKET`, `AIRLOCK_MINIO_REGION`, `MINIO_ROOT_USER`, `MINIO_ROOT_PASSWORD`.
7. **ChatOps, `guacd` & OpenTelemetry (`config.py:117-121`):** `AIRLOCK_CHATOPS_WEBHOOK_URL`, `AIRLOCK_GUACD_HOST`, `AIRLOCK_GUACD_PORT`, `AIRLOCK_OTEL_ENDPOINT`, `AIRLOCK_OTEL_LOGS_ENDPOINT`.
8. **SIEM Sinks (`config.py:122-136`):** `AIRLOCK_SIEM_WEBHOOK_URL`, `AIRLOCK_SIEM_SYSLOG_HOST`, `AIRLOCK_SIEM_SYSLOG_PORT`, `AIRLOCK_SIEM_SYSLOG_FORMAT`, `AIRLOCK_SIEM_SYSLOG_TLS`, `AIRLOCK_SIEM_SPLUNK_HEC_URL`, `AIRLOCK_SIEM_SPLUNK_HEC_TOKEN`, `AIRLOCK_SIEM_ELASTIC_URL`, `AIRLOCK_SIEM_ELASTIC_API_KEY`, `AIRLOCK_SIEM_SENTINEL_WORKSPACE_ID`, `AIRLOCK_SIEM_SENTINEL_SHARED_KEY`, `AIRLOCK_SIEM_CHRONICLE_ENDPOINT`, `AIRLOCK_SIEM_CHRONICLE_API_KEY`.
9. **Eigenia CDT Provenance (`config.py:139-142`):** `AIRLOCK_CDT_PROVENANCE_URL`, `AIRLOCK_CDT_PROVENANCE_TOKEN`, `AIRLOCK_CDT_SIGNING_KEY_PEM`, `AIRLOCK_CDT_BATCH_SIZE`.
10. **OT Gateways & Sector Packs (`config.py:145-152`, `packs/*.json`):** `AIRLOCK_OT_ZONES`, `AIRLOCK_SECTOR_PACK`, `AIRLOCK_SECTOR_PACK_FILE`, `AIRLOCK_NATIVE_SSH_GATEWAY_ENABLED`, `AIRLOCK_NATIVE_SSH_GATEWAY_HOST`, `AIRLOCK_NATIVE_SSH_GATEWAY_PORT`, `AIRLOCK_HTTPS_PROXY_ALLOWED_HOSTS`, `AIRLOCK_SERIAL_CONSOLE_TIMEOUT_SECONDS`. *(Note: `POST /api/v1/packs/activate` mutates `state.settings.sector_pack` & `state.asset_store` in memory only — `factory.py:132-138` reloads `cfg.sector_pack` from env on restart while `routes/packs.py:54-90` never persists active pack or pack assets to PG18.)*
11. **ITSM Ticketing (`config.py:153-162`):** `AIRLOCK_TICKET_PROVIDER`, `AIRLOCK_TICKET_ENFORCE_VALIDATION`, `AIRLOCK_TICKET_GITHUB_REPO`, `AIRLOCK_TICKET_GITHUB_TOKEN`, `AIRLOCK_TICKET_NOTION_TOKEN`, `AIRLOCK_TICKET_NOTION_DATABASE_ID`, `AIRLOCK_TICKET_JIRA_URL`, `AIRLOCK_TICKET_JIRA_TOKEN`, `AIRLOCK_TICKET_SERVICENOW_URL`, `AIRLOCK_TICKET_SERVICENOW_TOKEN`.
12. **File-Only Infra Configs:** `docker/Caddyfile` (`localhost:8443`, `tls internal`), `docker/keepalived/keepalived.conf.template`, `api/src/onepam/packs/*.json`, `sentinel/vector_guard.py` (`_THREAT_CATALOG` seeded into `threat_signatures`), `sentinel/copilot.py` (`_RUNBOOKS` seeded into `runbook_chunks`), and `mcp/oauth.py` (`_seeded_clients()` in-memory only; `pam_mcp_clients` table is unused).

> **CRITICAL ENV-VAR DRIFT BUG (`docker/.env.example` & `docker-compose.yml` vs. `AirlockSettings`):**  
> `AirlockSettings` uses `extra="ignore"` (`config.py:52`), silently dropping **6 misnamed env vars** shipped in `docker/.env.example` and `docker/docker-compose.yml`:
> - `AIRLOCK_SIEM_FORMAT` (`.env.example:53`, `compose.yml:82`) -> code reads `AIRLOCK_SIEM_SYSLOG_FORMAT` (`config.py:127`)
> - `AIRLOCK_CDT_INGEST_URL` (`.env.example:60`, `compose.yml:89`) -> code reads `AIRLOCK_CDT_PROVENANCE_URL` (`config.py:139`)
> - `AIRLOCK_CDT_ARCHIVE_TO_STORAGE` (`.env.example:61`, `compose.yml:90`) -> **unimplemented anywhere in `api/src/`**
> - `AIRLOCK_TICKET_BASE_URL`, `AIRLOCK_TICKET_TOKEN`, `AIRLOCK_TICKET_PROJECT_OR_DB` (`.env.example:63-65`, `compose.yml:92-94`) -> code reads provider-specific `AIRLOCK_TICKET_{GITHUB,NOTION,JIRA,SERVICENOW}_*` (`config.py:155-162`)!
> - Additionally, standalone `ssh-gateway` (`docker-compose.yml:138-159`) omits `AIRLOCK_DATABASE_URL` and `AIRLOCK_REDIS_URL`, falling back to `localhost:5432` and running disconnected from PG18 (`ssh_server.py:541-565`).

#### Bucket (D): Completely Missing Enterprise / OT Admin & First-Run Installer Controls
1. **Guided First-Boot Installer / Setup Wizard:** No web or CLI wizard to generate `.env` / `AIRLOCK_MASTER_KEY`, validate PG18/Valkey/Ollama/OpenBao connectivity, run `alembic upgrade head`, create initial `SystemAdmin` (with forced password change & TOTP enrollment), select Sector Pack, and configure TLS/domain.
2. **User, Role & Group CRUD + MFA Reset (`pam_users`):** `auth/store.py` has **zero** `create_user`, `list_users`, `update_user_role`, `update_user_zones`, `disable_user`, `delete_user`, or `reset_totp`/`delete_passkey` methods or API routes; `pam_password_history` (`auth/store.py:471,498`) is missing from `AUTH_SCHEMA_STATEMENTS` (`L18-59`).
3. **Full Asset & `ltree` Hierarchy Management UI:** No Asset Inventory CRUD page; no UI for `pam_asset_nodes` (`ltree` tree editor) or any `v2.1.0` OT fields.
4. **Vault Secret CRUD, Password Reveal/Checkout & Manual Per-Account Rotation UI:** No UI to create/edit/delete `pam_accounts`, test target connectivity, or trigger rotation on a single account (only bulk `drain_pending`).
5. **Runtime Control-Plane Settings Store (`pam_settings`):** Zero DB-backed hot-reloadable configuration for SIEM sinks, ITSM ticketing, OpenBao URL/token/mount, ChatOps webhooks, LLM/Embedder endpoints, OTel, or login lockout thresholds.
6. **TLS / PKI CA Trust Store & SSH CA Lifecycle Management:** Only a global `AIRLOCK_VERIFY_SSL` boolean (`config.py:80`); no custom enterprise/OT root CA bundle upload (`pam_ca_certs`) for LDAPS/OpenBao/PI Web API/HTTPS OT portals; `SSHCAIssuer` (`vault.py:157-158`) generates a fresh Ed25519 CA key ephemerally in RAM on every restart.
7. **Backup / Restore & Master KEK Rotation UI/Automation:** Only shell scripts `scripts/backup_airlock.sh` & `scripts/restore_airlock.sh` (`openssl enc -aes-256-cbc` + container `exec`). No scheduled backups, no PG-native `stored_files` KEK re-wrapping (`EnvelopeCrypto` rotation tool), and no restore verification UI.
8. **Live Active Session Monitor & Kill/Freeze Console:** `state.active_session_guards` and `state.koko_active_sessions` are in-memory per-worker dicts with **no `GET /api/v1/sessions/active` endpoint** and **no Authorizer UI** to inspect live sessions or invoke `pause-exit`, `unlock`, or `emergency-stop` (`routes/sessions.py:80-155`).
9. **License, SBOM, Diagnostics & Support Bundle:** No UI/API exposing `generate_sbom_and_check_licenses.py` posture, component versions, queue depths (`TelemetryShipper._queue`), or redacted support-bundle export.
10. **OS Packaging / Systemd / Air-Gapped Appliance Installer:** Only Docker Compose (`docker/docker-compose*.yml`); no `.deb`/`.rpm`/systemd unit installer, air-gapped image tarball bundle script, or automated Keepalived/VRRP HA setup script (`keepalived.conf.template` is manual).

---

### 3.2 Deep PG18 File Storage Audit (`api/src/onepam/storage/service.py`)

- **Exact PG18 Schema (`storage/service.py:207-227`, `alembic/versions/0006_v1_1_0_full_spec_closure.py:23-44`):**  
  `stored_files(id UUID PRIMARY KEY, object_key TEXT UNIQUE NOT NULL, storage_uri TEXT NOT NULL DEFAULT '', content_type TEXT NOT NULL DEFAULT 'application/octet-stream', size_bytes BIGINT NOT NULL DEFAULT 0, sha256 TEXT NOT NULL, encrypted BOOLEAN NOT NULL DEFAULT TRUE, storage_backend TEXT NOT NULL DEFAULT 'local', blob_b64 TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT now())`.  
  **Key Finding:** Does **NOT** use PostgreSQL `BYTEA`! It stores `blob_b64 TEXT` (base64 of the `v1:<b64>` JSON envelope), causing **~2.37× storage bloat** (raw bytes -> `latin-1` decoded string -> UTF-8 encoded inside `encrypt_secret` [doubling bytes `0x80–0xFF`] -> base64 JSON envelope -> base64 again into `blob_b64 TEXT`).
- **Encryption & AAD (`storage/service.py:274-276, 370-374`, `core/crypto.py:47-116`):** `EnvelopeCrypto.encrypt_secret(data.decode("latin-1"), aad=f"onepam:file:{object_key}")` generates a random 32-byte DEK, wraps DEK with KEK (`AIRLOCK_MASTER_KEY`) via AES-256-GCM + AAD, encrypts payload with DEK via AES-256-GCM + same AAD (`onepam:file:{object_key}`), and verifies plaintext `sha256` on `get_bytes()` (`L372-373`).
- **Three-Tier Placement (`put_bytes_async`, `L300-359`):**
  1. **Always** kept in RAM (`self._memory_blobs[object_key]`, `self._index[object_key]`) AND written to local disk `cfg.storage_dir` (`/var/lib/airlock/storage/{object_key}`) synchronously (`L277-285`) — ignoring `OSError` silently (`L284-285`).
  2. **If `AIRLOCK_MINIO_ENDPOINT` + keys configured (`factory.py:161-171`):** uploaded to SeaweedFS S3 (`chrislusf/seaweedfs:latest`) via SigV4 PUT (`L312-326`), setting `storage_backend='minio'` and `storage_uri='s3://...'`. On error, logs to stderr and falls back to PG/local.
  3. **If `_pool` attached:** `INSERT ... ON CONFLICT (object_key) DO UPDATE` into PG18 `stored_files` (`L328-358`), **even when `storage_backend='minio'`** (still duplicates full `blob_b64` inside PG18).

#### Artifact Placement Map
| Artifact Type | `object_key` / Path | PG18 `stored_files`? | Disk (`storage_dir`)? | SeaweedFS S3? | Notes / Citation |
| --- | --- | --- | --- | --- | --- |
| WebSocket Terminal Replay (`.cast`) | `recordings/{session_id}.cast` | Yes | Yes | If configured | `routes/terminal_ws.py:98-102` (Asciinema v2) |
| Legacy KoKo Replay (`.cast.enc`) | `replays/{session_id}.cast.enc` | Yes | Yes | If configured | `koko_bridge/router.py:398-402` |
| Guacamole RDP/VNC (`.guac`) | `recordings/{session_id}.guac` | Yes (`<=16 MiB`) | Yes (`<=16 MiB`) | If configured | `routes/rdp_ws.py:17,158-162` |
| SFTP Quarantine Files | `quarantine/{session_id}/{sha[:12]}_{name}` | Yes (`<=25 MiB`) | Yes (`<=25 MiB`) | If configured | `gateways/sftp_quarantine.py:35,80-84` (`ssh_server.py:378` hardcodes `session_id="native-sftp"`) |
| CDT Provenance Batches | N/A | **No** | **No** | **No** | Only HTTP POST to `cdt_provenance_url` (`telemetry.py:409-439`); `AIRLOCK_CDT_ARCHIVE_TO_STORAGE` is ignored |
| SSH Gateway Host Keys | `pam_gateway_host_keys` + `ssh_host_{id}.enc` | **No** (`pam_gateway_host_keys`) | Yes (`0600`) | **No** | `gateways/ssh_host_keys.py:61-154` |
| Backups | `./backups/eigenia-airlock-backup-*.tar.gz.enc` | N/A | External dir | **No** | `scripts/backup_airlock.sh:20-32` (`pg_dump` + `/var/lib/airlock/storage` tar) |

- **Retention, GC, Memory & Size Gaps:**
  1. **Unbounded RAM OOM Risk (`P0-7`):** `ensure_schema_and_load()` (`storage/service.py:229-263`) loads **every row and full `blob_b64`** from `stored_files` into `self._memory_blobs` at startup, and `put_bytes`/`get_bytes_async` retain full blobs in RAM forever (`L277, 418`).
  2. **Zero Retention / TTL / GC / Delete:** No `delete_bytes()`, no `expires_at` retention column, no background pruning/vacuuming, and no S3 lifecycle or PG partition cleanup.
  3. **No Streaming / Chunking & Unbounded `.cast`:** Only `.guac` (`16 MiB`, silently truncating past 16 MiB) and SFTP (`25 MiB`) bound sizes; `.cast` (`terminal_ws.py:93`) and `/terminal/sessions/{id}/replay/` have **no size cap**; single-shot `bytes` loading breaks for multi-hour RDP/SFTP artifacts.
  4. **No Download / Playback Endpoint:** Only `GET /api/v1/storage/files` (metadata list) exists; `get_bytes_async` has zero HTTP route exposing artifacts to auditors.

---

## Section 4 — Critical Examination of Code, UI, Site Tree & Information Architecture

### 4.1 Complete 15-Entry App Router Site Tree & RBAC Mapping
All workspace pages wrap `<AirlockShell activeSection="..." />` (`web/src/components/AirlockShell.tsx:107-520`), which checks `useAuth().requiresSignIn` (`authEnforced && !principal?.authenticated`) and renders `AirlockLoginPage` when unauthenticated (`L116-118`). **Zero frontend route or nav-item RBAC hiding exists** (`NAV_ITEMS`, `L93-105` renders all 11 tabs identically for `ReadOnly`, `Operator`, `Approver`, `SecurityAuditor`, and `SystemAdmin`).

| Route / Entry | File (`web/src/app/...`) | Key Child Component(s) | Backend API / WS Endpoints Called | Frontend Gating vs. Backend RBAC | Missing UI Controls |
| --- | --- | --- | --- | --- | --- |
| *(Root Layout)* | `layout.tsx` | `Providers` (`AuthProvider`, `QueryClientProvider`, Theme/i18n) | `GET /api/v1/auth/me` (via `AuthProvider`) | Global client shell | Role-filtered navigation & route guards |
| `/api/backend/[...path]` | `api/backend/[...path]/route.ts` | Next.js BFF HTTP Proxy | Forwards HTTP to `AIRLOCK_API_INTERNAL_URL` | Forwards `authorization`/`cookie`/`set-cookie` | **No WebSocket upgrade proxy** (`/ws/*` misses Next.js dev server) |
| `/` | `page.tsx` | `AirlockShell` (`overview`), `AccessPathsPreview`, `OnboardingKanbanBoard`, `SessionSearchPanel` | `GET /api/health`, `GET /api/v1/meta`, `GET /api/v1/packs`, `GET /api/v1/graph/topology`, `POST /api/v1/graph/what-if`, `GET /api/v1/board/blueprint`, `POST /api/v1/board/*`, `GET/POST /api/v1/blueprint/*`, `GET /api/v1/sessions*`, `POST /api/v1/search/*` | Shell calls `graph/topology`, `board/blueprint`, `packs` on **every** tab (`AirlockShell.tsx:252-256`). Backend requires `graph:read`, `board:read`, `assets:read`, `search:query`, `blueprint:export/import`, `board:write`. `ReadOnly` gets 403 on `Search`/`Export`. | Dedicated Admin KPIs (live sessions, vault rotation failures, failed logins, disk/DB usage) |
| `/graph` | `graph/page.tsx` | `AccessPathsPreview` + `WorkflowBuilderPanel` | `GET /api/v1/graph/topology`, `POST /api/v1/graph/what-if`, `GET/PUT /api/v1/workflows`, `GET/POST /api/v1/jit/requests*` | `graph:read`, `workflows:read`, `workflows:write`, `jit:request`, `jit:decide`. `Operator` clicking "Save Workflow DAG" gets 403 (`workflows:write`). | Custom What-If edge builder (button hardcodes `usr:elena -> gw:eu-bastion`, `AccessPathsPreview.tsx:236`); `convert-jit` & `import-shadow` UI |
| `/onboarding` | `onboarding/page.tsx` | `OnboardingKanbanBoard` | `GET /api/v1/board/blueprint`, `POST/DELETE /api/v1/board/cards*`, `POST /api/v1/board/reset`, `GET/POST /api/v1/blueprint/*`, `POST /api/v1/single-use/shares` | `board:read`, `board:write`, `blueprint:export/import`, `single_use:issue` | Real Asset/Node/Vault onboarding forms; Kanban card edit lacks `address`, `platform`, `criticality`, `gateway`, and all 9 v2.1 OT fields |
| `/packs` | `packs/page.tsx` | `SectorPacksPanel` | `GET /api/v1/packs`, `GET /api/v1/packs/active`, `POST /api/v1/packs/activate` | `assets:read`, `assets:write`. Non-admin sees "Activate Pack" button and gets raw HTTP 403. | Custom JSON `pack_file` upload/preview; persistence warning (activation is in-memory only) |
| `/workspace` | `workspace/page.tsx` | `WorkspacePanel`, `AirlockTerminal` | `GET /api/v1/assets/tree`, `GET /api/v1/assets`, `GET /api/v1/vault/accounts`, `GET /api/v1/vault/rotations`, `POST /api/v1/vault/rotations/drain`, `POST /api/v1/single-use/{issue,consume}`, `WS /ws/terminal/{id}`, `POST /api/v1/sentinel/copilot` | **CRITICAL RBAC MISMATCH:** `Operator` lacks `vault:read` (`auth/rbac.py:42-57`), so `vault/accounts` & `vault/rotations` return **403**, disabling `Issue 1-Use Access` (`matchingAccount` undefined, `WorkspacePanel.tsx:140`). | Asset CRUD, Vault Account CRUD, Account selector per asset, RDP/Serial/HTTPS launch, real user identity (hardcodes `"marco"`) |
| `/gateways` | `gateways/page.tsx` | `OtGatewaysPanel` | `GET /api/v1/gateways/status`, `GET /api/v1/ha/status`, `GET /api/v1/assets`, `POST /api/v1/proxy/historian/{id}/query`, `WS /ws/serial/{id}`, `GET /api/v1/proxy/ot/{id}/*` | `assets:read` for all HTTP/WS gateway endpoints | Asset dropdown for Serial & HTTPS OT Proxy (currently free-text defaulting to non-existent `ast:sel-451-relay` & `ast:derms-solar`); SFTP quarantine browser; SSH host-key fingerprint |
| `/identity` | `identity/page.tsx` | `IdentityAuthPanel` | `GET /api/v1/auth/providers`, `POST /api/v1/auth/totp/{enroll,verify}` | **RBAC MISMATCH:** `GET /api/v1/auth/providers` requires `auth:manage` (`SystemAdmin`), so non-admins hit an Error alert (`IdentityAuthPanel.tsx:137-141`). | User CRUD (`pam_users`), Role/Zone assignment, IdP Create/Edit/Delete (`POST /api/v1/auth/providers`), Passkey register/list/delete UI, Password change UI |
| `/workflows` | `workflows/page.tsx` | `WorkflowBuilderPanel` | `GET/PUT /api/v1/workflows`, `GET/POST /api/v1/jit/requests*` | `workflows:read`, `workflows:write`, `jit:request`, `jit:decide` | Create/Delete workflow, edit TTL/4-eyes/ChatOps channel, select requester/asset/`ticket_ref`, ITSM ticket verification UI |
| `/policies` | `policies/page.tsx` | `PolicyAclsPanel` | `GET /api/v1/policies`, `POST /api/v1/policies/command-acls` | `assets:read`, `assets:write` (`login-acls` requires `auth:manage`) | Forms to create/edit/toggle/delete `AssetPermission`, `LoginACL`, `AssetAccessACL`, `ClipboardACL`, `FileTransferACL`; edit/delete `CommandFilterACL`; fix `max_chars` vs `max_bytes` |
| `/sessions` | `sessions/page.tsx` | `SessionsRdpAndShareToolbox`, `AirlockRdpCanvas`, `SessionSearchPanel`, `AirlockTerminal` (replay) | `POST /api/v1/single-use/shares`, `WS /ws/rdp/{id}`, `GET /api/v1/sessions*`, `POST /api/v1/search/*` | `single_use:issue`, `sessions:connect`, `sessions:read`, `search:query`, `search:reindex` | Active Live Sessions table + Freeze/Unlock/Emergency-Stop console; Guest Share list/revoke UI; `.cast`/`.guac`/quarantine file downloader |
| `/sentinel` | `sentinel/page.tsx` | `SentinelSandbox`, `ComplianceMcpPanel` | `POST /api/v1/sentinel/{evaluate,copilot}`, `GET /api/v1/mcp/clients`, `GET /api/v1/audits/{verify,export,cdt-public-key}`, `POST /api/v1/audits/cdt-flush` | **RBAC MISMATCH:** `Operator` lacks `mcp:manage` and `audits:read`/`export`, while `SecurityAuditor` lacks `sentinel:evaluate`! Every role hits partial 403s on `/sentinel`. | `GET /api/v1/audits/events` viewer, `POST /api/v1/sentinel/analyze-sequence` Tier-2 inspector, MCP client CRUD/token minting UI, downloadable compliance bundles |
| `/login` | `login/page.tsx` | `AirlockLoginPage` | `GET /api/v1/meta`, `POST /api/v1/auth/login`, `POST /api/v1/auth/passkey/login/{challenge,verify}` | Public | OIDC PKCE, SAML 2.0, LDAPS, RADIUS Challenge-Response, and CAS login flows (all exist in `routes/auth.py:475-663`, zero UI on `/login`) |
| `/share/[shareId]` | `share/[shareId]/page.tsx` | `GuestSharePage` | `GET /api/v1/single-use/shares/{id}`, `POST /api/v1/single-use/shares/join` | Public (rate-limited) | After verifying PIN (`joined`), **shows only a green text banner** — does NOT launch a read-only replay or live view-only terminal/RDP session |

### 4.2 Unfiltered Critical Engineering & UX Review

1. **Broken Information Architecture — Kanban Onboarding Masquerading as Asset & PAM Administration:**
   - The UI conflates **architecture planning** (`OnboardingKanbanBoard` on `/` and `/onboarding`), **operator runtime** (`/workspace`), and **system administration** (`/policies`, `/identity`, `/packs`) into a flat 11-item sidebar (`AirlockShell.tsx:93-105`) with zero persona grouping.
   - There is **no `/admin`, `/settings`, `/users`, `/assets`, `/vault`, or `/audits` route**. Admins cannot add a real server, PLC, or Historian with its `v2.1.0` fields (`historian_dsn_ref`, `rotation_protocol`, `ssh_host_key_fingerprint`, `serial_host`, `http_url`, `read_only`) except by editing JSON Sector Packs on disk or calling `POST /api/v1/assets` via `curl`.
2. **Severe Frontend/Backend RBAC & Identity Mismatches:**
   - **Operators are locked out of `/workspace` single-use brokering** when `auth_enforced=true` because `ROLE_PERMISSIONS["Operator"]` (`auth/rbac.py:42-57`) omits `vault:read`, yet `WorkspacePanel.tsx:35-49` requires `GET /api/v1/vault/accounts` to resolve `matchingAccount` before `Issue 1-Use Access` enables.
   - **Hardcoded `"marco"` & `"soc-lead"` impersonation:** `WorkspacePanel.tsx:54` sends `username: "marco"` instead of `principal.username`; `WorkflowBuilderPanel.tsx:270,314,329,347` hardcodes `requester: "marco"`, `approver: "approver-1"`, and `approver: "soc-lead"`.
   - **Role-clashing composite pages:** `/sentinel` mixes Operator-only `SentinelSandbox` (`sentinel:evaluate`) with Admin-only `mcp/clients` (`mcp:manage`) and Auditor-only `audits/*` (`audits:read`). `/identity` fires an admin-only `auth/providers` (`auth:manage`) query even for Operators enrolling TOTP.
   - **Unconditional global pre-fetch:** `AirlockShell.tsx:252-256` fires `health`, `meta`, `packs`, `topology`, and `board/blueprint` on mount across every route.
3. **Live Bugs & Broken Integrations:**
   - **`AirlockRdpCanvas.tsx:44-135` is non-functional (`P0-2`):** Imports `guacamole-common-js`, evaluates `void Guac.WebSocketTunnel;` (`L51`), and opens a plain `WebSocket` rendering static text instead of driving `Guacamole.Client`.
   - **WebSocket URL routing inconsistency:** `AirlockTerminal.tsx:42-47` connects directly to `ws://${hostname}:8600/ws/terminal/...` (fails in `docker-compose.prod.yml:20` where `:8600` binds `127.0.0.1`), whereas `buildSerialWsUrl` (`api.ts:1007-1012`) connects to `ws://${window.location.host}/ws/serial/...` (`:4600`, which has no Next.js WS proxy and only works via Caddy on `:8443`).
   - **`ClipboardACL` property bug (`api.ts:727` vs. `policies/models.py:71`):** Backend returns `max_bytes`, frontend types/renders `r.max_chars` (`PolicyAclsPanel.tsx:222`), displaying `max=undefined`.
   - **`SentinelSandbox.tsx:37-50` raw `fetch` bypass:** Omits `credentials: "include"` and silently falls back to `evaluateCommand()` which drops `break_glass_safe_mode`.
   - **Stale fallback version:** `AirlockShell.tsx:349` falls back to `"v2.0.0"` instead of `"v2.1.0"`.
4. **Demo / Sandbox Scaffolding Polluting Operator Workspaces:**
   - `SentinelSandbox` (`defaultMinimized` on `/sentinel`) with preset attack buttons (`pg_dump | curl`, `base64 wipe`), `WorkspacePanel` `"Test Atomic Consume"`, `OtGatewaysPanel` `"Test Blocked Write"` (`DROP TABLE audit_events`) & hardcoded `ast:sel-451-relay` / `ast:derms-solar` inputs (which 404 on `default_ci`), `WorkflowBuilderPanel` `"Request JIT"` defaulting to `"Inspect OT Substation PLC firmware alert"`, and `routes/graph.py:45-49` hardcoding `sample_paths` for `usr:marco`, `usr:elena`, `agt:claude-mcp`.
5. **Responsive, Accessibility (a11y) & Error-Handling Gaps:**
   - **Interactive `<div>` anti-patterns:** `OnboardingKanbanBoard.tsx:361`, `WorkspacePanel.tsx:86`, and `SessionSearchPanel.tsx:237` use clickable `<div onClick>` without `role="button"`, `tabIndex={0}`, or `onKeyDown` handlers — unreachable via keyboard or screen readers.
   - **Raw `dangerouslySetInnerHTML`:** `IdentityAuthPanel.tsx:79` injects generated QR SVG via `dangerouslySetInnerHTML`.
   - **Silent / swallowed errors:** `SessionSearchPanel.tsx:57-59` swallows `fetchSessionDetail` errors (`// Logged in fetchWithRetry`); `PolicyAclsPanel.tsx:26` & `OtGatewaysPanel.tsx:36` lack `DataState` retry/error rendering; `OnboardingKanbanBoard.tsx:180-196` has no error alert if `exportClientBlueprint()` fails; `WorkflowBuilderPanel.tsx` displays no errors on `upsertWorkflow`, `submitJit`, or `decideJit` failures.
   - **Mobile & viewport overflow:** `AirlockShell.tsx:454` header status cards stack ~120px above every page; `AirlockTerminal` fixed `h-[280px]` and `OnboardingKanbanBoard` 5-column grid clip awkwardly on `md` viewports.

### 4.3 Target Admin & Operator Site-Tree Restructuring Plan

#### Persona-Segmented Navigation Architecture (4 Role-Scoped Groups + Auth/Setup)
1. **Operate** (`Operator`, `Approver`, `SystemAdmin`):
   - `/workspace` — **Operator Console:** Tree-filtered asset selector, 1-Click Connect (SSH WS, HTML5 RDP/VNC, Serial RFC-2217, HTTPS OT Proxy, Historian Read-Only SQL), Single-Use Pass issuance (`principal.username` server-attributed), and Live Terminal/Copilot.
   - `/requests` — **My JIT & Vendor Passes:** Submit JIT requests (real asset picker + `ticket_ref` + ITSM verify), view active grants, issue/revoke Guest Shares.
2. **Approve & Monitor** (`Approver`, `SystemAdmin`, `SecurityAuditor` read-only):
   - `/approvals` — **Approval Queue & Live Sessions:** Pending 4-Eyes JIT queue + **Live Active Session Guard Console** (`active_session_guards`: pause soft-exit, MFA unlock, confirmed `emergency-stop`).
   - `/sessions` — **Session History, Search & Recordings:** Qwen3 + PG18 RRF hybrid search, `.cast`/`.guac` playback, SFTP quarantine & `stored_files` verified download.
   - `/audits` — **Audit Ledger, Compliance & CDT:** Full `audit_events` explorer, hash-chain integrity verifier, downloadable signed compliance bundles (`NERC_CIP`/`IEC62443`/`AWIA_EPA`/`NIS2`/`ISO27001`/`SOC2`), CDT Merkle flush/public key.
3. **Govern** (`SystemAdmin`, `SecurityAuditor` read-only):
   - `/graph` — **Privilege Graph & Attack Paths:** NetworkX topology, custom What-If Diff builder, 1-click `convert-jit`, AD/Cloud shadow-path import.
   - `/policies` — **6 Policy ACL Engines:** Tabbed full CRUD (`create/edit/toggle/delete`) for Asset Permissions, Login CIDRs/UTC windows, Asset Access ACLs, Command Filters, Clipboard (`max_bytes`), and File Transfer ACLs.
   - `/workflows` — **Approval Workflow Designer:** Create/edit/delete DAGs, TTL, dual-approval, Break-Glass auto-rotate, ChatOps channel.
4. **Administer** (`SystemAdmin` only):
   - `/admin/assets` — **Asset Inventory & `ltree` Zones:** Full tree + asset CRUD exposing all 9 `v2.1.0` OT fields.
   - `/admin/vault` — **Credential Vault & Rotation:** `pam_accounts` CRUD, OpenBao status & dynamic DB lease tester, per-account & batch rotation triggers, rotation job logs.
   - `/admin/users` — **Users, Roles & MFA:** `pam_users` CRUD, RBAC role & zone scope editor, admin TOTP reset, Passkey management, password rotation.
   - `/admin/identity` — **Enterprise IdP Connectors:** Full CRUD + live connection test for OIDC, SAML 2.0, LDAPS, RADIUS, CAS; MCP OAuth 2.1 AI agent client CRUD.
   - `/admin/settings` — **Control-Plane Settings, Packs & HA:** DB-backed `pam_settings` (SIEM sinks, ITSM, LLM/Embedder, OTel, Login Lockout), PG18-persisted Sector Pack activation, TLS CA trust store, SSH Host Key & SSH CA fingerprint/rotation, Backup/KEK status, and Diagnostics/SBOM.
5. **First-Boot & Auth Routes:**
   - `/setup` — **First-Boot Installer Wizard** (gated by `setup_complete=false` + `bootstrap_token`): Master key check, DB/Redis/Ollama/OpenBao preflight, admin password & TOTP setup, Sector Pack selection, TLS/Public URL config.
   - `/login` — **Unified Sign-In:** Local Argon2id + TOTP, FIDO2 Passkey, plus dynamic buttons for enabled OIDC/SAML/LDAPS/RADIUS/CAS providers.
   - `/account` — **Self-Service Security:** Personal TOTP enrollment, Passkey registration (`passkey/register`), local password change.
   - `/sandbox` (gated by `production_mode === false`) — Isolate `SentinelSandbox` and `"Test Blocked Write / Atomic Consume"` demos from production operator consoles.

#### Required Transport & API Prerequisites for Target Tree
- **Unified WebSocket Routing:** Ensure `/ws/*` routes identically via `NEXT_PUBLIC_API_WS_URL` / Caddy / Next.js upgrade handling on both `:4600` (dev) and `:8443` (TLS) without hitting closed `127.0.0.1:8600`.
- **New Backend Endpoints:** `pam_users` CRUD + MFA reset (`routes/auth.py`), `pam_assets` DELETE + `pam_asset_nodes` CRUD (`routes/assets.py`), `pam_accounts` DELETE + per-account rotate (`routes/assets.py`), `pam_policy_acls` DELETE (`routes/policies.py`), `GET /api/v1/sessions/active` (`routes/sessions.py`), `GET /api/v1/storage/files/{object_key}/download` (`routes/assets.py`), `pam_settings` + `pam_ca_certs` PG18 store, persistent `SSHCAIssuer` key, and PG18 persistence for `MCPOAuthManager` & active `SectorPack`.
- **RBAC & Identity Attribution:** Grant `Operator` a sanitized `assets:vault_summary` (or resolve default account server-side in `single-use/issue` without `vault:read`), and derive `requester`/`approver` from `PrincipalDep` server-side.

---

## Section 5 — Prioritized Remediation Roadmap (`v2.1.1` -> `v2.2.0`)

### Phase 1 — `v2.1.1`: P0 Security, Multi-Container & Cutover Closure (~7.5–8 Engineering Days)
*Hard gate before any customer pilot or production deployment:*

1. **Sprint 1A — Auth, Break-Glass & Env/HA Config Closure (`P0-1`, `P0-6`) — 1.0 day**
   - Pin SAML X.509 cert & OIDC `token_endpoint`/`jwks_uri`/`iss`/`aud` inside `AuthProviderConfig` + `pam_auth_providers`; strip trust-anchor fields from `SAMLACSRequest`/`OIDCCallbackRequest`.
   - Fix `audit_service.record_event` signature in `routes/workflows.py:77-82` (`TypeError` on OT emergency bypass).
   - Align the 6 drifted env vars across `docker/.env.example` & `docker-compose.yml` with `AirlockSettings`, parameterize `AIRLOCK_ALLOWED_HOSTS` / `AIRLOCK_CORS_ORIGINS`, and wire `PasskeyManager(rp_id=...)` from `cfg.public_url`.
2. **Sprint 1B — Multi-Container State, Audit Lock, SSH CA & Storage OOM (`P0-3`, `P0-5`, `P0-7`) — 3.5 days**
   - Wrap `AuditChainService.record_event` in `pg_advisory_xact_lock` + PG18 latest-hash query inside the same TX; switch `VaultAccountStore.reveal_secret()` and `SingleUseAccessManager.consume_token()` to read/update PG18 on demand; wire `ssh-gateway` env vars & `AuditChainService`.
   - Persist `SSHCAIssuer` in `pam_gateway_host_keys` (`id="ssh-user-ca"`); fail-closed `known_hosts` in `production_mode`; fix `select_rotation_driver` so `OpenBaoKV2RotationDriver` never shadows target drivers.
   - Evict `_memory_blobs` from `StorageService` (on-demand PG18/disk/S3 fetch); persist `SectorPack`, `pam_mcp_clients`, `pam_password_history` DDL, and Redis/PG18 TOTP replay steps; align `scripts/ha_promote.sh` and `docker-compose.ha.yml` standby PG18 data path (`/var/lib/postgresql/18/docker`) + bootstrap entrypoint.
3. **Sprint 1C — Gateway Policy/JIT/MFA Enforcement & Real HTML5 RDP/VNC (`P0-4`, `P0-2`) — 3.0–3.5 days**
   - Build unified `authorize_session_access(principal, asset, action)` enforcing `AssetPermissionRule`, `AssetAccessACL` (`mfa_verified` + active JIT), and per-zone `FileTransferACL` (`_sftp_factory`); enforce `sessions:connect` / `assets:write` in `routes/gateways.py`; wire live WS/SSH sessions into `_jit_expiry_loop`.
   - Implement server-side `guacd` `select`/`args`/`connect` handshake with Vault credentials in `rdp_ws.py` and `Guacamole.WebSocketTunnel` + `Guacamole.Client` rendering in `AirlockRdpCanvas.tsx`, plus unified `/ws/*` proxy routing and `Operator` `single-use/issue` RBAC fix.

### Phase 2 — `v2.1.2`: Pilot Target Validation & CLI Wire Parity (~5.5 Engineering Days)
*Execute alongside Design-Partner Lab / Staging VMs:*

1. **Pilot Hardware & Server Drivers (`P1-1`–`P1-4`) — 3.0 days:** Add `reconciler_account_id` to `ActiveDirectoryLDAPSRotationDriver` and test live AD DC + Windows/xrdp (`0.5d`); update `PIWebAPIHistorianConnector` (`webId` lookup), `MSSQLRotationDriver` (`ALTER LOGIN` + TLS), and PG historian `LIMIT` pushdown (`1.0d`); verify 2-VM Keepalived VRRP + Entra/Okta federation (`1.0d`); add prompt-aware expect loop to `NetworkSwitchSSHRotationDriver` (`0.5d`).
2. **CLI SSH Parity & Tooling Hygiene (`P2-1`–`P2-5`) — 2.5 days:** Wire upstream SFTP pass-through (`_sftp_factory`, `0.5d`), `.cast` capture + `SessionSearchStore` ingest in `NativeSSHGateway` (`0.5d`), `validate_public_key()` OpenSSH cert auth (`0.5d`), raw PTY byte loop for TUI apps (`1.0d` — or `0.5d` parallelized), and `joserfc` / `vitest.config.mts` / `standalone` / `ClipboardACL` `max_bytes` hygiene (`0.5d`).

### Phase 3 — `v2.2.0`: Full Enterprise Admin Console, Installer & Lifecycle (~10–14 Engineering Days)
*Closes Bucket B & Bucket D gaps and executes the Section 4.3 Site-Tree Restructuring:*

1. **Control-Plane APIs & PG18 Settings (`3–4 days`):** Add `pam_settings` + `pam_ca_certs`, `pam_users` CRUD + MFA reset, `pam_assets`/`pam_asset_nodes` full CRUD (all 9 `v2.1.0` OT fields), `pam_accounts` CRUD + per-account rotate, `GET /api/v1/sessions/active`, `GET /api/v1/storage/files/{key}/download` + TTL/GC pruning, and server-side `PrincipalDep` attribution.
2. **Persona-Scoped UI & Admin Console (`5–7 days`):** Implement `/setup` first-boot wizard, `/admin/{assets,vault,users,identity,settings}`, `/approvals` live session guard console, `/audits` ledger + downloadable signed bundles, tabbed 6-engine `/policies` CRUD, unified `/login` (OIDC/SAML/LDAPS/RADIUS/CAS + Passkey), `/account` self-service Passkey/TOTP/password, and `/share/[shareId]` live read-only viewer.
3. **UI Quality, a11y & Packaging (`2–3 days`):** Replace clickable `<div>` elements with semantic `<button>`s, remove `dangerouslySetInnerHTML` QR injection, add `DataState` error/retry boundaries across all panels, move sandbox demos behind `/sandbox` (`production_mode === false`), and ship OS/systemd + air-gapped image bundle installers.
