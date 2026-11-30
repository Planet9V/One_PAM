"""Unit tests for Track A: PG18 store hydration, atomic single-use, and auth logout."""

from __future__ import annotations

import base64
import json
import os
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from onepam.accounts.single_use import SingleUseAccessManager, SingleUseIssueIn
from onepam.accounts.vault import LocalEnvelopeVault, SSHCAIssuer, VaultAccountStore
from onepam.audits.compliance import AuditChainService
from onepam.board.catalog import BoardCard
from onepam.board.store import BoardStore
from onepam.core.config import AirlockSettings
from onepam.core.crypto import EnvelopeCrypto
from onepam.core.factory import create_app
from onepam.workflows.models import JITDecisionIn, JITRequestIn
from onepam.workflows.store import WorkflowStore


def _gen_key() -> str:
    return base64.urlsafe_b64encode(os.urandom(32)).decode("ascii")


class _FakeConn:
    def __init__(self, handler) -> None:
        self._handler = handler

    async def execute(self, sql: str, *args):
        return await self._handler("execute", sql, args)

    async def fetch(self, sql: str, *args):
        return await self._handler("fetch", sql, args)

    async def fetchrow(self, sql: str, *args):
        return await self._handler("fetchrow", sql, args)

    async def fetchval(self, sql: str, *args):
        return await self._handler("fetchval", sql, args)


class _FakeAcquire:
    def __init__(self, handler) -> None:
        self._conn = _FakeConn(handler)

    async def __aenter__(self) -> _FakeConn:
        return self._conn

    async def __aexit__(self, exc_type, exc, tb) -> None:
        return None


class _FakePool:
    def __init__(self, handler) -> None:
        self._handler = handler

    def acquire(self) -> _FakeAcquire:
        return _FakeAcquire(self._handler)


@pytest.mark.asyncio
async def test_board_store_hydrates_persisted_cards() -> None:
    """BoardStore loads customized cards from PG18 instead of overwriting with defaults."""
    cards: dict[str, dict] = {
        "card-custom": {
            "id": "card-custom",
            "column_id": "assets",
            "sort_order": 0,
            "title": "Persisted Hydro Dam PLC",
            "subtitle": "Restart-safe asset card",
            "zone": "ot-scada",
            "protocol": "SSH/SFTP",
            "auth_mode": "Break-Glass Rotate",
            "sentinel_policy": "AUTO_KILL",
            "status": "active",
            "tags": ["ot-scada"],
            "linked_ids": [],
            "graph_node_id": "ast:scada-hmi",
            "notes": "persisted",
        }
    }

    async def handler(op: str, sql: str, args: tuple):
        if op == "fetchval" and "count(*) FROM pam_board_cards" in sql:
            return len(cards)
        if op == "fetch" and "FROM pam_board_cards" in sql:
            return list(cards.values())
        if op == "fetch" and "FROM pam_board_links" in sql:
            return []
        return None

    store = BoardStore(organization="TestCorp")
    store.attach_pool(_FakePool(handler))
    await store.ensure_schema_and_seed()

    blueprint = store.get_blueprint()
    asset_col = next(col for col in blueprint.columns if col.id == "assets")
    assert any(
        c.id == "card-custom" and c.title == "Persisted Hydro Dam PLC"
        for c in asset_col.cards
    )

    # Moving a card cleanly removes it from old column
    moved = await store.upsert_card(
        BoardCard(
            id="card-custom",
            column="sentinel",
            title="Persisted Hydro Dam PLC",
            subtitle="Moved",
            zone="ot-scada",
            protocol="SSH/SFTP",
            auth_mode="Break-Glass Rotate",
            sentinel_policy="AUTO_KILL",
            status="active",
        )
    )
    assert all(
        c.id != "card-custom"
        for col in moved.columns
        if col.id == "assets"
        for c in col.cards
    )
    sentinel_col = next(col for col in moved.columns if col.id == "sentinel")
    assert any(c.id == "card-custom" for c in sentinel_col.cards)


