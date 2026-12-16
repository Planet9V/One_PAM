"""TDD tests for v2.7 Facility Ops UX backend enhancements:
- manufacturing_chemical_briefing built-in lab profile
- demo-only multi-lab zones on seeded demo personas
- strictly scoped airlock_vendor_token HTTP auth on /api/v1/proxy/ot/{asset_id}
"""

from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import AsyncMock

from fastapi.testclient import TestClient

from onepam.auth.store import DEMO_USERS
from onepam.auth.tokens import issue_token
from onepam.core.config import AirlockSettings, generate_master_key
from onepam.core.factory import create_app
from onepam.labs.catalog import BUILTIN_LAB_PROFILES


def _make_app():
    cfg = AirlockSettings(
        allowed_hosts=["testserver", "localhost", "127.0.0.1"],
        master_key=generate_master_key(),
        auth_enforced=True,
        seed_demo_users=True,
        bootstrap_token="test-bootstrap-token-1234",
        embed_base_url="",
        openbao_url="",
    )
    mock_store = AsyncMock()
    mock_store._pool = None
    mock_store.list_sessions.return_value = []
    mock_store.embedder = AsyncMock()
    mock_store.embedder.base_url = cfg.embed_base_url
    mock_store.embedder.model = cfg.embed_model
    mock_store.embedder.api_key = cfg.embed_api_key
    mock_store.embedder.timeout_seconds = cfg.embed_timeout_seconds
    return create_app(settings=cfg, search_store=mock_store), cfg


def test_manufacturing_chemical_briefing_profile_registered() -> None:
    profiles = {p.id: p for p in BUILTIN_LAB_PROFILES}
    assert "manufacturing_chemical_briefing" in profiles
    mfg = profiles["manufacturing_chemical_briefing"]
    assert mfg.builtin is True
    assert mfg.labs["grfics_chemical_plant"].active is True
    assert mfg.labs["grfics_chemical_plant"].preset_id == "nominal_reactor"
    for other_id in (
        "energy_substation_ems",
        "water_treatment_wtp",
        "transit_rail_depot",
        "electric_coop_scada",
    ):
        assert mfg.labs[other_id].active is False


def test_demo_users_cover_virtual_lab_zones() -> None:
    expected_zones = {
        "ot-scada",
        "eu-prod",
        "ot-energy-ems",
        "ot-water-wtp",
        "ot-transit-rail",
        "ot-grfics-plant",
        "ot-substation",
        "ot-dmz",
        "ot-historian",
        "ot-l1-sis",
        "ot-energy-dmz",
        "ot-transit-dmz",
    }
    by_name = {u.username: u for u in DEMO_USERS}
    for username in ("elena", "marcus", "dana"):
        assert username in by_name
        assert expected_zones.issubset(set(by_name[username].zones))


