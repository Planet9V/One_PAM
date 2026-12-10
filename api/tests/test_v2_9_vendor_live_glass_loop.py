"""End-to-end tests synchronizing Vendor Airlock shares with Live Glass supervision."""

from __future__ import annotations

from fastapi.testclient import TestClient

from onepam.auth.tokens import issue_token
from onepam.core.config import AirlockSettings, generate_master_key
from onepam.core.factory import create_app


def _make_settings() -> AirlockSettings:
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


def _headers(settings: AirlockSettings, role: str, subject: str) -> dict[str, str]:
    tok = issue_token(
        subject=subject,
        role=role,
        zones=["*"],
        master_key_b64=settings.master_key,
    )
    return {"Authorization": f"Bearer {tok}"}


def test_vendor_share_syncs_with_live_glass_soft_freeze_and_extend() -> None:
    """Verify full two-way closed loop between Host Live Glass and Vendor Airlock session."""
    settings = _make_settings()
    client = TestClient(create_app(settings))

    admin_headers = _headers(settings, "SystemAdmin", subject="admin")
    approver_headers = _headers(settings, "Approver", subject="elena")

    # Fetch an existing seeded OT asset so asset_name & zone match real catalog state
    assets_resp = client.get("/api/v1/assets", headers=admin_headers)
    assert assets_resp.status_code == 200
    target_asset = assets_resp.json()[0]

    # 1. Host issues vendor pass
    share_resp = client.post(
        "/api/v1/single-use/shares",
        headers=admin_headers,
        json={
            "session_id": target_asset["id"],
            "host_username": "admin",
            "vendor_email": "field@siemens.example",
            "ttl_seconds": 1200,
        },
    )
    assert share_resp.status_code == 200, share_resp.text
    share_data = share_resp.json()
    share_id = share_data["share_id"]
    pin = share_data["verification_code"]
    initial_expires_at = share_data["expires_at"]

    # 2. Pre-PIN metadata shows human asset name & zone cleanly
    status_resp = client.get(f"/api/v1/single-use/shares/{share_id}")
    assert status_resp.status_code == 200, status_resp.text
    status_data = status_resp.json()
    assert status_data["asset_name"] == target_asset["name"]
    assert status_data["zone"] == target_asset["zone"]

    # 3. Vendor unlocks Airlock with 6-digit PIN -> registers live vendor guard
    join_resp = client.post(
        "/api/v1/single-use/shares/join",
        json={"share_id": share_id, "verification_code": pin},
    )
    assert join_resp.status_code == 200, join_resp.text

    guard_sid = f"vendor-{share_id}"
    active_resp = client.get("/api/v1/sessions/active", headers=approver_headers)
    assert active_resp.status_code == 200
    matched = [row for row in active_resp.json() if row["session_id"] == guard_sid]
    assert len(matched) == 1
    assert matched[0]["asset_name"] == target_asset["name"]
    assert matched[0]["frozen"] is False

    # 4. Facility Manager triggers Pause Safely (Soft-Freeze) -> Vendor Airlock freezes live
    freeze_resp = client.post(
        f"/api/v1/sessions/{guard_sid}/soft-freeze",
        headers=approver_headers,
        json={"reason": "Pause while verifying tank backwash valve"},
    )
    assert freeze_resp.status_code == 200, freeze_resp.text

    vendor_poll = client.get(f"/api/v1/single-use/shares/{share_id}/session")
    assert vendor_poll.status_code == 200, vendor_poll.text
    poll_data = vendor_poll.json()
    assert poll_data["guard_session_id"] == guard_sid
    assert poll_data["frozen"] is True
    assert poll_data["phase"] == "STEP_UP_FREEZE"
    assert poll_data["frozen_reason"] == "Pause while verifying tank backwash valve"

    # 5. Facility Manager clicks +15 Min and Resume -> Vendor window extends & unlocks
    extend_resp = client.post(
        f"/api/v1/sessions/{guard_sid}/extend",
        headers=approver_headers,
        json={"extra_minutes": 15},
    )
    assert extend_resp.status_code == 200, extend_resp.text

    unlock_resp = client.post(
        f"/api/v1/sessions/{guard_sid}/unlock",
        headers=approver_headers,
    )
    assert unlock_resp.status_code == 200, unlock_resp.text

    resumed_poll = client.get(f"/api/v1/single-use/shares/{share_id}/session")
    assert resumed_poll.status_code == 200, resumed_poll.text
    resumed_data = resumed_poll.json()
    assert resumed_data["frozen"] is False
    assert resumed_data["phase"] == "OBSERVE"
    assert resumed_data["window_extensions"] == 1
    assert resumed_data["expires_at"] >= initial_expires_at + 850

    # 6. Revoking vendor pass cleans up live guard and closes vendor poll cleanly
    revoke_resp = client.delete(
        f"/api/v1/single-use/shares/{share_id}",
        headers=admin_headers,
    )
    assert revoke_resp.status_code == 200
    after_revoke_active = client.get("/api/v1/sessions/active", headers=approver_headers).json()
    assert all(row["session_id"] != guard_sid for row in after_revoke_active)
    assert client.get(f"/api/v1/single-use/shares/{share_id}/session").status_code == 410
