# 08 · Developer Team Guide (Principal Architecture & Extension Recipes)

This guide gives software engineers both a **Principal-Level Architectural Mental Model** and a **Zero-to-Hero Onboarding & Extension Handbook** for **Eigenia Airlock (`One_PAM` · `v2.8`)**.

---

## Part I — Principal-Level Architecture

### The Core Architectural Invariant
Eigenia Airlock is a **deterministic, fail-closed protocol-brokering and ITIL policy state machine** wrapped around an **immutable advisory-locked audit ledger**. Every human operator, bundled external vendor, CLI/DB client, HMI tab, or MCP AI agent passes through the same pipeline:

1. **Authenticate** (`auth/tokens.py`, `auth/rbac.py`, `auth/passkey.py`, `auth/totp.py`) — Passkey/TOTP/SSO or HttpOnly scoped `airlock_vendor_token` cookie.
2. **Compile & Authorize** (`workflows/compiler.py`, `workflows/store.py`, `policies/enforcer.py`) — Deterministic ITIL graph compilation (acyclic min-heap topological sort), multi-stage Approval Groups (`ot-lead`, `facility-manager`, `ot-security`), criticality branching, escalation timers, and 6 Policy ACL engines.
3. **Precheck & Provision** (`workflows/service.py`, `accounts/single_use.py`) — Fail-closed 6-gate readiness verification, bundled multi-asset share minting, SSRF-hardened Delivery Outbox dispatch, and role-scoped PIN redaction.
4. **Broker & Guard** (`sentinel/session_guard.py`, `gateways/*`, `routes/terminal_ws.py`, `routes/rdp_ws.py`, `routes/gateways.py`) — Server-side vault credential injection, Layer-7 OT inspection, 3-Tier AI Sentinel evaluation, and OT-Safe **Soft-Freeze** (`authorizer_soft_freeze` / `authorizer_emergency_stop`).
5. **Close-Out & Seal** (`workflows/service.py::closeout_jit_request`, `audits/compliance.py`, `accounts/rotator.py`) — Active guard shutdown, target-first credential rotation drain, Work Order auto-close, and advisory-locked SHA-256 / Merkle audit sealing.

### Key Design Decisions
- **Single Typed `AirlockState` Container (`api/src/onepam/core/state.py`):** Explicit startup wiring inside `create_app()` (`api/src/onepam/core/factory.py`) keeps local dev, Raspberry Pi 5 ARM64 HA, and offline air-gap bundles fast and predictable without microservice sprawl.
- **PostgreSQL 18 All-in-One ACID Store:** Combines relational tables, `ltree` asset zone hierarchies, `pgvector` HNSW transcript embeddings, encrypted runtime settings, and advisory-locked audit chaining.
- **Deterministic Visual Workflows (No Arbitrary BPMN Eval):** `api/src/onepam/workflows/compiler.py` compiles visual React Flow graphs into typed Pydantic `CompiledWorkflowSpec` objects — guaranteeing safe, auditable execution with zero untrusted code evaluation.
- **Zero-Restart Encrypted Runtime Config (`api/src/onepam/core/runtime_settings.py`):** AI providers (Gemini, OpenRouter, DeepSeek, OpenAI, Anthropic, Azure, Ollama/vLLM), Concierge toggle, Email Bus, SIEM, and CA certs persist AES-256-GCM encrypted in PostgreSQL and hot-reload into `AirlockState`.
- **`MPL-2.0` License & Zero-Copyleft Dependencies:** Enforced by `scripts/generate_sbom_and_check_licenses.py` (no GPLv3/AGPL/SSPL runtime dependencies).