def test_vendor_token_scoped_http_ot_proxy_isolation() -> None:
    app, cfg = _make_app()
    admin_tok = issue_token(
        subject="admin",
        role="SystemAdmin",
        zones=["*"],
        mfa_verified=True,
        master_key_b64=cfg.master_key,
    )
    admin_headers = {"Authorization": f"Bearer {admin_tok}"}

    with TestClient(app) as client:
        state = app.state.airlock
        # Ensure two distinct HMI assets exist via the real assets API
        for payload in (
            {
                "id": "ast:water-wtp-hmi",
                "node_id": "node-ot-scada",
                "name": "Water Treatment SCADA HMI",
                "zone": "ot-water-wtp",
                "address": "lab-water-wtp:8080",
                "gateway": "koko-ot-bastion",
                "protocols": ["HTTPS"],
                "platform": "SCADA HMI",
                "criticality": 90,
                "http_url": "http://lab-water-wtp:8080",
                "read_only": False,
            },
            {
                "id": "ast:energy-ems-hmi",
                "node_id": "node-ot-scada",
                "name": "Energy EMS SCADA HMI",
                "zone": "ot-energy-ems",
                "address": "lab-energy-ems:8080",
                "gateway": "koko-ot-bastion",
                "protocols": ["HTTPS"],
                "platform": "SCADA HMI",
                "criticality": 95,
                "http_url": "http://lab-energy-ems:8080",
                "read_only": False,
            },
        ):
            r = client.post("/api/v1/assets", headers=admin_headers, json=payload)
            assert r.status_code in (200, 201), r.text

        # Mock upstream HTTP forwarder so test verifies auth/scope/freeze/revoke logic directly
        fake_forward = AsyncMock(
            return_value=SimpleNamespace(
                status_code=200,
                content_type="application/json",
                headers={},
                body=b'{"status":"ok"}',
            )
        )
        state.https_ot_proxy.forward = fake_forward

        # 1. Admin creates a single-use guest share scoped to ast:water-wtp-hmi
        share_res = client.post(
            "/api/v1/single-use/shares",
            headers=admin_headers,
            json={
                "session_id": "ast:water-wtp-hmi",
                "host_username": "admin",
                "vendor_email": "hach.field@vendor.example",
                "ttl_seconds": 1800,
            },
        )
        assert share_res.status_code == 200, share_res.text
        share = share_res.json()

        # 2. Vendor joins with 6-digit PIN in a clean client (no admin cookie/header)
        vendor_client = TestClient(app)
        join_res = vendor_client.post(
            "/api/v1/single-use/shares/join",
            json={
                "share_id": share["share_id"],
                "verification_code": share["verification_code"],
            },
        )
        assert join_res.status_code == 200, join_res.text
        assert "airlock_vendor_token" in vendor_client.cookies

        # 3. Authorized asset GET succeeds with ONLY airlock_vendor_token cookie
        ok_res = vendor_client.get("/api/v1/proxy/ot/ast:water-wtp-hmi/api/status")
        assert ok_res.status_code == 200, ok_res.text

        # 4. Different asset MUST be forbidden (403)
        other_res = vendor_client.get("/api/v1/proxy/ot/ast:energy-ems-hmi/api/status")
        assert other_res.status_code == 403, other_res.text

        # 5. Soft-freeze blocks mutating POST with 423 Locked while read GET still observes
        guard_sid = f"vendor-{share['share_id']}"
        freeze_res = client.post(
            f"/api/v1/sessions/{guard_sid}/soft-freeze",
            headers=admin_headers,
            json={"reason": "Supervisor paused process"},
        )
        assert freeze_res.status_code == 200, freeze_res.text
        frozen_post = vendor_client.post(
            "/api/v1/proxy/ot/ast:water-wtp-hmi/api/control",
            json={"valve": "open"},
        )
        assert frozen_post.status_code == 423, frozen_post.text

        # 6. Same-browser presenter demo: ?vendor_scope=1 enforces vendor scope even if admin cookie is also present
        vendor_client.cookies.set("airlock_session", admin_tok)
        same_browser_other = vendor_client.get(
            "/api/v1/proxy/ot/ast:energy-ems-hmi/api/status?vendor_scope=1"
        )
        assert same_browser_other.status_code == 403, same_browser_other.text
        same_browser_frozen = vendor_client.post(
            "/api/v1/proxy/ot/ast:water-wtp-hmi/api/control?vendor_scope=1",
            json={"valve": "open"},
        )
        assert same_browser_frozen.status_code == 423, same_browser_frozen.text
        vendor_client.cookies.delete("airlock_session")

        # 7. Emergency-stop immediately removes the closed session from /api/v1/sessions/active AND revokes share
        stop_res = client.post(
            f"/api/v1/sessions/{guard_sid}/emergency-stop",
            headers=admin_headers,
            json={"confirm_ot_kill": True, "reason": "Supervisor closed window"},
        )
        assert stop_res.status_code == 200, stop_res.text
        active_after_stop = client.get("/api/v1/sessions/active", headers=admin_headers)
        assert active_after_stop.status_code == 200
        active_ids = [item["session_id"] for item in active_after_stop.json()]
        assert guard_sid not in active_ids

        # 8. Stopped/revoked share immediately invalidates the vendor cookie (410 Gone)
        revoked_res = vendor_client.get("/api/v1/proxy/ot/ast:water-wtp-hmi/api/status")
        assert revoked_res.status_code == 410, revoked_res.text


