"""Tests verifying external vendor /single-use/shares public access & rate limiting."""

from __future__ import annotations

from unittest.mock import AsyncMock

from fastapi.testclient import TestClient

from onepam.core.config import AirlockSettings, generate_master_key
from onepam.core.factory import create_app


def test_public_vendor_share_join_under_auth_enforced_and_rate_limit() -> None:
    """When AIRLOCK_AUTH_ENFORCED=true, share issue requires auth but vendor status/join work."""
    settings = AirlockSettings(
        allowed_hosts=["testserver", "localhost", "127.0.0.1"],
        master_key=generate_master_key(),
        auth_enforced=True,
        bootstrap_admin_username="admin",
        bootstrap_admin_password="AirlockAdmin!2026",
    )
    app = create_app(settings=settings, search_store=AsyncMock())

    client = TestClient(app)
    with client:
        # Unauthenticated creation must still fail with 401
        unauth_create = client.post(
            "/api/v1/single-use/shares",
            json={"session_id": "ast:scada-hmi", "vendor_email": "oem@vendor.com"},
        )
        assert unauth_create.status_code == 401

        # Sign in as admin to issue a valid share link + 6-digit PIN
        login_res = client.post(
            "/api/v1/auth/login",
            json={"username": "admin", "password": "AirlockAdmin!2026"},
        )
        assert login_res.status_code == 200

        issued = client.post(
            "/api/v1/single-use/shares",
            json={"session_id": "ast:scada-hmi", "vendor_email": "oem@vendor.com"},
        )
        assert issued.status_code == 200
        share_id = issued.json()["share_id"]
        code = issued.json()["verification_code"]

        # Log out so subsequent vendor calls have NO session cookie
        client.post("/api/v1/auth/logout")
        client.cookies.clear()

        status_res = client.get(f"/api/v1/single-use/shares/{share_id}")
        assert status_res.status_code == 200
        assert status_res.json()["vendor_email"] == "oem@vendor.com"
        assert "verification_code" not in status_res.json()

        # 5 wrong attempts trigger HTTP 429 rate limit
        for _ in range(5):
            bad = client.post(
                "/api/v1/single-use/shares/join",
                json={"share_id": share_id, "verification_code": "000000"},
            )
            assert bad.status_code == 410

        locked = client.post(
            "/api/v1/single-use/shares/join",
            json={"share_id": share_id, "verification_code": code},
        )
        assert locked.status_code == 429

    # Fresh unauthenticated test verifying valid 6-digit join works directly
    app2 = create_app(settings=settings, search_store=AsyncMock())
    client2 = TestClient(app2)
    with client2:
        assert (
            client2.post(
                "/api/v1/auth/login",
                json={"username": "admin", "password": "AirlockAdmin!2026"},
            ).status_code
            == 200
        )
        issued2 = client2.post(
            "/api/v1/single-use/shares",
            json={"session_id": "ast:scada-hmi", "vendor_email": "oem2@vendor.com"},
        ).json()
        client2.cookies.clear()

        ok_join = client2.post(
            "/api/v1/single-use/shares/join",
            json={
                "share_id": issued2["share_id"],
                "verification_code": issued2["verification_code"],
            },
        )
        assert ok_join.status_code == 200
        assert ok_join.json()["consumed"] is True
