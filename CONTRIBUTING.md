# Contributing to Eigenia Airlock

Thank you for building Eigenia Airlock (`v2.6`). This document defines the engineering workflow, quality gates, and documentation standards so a distributed team of developers can ship changes safely without regressing OT safety invariants or Apache-2.0 supply-chain guarantees.

---

## 1. Local Developer Prerequisites

- **Backend:** Python `3.14` + [`uv`](https://docs.astral.sh/uv/) (`cd api && uv sync --all-extras`)
- **Frontend:** Node.js `22+` + npm (`cd web && npm ci`)
- **Containers:** Docker Engine `24+` with Docker Compose `v2.20+` (`!reset` support)
- **PDF Brochures (when updating product sheets):** Playwright Chromium (`cd web && npx playwright install chromium`)

Start by reading [wiki/08-Developer-Team-Guide.md](wiki/08-Developer-Team-Guide.md) for the full architecture tour, module map, and extension recipes.

---

## 2. Branching & Conventional Commits

- Always branch from up-to-date `main`:
  ```bash
  git checkout main && git pull origin main
  git checkout -b feat/short-descriptive-slug
  ```
- Follow **Conventional Commits** with concise subjects (`< 50 chars` where practical):
  - `feat(api): add ...` / `feat(web): add ...`
  - `fix(sentinel): ...` / `fix(gateways): ...`
  - `docs(wiki): ...` / `chore(docker): ...` / `test(api): ...`

---

## 3. Mandatory Pre-PR Verification Gates

Every pull request touching application code or dependencies **must pass all checks locally** before review:

### Backend (`api/`)
```bash
cd api
uv run ruff check src tests
uv run pytest
```
*(Current baseline: `265 passed`, `0` ruff errors.)*

### Frontend (`web/`)
```bash
cd web
npx tsc --noEmit
npm test
npm run build
```
*(Current baseline: `0` TypeScript errors, `40 passed` Vitest specs, `31/31` clean Next.js routes.)*

### OpenAPI TypeScript Contract Sync
If you modify any FastAPI Pydantic schema or route in `api/src/onepam/routes/`, regenerate and commit the TypeScript API contract:
```bash
python3 scripts/generate_openapi_types.py
```

### Zero-Copyleft License & SBOM Gate
Eigenia Airlock is strictly **Apache-2.0** with zero GPLv3, AGPL, or SSPL runtime dependencies. Whenever `api/pyproject.toml` or `web/package.json` changes, run:
```bash
python3 scripts/generate_sbom_and_check_licenses.py --repo-root . --check
```

---

## 4. Database Migrations (PostgreSQL 18 + Alembic)

1. Add or update SQLAlchemy models in `api/src/onepam/core/` or the domain package (`workflows/`, `concierge/`, etc.).
2. Create an explicit, idempotent Alembic revision in `api/alembic/versions/` following the sequence (`0016_v2_6_0_...` -> `0017_...`).
3. Verify upgrade cleanly runs both standalone (`cd api && uv run alembic upgrade head`) and via `AIRLOCK_AUTO_MIGRATE=true` container startup.
4. Keep advisory-locked audit ledger integrity intact (`api/src/onepam/audits/`) — **never** mutate historical `audit_events` rows in place.

---

## 5. Security & OT Safety Invariants (Non-Negotiable)

- **Fail-Closed Defaults:** New protocol checks, policy gates, and production validators must fail closed (`401`/`403`/`503`) rather than silently falling back to permissive mode.
- **No Unaudited Credential Leaks:** Vault secrets (`api/src/onepam/accounts/`) must never be returned in list responses, audit logs, LLM prompts, or error traces.
- **OT Soft-Exit Compliance:** Never bypass `Dual Warning` / `Step-Up Freeze` safety flows or allow blind disconnects during guarded OT maintenance sessions without explicit SystemAdmin/Approver override.
- **Human Confirmation on AI Actions:** Any state-mutating tool added to `api/src/onepam/concierge/tools.py` **must** emit a pending confirmation preview before execution unless explicitly read-only.
- **Port Lockdown Integrity:** When modifying `docker/docker-compose.yml` or `docker/docker-compose.lab.yml`, keep [`docker/docker-compose.public-demo.yml`](docker/docker-compose.public-demo.yml) and [`docker/docker-compose.prod.yml`](docker/docker-compose.prod.yml) aligned so no new internal ports leak publicly.

---

## 6. Documentation & Brochure Maintenance

Whenever routes, env vars, roles, or protocols change, update:
1. Relevant chapters in [`wiki/`](wiki/Home.md) (including [`wiki/02-Site-Map-and-Console-Guide.md`](wiki/02-Site-Map-and-Console-Guide.md) and [`wiki/catalogue.json`](wiki/catalogue.json))
2. [`INSTALL_JIMS_HOME_LAB.md`](INSTALL_JIMS_HOME_LAB.md) and [`README.md`](README.md) if env vars or compose flags changed
3. Public sales/technical PDFs and confirm **zero page overflow (`diff <= 2px`)**:
   ```bash
   node docs/product-sheet/build_product_sheet.mjs
   node docs/product-sheet/build_executive_one_pager.mjs
   node docs/lab-evaluation/build_lab_eval_pdf.mjs
   ```