def test_guest_share_explicit_ticket_ref_flows_to_session_guard_and_endpoints() -> None:
    app, cfg = _make_app()
    admin_tok = issue_token(
        subject="admin",
        role="SystemAdmin",
        zones=["*"],
        mfa_verified=True,
        master_key_b64=cfg.master_key,
    )
    admin_headers = {"Authorization": f"Bearer {admin_tok}"}

    with TestClient(app) as client:
        state = app.state.airlock
        asset_res = client.post(
            "/api/v1/assets",
            headers=admin_headers,
            json={
                "id": "ast:water-wtp-hmi",
                "node_id": "node-ot-scada",
                "name": "Water Treatment SCADA HMI",
                "zone": "ot-water-wtp",
                "address": "lab-water-wtp:8080",
                "gateway": "koko-ot-bastion",
                "protocols": ["HTTPS"],
                "platform": "SCADA HMI",
                "criticality": 90,
                "http_url": "http://lab-water-wtp:8080",
                "read_only": False,
            },
        )
        assert asset_res.status_code in (200, 201), asset_res.text

        # 1. Create guest share with explicit ticket_ref
        share_res = client.post(
            "/api/v1/single-use/shares",
            headers=admin_headers,
            json={
                "session_id": "ast:water-wtp-hmi",
                "host_username": "admin",
                "vendor_email": "hach.field@vendor.example",
                "ttl_seconds": 1800,
                "ticket_ref": "WO-2026-8842",
            },
        )
        assert share_res.status_code == 200, share_res.text
        share = share_res.json()
        assert share["ticket_ref"] == "WO-2026-8842"

        # 2. List shares exposes ticket_ref
        list_res = client.get("/api/v1/single-use/shares", headers=admin_headers)
        assert list_res.status_code == 200, list_res.text
        matched = next(s for s in list_res.json() if s["share_id"] == share["share_id"])
        assert matched["ticket_ref"] == "WO-2026-8842"

        # 3. Vendor joins share -> SessionGuard receives ticket_ref
        vendor_client = TestClient(app)
        join_res = vendor_client.post(
            "/api/v1/single-use/shares/join",
            json={
                "share_id": share["share_id"],
                "verification_code": share["verification_code"],
            },
        )
        assert join_res.status_code == 200, join_res.text
        assert join_res.json()["ticket_ref"] == "WO-2026-8842"

        guard_sid = f"vendor-{share['share_id']}"
        guard = state.active_session_guards.get(guard_sid)
        assert guard is not None
        assert guard.ticket_ref == "WO-2026-8842"

        # 4. Vendor session resume endpoint exposes ticket_ref
        sess_res = vendor_client.get(f"/api/v1/single-use/shares/{share['share_id']}/session")
        assert sess_res.status_code == 200, sess_res.text
        assert sess_res.json()["ticket_ref"] == "WO-2026-8842"


