# 08 · Developer Team Guide (Principal Architecture & Zero-to-Hero Onboarding)

This guide gives engineering teams both a **Principal-Level Architectural Mental Model** and a **Zero-to-Hero Practical Onboarding Path** into **Eigenia Airlock (`v2.6`)**.

---

## Part I — Principal-Level Guide

### The ONE Core Architectural Insight
Eigenia Airlock is **not** a credential password manager with a web UI bolted on — it is a **deterministic, fail-closed protocol-brokering state machine** wrapped around an **immutable advisory-locked audit ledger**. Every privileged interaction follows one invariant pipeline regardless of transport (Web PTY, Native SSH, Guacamole RDP/VNC, Serial RFC 2217, HTTPS Proxy, Historian SQL, Native PG/MSSQL Wire, Layer-7 OT Protocol, or Outbound `airlock-edge`):

```go
// Conceptual invariant expressed in Go for clarity (actual runtime is Python 3.14 FastAPI)
func BrokerSession(req AccessRequest) error {
    principal := AuthenticateWithMFA(req.Token, EnforceRevokedBefore)
    if err := CheckSixPolicyEngines(principal, req.Asset, req.Ticket, req.Workflow); err != nil {
        AuditAppendLocked("ACCESS_DENIED", principal, req.Asset, err)
        return err // fail-closed
    }
    secret := VaultEnvelopeDecrypt(req.Asset.VaultAccountID) // never returned to caller
    session := OpenPinnedGateway(req.Asset, secret)
    defer RotateTargetFirstAndArchiveReplay(req.Asset, session)

    for frame := range session.Frames() {
        verdict := SentinelThreeTierEvaluate(frame, session.History)
        AuditAppendLocked("FRAME_EVENT", principal, session, verdict)
        if verdict.Action == BlockOrFreeze {
            session.EngageSoftExitFreeze() // protect live OT equipment state
        } else {
            session.Forward(frame)
        }
    }
    return nil
}
```

### Critical Design Tradeoffs & Why We Made Them
1. **Stateful Gateway + Single `AirlockState` Container (`api/src/onepam/core/state.py`):** Rather than scattering microservices across a dozen message queues, the control plane wires explicit dependencies inside `create_app()` (`api/src/onepam/core/factory.py`) onto a single typed `AirlockState`. That makes local development, Raspberry Pi 5 ARM64 deployment, and offline air-gapped installs trivial while keeping 2-node Active-Passive HA deterministic.
2. **PostgreSQL 18 for Relational + Hierarchical (`ltree`) + Vector (`pgvector`) + Advisory-Locked Ledger:** Consolidates graph zone filtering, semantic transcript search (`qwen3-embedding:0.6b`), and cryptographic audit chaining in one ACID database — eliminating Elasticsearch/Neo4j/Kafka ops sprawl.
3. **Database-Backed Encrypted Runtime Settings (`api/src/onepam/core/runtime_settings.py`):** All dynamic integration settings (LLM/Embeddings provider, Concierge toggle, Email SMTP/Resend/SendGrid, SIEM, ITSM, CA certs) live encrypted in PostgreSQL and hot-reload into `AirlockState` with zero container restarts.
4. **Human-Confirmable Concierge Tools (`api/src/onepam/concierge/tools.py`):** Mutating AI actions never fire silently; they produce a typed pending confirmation proposal stored in PostgreSQL (`api/src/onepam/concierge/store.py`) until a human operator confirms.
5. **Apache-2.0 Pure Dependency Policy:** Enforced automatically by `scripts/generate_sbom_and_check_licenses.py` — developers **must never** add GPLv3, AGPLv3, or SSPL libraries to `api/pyproject.toml` or `web/package.json`.

### Principal Reading Order
1. [`api/src/onepam/core/config.py`](../api/src/onepam/core/config.py) & [`api/src/onepam/core/factory.py`](../api/src/onepam/core/factory.py) — Startup validation, middleware security headers, and dependency graph.
2. [`api/src/onepam/core/runtime_settings.py`](../api/src/onepam/core/runtime_settings.py) — Dynamic config encryption & live service reloading.
3. [`api/src/onepam/policies/enforcer.py`](../api/src/onepam/policies/enforcer.py) & [`api/src/onepam/sentinel/session_guard.py`](../api/src/onepam/sentinel/session_guard.py) — Enforcement & OT Soft-Exit mechanics.
4. [`api/src/onepam/audits/compliance.py`](../api/src/onepam/audits/compliance.py) — Advisory-locked SHA-256 hash chain + CDT Merkle batching.
5. [`web/src/lib/navigation.ts`](../web/src/lib/navigation.ts) & [`web/src/lib/api.ts`](../web/src/lib/api.ts) — Persona RBAC UI gating and typed API client.

---

## Part II — Zero-to-Hero Codebase Map

### Backend (`api/src/onepam/`) — Python 3.14 + FastAPI + SQLAlchemy Async
Compared to an Express/NestJS TypeScript backend, dependencies are initialized once at lifespan startup on `app.state.airlock` rather than per-request DI containers, and Pydantic v2 validates every boundary.

