"""Tests for Airlock Live Glass session state machine and `/api/v1/sessions` endpoints."""

from __future__ import annotations

import time

from fastapi.testclient import TestClient

from onepam.auth.tokens import issue_token
from onepam.core.config import AirlockSettings, generate_master_key
from onepam.core.factory import create_app
from onepam.sentinel.session_guard import SessionGuardStateMachine


def _make_settings(*, production_mode: bool = False) -> AirlockSettings:
    if production_mode:
        return AirlockSettings(
            allowed_hosts=["testserver", "localhost", "127.0.0.1"],
            master_key=generate_master_key(),
            auth_enforced=True,
            production_mode=True,
            bootstrap_admin_password="ProdStrongPassword!2026",
            bootstrap_token="prod_bootstrap_token_1234567890",
            seed_demo_users=False,
            sandbox_fallback_enabled=False,
            strict_persistent_storage=True,
            cors_origins=["https://airlock.eigenia.nl"],
            embed_base_url="",
            llm_base_url="",
            openbao_url="",
        )
    return AirlockSettings(
        allowed_hosts=["testserver", "localhost", "127.0.0.1"],
        master_key=generate_master_key(),
        auth_enforced=True,
        production_mode=False,
        seed_demo_users=True,
        embed_base_url="",
        llm_base_url="",
        openbao_url="",
    )


def _headers(settings: AirlockSettings, role: str, subject: str = "elena") -> dict[str, str]:
    tok = issue_token(
        subject=subject,
        role=role,
        zones=["*"],
        master_key_b64=settings.master_key,
    )
    return {"Authorization": f"Bearer {tok}"}


def test_session_guard_live_glass_state_transitions() -> None:
    """Verify unit-level soft-freeze, +15m extension, activity ticker, and countdown."""
    now = time.time()
    guard = SessionGuardStateMachine(
        session_id="sess-unit-1",
        zone="ot-water-wtp",
        operator="m.weber (Siemens)",
        asset_id="ast:water-wtp-hmi",
        asset_name="Water Plant Clearwell",
        protocol="HTTPS OT Proxy",
        vendor_org="Siemens Controls — M. Weber",
        ticket_ref="WO-4821",
        read_only=True,
        started_at_epoch=now,
        expires_at_epoch=now + 1200,
    )
    assert guard.asset_name == "Water Plant Clearwell"
    assert guard.remaining_seconds() > 1000

    guard.record_activity(
        "Reading clearwell level (6,400 L)",
        posture="Read-only",
        severity="safe",
    )
    assert guard.activity_ticker[-1]["summary"] == "Reading clearwell level (6,400 L)"

    prev_exp = guard.expires_at_epoch
    remaining = guard.authorizer_extend_window(15, actor="elena")
    assert guard.window_extensions == 1
    assert guard.expires_at_epoch >= prev_exp + 900
    assert remaining >= 1900

    frozen = guard.authorizer_soft_freeze(reason="Operator requested hold during tank backwash")
    assert frozen.phase == "STEP_UP_FREEZE"
    assert guard.phase == "STEP_UP_FREEZE"
    assert guard.frozen_reason == "Operator requested hold during tank backwash"

    resumed = guard.authorizer_unlock()
    assert resumed.phase == "OBSERVE"
    assert guard.phase == "OBSERVE"


def test_live_glass_endpoints_rbac_and_fail_closed_simulation() -> None:
    """Verify simulate/active/soft-freeze/extend/unlock APIs and production fail-closed guard."""
    dev_settings = _make_settings(production_mode=False)
    client = TestClient(create_app(dev_settings))

    op_headers = _headers(dev_settings, "Operator", subject="marcus")
    approver_headers = _headers(dev_settings, "Approver", subject="elena")
    readonly_headers = _headers(dev_settings, "ReadOnly", subject="viewer")

    # Simulate Live Glass session as Approver
    sim_resp = client.post(
        "/api/v1/sessions/live-glass/simulate",
        headers=approver_headers,
        json={"preset": "water_clearwell"},
    )
    assert sim_resp.status_code == 200, sim_resp.text
    sim_data = sim_resp.json()
    session_id = sim_data["session_id"]
    assert sim_data["asset_name"] == "Water Plant Clearwell"
    assert sim_data["remaining_seconds"] > 0
    assert isinstance(sim_data["activity_ticker"], list) and len(sim_data["activity_ticker"]) >= 1

    # Active sessions list includes enriched Live Glass fields
    active_resp = client.get("/api/v1/sessions/active", headers=op_headers)
    assert active_resp.status_code == 200
    items = active_resp.json()
    matched = [row for row in items if row["session_id"] == session_id]
    assert len(matched) == 1
    assert matched[0]["vendor_org"] == sim_data["vendor_org"]
    assert matched[0]["read_only"] is True

    # Operator/ReadOnly cannot soft-freeze or extend (fail-closed 403)
    assert (
        client.post(
            f"/api/v1/sessions/{session_id}/soft-freeze",
            headers=op_headers,
            json={"reason": "test"},
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/v1/sessions/{session_id}/extend",
            headers=readonly_headers,
            json={"extra_minutes": 15},
        ).status_code
        == 403
    )

    # Approver can soft-freeze, extend +15 min, and resume
    freeze_resp = client.post(
        f"/api/v1/sessions/{session_id}/soft-freeze",
        headers=approver_headers,
        json={"reason": "Facility hold during pump switchover"},
    )
    assert freeze_resp.status_code == 200, freeze_resp.text
    freeze_data = freeze_resp.json()
    assert freeze_data["transition"]["phase"] == "STEP_UP_FREEZE"
    assert freeze_data["session"]["state"] == "STEP_UP_FREEZE"

    extend_resp = client.post(
        f"/api/v1/sessions/{session_id}/extend",
        headers=approver_headers,
        json={"extra_minutes": 15},
    )
    assert extend_resp.status_code == 200, extend_resp.text
    extend_data = extend_resp.json()
    assert extend_data["session"]["window_extensions"] >= 1
    assert extend_data["remaining_seconds"] >= sim_data["remaining_seconds"] + 800

    unlock_resp = client.post(
        f"/api/v1/sessions/{session_id}/unlock",
        headers=approver_headers,
    )
    assert unlock_resp.status_code == 200, unlock_resp.text
    assert unlock_resp.json()["phase"] == "OBSERVE"

    # Strict production (production_mode=True) must fail-closed on simulate
    prod_settings = _make_settings(production_mode=True)
    prod_client = TestClient(create_app(prod_settings))
    prod_headers = _headers(prod_settings, "SystemAdmin", subject="admin")
    prod_sim = prod_client.post(
        "/api/v1/sessions/live-glass/simulate",
        headers=prod_headers,
        json={"preset": "water_clearwell"},
    )
    assert prod_sim.status_code == 403
