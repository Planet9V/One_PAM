# Eigenia Airlock (`One_PAM`)

> **Local, AI-Security-Monitored Privileged Access Management for Critical Infrastructure**  
> Built on the Planet9V Eigenia stack: **Next.js 16 + React 19 + Tailwind + shadcn/ui + React Flow**, **Python 3.14 + FastAPI + NetworkX**, **PostgreSQL 18 + `pgvector`**, and **`KoKo`** multi-protocol bastion sidecar.

---

## Core Architecture

- **Single-Tenant by Design:** One organization per deployment; multiple business domains, environments, and OT/IT zones modeled cleanly via `ltree` asset hierarchies, Network Zones/Gateways, and Labels.
- **Active AI Session Sentinel (`onepam-api`):** Real-time command risk scoring (`OBSERVE` → `WARN` → `STEP_UP` → `AUTO_KILL`), MITRE ATT&CK tactic tagging, **Qwen3 (`qwen3-embedding:0.6b` / `qwen3-embedding-8b`) + PostgreSQL 18 `pgvector`** hybrid semantic + full-text search across every recorded session and command transcript, and live operator copilot.
- **NetworkX Access Paths & Kanban Blueprint:** Expandable/minimizable/fullscreen `@xyflow/react` Access Paths & Choke Points explorer paired with an editable 5-column Client Onboarding Kanban board tracing cross-column infrastructure lines.
- **CI on MacBook Runners:** `.github/workflows/ci.yml` executes `API Lint & Pytest` and `Web Typecheck & Build` on local Apple Silicon self-hosted runners (`onepam-mac-1`, `onepam-mac-2`).
- **Modern Cryptography Only:** `Argon2id` password hashing, `AES-256-GCM` envelope encryption (DEK/KEK), RFC 6238 TOTP (6-digit phone authenticator), and strict origin/host enforcement.
- **Six European Locales:** English (`en`), Dutch (`nl`), German (`de`), French (`fr`), Italian (`it`), and Spanish (`es`).

## Tech Stack & Dependencies

### Backend (`api/`)
- Python `>=3.14`, `fastapi`, `uvicorn[standard]`, `pydantic`, `pydantic-settings`
- `sqlalchemy[asyncio]`, `asyncpg` (lifespan-managed pool + SQL CTE RRF + monthly audit partitions + Alembic `0006` pgvector HNSW tables), `alembic`, `pgvector`, `redis` (Pub/Sub graph sync + `airlock:embeddings:jobs` Streams worker)
- `cryptography` (AES-256-GCM envelope encryption + binary OpenSSH `ssh-ed25519-cert-v01@openssh.com` CA), `argon2-cffi`, `pyotp` (replay-guarded 6-digit phone TOTP), `fido2` (WebAuthn COSE CBOR Passkeys with monotonic `sign_count`), `asyncssh` (Sentinel-gated SSH target proxy)
- Enterprise Identity Connectors: `ldap3` (LDAP/Active Directory), `pyrad` (RADIUS Access-Request/Challenge), `authlib` (OIDC S256 PKCE + JWKS), `signxml` + `defusedxml` (hardened SAML 2.0 XMLDSig & CAS XML parsing)
- `networkx` (PG18-materialized access paths, `minimum_node_cut`, What-If diff, shadow import), `httpx` (pooled Qwen3 embedder, AWS SigV4 MinIO S3 client, fail-closed OpenBao KV/dynamic DB, signed ChatOps & SIEM forwarding)
- Observability: `opentelemetry-api`, `opentelemetry-sdk`, `opentelemetry-instrumentation-fastapi`, `opentelemetry-exporter-otlp-proto-http`
- Modular domain packages & routers under `src/onepam/` (`auth`, `policies`, `assets`, `accounts`, `koko_bridge`, `storage`, `graph`, `board`, `workflows`, `sentinel`, `mcp`, `audits`, `search`)
- Tooling: `uv`, `pytest`, `pytest-asyncio`, `ruff`, `bandit`

### Frontend (`web/`)
- `next` (v16, App Router, standalone output, persistent Left-Rail multi-page layout: `/`, `/login`, `/graph`, `/onboarding`, `/workspace`, `/identity`, `/workflows`, `/policies`, `/sessions`, `/sentinel`, `/share/[shareId]`), `react` / `react-dom` (v19), `typescript` (v5)
- `tailwindcss` v3.4, `shadcn/ui` (`components.json`, `@radix-ui/react-dialog`, `@radix-ui/react-select`, `@radix-ui/react-collapsible`, `@radix-ui/react-tabs`, `@radix-ui/react-tooltip`, `@radix-ui/react-separator`, `@radix-ui/react-slot`)
- `@tanstack/react-query` v5, `@xyflow/react` v12, `@dagrejs/dagre` (hierarchical graph/workflow layout), `@xterm/xterm` & `@xterm/addon-fit` (Live Active-Sentinel WebSocket terminal + read-only Operator Copilot drawer + Asciinema `.cast` replay), `guacamole-common-js` (HTML5 RDP/VNC canvas over `/ws/rdp/{session_id}`), `@simplewebauthn/browser` (WebAuthn FIDO2 browser ceremonies), `qrcode` (SVG QR for Authenticator), `class-variance-authority`, `clsx`, `tailwind-merge`, `lucide-react`
- Tooling: `vitest` v4.1+, `@playwright/test` (headless Chromium E2E suite, `0` npm audit advisories)

## Quick Start (Docker Compose)

1. Copy the environment template and generate strong secrets:
   ```bash
   cp docker/.env.example docker/.env
   ```