### Principal Reading Order
1. [`api/src/onepam/core/config.py`](../api/src/onepam/core/config.py) & [`api/src/onepam/core/factory.py`](../api/src/onepam/core/factory.py) — Settings, middleware, OpenAPI tags, and lifespan wiring.
2. [`api/src/onepam/workflows/compiler.py`](../api/src/onepam/workflows/compiler.py), [`service.py`](../api/src/onepam/workflows/service.py) & [`run_state.py`](../api/src/onepam/workflows/run_state.py) — ITIL graph compiler, 6-gate provisioning, Delivery Outbox, Close-Out, and live node state projection.
3. [`api/src/onepam/policies/enforcer.py`](../api/src/onepam/policies/enforcer.py) & [`api/src/onepam/sentinel/session_guard.py`](../api/src/onepam/sentinel/session_guard.py) — Enforcement, multi-asset bundled scopes, and OT Soft-Exit state machine.
4. [`web/src/components/ops/itil/`](../web/src/components/ops/itil/) & [`web/src/components/ops/VisualFlowDesigner.tsx`](../web/src/components/ops/VisualFlowDesigner.tsx) — Draw.io-style ITIL Process Studio & Watch Live frontend.
5. [`web/src/components/shared/CollectionExplorer.tsx`](../web/src/components/shared/CollectionExplorer.tsx) & [`web/src/lib/navigation.ts`](../web/src/lib/navigation.ts) — Shared 5-view operational collection engine & RBAC nav gating.

---

## Part II — Codebase Map

### Backend (`api/src/onepam/`) — Python 3.14 + FastAPI + SQLAlchemy Async

| Package | Purpose | Key Files |
| :--- | :--- | :--- |
| `core/` | App factory, env config, AES-GCM crypto, DB pool, FIPS 140-3, KMS, runtime settings | `factory.py`, `config.py`, `crypto.py`, `fips.py`, `runtime_settings.py`, `state.py` |
| `workflows/` & `notifications/` | ITIL compiler, Watch Live run-state projector, 6-gate provisioning, Delivery Outbox, Close-Out, Ticket Desk, Email Bus | `compiler.py`, `run_state.py`, `service.py`, `store.py`, `models.py`, `ticketing.py`, `../notifications/service.py` |
| `auth/` & `scim/` | Passkeys, TOTP replay guard, OIDC/SAML/LDAPS/RADIUS/CAS, RBAC & Approval Groups, SCIM kill-switch | `store.py`, `rbac.py`, `tokens.py`, `passkey.py`, `totp.py`, `../scim/killswitch.py` |
| `accounts/` & `assets/` | Envelope Vault, SSH CA issuer, target-first rotation drivers, bundled Vendor shares, `ltree` assets | `vault.py`, `rotator.py`, `drivers_targets.py`, `single_use.py`, `../assets/store.py` |
| `labs/` | 5-Lab Industrial OT Manager, presets, telemetry probes, client demo profiles | `store.py`, `../routes/labs.py` |
| `concierge/` & `ai/` | Toggleable Multi-Agent Concierge, tool registry, universal LLM/Embedding adapters (Gemini, OpenRouter, DeepSeek, OpenAI, Anthropic, Ollama) | `orchestrator.py`, `tools.py`, `store.py`, `../ai/llm_client.py`, `../ai/embed_client.py` |
| `sentinel/` & `policies/` | T1 De-obfuscator, T2 `pgvector` guard, T3 multi-step monitor, Soft-Exit guard, 6 ACL engines | `session_guard.py`, `deobfuscator.py`, `vector_guard.py`, `sequence_monitor.py`, `../policies/enforcer.py` |
| `gateways/` & `edge/` | SSH-2/SFTP+AV/CDR, Guac RDP/VNC, Serial RFC 2217, HTTPS OT proxy, Historian SQL, PG/MSSQL wire, Layer-7 OT, outbound edge | `ssh_server.py`, `av_scanner.py`, `ot_l7_proxy.py`, `https_ot_proxy.py`, `db_wire_proxy.py`, `../edge/broker.py` |
| `audits/`, `graph/`, `importers/`, `fleet/`, `packs/`, `solutions/` | Hash-chained audit & exports, NetworkX blast-radius, OT/CMDB sync, Fleet rollup, Sector Packs, Lead inbox | `compliance.py`, `../graph/engine.py`, `../importers/service.py`, `../fleet/store.py` |

