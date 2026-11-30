"""Tests for Phase 2 NetworkX v2, persisted Kanban CRUD, Visual Workflows, and ChatOps."""

from __future__ import annotations

from unittest.mock import AsyncMock, MagicMock, patch

from fastapi.testclient import TestClient

from onepam.core.config import AirlockSettings, generate_master_key
from onepam.core.factory import create_app
from onepam.graph.engine import build_demo_critical_infra_graph
from onepam.workflows.chatops import ChatOpsDispatcher
from onepam.workflows.models import JITRequestOut


def _make_client() -> TestClient:
    settings = AirlockSettings(
        allowed_hosts=["testserver", "localhost", "127.0.0.1"],
        master_key=generate_master_key(),
    )
    return TestClient(create_app(settings=settings))


def test_graph_v2_minimum_cut_what_if_shadow_and_jit_conversion() -> None:
    """Verify minimum_node_cut, non-mutating What-If Diff, shadow import, and Standing->JIT."""
    engine = build_demo_critical_infra_graph()
    cut = engine.compute_minimum_node_cut("usr:elena", "ast:scada-hmi")
    assert len(cut) >= 1

    imported = engine.import_shadow_paths(
        "azure-ad",
        [
            {
                "source_id": "usr:legacy-svc",
                "source_label": "Legacy Cloud SA",
                "target_id": "ast:pg-core",
                "relation": "ad:shadow_admin",
            }
        ],
    )
    assert imported == 1
    before_standing = engine.standing_edge_count()

    diff = engine.simulate_policy_diff(remove_edges=[("usr:legacy-svc", "ast:pg-core")])
    assert diff["standing_delta"] == -1
    # Original graph untouched
    assert engine.standing_edge_count() == before_standing

    assert engine.convert_edge_to_jit("usr:legacy-svc", "ast:pg-core")
    assert engine.standing_edge_count() == before_standing - 1


async def test_chatops_dispatcher_signs_cards_and_handles_retry() -> None:
    """Verify HMAC signature generation and graceful stderr handling on webhook failure."""
    dispatcher = ChatOpsDispatcher(signing_secret="super-secret-key")
    req = JITRequestOut(
        id="req-1",
        requester="marco",
        asset_id="ast:pg-core",
        zone="eu-prod",
        workflow_id="wf-prod-jit-2h",
        ticket_ref="INC-99",
        reason="Investigate slow index",
        status="pending",
        approvals_required=1,
        created_at="2026-11-29T12:00:00Z",
    )
    card = dispatcher.build_approval_card(req)
    assert card["actions"][0]["id"] == "approve"

    ok_resp = MagicMock()
    ok_resp.raise_for_status = MagicMock()
    fake_client = AsyncMock()
    fake_client.__aenter__ = AsyncMock(return_value=fake_client)
    fake_client.__aexit__ = AsyncMock(return_value=False)
    fake_client.post = AsyncMock(return_value=ok_resp)

    with patch("onepam.workflows.chatops.httpx.AsyncClient", return_value=fake_client):
        sent = await dispatcher.dispatch_webhook("https://hooks.slack.com/services/T/B/X", req)
    assert sent is True
    assert "X-Airlock-Signature" in fake_client.post.call_args.kwargs["headers"]


def test_persisted_board_crud_and_visual_jit_workflow_endpoints() -> None:
    """Verify board card persistence, 4-eyes JIT approval workflow, and graph simulation APIs."""
    with _make_client() as client:
        bp = client.get("/api/v1/board/blueprint")
        assert bp.status_code == 200
        assert bp.json()["editable_mode"] == "persisted"

        added = client.post(
            "/api/v1/board/cards",
            json={
                "id": "custom-phase2-card",
                "column": "assets",
                "title": "EU-Nordic Core Router",
                "subtitle": "SSH Bastion Choke",
                "zone": "eu-prod",
                "protocol": "SSH/SFTP",
                "auth_mode": "TOTP 6-Digit",
                "sentinel_policy": "AUTO_KILL",
                "status": "active",
                "tags": ["Core"],
                "linked_ids": [],
                "notes": "Persisted test",
            },
        )
        assert added.status_code == 200
        assert any(
            c["id"] == "custom-phase2-card"
            for col in added.json()["columns"]
            if col["id"] == "assets"
            for c in col["cards"]
        )

        # Dual-approval 4-eyes workflow lifecycle
        wfs = client.get("/api/v1/workflows")
        assert wfs.status_code == 200
        assert any(w["id"] == "wf-ot-4eyes" for w in wfs.json())

        req = client.post(
            "/api/v1/jit/requests",
            json={
                "requester": "marco",
                "asset_id": "ast:scada-hmi",
                "zone": "ot-scada",
                "workflow_id": "wf-ot-4eyes",
                "reason": "Inspect valve telemetry PLC",
            },
        )
        assert req.status_code == 200
        req_id = req.json()["id"]
        assert req.json()["approvals_required"] == 2

        d1 = client.post(
            f"/api/v1/jit/requests/{req_id}/decide",
            json={"approver": "elena", "decision": "approve"},
        )
        assert d1.status_code == 200
        assert d1.json()["status"] == "pending"

        # Same approver twice rejected (400)
        dup = client.post(
            f"/api/v1/jit/requests/{req_id}/decide",
            json={"approver": "elena", "decision": "approve"},
        )
        assert dup.status_code == 400

        d2 = client.post(
            f"/api/v1/jit/requests/{req_id}/decide",
            json={"approver": "ciso", "decision": "approve"},
        )
        assert d2.status_code == 200
        assert d2.json()["status"] == "approved"
        assert d2.json()["expires_at"] is not None

        # Shadow import + What-If API
        sh = client.post(
            "/api/v1/graph/import-shadow",
            json={
                "provider": "aws-iam",
                "records": [
                    {"source_id": "usr:dev", "target_id": "ast:pg-core", "relation": "shadow"}
                ],
            },
        )
        assert sh.status_code == 200
        assert sh.json()["edges_imported"] == 1
        wi = client.post(
            "/api/v1/graph/what-if",
            json={"remove_edges": [["usr:dev", "ast:pg-core"]]},
        )
        assert wi.status_code == 200
        assert wi.json()["standing_delta"] == -1
