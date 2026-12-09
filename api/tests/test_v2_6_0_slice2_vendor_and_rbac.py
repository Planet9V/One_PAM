"""TDD tests for Slice 2: 8-role RBAC expansion, copilot:ask, and live Vendor Airlock."""

from __future__ import annotations

import base64
import os
from unittest.mock import AsyncMock

from fastapi.testclient import TestClient

from onepam.auth.rbac import ROLE_PERMISSIONS, has_permission
from onepam.auth.tokens import issue_token
from onepam.core.config import AirlockSettings
from onepam.core.factory import create_app


def _gen_key() -> str:
    return base64.urlsafe_b64encode(os.urandom(32)).decode("ascii")


def test_rbac_includes_all_operational_roles_and_copilot_permission() -> None:
    """All 8 internal roles + VendorGuest exist in ROLE_PERMISSIONS with least privilege."""
    expected_roles = {
        "SystemAdmin",
        "SecurityAuditor",
        "Approver",
        "Operator",
        "ReadOnly",
        "Dispatcher",
        "TechSupport",
        "Executive",
        "VendorGuest",
    }
    assert expected_roles.issubset(set(ROLE_PERMISSIONS.keys()))
    assert has_permission("Approver", "copilot:ask") is True
    assert has_permission("SecurityAuditor", "copilot:ask") is True
    assert has_permission("Dispatcher", "tickets:manage") is True
    assert has_permission("Executive", "audits:read") is True
    assert has_permission("VendorGuest", "sessions:connect") is True
    assert has_permission("VendorGuest", "vault:read") is False


def test_copilot_allows_non_operator_roles_and_vendor_join_mints_scoped_session() -> None:
    """Approver/Auditor can call copilot; vendor join sets HttpOnly cookie & resumes."""
    master_key = _gen_key()
    settings = AirlockSettings(
        allowed_hosts=["testserver", "localhost", "127.0.0.1"],
        master_key=master_key,
        auth_enforced=True,
        sandbox_fallback=True,
    )
    mock_search = AsyncMock()
    mock_search.list_sessions.return_value = []
    app = create_app(settings=settings, search_store=mock_search)

    with TestClient(app) as client:
        approver_tok = issue_token(
            subject="elena",
            role="Approver",
            zones=["*"],
            master_key_b64=master_key,
        )
        cop = client.post(
            "/api/v1/sentinel/copilot",
            headers={"Authorization": f"Bearer {approver_tok}"},
            json={"question": "SCADA PLC telemetry heartbeat", "zone": "ot-scada"},
        )
        assert cop.status_code == 200

        admin_tok = issue_token(
            subject="admin",
            role="SystemAdmin",
            zones=["*"],
            master_key_b64=master_key,
        )
        share_res = client.post(
            "/api/v1/single-use/shares",
            headers={"Authorization": f"Bearer {admin_tok}"},
            json={
                "session_id": "ast:scada-hmi",
                "host_username": "admin",
                "vendor_email": "oem@siemens.example",
                "ttl_seconds": 1800,
            },
        )
        assert share_res.status_code == 200
        share_id = share_res.json()["share_id"]
        pin = share_res.json()["verification_code"]

        join_res = client.post(
            "/api/v1/single-use/shares/join",
            json={"share_id": share_id, "verification_code": pin},
        )
        assert join_res.status_code == 200
        joined_body = join_res.json()
        assert joined_body["consumed"] is True
        assert joined_body["verification_code"] == ""
        assert "airlock_vendor_token" in join_res.cookies

        # Page refresh within TTL using the HttpOnly vendor cookie remains authorized
        sess_res = client.get(
            f"/api/v1/single-use/shares/{share_id}/session",
            cookies={"airlock_vendor_token": join_res.cookies["airlock_vendor_token"]},
        )
        assert sess_res.status_code == 200
        assert sess_res.json()["active"] is True
        assert sess_res.json()["share_id"] == share_id