2. Launch the core stack (`pgvector/pgvector:pg18`, `redis:7-alpine`, `onepam-api`, `onepam-web`):
   ```bash
   docker compose -f docker/docker-compose.yml --env-file docker/.env up -d --build
   ```
3. Optional production & demo profiles:
   - `--profile gateway`: Starts pinned `jumpserver/koko:v5.2.1-ce` (`@sha256:44d2582...`) SSH/Web gateway bridge.
   - `--profile ops`: Starts automated Break-Glass `CredentialRotator` (`python -m onepam.accounts.rotator`) and async Redis Streams `EmbeddingStreamWorker` (`python -m onepam.search.worker`).
   - `--profile rdp`: Starts `guacamole/guacd:1.5.5` enabling zero-client HTML5 RDP/VNC sessions over `WS /ws/rdp/{session_id}`.
   - `--profile storage`: Starts MinIO S3 storage (`AWS4-HMAC-SHA256` signed uploads from `StorageService`).
   - `--profile tls`: Starts Caddy TLS/WSS ingress reverse proxy on `:8443` (`docker/Caddyfile`).
   - `--profile demo-targets`: Starts isolated internal OpenSSH target (`onepam-target-ssh`) on `airlock_net` for end-to-end target brokering tests.
4. Client Onboarding & Disaster Recovery:
   - Export/Import portable `ClientBlueprintBundle` JSON via `/api/v1/blueprint/export` and `/api/v1/blueprint/import` (or directly in the Onboarding Kanban toolbar).
   - Run encrypted PG18 + storage backups with `AIRLOCK_BACKUP_PASSPHRASE=... ./scripts/backup_airlock.sh` and verified restores with `./scripts/restore_airlock.sh`.
   - Enable live Tier-2 LLM sequence inspection via `AIRLOCK_LLM_BASE_URL=http://host.docker.internal:11434/v1` and `AIRLOCK_LLM_MODEL=qwen3:1.7b`.
   - Production hardening variables in `docker/.env`: `AIRLOCK_AUTH_ENFORCED`, `AIRLOCK_HSTS_ENABLED`, `AIRLOCK_PUBLIC_URL`, `AIRLOCK_LOGIN_MAX_ATTEMPTS`, `AIRLOCK_OPENBAO_URL` / `AIRLOCK_OPENBAO_TOKEN` / `AIRLOCK_OPENBAO_MOUNT`, `AIRLOCK_POSTGRES_TARGET_DSN`, and `AIRLOCK_SSH_TARGET_HOST` / `AIRLOCK_SSH_TARGET_PORT` / `AIRLOCK_SSH_TARGET_USERNAME` / `AIRLOCK_SSH_TARGET_PASSWORD`.
5. Open the Eigenia Airlock Command Center:
   - **Web UI:** `http://localhost:4600`
   - **API Health:** `http://localhost:8600/api/health/`
   - **Live Terminal WebSocket:** `ws://localhost:8600/ws/terminal/{session_id}`
   - **OpenAPI Docs:** `http://localhost:8600/docs`

## Local Development & Tests

```bash
# Backend unit tests & lint
cd api
uv sync --dev
uv run pytest -v
uv run ruff check src tests

# Frontend typecheck, unit tests, production build & headless E2E
cd web
npm install
npx tsc --noEmit
npm test
npm run build
npm run test:e2e
```

## Delivered Architecture & Phases (0 → 3)

- **Phase 0 & 1A (Foundation Hardening):** Clean-room repo, Eigenia dual-theme Next.js 16 UI + 6 EU locales, lifespan `asyncpg.Pool`, Alembic migrations, partitioned `audit_events`, true SQL CTE RRF (`pgvector` + FTS), persistent batched `Qwen3Embedder`, modular FastAPI routers, and official `shadcn/ui` shared component kit.
- **Phase 1B–1C (Identity, Vault, 4 Single-Use Modes & `KoKo` Bridge):** Local Argon2id + RBAC, built-in 6-digit phone TOTP QR authenticator, Passkeys, LDAP/AD, RADIUS Challenge, OIDC `S256` PKCE, hardened SAML 2.0 (`defusedxml`), CAS; `ltree` asset hierarchy, AES-256-GCM + fail-closed OpenBao Vault, Ed25519 SSH CA, 4 atomic single-use mechanisms, encrypted `StorageService`, and `jumpserver/koko:v5.2.1-ce` Go bridge.
- **Phase 2 (Privilege Graph, Visual Approval Workflows & Persisted Kanban):** Multi-worker `NetworkX` Privilege Graph (`minimum_node_cut`, What-If Policy Diff, Standing→JIT, shadow import) with `@dagrejs/dagre` auto-layout, Visual Approval Workflow Builder + ChatOps HMAC cards + 4-eyes JIT lifecycle, and PG18-backed Onboarding Kanban.
- **Phase 3 (Active 3-Tier Sentinel, Copilot, `/koko/mcp` & Compliance):** Tier-1A command de-obfuscation (`base64`/hex/`$IFS`/quote-splice), Tier-1B MITRE vector KNN, prompt-injection-quarantined Tier-2 sequence monitor (`OT-SCADA` break-glass safe-mode), read-only RAG Copilot, OAuth 2.1 S256 PKCE `/koko/mcp` governance, SHA-256 hash-chained audit ledger, signed `NIS2`/`ISO27001`/`SOC2` exports, `/metrics`, and automated red-team CI evals.

## License

Apache License 2.0 — see [LICENSE](LICENSE). Unmodified external protocol proxy containers (`jumpserver/koko`) remain under their respective upstream GPLv3 license.
