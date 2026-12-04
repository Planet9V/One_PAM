"""Tests for v2.2.1 default accounts, demo personas and the recorded first-run setup state."""

from __future__ import annotations

import importlib.util
import json
from pathlib import Path
from typing import Any
from unittest.mock import AsyncMock, patch

import pytest
from fastapi.testclient import TestClient

from onepam.auth.store import DEMO_USERNAMES, AuthStore, StoredUser
from onepam.core.config import (
    DEFAULT_BOOTSTRAP_ADMIN_PASSWORD,
    DEFAULT_DEMO_USER_PASSWORD,
    AirlockSettings,
    generate_master_key,
)
from onepam.core.crypto import EnvelopeCrypto, hash_password
from onepam.core.factory import create_app
from onepam.core.runtime_settings import RuntimeSettingsStore
from onepam.workflows.models import JITDecisionIn

REPO_ROOT = Path(__file__).resolve().parents[2]
BOOT_TOKEN = "test-bootstrap-token-1234"


def _settings(**overrides: Any) -> AirlockSettings:
    base: dict[str, Any] = {
        "allowed_hosts": ["testserver", "localhost", "127.0.0.1"],
        "master_key": generate_master_key(),
        "auth_enforced": True,
        "bootstrap_token": BOOT_TOKEN,
        "embed_base_url": "",
        "openbao_url": "",
    }
    base.update(overrides)
    return AirlockSettings(**base)


def _app(cfg: AirlockSettings):
    mock_store = AsyncMock()
    mock_store._pool = None
    mock_store.list_sessions.return_value = []
    mock_store.embedder = AsyncMock()
    mock_store.embedder.base_url = cfg.embed_base_url
    mock_store.embedder.model = cfg.embed_model
    mock_store.embedder.api_key = cfg.embed_api_key
    mock_store.embedder.timeout_seconds = cfg.embed_timeout_seconds
    return create_app(settings=cfg, search_store=mock_store)


def _login(client: TestClient, username: str, password: str):
    return client.post("/api/v1/auth/login", json={"username": username, "password": password})


# --- Config: documented defaults and the production refusal -------------------------


def test_documented_defaults_and_demo_switch_off_by_default() -> None:
    cfg = AirlockSettings()
    assert cfg.bootstrap_admin_username == "admin"
    assert cfg.bootstrap_admin_password == DEFAULT_BOOTSTRAP_ADMIN_PASSWORD == "AirlockAdmin!2026"
    assert cfg.seed_demo_users is False
    assert cfg.demo_user_password == DEFAULT_DEMO_USER_PASSWORD == "OTLead!2026"
    kwargs = cfg.account_seed_kwargs()
    assert kwargs["force_password_change"] is True
    assert kwargs["seed_demo_users"] is False


def test_custom_bootstrap_password_is_not_forced_to_change() -> None:
    cfg = AirlockSettings(bootstrap_admin_password="Custom!Admin2026#x")
    assert cfg.account_seed_kwargs()["force_password_change"] is False


def _prod_settings(**overrides: Any) -> AirlockSettings:
    values: dict[str, Any] = {
        "production_mode": True,
        "auth_enforced": True,
        "master_key": generate_master_key(),
        "bootstrap_admin_password": "Prod!Admin-Password-2026",
        "bootstrap_token": "prod-bootstrap-token-0123456789",
        "sandbox_fallback_enabled": False,
    }
    values.update(overrides)
    return AirlockSettings(**values)


def test_production_refuses_demo_users() -> None:
    with pytest.raises(RuntimeError, match="AIRLOCK_SEED_DEMO_USERS"):
        _prod_settings(seed_demo_users=True).validate_production_security()


def test_production_accepts_demo_off() -> None:
    try:
        _prod_settings().validate_production_security()
    except RuntimeError as exc:  # another unrelated prod check must not be the demo one
        assert "AIRLOCK_SEED_DEMO_USERS" not in str(exc)