@pytest.mark.asyncio
async def test_workflow_and_audit_and_vault_hydration() -> None:
    """Workflows, audit ledger, and vault accounts reload cleanly from PG18 after restart."""
    wf_rows: list[dict] = []
    req_rows: dict[str, dict] = {}

    async def wf_handler(op: str, sql: str, args: tuple):
        if op == "execute" and "INSERT INTO pam_workflows" in sql:
            return None
        if op == "execute" and "INSERT INTO pam_jit_requests" in sql:
            req_id = str(args[0])
            req_rows[req_id] = {
                "id": uuid.UUID(req_id),
                "requester": args[1],
                "asset_id": args[2],
                "zone": args[3],
                "workflow_id": args[4],
                "ticket_ref": args[5],
                "reason": args[6],
                "status": args[7],
                "approvals_required": args[8],
                "approvers": json.loads(args[9]),
                "break_glass_auto_rotate": args[10],
                "created_at": args[11],
                "expires_at": args[12],
            }
            return None
        if op == "fetch" and "FROM pam_workflows" in sql:
            return wf_rows
        if op == "fetch" and "FROM pam_jit_requests" in sql:
            return list(req_rows.values())
        return None

    wf1 = WorkflowStore()
    wf1.attach_pool(_FakePool(wf_handler))
    req = await wf1.submit_request_async(
        JITRequestIn(
            requester="alice",
            asset_id="ast:scada-hmi",
            zone="ot-scada",
            workflow_id="wf-ot-4eyes",
            ticket_ref="CHG-777",
            reason="Breaker check",
        )
    )
    await wf1.decide_request_async(req.id, JITDecisionIn(approver="lead-1", decision="approve"))

    # Simulate cold boot of new WorkflowStore instance
    wf2 = WorkflowStore()
    wf2.attach_pool(_FakePool(wf_handler))
    await wf2.ensure_schema_and_seed()
    loaded = wf2.list_requests()
    assert len(loaded) == 1
    assert loaded[0].ticket_ref == "CHG-777"
    assert loaded[0].approvers == ["lead-1"]

    # Vault persistence check
    crypto = EnvelopeCrypto(_gen_key())
    v1 = VaultAccountStore(backend=LocalEnvelopeVault(crypto))
    v_rows: dict[str, dict] = {}

    async def vault_handler(op: str, sql: str, args: tuple):
        if op == "execute" and "INSERT INTO pam_accounts" in sql:
            v_rows[args[0]] = {
                "id": args[0],
                "asset_id": args[1],
                "username": args[2],
                "privileged": args[3],
                "auto_rotate_after_use": args[4],
                "vault_backend": args[5],
                "secret_ref": args[6],
                "rotation_pending": args[7],
            }
        elif op == "fetch" and "FROM pam_accounts" in sql:
            return list(v_rows.values())
        return None

    v1.attach_pool(_FakePool(vault_handler))
    await v1.ensure_schema_and_load()
    await v1.reveal_secret("ast:scada-hmi:scada-breakglass")
    assert v_rows["ast:scada-hmi:scada-breakglass"]["rotation_pending"] is True

    v2 = VaultAccountStore(backend=LocalEnvelopeVault(crypto))
    v2.attach_pool(_FakePool(vault_handler))
    await v2.ensure_schema_and_load()
    reloaded = next(a for a in v2.list_accounts() if a.id == "ast:scada-hmi:scada-breakglass")
    assert reloaded.rotation_pending is True

    # Audit chain hydration preserves unbroken hash linkage across restarts
    audit_rows: list[dict] = []

    async def audit_handler(op: str, sql: str, args: tuple):
        if op == "execute" and "INSERT INTO audit_events" in sql:
            audit_rows.append(
                {
                    "id": args[0],
                    "occurred_at": args[1],
                    "event_category": args[2],
                    "actor": args[3],
                    "zone": args[4],
                    "action": args[5],
                    "target": args[6],
                    "payload": args[7],
                    "prev_hash": args[8],
                    "event_hash": args[9],
                }
            )
        elif op == "fetch" and "FROM audit_events" in sql:
            return list(reversed(audit_rows))  # Deliberately reversed to verify chain-linking
        return None

    key = _gen_key()
    a1 = AuditChainService(signing_key=key)
    a1.attach_pool(_FakePool(audit_handler))
    await a1.ensure_loaded_or_seed()

    a2 = AuditChainService(signing_key=key)
    a2.attach_pool(_FakePool(audit_handler))
    await a2.ensure_loaded_or_seed()
    status = a2.verify_chain()
    assert status["valid"] is True
    assert status["total_events"] == 2


@pytest.mark.asyncio
async def test_single_use_pg_atomic_consume() -> None:
    """SingleUseAccessManager consumes tokens atomically in PG18 and blocks replays."""
    crypto = EnvelopeCrypto(_gen_key())
    vault = VaultAccountStore(backend=LocalEnvelopeVault(crypto))
    await vault.seed_defaults()
    sut = SingleUseAccessManager(vault_store=vault, ssh_ca=SSHCAIssuer())

    db_tokens: dict[str, dict] = {}

    async def sut_handler(op: str, sql: str, args: tuple):
        if op == "execute" and "INSERT INTO pam_single_use_tokens" in sql:
            db_tokens[args[0]] = {
                "token_id": args[0],
                "asset_id": args[1],
                "account_id": args[2],
                "principal": args[3],
                "mode": args[4],
                "consumed": False,
                "expires_at": args[5],
            }
        elif op == "fetchrow" and "UPDATE pam_single_use_tokens" in sql:
            row = db_tokens.get(args[0])
            cutoff = datetime.now(UTC) - timedelta(seconds=1)
            not_expired = bool(row and row["expires_at"] > cutoff)
            if row and not row["consumed"] and not_expired:
                row["consumed"] = True
                return {"token_id": row["token_id"]}
            return None
        return None

    sut.attach_pool(_FakePool(sut_handler))
    issued = await sut.issue_token(
        SingleUseIssueIn(
            username="alice",
            asset_id="ast:pg-core",
            account_id="ast:pg-core:pg_sre_jit",
            mode="connection_token",
        )
    )
    first = await sut.consume_token(issued.one_time_ssh_password)
    assert first["consumed"] is True

    with pytest.raises(ValueError):
        await sut.consume_token(issued.token_id)


def test_auth_logout_clears_cookie() -> None:
    """POST /api/v1/auth/logout clears the HttpOnly session cookie."""
    app = create_app(
        settings=AirlockSettings(
            master_key=_gen_key(),
            bootstrap_admin_password="TestPassword!123",
            database_url="",
            redis_url="",
        )
    )
    client = TestClient(app, base_url="http://localhost")
    res = client.post("/api/v1/auth/logout")
    assert res.status_code == 200
    assert res.json()["status"] == "logged_out"
    assert "airlock_session=" in res.headers.get("set-cookie", "")
