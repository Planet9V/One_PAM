"""TDD tests for Airlock v2.3.0 SCIM 2.0 provisioning and instant offboarding kill-switch."""

from __future__ import annotations

from fastapi.testclient import TestClient

from onepam.auth.tokens import issue_token
from onepam.core.config import AirlockSettings, generate_master_key
from onepam.core.factory import create_app
from onepam.sentinel.session_guard import SessionGuardStateMachine


def _make_settings() -> AirlockSettings:
    return AirlockSettings(
        allowed_hosts=["testserver", "localhost", "127.0.0.1"],
        master_key=generate_master_key(),
        auth_enforced=True,
        embed_base_url="",
        openbao_url="",
    )


def _admin_headers(settings: AirlockSettings) -> dict[str, str]:
    tok = issue_token(
        subject="admin",
        role="SystemAdmin",
        zones=["*"],
        master_key_b64=settings.master_key,
    )
    return {"Authorization": f"Bearer {tok}"}


def test_scim_v2_discovery_users_groups_and_instant_kill_switch() -> None:
    """Exercise SCIM 2.0 Users/Groups provisioning and instant JWT/JIT/session kill-switch."""
    settings = _make_settings()
    app = create_app(settings=settings)
    admin_hdrs = _admin_headers(settings)

    with TestClient(app) as client:
        # 1. RFC 7643 ServiceProviderConfig and Schemas discovery
        spc = client.get("/scim/v2/ServiceProviderConfig")
        assert spc.status_code == 200
        assert spc.json()["patch"]["supported"] is True

        schemas = client.get("/scim/v2/Schemas")
        assert schemas.status_code == 200
        assert schemas.json()["totalResults"] == 2

        # 2. Mint SCIM 2.0 provisioning bearer token
        tok_resp = client.post(
            "/api/v1/admin/scim/tokens",
            headers=admin_hdrs,
            json={"label": "Entra ID Provisioner"},
        )
        assert tok_resp.status_code == 200
        tok_data = tok_resp.json()
        scim_token_id = tok_data["token"]["id"]
        scim_hdrs = {"Authorization": f"Bearer {tok_data['bearer_token']}"}

        # 3. Create SCIM user j.smith and test filter query
        create_user = client.post(
            "/scim/v2/Users",
            headers=scim_hdrs,
            json={
                "userName": "j.smith",
                "externalId": "entra-obj-9001",
                "name": {"givenName": "Jane", "familyName": "Smith"},
                "active": True,
            },
        )
        assert create_user.status_code == 201
        scim_user = create_user.json()
        user_id = scim_user["id"]
        assert scim_user["active"] is True

        filtered = client.get(
            '/scim/v2/Users?filter=userName eq "j.smith"',
            headers=scim_hdrs,
        )
        assert filtered.status_code == 200
        assert filtered.json()["totalResults"] == 1
        assert filtered.json()["Resources"][0]["externalId"] == "entra-obj-9001"

        # 4. Configure SCIM group mapping & attach j.smith via PATCH /scim/v2/Groups
        grp_admin = client.post(
            "/api/v1/admin/scim/groups",
            headers=admin_hdrs,
            json={
                "display_name": "OT-Approvers",
                "mapped_role": "Approver",
                "mapped_zones": ["ot-scada", "ot-substation"],
                "members": [],
            },
        )
        assert grp_admin.status_code == 200
        group_id = grp_admin.json()["id"]

        patch_grp = client.patch(
            f"/scim/v2/Groups/{group_id}",
            headers=scim_hdrs,
            json={
                "Operations": [
                    {"op": "add", "path": "members", "value": [{"value": user_id}]}
                ]
            },
        )
        assert patch_grp.status_code == 200

        users_after_sync = client.get("/api/v1/auth/users", headers=admin_hdrs).json()
        synced_jsmith = [u for u in users_after_sync if u["username"] == "j.smith"][0]
        assert synced_jsmith["role"] == "Approver"
        assert "ot-substation" in synced_jsmith["zones"]

        # 5. Simulate active JWT, active JIT grant, and live session for j.smith
        jsmith_jwt = issue_token(
            subject="j.smith",
            role="Approver",
            zones=["ot-scada", "ot-substation"],
            master_key_b64=settings.master_key,
        )
        jsmith_hdrs = {"Authorization": f"Bearer {jsmith_jwt}"}
        assert client.get("/api/v1/assets", headers=jsmith_hdrs).status_code == 200

        wf_list = client.get("/api/v1/workflows", headers=admin_hdrs).json()
        asset_list = client.get("/api/v1/assets", headers=admin_hdrs).json()
        matched_wf = next(
            (w for w in wf_list if w["zone"] in (asset_list[0]["zone"], "*")),
            wf_list[0],
        )
        matched_asset = next(
            (a for a in asset_list if matched_wf["zone"] in (a["zone"], "*")),
            asset_list[0],
        )
        jit_resp = client.post(
            "/api/v1/jit/requests",
            headers=admin_hdrs,
            json={
                "requester": "j.smith",
                "asset_id": matched_asset["id"],
                "zone": matched_asset["zone"],
                "workflow_id": matched_wf["id"],
                "reason": "SCIM test maintenance window",
            },
        )
        assert jit_resp.status_code == 200, jit_resp.text
        jit_id = jit_resp.json()["id"]

        closer_called = {"count": 0}

        async def _mock_closer() -> None:
            closer_called["count"] += 1

        guard = SessionGuardStateMachine(
            session_id="sess-scim-99",
            zone="ot-scada",
            operator="j.smith",
        )
        state = app.state.airlock
        state.koko_active_sessions["koko-scim-1"] = {"user": "j.smith"}
        state.active_session_guards["sess-scim-99"] = guard
        state.active_session_closers["sess-scim-99"] = _mock_closer

        # 6. Trigger SCIM PATCH active=false -> immediate kill-switch!
        patch_deactivate = client.patch(
            f"/scim/v2/Users/{user_id}",
            headers=scim_hdrs,
            json={
                "Operations": [
                    {"op": "replace", "path": "active", "value": False},
                ]
            },
        )
        assert patch_deactivate.status_code == 200
        assert patch_deactivate.json()["active"] is False

        # Existing JWT rejected immediately (401)
        assert client.get("/api/v1/assets", headers=jsmith_hdrs).status_code == 401

        # JIT grant revoked
        jit_after = [
            r for r in state.workflow_store.list_requests() if r.id == jit_id
        ][0]
        assert jit_after.status == "revoked"

        # Active sessions killed + guard stopped
        assert "koko-scim-1" in state.koko_kill_queue
        assert guard.phase == "EMERGENCY_STOP"
        assert closer_called["count"] == 1

        # Audit chain recorded SCIM_USER_DEPROVISIONED
        audit_events = client.get("/api/v1/audits/events", headers=admin_hdrs).json()
        assert any(
            ev["action"] == "SCIM_USER_DEPROVISIONED" and ev["target"] == "j.smith"
            for ev in audit_events
        )

        # 7. Reactivate via PUT active=true, then test manual admin offboard and SCIM DELETE
        put_reactivate = client.put(
            f"/scim/v2/Users/{user_id}",
            headers=scim_hdrs,
            json={"active": True, "displayName": "Jane Smith-Updated"},
        )
        assert put_reactivate.status_code == 200
        assert put_reactivate.json()["active"] is True

        manual_offboard = client.post(
            "/api/v1/admin/scim/offboard/j.smith",
            headers=admin_hdrs,
        )
        assert manual_offboard.status_code == 200
        assert manual_offboard.json()["deactivated"] is True

        del_user = client.delete(f"/scim/v2/Users/{user_id}", headers=scim_hdrs)
        assert del_user.status_code == 204
        assert client.get(f"/scim/v2/Users/{user_id}", headers=scim_hdrs).status_code == 404

        # 8. Revoke SCIM bearer token -> subsequent SCIM call rejected
        del_tok = client.delete(
            f"/api/v1/admin/scim/tokens/{scim_token_id}",
            headers=admin_hdrs,
        )
        assert del_tok.status_code == 200
        assert client.get("/scim/v2/Users", headers=scim_hdrs).status_code == 401