def test_env_var_turns_demo_users_on(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("AIRLOCK_SEED_DEMO_USERS", "true")
    monkeypatch.setenv("AIRLOCK_DEMO_USER_PASSWORD", "Lab!Persona2026x")
    cfg = AirlockSettings()
    assert cfg.seed_demo_users is True
    assert cfg.demo_user_password == "Lab!Persona2026x"


# --- In-memory store: seeding on and off ---------------------------------------------


def _store() -> AuthStore:
    return AuthStore(crypto=EnvelopeCrypto(generate_master_key()))


@pytest.mark.asyncio
async def test_memory_seed_demo_off_only_bootstrap_admin() -> None:
    store = _store()
    await store.ensure_schema_and_seed(
        bootstrap_username="admin",
        bootstrap_password=DEFAULT_BOOTSTRAP_ADMIN_PASSWORD,
        force_password_change=True,
    )
    assert await store.count_users() == 1
    admin = await store.get_user("admin")
    assert admin is not None and admin.role == "SystemAdmin" and admin.must_change_password
    assert await store.get_user("elena") is None


@pytest.mark.asyncio
async def test_memory_seed_demo_on_adds_personas() -> None:
    store = _store()
    await store.ensure_schema_and_seed(
        bootstrap_username="admin",
        bootstrap_password=DEFAULT_BOOTSTRAP_ADMIN_PASSWORD,
        seed_demo_users=True,
        demo_user_password=DEFAULT_DEMO_USER_PASSWORD,
    )
    elena = await store.verify_local_credentials("elena", DEFAULT_DEMO_USER_PASSWORD)
    assert elena is not None and elena.role == "Approver"
    assert elena.must_change_password is False


@pytest.mark.asyncio
async def test_memory_seed_demo_on_requires_password() -> None:
    with pytest.raises(ValueError, match="AIRLOCK_DEMO_USER_PASSWORD"):
        await _store().ensure_schema_and_seed(
            bootstrap_username="admin",
            bootstrap_password=DEFAULT_BOOTSTRAP_ADMIN_PASSWORD,
            seed_demo_users=True,
            demo_user_password="",
        )


@pytest.mark.asyncio
async def test_legacy_demo_account_with_published_password_is_refused() -> None:
    """An upgraded v2.2.0 install keeps elena; with demo off her published password fails."""
    store = _store()
    await store.ensure_schema_and_seed(
        bootstrap_username="admin", bootstrap_password=DEFAULT_BOOTSTRAP_ADMIN_PASSWORD
    )
    # The v2.2.0 row, written straight to the store as v2.2.0 seeded it.
    store._users["elena"] = StoredUser(
        id="00000000-0000-0000-0000-0000000000e1",
        username="elena",
        display_name="Elena (OT-SCADA Lead)",
        role="Approver",
        zones=["ot-scada"],
        password_hash=hash_password(DEFAULT_DEMO_USER_PASSWORD),
    )
    assert "elena" in DEMO_USERNAMES
    assert await store.verify_local_credentials("elena", DEFAULT_DEMO_USER_PASSWORD) is None
    # An admin sets a new password: the account works again.
    await store.update_user("elena", password="Elena!NewPass2026#")
    assert await store.verify_local_credentials("elena", "Elena!NewPass2026#") is not None


@pytest.mark.asyncio
async def test_bootstrap_admin_not_recreated_once_users_exist() -> None:
    store = _store()
    await store.ensure_schema_and_seed(
        bootstrap_username="admin", bootstrap_password=DEFAULT_BOOTSTRAP_ADMIN_PASSWORD
    )
    await store.create_user(
        username="ops-lead",
        display_name="Ops Lead",
        role="SystemAdmin",
        zones=["*"],
        password="OpsLead!Pass2026#",
    )
    assert await store.delete_user("admin")
    await store.ensure_schema_and_seed(
        bootstrap_username="admin", bootstrap_password=DEFAULT_BOOTSTRAP_ADMIN_PASSWORD
    )
    assert await store.get_user("admin") is None


@pytest.mark.asyncio
async def test_totp_enrollment_for_unknown_user_raises() -> None:
    store = _store()
    with pytest.raises(KeyError):
        await store.save_totp_enrollment(
            username="ghost", encrypted_secret="x", recovery_hashes=[], enabled=False
        )
    assert await store.get_user("ghost") is None


# --- PostgreSQL paths with an in-memory fake -----------------------------------------


class _FakeDb:
    """A tiny stand-in for the ``pam_users`` and ``pam_runtime_state`` tables."""

    def __init__(self) -> None:
        self.users: dict[str, dict[str, Any]] = {}
        self.state: dict[str, Any] = {}
        self.users_table = True

    async def handle(self, op: str, sql: str, args: tuple[Any, ...]) -> Any:
        flat = " ".join(sql.split())
        if op == "fetchval" and "COUNT(*) FROM pam_users" in flat:
            return len(self.users)
        if op == "fetchval" and "to_regclass('pam_users')" in flat:
            return "pam_users" if self.users_table else None
        if op == "fetchval" and "EXISTS (SELECT 1 FROM pam_users)" in flat:
            return bool(self.users)
        if op == "fetchval" and "SELECT 1 FROM pam_runtime_state" in flat:
            return 1 if args[0] in self.state else None
        if op == "fetchval" and "SELECT value_json FROM pam_runtime_state" in flat:
            return self.state.get(args[0])
        if op == "fetchrow" and "FROM pam_runtime_state" in flat:
            return {"value_json": self.state[args[0]]} if args[0] in self.state else None
        if op == "execute" and "INSERT INTO pam_runtime_state" in flat:
            if args:
                key, raw = args[0], args[1]
            else:  # the auth store's literal fresh-install row
                key, raw = "setup_complete", '{"complete": false}'
            value = json.loads(raw) if isinstance(raw, str) else raw
            if "DO UPDATE" in flat:
                self.state[key] = value
            else:
                self.state.setdefault(key, value)
            return "INSERT 0 1"
        if op == "execute" and "INSERT INTO pam_users" in flat:
            self.users.setdefault(
                args[1],
                {
                    "id": args[0],
                    "username": args[1],
                    "display_name": args[2],
                    "role": args[3],
                    "zones": args[4],
                    "password_hash": args[5],
                    "totp_encrypted_secret": args[6],
                    "totp_enabled": args[7],
                    "recovery_hashes": args[8],
                    "must_change_password": args[9],
                },
            )
            return "INSERT 0 1"
        if op == "fetchrow" and "FROM pam_users WHERE username" in flat:
            return self.users.get(args[0])
        if op == "fetch" and "FROM pam_users WHERE username = ANY" in flat:
            return [
                {"username": u["username"], "password_hash": u["password_hash"]}
                for name, u in self.users.items()
                if name in args[0]
            ]
        if op == "fetch":
            return []
        return None


class _Conn:
    def __init__(self, db: _FakeDb) -> None:
        self._db = db

    async def execute(self, sql: str, *args: Any) -> Any:
        return await self._db.handle("execute", sql, args)

    async def fetch(self, sql: str, *args: Any) -> Any:
        return await self._db.handle("fetch", sql, args)

    async def fetchrow(self, sql: str, *args: Any) -> Any:
        return await self._db.handle("fetchrow", sql, args)

    async def fetchval(self, sql: str, *args: Any) -> Any:
        return await self._db.handle("fetchval", sql, args)


class _Acquire:
    def __init__(self, conn: _Conn) -> None:
        self._conn = conn

    async def __aenter__(self) -> _Conn:
        return self._conn

    async def __aexit__(self, *_a: Any) -> None:
        return None


class _Pool:
    def __init__(self, db: _FakeDb) -> None:
        self._conn = _Conn(db)

    def acquire(self) -> _Acquire:
        return _Acquire(self._conn)


async def _boot(db: _FakeDb, *, demo: bool = False) -> tuple[RuntimeSettingsStore, AuthStore]:
    """Run the API startup order: runtime settings first, then the auth store."""
    cfg = _settings(seed_demo_users=demo)
    rs = RuntimeSettingsStore(crypto=EnvelopeCrypto(cfg.master_key))
    rs.attach_pool(_Pool(db))  # type: ignore[arg-type]
    await rs.ensure_schema_and_load(cfg)
    store = _store()
    store.attach_pool(_Pool(db))  # type: ignore[arg-type]
    await store.ensure_schema_and_seed(**cfg.account_seed_kwargs())
    return rs, store


@pytest.mark.asyncio
async def test_pg_fresh_install_seeds_admin_and_setup_not_complete() -> None:
    db = _FakeDb()
    db.users_table = False  # first boot: pam_users does not exist yet
    rs, store = await _boot(db)
    assert set(db.users) == {"admin"}
    assert db.users["admin"]["must_change_password"] is True
    assert db.state["setup_complete"] == {"complete": False}
    assert await rs.is_setup_complete() is False
    assert await store.get_user("elena") is None

    # A restart does not flip it to complete just because the admin exists.
    db.users_table = True
    rs2, _ = await _boot(db)
    assert await rs2.is_setup_complete() is False

    await rs2.mark_setup_complete(source="wizard", by="admin")
    assert db.state["setup_complete"]["complete"] is True
    rs3, _ = await _boot(db)
    assert await rs3.is_setup_complete() is True


@pytest.mark.asyncio
async def test_pg_upgrade_with_existing_users_counts_as_complete() -> None:
    db = _FakeDb()
    db.users["ops"] = {
        "id": "00000000-0000-0000-0000-000000000001",
        "username": "ops",
        "display_name": "Ops",
        "role": "SystemAdmin",
        "zones": '["*"]',
        "password_hash": hash_password("Ops!Admin-2026xx"),
        "totp_encrypted_secret": "",
        "totp_enabled": False,
        "recovery_hashes": "[]",
    }
    rs, _ = await _boot(db)
    assert db.state["setup_complete"]["complete"] is True
    assert db.state["setup_complete"]["source"] == "upgrade"
    assert await rs.is_setup_complete() is True
    assert "admin" not in db.users  # no new bootstrap admin on an install with users


@pytest.mark.asyncio
async def test_pg_v220_string_flag_still_reads_complete() -> None:
    db = _FakeDb()
    db.state["setup_complete"] = "true"
    rs, _ = await _boot(db)
    assert await rs.is_setup_complete() is True


@pytest.mark.asyncio
async def test_pg_stored_false_wins_over_users_present() -> None:
    """Another process recorded a fresh install first; the API must trust the stored row."""
    db = _FakeDb()
    _, _ = await _boot(db)  # SSH gateway-style first boot: admin + {"complete": false}
    rs = RuntimeSettingsStore(crypto=EnvelopeCrypto(generate_master_key()))
    rs.attach_pool(_Pool(db))  # type: ignore[arg-type]
    async with rs._pool.acquire() as conn:  # type: ignore[union-attr]
        await rs._record_initial_setup_state(conn)  # users exist, row already says false
    assert await rs.is_setup_complete() is False


@pytest.mark.asyncio
async def test_pg_demo_personas_seeded_once_and_deletion_sticks() -> None:
    db = _FakeDb()
    await _boot(db, demo=True)
    assert {"admin", "elena"} <= set(db.users)
    assert "demo_users_seeded" in db.state
    del db.users["elena"]
    await _boot(db, demo=True)
    assert "elena" not in db.users


@pytest.mark.asyncio
async def test_pg_demo_off_never_seeds_elena() -> None:
    db = _FakeDb()
    await _boot(db, demo=False)
    await _boot(db, demo=False)
    assert "elena" not in db.users
    assert "demo_users_seeded" not in db.state


# --- Setup wizard API ----------------------------------------------------------------


def test_headless_initialize_keeps_env_admin_password_then_409() -> None:
    cfg = _settings()
    app = _app(cfg)
    with TestClient(app) as client:
        assert client.get("/api/v1/setup/status").json()["setup_complete"] is False
        missing_tok = client.post(
            "/api/v1/setup/initialize",
            json={"organization_name": "Grid Co-op", "public_url": "https://pam.grid.example"},
        )
        assert missing_tok.status_code == 403
        ok = client.post(
            "/api/v1/setup/initialize",
            headers={"X-Airlock-Bootstrap-Token": BOOT_TOKEN},
            json={"organization_name": "Grid Co-op", "public_url": "https://pam.grid.example"},
        )
        assert ok.status_code == 200, ok.text
        assert ok.json()["admin_username"] == "admin"
        assert client.get("/api/v1/setup/status").json()["setup_complete"] is True
        again = client.post(
            "/api/v1/setup/initialize",
            headers={"X-Airlock-Bootstrap-Token": BOOT_TOKEN},
            json={"organization_name": "x", "public_url": "https://x.example"},
        )
        assert again.status_code == 409

        login = _login(client, "admin", DEFAULT_BOOTSTRAP_ADMIN_PASSWORD)
        assert login.status_code == 200
        assert login.json()["password_change_required"] is True
        token = login.json()["access_token"]
        hdr = {"Authorization": f"Bearer {token}"}
        me = client.get("/api/v1/auth/me", headers=hdr)
        assert me.json()["password_change_required"] is True

        changed = client.post(
            "/api/v1/auth/users/me/password",
            headers=hdr,
            json={
                "current_password": DEFAULT_BOOTSTRAP_ADMIN_PASSWORD,
                "new_password": "Changed!Admin2026#",
            },
        )
        assert changed.status_code == 200, changed.text
        assert (
            client.get("/api/v1/auth/me", headers=hdr).json()["password_change_required"] is False
        )


def test_initialize_unknown_admin_without_password_is_400() -> None:
    cfg = _settings()
    app = _app(cfg)
    with TestClient(app) as client:
        resp = client.post(
            "/api/v1/setup/initialize",
            headers={"X-Airlock-Bootstrap-Token": BOOT_TOKEN},
            json={
                "admin_username": "nobody",
                "organization_name": "Grid Co-op",
                "public_url": "https://pam.grid.example",
            },
        )
        assert resp.status_code == 400
        assert client.get("/api/v1/setup/status").json()["setup_complete"] is False


def test_demo_login_on_and_off_through_the_api() -> None:
    with TestClient(_app(_settings(seed_demo_users=True))) as client:
        assert _login(client, "elena", DEFAULT_DEMO_USER_PASSWORD).status_code == 200
    with TestClient(_app(_settings())) as client:
        assert _login(client, "elena", DEFAULT_DEMO_USER_PASSWORD).status_code == 401


# --- No hard-coded demo defaults in request models -----------------------------------


def test_jit_decision_approver_has_no_demo_default() -> None:
    assert JITDecisionIn(decision="approve").approver is None


def test_no_elena_default_in_request_paths() -> None:
    src = REPO_ROOT / "api" / "src" / "onepam"
    for rel in ("workflows/models.py", "routes/rdp_ws.py", "routes/setup.py", "routes/auth.py"):
        assert '"elena"' not in (src / rel).read_text(encoding="utf-8"), rel


# --- Alembic 0011 --------------------------------------------------------------------


def test_alembic_0011_revision_and_ddl() -> None:
    mig_path = REPO_ROOT / "api" / "alembic" / "versions" / "0011_v2_2_1_onboarding_defaults.py"
    spec = importlib.util.spec_from_file_location("mig_0011", mig_path)
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    assert mod.revision == "0011_v2_2_1_onboarding_defaults"
    assert mod.down_revision == "0010_v2_2_0_admin_console_and_settings"
    executed: list[str] = []
    with patch("alembic.op.execute", side_effect=lambda sql: executed.append(str(sql))):
        mod.upgrade()
    joined = "\n".join(executed)
    assert "must_change_password" in joined
    assert "pam_runtime_state" in joined
    assert "WHERE EXISTS (SELECT 1 FROM pam_users)" in joined
    assert "'upgrade'" in joined


def test_empty_sandbox_fallback_env_is_unset(monkeypatch: pytest.MonkeyPatch) -> None:
    """The ssh-gateway compose service passes ``AIRLOCK_SANDBOX_FALLBACK_ENABLED=""``."""
    monkeypatch.setenv("AIRLOCK_SANDBOX_FALLBACK_ENABLED", "")
    assert AirlockSettings().sandbox_fallback_enabled is None


def test_pack_activation_persists_pack_nodes() -> None:
    """Assets created right after a pack change must find the pack's nodes in PostgreSQL."""
    cfg = _settings(auth_enforced=False)
    app = _app(cfg)
    with TestClient(app) as client:
        store = app.state.airlock.asset_store
        with patch.object(store, "ensure_schema_and_seed", new=AsyncMock()) as persist:
            resp = client.post("/api/v1/packs/activate", json={"pack_id": "electric_coop"})
            assert resp.status_code == 200, resp.text
            persist.assert_awaited_once()
            persist.reset_mock()
            init = client.post(
                "/api/v1/setup/initialize",
                headers={"X-Airlock-Bootstrap-Token": BOOT_TOKEN},
                json={
                    "organization_name": "Grid Co-op",
                    "public_url": "https://pam.grid.example",
                    "sector_pack": "water_utility",
                },
            )
            assert init.status_code == 200, init.text
            persist.assert_awaited_once()