| Package | Purpose | Key Files |
| :--- | :--- | :--- |
| `core/` | App factory, env config, AES-GCM crypto, DB pool, FIPS 140-3, KMS, runtime settings | `factory.py`, `config.py`, `crypto.py`, `fips.py`, `runtime_settings.py`, `state.py` |
| `auth/` & `scim/` | Passkeys, TOTP replay guard, OIDC/SAML/LDAPS/RADIUS/CAS, RBAC, rate limit, SCIM kill-switch | `store.py`, `rbac.py`, `passkey.py`, `totp.py`, `../scim/killswitch.py` |
| `accounts/` & `assets/` | Envelope Vault, SSH CA issuer, target-first rotation drivers, single-use Vendor shares, `ltree` assets | `vault.py`, `rotator.py`, `drivers_targets.py`, `single_use.py`, `../assets/store.py` |
| `workflows/` & `notifications/` | Persistent Ticket Desk, 4-Stage Workflow Engine, ChatOps, zero-dep SMTP/Resend/SendGrid Email Bus | `ticketing.py`, `service.py`, `store.py`, `chatops.py`, `../notifications/service.py` |
| `concierge/` & `ai/` | Toggleable Multi-Agent Concierge orchestrator, tool registry, universal LLM/Embedding adapters | `orchestrator.py`, `tools.py`, `store.py`, `../ai/llm_client.py`, `../ai/embed_client.py` |
| `sentinel/` & `policies/` | T1 De-obfuscator, T2 `pgvector` guard, T3 multi-step sequence monitor, Soft-Exit copilot, 6 ACL engines | `deobfuscator.py`, `vector_guard.py`, `sequence_monitor.py`, `copilot.py`, `../policies/enforcer.py` |
| `gateways/` & `edge/` | SSH-2/SFTP+AV/CDR, Guac inspector, Serial RFC 2217, HTTPS OT, Historian SQL, PG/MSSQL wire, Layer-7 OT, outbound edge | `ssh_server.py`, `av_scanner.py`, `ot_l7_proxy.py`, `db_wire_proxy.py`, `../edge/broker.py` |
| `audits/`, `graph/`, `importers/`, `fleet/`, `packs/`, `solutions/` | Hash-chained audit & exports, NetworkX blast-radius, OT/CMDB sync, Fleet rollup, Sector Packs, Lead inbox | `compliance.py`, `../graph/engine.py`, `../importers/service.py`, `../fleet/store.py` |

### Frontend (`web/src/`) — Next.js App Router + React + TypeScript + Tailwind CSS
- `web/src/app/`: 29 App Router routes (see [02 · Site Map](02-Site-Map-and-Console-Guide.md)).
- `web/src/components/`: Feature panels (`WorkspacePanel.tsx`, `WorkflowBuilderPanel.tsx`, `TicketDeskPanel.tsx`, `ConciergeCommandCenter.tsx`, `OtGatewaysPanel.tsx`, etc.) + `admin/` + `shared/` (`AirlockTerminal.tsx`, `AirlockRdpCanvas.tsx`, `AirlockFlowCanvas.tsx`) + `solutions/` + `ui/`.
- `web/src/lib/`: `api.ts`, `openapi.generated.ts`, `navigation.ts`, `workflowStudio.ts`, `conciergeFormat.ts`, `subdomainRouting.ts`, `passkey.ts`.
- `web/src/locales/`: Multi-language dictionaries (6 EU locales) + unit tests.

---

## Part III — Common Extension Recipes & CI Gates

### Recipe A: Adding a Backend Endpoint + Migration + Test
1. Add Pydantic models and route handler in the domain router under `api/src/onepam/routes/`.
2. If adding tables/columns, create an Alembic migration in `api/alembic/versions/` (`0017_...`).
3. Register new routers (if creating a new file) in `api/src/onepam/routes/__init__.py` and `api/src/onepam/core/factory.py`.
4. Write async pytest tests in `api/tests/`.
5. Regenerate frontend types: `python3 scripts/generate_openapi_types.py`.

### Recipe B: Adding an Airlock Concierge Tool
1. Define the schema & handler in `api/src/onepam/concierge/tools.py`.
2. Mark mutating actions as **confirmation-required** so `orchestrator.py` returns a safe preview card instead of mutating state autonomously.
3. Add unit tests covering permission enforcement (`SystemAdmin` vs `Operator` vs `ReadOnly`) and disabled-toggle (`503`) behavior.

### Recipe C: Adding a Console Page
1. Create `web/src/app/<route>/page.tsx` and its feature component in `web/src/components/`.
2. Register the section key, label, and `SECTION_PERMISSIONS` inside `web/src/lib/navigation.ts`.
3. Add Vitest specs under `web/src/**/__tests__/`.

### Mandatory Pre-Merge Checks
```bash
# Backend
cd api && uv run ruff check src tests && uv run pytest

# Frontend
cd web && npx tsc --noEmit && npm test && npm run build

# License / Supply Chain Gate
python3 scripts/generate_sbom_and_check_licenses.py --repo-root . --check
```
See [CONTRIBUTING.md](../CONTRIBUTING.md) for commit conventions, Railway deploy notes, and Playwright PDF brochure rebuild commands.