def test_four_eyes_approval_auto_mints_vendor_pass_with_wildcard_workflow() -> None:
    app, cfg = _make_app()
    admin_tok = issue_token(
        subject="admin",
        role="SystemAdmin",
        zones=["*"],
        mfa_verified=True,
        master_key_b64=cfg.master_key,
    )
    marcus_tok = issue_token(
        subject="marcus",
        role="Operator",
        zones=["ot-scada", "ot-water-wtp", "ot-energy-ems"],
        mfa_verified=True,
        master_key_b64=cfg.master_key,
    )
    elena_tok = issue_token(
        subject="elena",
        role="Approver",
        zones=["ot-scada", "ot-water-wtp", "ot-energy-ems"],
        mfa_verified=True,
        master_key_b64=cfg.master_key,
    )
    admin_headers = {"Authorization": f"Bearer {admin_tok}"}
    marcus_headers = {"Authorization": f"Bearer {marcus_tok}"}
    elena_headers = {"Authorization": f"Bearer {elena_tok}"}

    with TestClient(app) as client:
        state = app.state.airlock
        # Ensure virtual lab asset exists
        client.post(
            "/api/v1/assets",
            headers=admin_headers,
            json={
                "id": "ast:water-wtp-hmi",
                "node_id": "node-ot-scada",
                "name": "Water Treatment SCADA HMI",
                "zone": "ot-water-wtp",
                "address": "lab-water-wtp:8080",
                "gateway": "koko-ot-bastion",
                "protocols": ["HTTPS"],
                "platform": "SCADA HMI",
                "criticality": 90,
                "http_url": "http://lab-water-wtp:8080",
                "read_only": False,
            },
        )

        # 1. Seeded workflows include a wildcard zone="*" 4-eyes workflow
        wfs_res = client.get("/api/v1/workflows", headers=admin_headers)
        assert wfs_res.status_code == 200, wfs_res.text
        wfs = wfs_res.json()
        wildcard_4eyes = [w for w in wfs if w["zone"] == "*" and w["require_dual_approval"]]
        assert len(wildcard_4eyes) >= 1, f"Expected seeded wildcard 4-eyes workflow, got: {wfs}"
        wf_id = wildcard_4eyes[0]["id"]

        # 2. Strict zone enforcement remains intact for fixed-zone workflows
        mismatch_res = client.post(
            "/api/v1/jit/requests",
            headers=marcus_headers,
            json={
                "requester": "marcus",
                "asset_id": "ast:water-wtp-hmi",
                "zone": "ot-water-wtp",
                "workflow_id": "wf-ot-4eyes",
                "ticket_ref": "WO-2026-9901",
                "reason": "Calibrate chlorine dosing loop",
                "vendor_email": "siemens.tech@vendor.example",
                "ttl_minutes": 45,
            },
        )
        assert mismatch_res.status_code == 400, mismatch_res.text

        # 3. Submit 4-eyes vendor access request using wildcard workflow
        submit_res = client.post(
            "/api/v1/jit/requests",
            headers=marcus_headers,
            json={
                "requester": "marcus",
                "asset_id": "ast:water-wtp-hmi",
                "zone": "ot-water-wtp",
                "workflow_id": wf_id,
                "ticket_ref": "WO-2026-9901",
                "reason": "Calibrate chlorine dosing loop",
                "vendor_email": "siemens.tech@vendor.example",
                "ttl_minutes": 45,
            },
        )
        assert submit_res.status_code == 200, submit_res.text
        req = submit_res.json()
        assert req["status"] == "pending"
        assert req["approvals_required"] == 2
        assert req["vendor_email"] == "siemens.tech@vendor.example"
        assert req["ttl_minutes"] == 45
        assert req["issued_share_id"] == ""
        assert req["issued_verification_code"] == ""

        # 4. First approval (elena): still pending, no pass minted yet
        d1_res = client.post(
            f"/api/v1/jit/requests/{req['id']}/decide",
            headers=elena_headers,
            json={"approver": "elena", "decision": "approve"},
        )
        assert d1_res.status_code == 200, d1_res.text
        d1 = d1_res.json()
        assert d1["status"] == "pending"
        assert d1["issued_share_id"] == ""
        assert d1["issued_verification_code"] == ""

        # 5. Second approval (admin): transitions to approved & auto-mints vendor pass
        d2_res = client.post(
            f"/api/v1/jit/requests/{req['id']}/decide",
            headers=admin_headers,
            json={"approver": "admin", "decision": "approve"},
        )
        assert d2_res.status_code == 200, d2_res.text
        d2 = d2_res.json()
        assert d2["status"] == "approved"
        assert d2["issued_share_id"].startswith("shr_")
        assert len(d2["issued_verification_code"]) == 6

        # 6. Auto-minted share exists with ticket_ref and can be joined immediately
        share = state.single_use.get_guest_share(d2["issued_share_id"])
        assert share is not None
        assert share.session_id == "ast:water-wtp-hmi"
        assert share.vendor_email == "siemens.tech@vendor.example"
        assert share.ticket_ref == "WO-2026-9901"

        vendor_client = TestClient(app)
        join_res = vendor_client.post(
            "/api/v1/single-use/shares/join",
            json={
                "share_id": d2["issued_share_id"],
                "verification_code": d2["issued_verification_code"],
            },
        )
        assert join_res.status_code == 200, join_res.text
        guard = state.active_session_guards.get(f"vendor-{d2['issued_share_id']}")
        assert guard is not None
        assert guard.ticket_ref == "WO-2026-9901"


