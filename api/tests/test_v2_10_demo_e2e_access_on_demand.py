"""End-to-end technical verification of demo personas, on-demand access, and WS soft-freeze."""

from __future__ import annotations

import json

from fastapi.testclient import TestClient

from onepam.auth.store import DEMO_USERS
from onepam.auth.tokens import issue_token
from onepam.core.config import AirlockSettings, generate_master_key
from onepam.core.factory import create_app


def _make_settings() -> AirlockSettings:
    return AirlockSettings(
        allowed_hosts=["testserver", "localhost", "127.0.0.1"],
        cors_origins=["http://localhost:4600", "http://testserver"],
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


def test_all_demo_personas_authenticate_cleanly() -> None:
    """Verify bootstrap admin plus all 6 pre-loaded demo personas authenticate cleanly."""
    settings = _make_settings()
    app = create_app(settings)
    with TestClient(app) as client:
        admin_login = client.post(
            "/api/v1/auth/login",
            json={
                "username": settings.bootstrap_admin_username,
                "password": settings.bootstrap_admin_password,
            },
        )
        assert admin_login.status_code == 200, admin_login.text

        for demo in DEMO_USERS:
            resp = client.post(
                "/api/v1/auth/login",
                json={
                    "username": demo.username,
                    "password": settings.demo_user_password,
                },
            )
            assert resp.status_code == 200, f"{demo.username} login failed: {resp.text}"
            body = resp.json()
            assert body["status"] == "authenticated"


def test_full_access_on_demand_and_ws_soft_freeze_enforcement() -> None:
    """Prove Work Order -> JIT -> Approve -> Vendor Share -> WS -> Soft-Freeze -> Resume."""
    settings = _make_settings()
    app = create_app(settings)
    with TestClient(app) as client:
        marcus_h = _headers(settings, "Operator", subject="marcus")
        elena_h = _headers(settings, "Approver", subject="elena")
        admin_h = _headers(settings, "SystemAdmin", subject="admin")

        # 1. Inspect seeded workflows and assets (pick a single-approver or satisfy 4-eyes)
        assets = client.get("/api/v1/assets", headers=admin_h).json()
        target_asset = next(
            (a for a in assets if a["id"] == "ast:scada-hmi"),
            assets[0],
        )

        # Ensure single-approver workflow is available for rapid demo approval test
        wf_resp = client.put(
            "/api/v1/workflows",
            headers=admin_h,
            json={
                "id": "wf-e2e-demo",
                "name": "Demo E2E Fast OT Access",
                "zone": target_asset["zone"],
                "ttl_minutes": 45,
                "require_dual_approval": False,
                "require_ticket": True,
                "require_mfa": False,
                "break_glass_auto_rotate": True,
                "chatops_channel": "#ot-approvals",
            },
        )
        assert wf_resp.status_code == 200, wf_resp.text

        # 2. Marcus opens a Work Order ticket
        ticket_resp = client.post(
            "/api/v1/tickets",
            headers=marcus_h,
            json={
                "title": "Calibrate Substation HMI pressure gauge",
                "requester": "marcus",
                "asset_id": target_asset["id"],
                "zone": target_asset["zone"],
                "priority": "high",
                "reason": "Scheduled maintenance check",
            },
        )
        assert ticket_resp.status_code == 200, ticket_resp.text
        ticket_ref = ticket_resp.json()["ticket_ref"]

        # 3. Marcus requests temporary on-demand access
        jit_resp = client.post(
            "/api/v1/jit/requests",
            headers=marcus_h,
            json={
                "requester": "marcus",
                "asset_id": target_asset["id"],
                "zone": target_asset["zone"],
                "workflow_id": "wf-e2e-demo",
                "ticket_ref": ticket_ref,
                "reason": "Live diagnostic telemetry verification",
            },
        )
        assert jit_resp.status_code == 200, jit_resp.text
        jit_id = jit_resp.json()["id"]

        # 4. Elena approves access cleanly
        decide_resp = client.post(
            f"/api/v1/jit/requests/{jit_id}/decide",
            headers=elena_h,
            json={
                "approver": "elena",
                "decision": "approve",
                "comment": "Approved for maintenance",
            },
        )
        assert decide_resp.status_code == 200, decide_resp.text
        assert decide_resp.json()["status"] == "approved"

        # 5. Host issues single-use vendor invite; vendor unlocks with 6-digit PIN
        share_resp = client.post(
            "/api/v1/single-use/shares",
            headers=admin_h,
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
        guard_sid = f"vendor-{share_id}"

        join_resp = client.post(
            "/api/v1/single-use/shares/join",
            json={"share_id": share_id, "verification_code": share_data["verification_code"]},
        )
        assert join_resp.status_code == 200, join_resp.text

        # 6. Vendor opens live WebSocket terminal with vendor session cookie
        ws_url = (
            f"/ws/terminal/{guard_sid}?zone={target_asset['zone']}&asset_id={target_asset['id']}"
        )
        with client.websocket_connect(
            ws_url, headers={"Origin": "http://localhost:4600"}
        ) as ws:
            welcome = ws.receive_json()
            assert welcome["type"] == "output"

            # Safe command succeeds and streams to Live Glass ticker
            ws.send_text(json.dumps({"type": "command", "command": "ls -la"}))
            out_msg = ws.receive_json()
            assert out_msg["type"] == "output"

            active = client.get("/api/v1/sessions/active", headers=elena_h).json()
            matched = next(row for row in active if row["session_id"] == guard_sid)
            assert any(
                "Ran command: ls -la" in item["summary"] for item in matched["activity_ticker"]
            )

            # 7. Elena clicks Pause Safely -> server enforces soft-freeze on live WebSocket
            freeze_resp = client.post(
                f"/api/v1/sessions/{guard_sid}/soft-freeze",
                headers=elena_h,
                json={"reason": "Verifying valve state before next read"},
            )
            assert freeze_resp.status_code == 200

            ws.send_text(json.dumps({"type": "command", "command": "whoami"}))
            frozen_msg = ws.receive_json()
            assert frozen_msg["type"] == "frozen"
            assert frozen_msg["input_locked"] is True
            assert "[AIRLOCK PAUSED SAFELY]" in frozen_msg["ansi"]

            # 8. Elena extends +15m and resumes -> WebSocket command executes cleanly again
            ext_resp = client.post(
                f"/api/v1/sessions/{guard_sid}/extend",
                headers=elena_h,
                json={"extra_minutes": 15},
            )
            assert ext_resp.status_code == 200
            assert ext_resp.json()["session"]["window_extensions"] == 1

            unlock_resp = client.post(
                f"/api/v1/sessions/{guard_sid}/unlock",
                headers=elena_h,
            )
            assert unlock_resp.status_code == 200

            ws.send_text(json.dumps({"type": "command", "command": "uptime"}))
            resumed_out = ws.receive_json()
            assert resumed_out["type"] == "output"

        # 9. Cryptographic Evidence Binder confirms intact audit chain
        verify = client.get("/api/v1/audits/verify", headers=admin_h)
        assert verify.status_code == 200
        assert verify.json()["valid"] is True


def test_live_glass_simulate_pairs_working_vendor_share() -> None:
    """Verify Live Glass simulation mints a live vendor share URL & PIN and preserves state."""
    settings = _make_settings()
    app = create_app(settings)
    with TestClient(app) as client:
        elena_h = _headers(settings, "Approver", subject="elena")
        sim = client.post(
            "/api/v1/sessions/live-glass/simulate",
            headers=elena_h,
            json={"preset": "water_clearwell"},
        )
        assert sim.status_code == 200, sim.text
        data = sim.json()
        share_url = data["vendor_share_url"]
        pin = data["vendor_pin"]
        assert share_url.startswith("/share/")
        assert len(pin) == 6

        share_id = share_url.removeprefix("/share/")
        joined = client.post(
            "/api/v1/single-use/shares/join",
            json={"share_id": share_id, "verification_code": pin},
        )
        assert joined.status_code == 200, joined.text

        # Existing Live Glass asset_name & preset ticker remain intact after vendor joins
        polled = client.get(f"/api/v1/single-use/shares/{share_id}/session")
        assert polled.status_code == 200, polled.text
        assert polled.json()["asset_name"] == "Water Plant Clearwell"
        assert "Vendor verified 6-digit PIN" in polled.json()["latest_activity"]["summary"]
