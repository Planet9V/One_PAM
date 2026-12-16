# Contributing to Eigenia Airlock (`One_PAM`)

Thank you for building **Eigenia Airlock (`v2.8`)**. This document defines the engineering workflow, quality gates, and documentation standards so contributors can ship changes safely without regressing OT safety invariants or `MPL-2.0` / zero-copyleft supply-chain guarantees.

---

## 1. Local Developer Prerequisites

- **Backend:** Python `3.14` + [`uv`](https://docs.astral.sh/uv/) (`cd api && uv sync --all-extras`) — or run tests directly inside the `airlock-api` Docker image (see Section 3).
- **Frontend:** Node.js `22+` + npm (`cd web && npm ci`)
- **Containers:** Docker Engine `24+` with Docker Compose `v2.20+` (`!reset` support)
- **PDF Brochures (when updating product sheets):** Playwright Chromium (`cd web && npx playwright install chromium`)

Start by reading [wiki/08-Developer-Team-Guide.md](wiki/08-Developer-Team-Guide.md) for the full architecture tour, module map, and step-by-step extension recipes, and [CAPABILITIES.md](CAPABILITIES.md) for the platform feature inventory.

---

## 2. Branching & Conventional Commits

- Always branch from up-to-date `main`:
  ```bash
  git checkout main && git pull origin main
  git checkout -b feat/short-descriptive-slug
  ```
- Follow **Conventional Commits** with concise subjects:
  - `feat(workflows): ...` / `feat(api): ...` / `feat(web): ...`
  - `fix(sentinel): ...` / `fix(gateways): ...`
  - `docs(wiki): ...` / `chore(docker): ...` / `test(api): ...`

---

## 3. Mandatory Pre-PR Verification Gates

Every pull request touching application code or dependencies **must pass all checks locally** before review:

### Backend (`api/`)
```bash
# Local uv environment
cd api
uv run ruff check src tests
uv run pytest

# Or via Docker (zero host Python setup; mount repo root so Alembic finds /repo/api)
docker run --rm -v "$PWD:/repo" -w /repo/api -v airlock_pytest_deps:/deps \
  -e PYTHONPATH=/deps:/repo/api/src airlock-api \
  python -m pytest /repo/api/tests/test_v2_8_itil_process_builder.py \
    /repo/api/tests/test_v2_7_ops_ux_and_labs.py \
    /repo/api/tests/test_v2_2_0_admin_and_setup.py \
    /repo/api/tests/test_v2_1_1_p0_rdp_and_acl.py -v
```
*(Core v2.1–v2.8 regression baseline: `32+ passed`, `0` ruff errors.)*

### Frontend (`web/`)
```bash
cd web
npx tsc --noEmit
npx vitest run
npm run build
```
*(Current baseline: `0` TypeScript errors, `30/30` Vitest suites / `99` tests passed, `35/35` clean Next.js routes.)*

### OpenAPI TypeScript Contract Sync
If you modify any FastAPI Pydantic schema or route in `api/src/onepam/routes/`, regenerate and commit the TypeScript API contract:
```bash
python3 scripts/generate_openapi_types.py
```

### Zero-Copyleft License & SBOM Gate (`MPL-2.0`)
Eigenia Airlock is licensed under **MPL-2.0** with zero GPLv3, AGPL, or SSPL runtime dependencies. Whenever `api/pyproject.toml` or `web/package.json` changes, run:
```bash
python3 scripts/generate_sbom_and_check_licenses.py --repo-root . --check
```

---

## 4. Database Migrations (PostgreSQL 18 + Alembic)

1. Add or update SQLAlchemy models or schema DDL in `api/src/onepam/core/` or the domain package (`workflows/`, `concierge/`, `labs/`, etc.).
2. Create an explicit, idempotent Alembic revision (`ADD COLUMN IF NOT EXISTS` / `CREATE TABLE IF NOT EXISTS`) in `api/alembic/versions/` following the existing numbering sequence.
3. Verify upgrade cleanly runs both standalone (`cd api && uv run alembic upgrade head`) and via `AIRLOCK_AUTO_MIGRATE=true` container startup.
4. Keep advisory-locked audit ledger integrity intact (`api/src/onepam/audits/`) — **never** mutate historical `audit_events` rows in place.

---

## 5. Security & OT Safety Invariants (Non-Negotiable)

- **Fail-Closed Defaults:** New protocol checks, 6-gate provisioning checks, policy gates, SSRF guards, and production validators must fail closed (`401`/`403`/`422`/`503`) rather than silently falling back to permissive mode.
- **No Unaudited Credential or PIN Leaks:** Vault secrets (`api/src/onepam/accounts/`) and single-use vendor PINs must never be returned to unauthorized roles (e.g., `SecurityAuditor`, non-owner `Operator`), audit logs, LLM prompts, or error traces.
- **OT Soft-Exit Compliance:** Never bypass `Dual Warning` / `Step-Up Freeze` safety flows or allow blind disconnects during guarded OT maintenance sessions without explicit `confirm_ot_kill=True` by an authorized Approver/SystemAdmin.
- **Deterministic ITIL Workflows:** Visual workflow edits (`web/src/components/ops/itil/`) must compile cleanly through `api/src/onepam/workflows/compiler.py` (acyclic, deterministic min-heap topological ordering, zero arbitrary eval/scripting).
- **Human Confirmation on AI Actions:** Any state-mutating tool added to `api/src/onepam/concierge/tools.py` **must** emit a pending confirmation preview before execution unless explicitly read-only.
- **Port Lockdown Integrity:** When modifying `docker/docker-compose.yml` or `docker/docker-compose.lab.yml`, keep [`docker/docker-compose.public-demo.yml`](docker/docker-compose.public-demo.yml) and [`docker/docker-compose.prod.yml`](docker/docker-compose.prod.yml) aligned so no new internal ports leak publicly.

---

## 6. Documentation & Brochure Maintenance

Whenever routes, env vars, roles, ITIL blocks, labs, or protocols change, update:
1. [`CAPABILITIES.md`](CAPABILITIES.md) and `GET /api/v1/capabilities` (`api/src/onepam/routes/system.py`)
2. Relevant chapters in [`wiki/`](wiki/Home.md) (including [`wiki/02-Site-Map-and-Console-Guide.md`](wiki/02-Site-Map-and-Console-Guide.md), [`wiki/08-Developer-Team-Guide.md`](wiki/08-Developer-Team-Guide.md), and [`wiki/catalogue.json`](wiki/catalogue.json))
3. [`README.md`](README.md) and [`INSTALL_JIMS_HOME_LAB.md`](INSTALL_JIMS_HOME_LAB.md) if compose commands or env vars changed
4. Public sales/technical PDFs when refreshing field collateral (confirming zero page overflow `diff <= 2px`):
   ```bash
   node docs/product-sheet/build_product_sheet.mjs
   node docs/product-sheet/build_executive_one_pager.mjs
   node docs/lab-evaluation/build_lab_eval_pdf.mjs
   ```