def test_vendor_share_session_emergency_stop_returns_410_and_guard_readonly_blocks_mutations() -> None:
    app, cfg = _make_app()
    admin_tok = issue_token(
        subject="admin",
        role="SystemAdmin",
        zones=["*"],
        mfa_verified=True,
        master_key_b64=cfg.master_key,
    )
    admin_headers = {"Authorization": f"Bearer {admin_tok}"}

    with TestClient(app) as client:
        state = app.state.airlock
        client.post(
            "/api/v1/assets",
            headers=admin_headers,
            json={
                "id": "ast:water-wtp-hmi",
                "node_id": "node-ot-scada",
                "name": "Water Treatment SCADA HMI",
                "zone": "ot-water-wtp",
                "address": "lab-water-wtp:8080",
                "gateway": "koko-ot-bastion",
                "protocols": ["HTTPS"],
                "platform": "SCADA HMI",
                "criticality": 90,
                "http_url": "http://lab-water-wtp:8080",
                "read_only": False,
            },
        )
        state.https_ot_proxy.forward = AsyncMock(
            return_value=SimpleNamespace(
                status_code=200,
                content_type="application/json",
                headers={},
                body=b'{"status":"ok"}',
            )
        )

        share = client.post(
            "/api/v1/single-use/shares",
            headers=admin_headers,
            json={
                "session_id": "ast:water-wtp-hmi",
                "host_username": "admin",
                "vendor_email": "hach.field@vendor.example",
                "ttl_seconds": 1800,
            },
        ).json()

        vendor_client = TestClient(app)
        join_res = vendor_client.post(
            "/api/v1/single-use/shares/join",
            json={
                "share_id": share["share_id"],
                "verification_code": share["verification_code"],
            },
        )
        assert join_res.status_code == 200, join_res.text

        guard_sid = f"vendor-{share['share_id']}"
        guard = state.active_session_guards[guard_sid]

        # 1. guard.read_only=True blocks mutating proxy calls with 403 even when asset.read_only=False
        guard.read_only = True
        get_ok = vendor_client.get("/api/v1/proxy/ot/ast:water-wtp-hmi/api/status")
        assert get_ok.status_code == 200, get_ok.text
        post_blocked = vendor_client.post(
            "/api/v1/proxy/ot/ast:water-wtp-hmi/api/control",
            json={"valve": "open"},
        )
        assert post_blocked.status_code == 403, post_blocked.text

        # 2. guard.phase == "EMERGENCY_STOP" makes /session return 410 Gone even if share.revoked is False
        guard.phase = "EMERGENCY_STOP"
        sess_res = vendor_client.get(f"/api/v1/single-use/shares/{share['share_id']}/session")
        assert sess_res.status_code == 410, sess_res.text
