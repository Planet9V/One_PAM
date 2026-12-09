"""TDD tests for Slice 0 P0 backend truthfulness and security fixes."""

from __future__ import annotations

import base64
import os
from unittest.mock import AsyncMock

import pytest
from fastapi.testclient import TestClient

from onepam.accounts.single_use import SingleUseAccessManager
from onepam.accounts.vault import LocalEnvelopeVault, SSHCAIssuer, VaultAccountStore
from onepam.core.config import AirlockSettings
from onepam.core.crypto import EnvelopeCrypto
from onepam.core.factory import create_app
from onepam.sentinel.session_guard import SessionGuardStateMachine
from onepam.workflows.models import JITDecisionIn, JITRequestIn, WorkflowDefinition
from onepam.workflows.store import WorkflowStore


def _gen_key() -> str:
    return base64.urlsafe_b64encode(os.urandom(32)).decode("ascii")


def _make_app() -> TestClient:
    settings = AirlockSettings(
        allowed_hosts=["testserver", "localhost", "127.0.0.1"],
        master_key=_gen_key(),
        auth_enforced=False,
        sandbox_fallback=True,
    )
    mock_search = AsyncMock()
    mock_search.list_sessions.return_value = []
    app = create_app(settings=settings, search_store=mock_search)
    return TestClient(app)


def test_jit_request_defaults_to_empty_ticket_and_decision_accepts_comment() -> None:
    """JITRequestIn must NOT silently stamp INC-2026-4401; JITDecisionIn must accept comment."""
    req = JITRequestIn(
        requester="elena",
        asset_id="ast:scada-hmi",
        zone="ot-scada",
        workflow_id="wf-ot-4eyes",
        reason="Relay inspection",
    )
    assert req.ticket_ref == ""

    decision = JITDecisionIn(approver="admin", decision="approve", comment="Verified WO-1088")
    assert decision.comment == "Verified WO-1088"

    wf = WorkflowDefinition(
        id="wf-test",
        name="Test",
        zone="ot-scada",
        require_ticket=True,
        require_mfa_step_up=True,
    )
    assert wf.require_ticket is True
    assert wf.require_mfa_step_up is True


def test_workflow_store_enforces_zone_and_handles_missing_workflow_on_decide() -> None:
    """submit_request rejects wrong zone; decide_request survives removed workflow."""
    store = WorkflowStore()
    with pytest.raises(ValueError, match="zone"):
        store.submit_request(
            JITRequestIn(
                requester="marco",
                asset_id="ast:pg-core",
                zone="eu-prod",
                workflow_id="wf-ot-4eyes",
                reason="Wrong zone workflow test",
            )
        )

    req = store.submit_request(
        JITRequestIn(
            requester="marco",
            asset_id="ast:pg-core",
            zone="eu-prod",
            workflow_id="wf-prod-jit-2h",
            reason="Schema inspection",
        )
    )
    # Remove workflow definition before decision to ensure KeyError does not crash
    store._workflows.pop("wf-prod-jit-2h", None)
    decided = store.decide_request(
        req.id,
        JITDecisionIn(approver="elena", decision="approve", comment="OK"),
        now_ts=1_700_000_000,
    )
    assert decided.status == "approved"
    assert decided.expires_at == 1_700_000_000 + 3600


def test_session_guard_stores_asset_id() -> None:
    """SessionGuardStateMachine tracks asset_id to scope grant-expiry closures."""
    guard = SessionGuardStateMachine(
        session_id="ses-1",
        zone="ot-scada",
        operator="elena",
        asset_id="ast:scada-hmi",
    )
    assert guard.asset_id == "ast:scada-hmi"


@pytest.mark.asyncio
async def test_join_guest_share_atomic_pg_and_strips_pin_in_response() -> None:
    """join_guest_share_async performs atomic PG update and never echoes verification_code."""
    crypto = EnvelopeCrypto(_gen_key())
    vault = VaultAccountStore(backend=LocalEnvelopeVault(crypto))
    mgr = SingleUseAccessManager(vault_store=vault, ssh_ca=SSHCAIssuer())
    share = await mgr.issue_guest_share_async(
        session_id="ast:scada-hmi",
        host_username="elena",
        vendor_email="vendor@partner.eu",
        ttl_seconds=600,
    )
    real_pin = share.verification_code
    assert len(real_pin) == 6

    conn = AsyncMock()
    conn.fetchrow = AsyncMock(return_value={"share_id": share.share_id})
    conn.execute = AsyncMock(return_value="UPDATE 1")

    class _Acquire:
        async def __aenter__(self):
            return conn

        async def __aexit__(self, *args):
            return False

    class _Pool:
        def acquire(self):
            return _Acquire()

    mgr.attach_pool(_Pool())  # type: ignore[arg-type]
    joined = await mgr.join_guest_share_async(
        share_id=share.share_id,
        verification_code=real_pin,
    )
    assert joined.consumed is True
    assert joined.verification_code == ""
    assert conn.fetchrow.await_count >= 1
    assert "consumed = FALSE" in conn.fetchrow.await_args_list[0].args[0]


@pytest.mark.asyncio
async def test_decide_jit_writes_comment_to_ticket_and_break_glass_triggers_rotation() -> None:
    """Approval comment appends cleanly to ticket note and revoked break-glass flags rotation."""
    with _make_app() as client:
        submit = client.post(
            "/api/v1/jit/requests",
            json={
                "requester": "elena",
                "asset_id": "ast:scada-hmi",
                "zone": "ot-scada",
                "workflow_id": "wf-ot-4eyes",
                "ticket_ref": "INC-2026-4401",
                "reason": "Inspect relay",
            },
        )
        assert submit.status_code == 200
        req_id = submit.json()["id"]

        d1 = client.post(
            f"/api/v1/jit/requests/{req_id}/decide",
            json={"approver": "sec-lead", "decision": "approve", "comment": "Checked ticket"},
        )
        assert d1.status_code == 200
        notes = client.app.state.airlock.ticket_provider._notes.get("INC-2026-4401", [])
        assert any("Checked ticket" in n for n in notes)

        rev = client.post(
            f"/api/v1/jit/requests/{req_id}/decide",
            json={"approver": "admin", "decision": "revoke", "comment": "Work complete"},
        )
        assert rev.status_code == 200
        accounts = client.app.state.airlock.vault_store.list_accounts(asset_id="ast:scada-hmi")
        if accounts:
            assert any(acc.rotation_pending for acc in accounts)


@pytest.mark.asyncio
async def test_command_filter_require_approval_triggers_step_up_in_ssh_and_ws() -> None:
    """CommandFilterACL decision='require_approval' must block with STEP_UP instead of allowing."""
    with _make_app() as client:
        acl_res = client.post(
            "/api/v1/policies/command-acls",
            json={
                "id": "cmd-req-approval-test",
                "name": "Require Approval on Reboot",
                "zone": "eu-prod",
                "pattern": "reboot",
                "decision": "require_approval",
                "priority": 1,
                "enabled": True,
            },
        )
        assert acl_res.status_code == 200

        state = client.app.state.airlock
        gw = state.native_ssh_gateway
        guard = SessionGuardStateMachine(
            session_id="ssh-test-1",
            zone="eu-prod",
            operator="marco",
            asset_id="ast:pg-core",
        )
        res = await gw.evaluate_session_command(
            command="sudo reboot",
            operator="marco",
            zone="eu-prod",
            guard=guard,
        )
        assert res["allowed"] is False
        assert res["action"] == "STEP_UP"