### Frontend (`web/src/`) — Next.js App Router + React + TypeScript + Tailwind CSS
- `web/src/app/`: 35 App Router routes (see [02 · Site Map](02-Site-Map-and-Console-Guide.md)).
- `web/src/components/ops/itil/`: `itilCatalog.ts`, `itilFlowModel.ts`, `ItilNodeCard.tsx`, `ItilLibrarySidebar.tsx`, `ItilCardInspector.tsx`, `ItilWatchLiveBar.tsx`.
- `web/src/components/shared/`: `CollectionExplorer.tsx` (Kanban/Cards/List/Small Icons/Large Icons), `AirlockTerminal.tsx`, `AirlockRdpCanvas.tsx`.
- `web/src/lib/`: `api.ts`, `openapi.generated.ts`, `navigation.ts`, `workflowStudio.ts`, `subdomainRouting.ts`, `passkey.ts`.
- `web/src/hooks/`: `useAirlockQueries.ts` (TanStack Query hooks + polling for Watch Live run states).

---

## Part III — Common Extension Recipes

### Recipe A: Adding a Backend Endpoint + Migration + Test
1. Add Pydantic models and route handler in `api/src/onepam/routes/`.
2. If adding tables/columns, create an idempotent Alembic migration (`ADD COLUMN IF NOT EXISTS`) in `api/alembic/versions/`.
3. Register new routers (if adding a new file) in `api/src/onepam/routes/__init__.py` and `api/src/onepam/core/factory.py`.
4. Add async pytest tests in `api/tests/` (note: use `TestClient(app, base_url="http://localhost")` since `allowed_hosts` forbids wildcards).
5. Regenerate frontend types: `python3 scripts/generate_openapi_types.py`.

### Recipe B: Adding an ITIL Process Builder Block
1. Define the block's category, defaults, and summary formatter in `web/src/components/ops/itil/itilCatalog.ts`.
2. Add structured form fields (no raw JSON) in `web/src/components/ops/itil/ItilCardInspector.tsx`.
3. Add deterministic compilation logic in `api/src/onepam/workflows/compiler.py` (`compile_workflow_graph`) and live status projection in `api/src/onepam/workflows/run_state.py`.
4. Add backend tests in `api/tests/test_v2_8_itil_process_builder.py` and frontend tests in `web/src/components/ops/itil/__tests__/itilFlowModel.test.ts`.

### Recipe C: Wrapping an Operational List with `CollectionExplorer`
1. Import `CollectionExplorer` from `@/components/shared/CollectionExplorer` and `CollectionColumn` / view configs from `@/components/shared/collectionModel`.
2. Provide `items`, `searchText`, `sortOptions`, `filterOptions`, `kanbanGroupBy`, and compact/full card renderers — users immediately get **Kanban**, **Cards**, **List**, **Small Icons**, and **Large Icons** with persisted view preferences.

### Recipe D: Adding an Airlock Concierge Tool
1. Define the schema & handler in `api/src/onepam/concierge/tools.py`.
2. Mark mutating actions as **confirmation-required** so `orchestrator.py` returns a safe preview card instead of mutating state autonomously.
3. Add unit tests covering RBAC enforcement and disabled-toggle (`503`) behavior.

### Mandatory Pre-Merge Checks
```bash
# Backend (local uv or inside airlock-api Docker image)
docker run --rm -v "$PWD:/repo" -w /repo/api -v airlock_pytest_deps:/deps \
  -e PYTHONPATH=/deps:/repo/api/src airlock-api \
  python -m pytest /repo/api/tests/test_v2_8_itil_process_builder.py \
    /repo/api/tests/test_v2_7_ops_ux_and_labs.py \
    /repo/api/tests/test_v2_2_0_admin_and_setup.py \
    /repo/api/tests/test_v2_1_1_p0_rdp_and_acl.py -v

# Frontend
cd web && npx tsc --noEmit && npx vitest run && npm run build

# License / Supply Chain Gate (MPL-2.0 / zero-copyleft runtime deps)
python3 scripts/generate_sbom_and_check_licenses.py --repo-root . --check
```
See [CONTRIBUTING.md](../CONTRIBUTING.md) and live API docs at `http://localhost:8600/docs`.
