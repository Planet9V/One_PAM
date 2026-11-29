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
- `sqlalchemy[asyncio]`, `asyncpg`, `alembic`, `pgvector`, `redis`
- `cryptography` (AES-256-GCM envelope encryption), `argon2-cffi`, `pyotp`
- `networkx` (access paths & centrality), `httpx`
- Tooling: `uv`, `pytest`, `pytest-asyncio`, `ruff`

### Frontend (`web/`)
- `next` (v16, App Router, standalone output), `react` / `react-dom` (v19), `typescript` (v5)
- `tailwindcss` v3.4, `@radix-ui/*`, `class-variance-authority`, `clsx`, `tailwind-merge`, `lucide-react`
- `@xyflow/react` v12 (Access Paths & visual workflow canvas)

## Quick Start (Docker Compose)

1. Copy the environment template and generate strong secrets:
   ```bash
   cp docker/.env.example docker/.env
   ```
2. Launch the Phase 0 stack (`pgvector/pgvector:pg18`, `redis:7-alpine`, `onepam-api`, `onepam-web`):
   ```bash
   docker compose -f docker/docker-compose.yml --env-file docker/.env up -d --build
   ```
3. Open the Eigenia Airlock Command Center:
   - **Web UI:** `http://localhost:4600`
   - **API Health:** `http://localhost:8600/api/health/`
   - **OpenAPI Docs:** `http://localhost:8600/docs`

## Local Development & Tests

```bash
# Backend unit tests & lint
cd api
uv sync --dev
uv run pytest -v
uv run ruff check src tests

# Frontend typecheck & production build
cd web
npm install
npx tsc --noEmit
npm run build
```

## Phased Roadmap

- **Phase 0 (Current):** Clean-room repo, Eigenia dual-theme Next.js 16 UI + 6 EU locales, FastAPI core + AES-256-GCM envelope crypto + TOTP helpers, `NetworkX` Access Paths API + `@xyflow/react` explorer, Tier-1 Active AI Sentinel evaluator, `pgvector:pg18` Docker stack, and GitHub Actions CI.
- **Phase 1:** Persistent PostgreSQL 18 schema (`ltree` + `pgvector`), Local + LDAP/AD + RADIUS + OIDC + SAML 2.0 + Passkeys/WebAuthn + MFA policies, Single-Tenant Assets/Zones/Gateways, fail-closed Vault & OpenBao SSH CA.
- **Phase 2:** `KoKo` bridge API (`jumpserver/koko:v5.2.1-ce`), single-use `ConnectionToken` / one-time SSH passwords / auto-rotate-after-use, integrated encrypted file storage, live `xterm.js` + RDP workspace & replay player.
- **Phase 3:** Visual JIT approval workflow builder (`@xyflow/react`), Slack/Teams/Webhook 1-click approvals, Break-Glass auto-revoke.
- **Phase 4:** Tier-2 streaming LLM Session Sentinel (`AUTO_KILL`), Operator Copilot, `pgvector` semantic audit search, `/koko/mcp` Agent OAuth 2.1 governance.
- **Phase 5:** SOC2/ISO27001/NIS2 compliance exports, OpenTelemetry + SIEM OTLP/webhook streaming, production release.

## License

Apache License 2.0 — see [LICENSE](LICENSE). Unmodified external protocol proxy containers (`jumpserver/koko`) remain under their respective upstream GPLv3 license.
