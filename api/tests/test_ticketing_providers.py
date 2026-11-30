"""Tests for pluggable ITSM ticketing (Builtin, GitHub, Notion, Jira, ServiceNow) & OT break-glass."""  # noqa: E501

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from unittest.mock import AsyncMock, MagicMock, patch

from fastapi.testclient import TestClient

from onepam.core.config import AirlockSettings, generate_master_key
from onepam.core.factory import create_app
from onepam.workflows.ticketing import (
    AirlockBuiltinTicketProvider,
    GitHubIssuesTicketProvider,
    JiraTicketProvider,
    NotionTicketProvider,
    ServiceNowTicketProvider,
    build_ticket_provider,
    verify_with_ot_break_glass,
)


async def test_builtin_ticket_provider_and_routes() -> None:
    """Verify default built-in sovereign ticketing provider works end-to-end via API."""
    provider = AirlockBuiltinTicketProvider()
    rec = await provider.create_ticket(
        title="Relay protection check",
        requester="elena",
        asset_id="ast:scada-hmi",
        zone="ot-scada",
        reason="Quarterly substation relay calibration",
    )
    assert rec.ticket_ref.startswith("AIR-")
    ver = await provider.verify_ticket(rec.ticket_ref)
    assert ver.valid is True
    assert await provider.append_decision(rec.ticket_ref, decision="approved", approver="marcus")

    settings = AirlockSettings(
        allowed_hosts=["testserver", "localhost"],
        master_key=generate_master_key(),
    )
    with TestClient(create_app(settings=settings)) as client:
        created = client.post(
            "/api/v1/tickets",
            json={
                "title": "Substation Bay 4 Maintenance",
                "requester": "elena",
                "asset_id": "ast:scada-hmi",
                "zone": "ot-scada",
                "reason": "Inspect breaker timing",
            },
        )
        assert created.status_code == 200
        ref = created.json()["ticket_ref"]

        verified = client.get(f"/api/v1/tickets/{ref}/verify")
        assert verified.status_code == 200
        assert verified.json()["valid"] is True
        assert verified.json()["provider"] == "builtin"


async def test_github_notion_jira_and_servicenow_providers() -> None:
    """Verify GitHub Issues, Notion Free Plan, Jira, and ServiceNow adapters against mocked HTTP."""
    gh_resp = MagicMock()
    gh_resp.status_code = 200
    gh_resp.raise_for_status = MagicMock()
    gh_resp.json.return_value = {
        "number": 42,
        "state": "open",
        "title": "DERMS firmware upgrade window",
        "html_url": "https://github.com/eigenia/ot-changes/issues/42",
    }
    fake_http = AsyncMock()
    fake_http.__aenter__ = AsyncMock(return_value=fake_http)
    fake_http.__aexit__ = AsyncMock(return_value=False)
    fake_http.get = AsyncMock(return_value=gh_resp)
    fake_http.post = AsyncMock(return_value=gh_resp)

    with patch("onepam.workflows.ticketing.httpx.AsyncClient", return_value=fake_http):
        gh = GitHubIssuesTicketProvider(repo="eigenia/ot-changes", token="ghp_test")
        res = await gh.verify_ticket("GH-42")
        assert res.valid is True
        assert res.ticket_ref == "GH-42"
        assert await gh.append_decision("GH-42", decision="approved", approver="ops-lead") is True

        # Notion Free Plan query
        notion_resp = MagicMock()
        notion_resp.raise_for_status = MagicMock()
        notion_resp.json.return_value = {
            "results": [
                {
                    "url": "https://www.notion.so/Test-1234567890abcdef1234567890abcdef",
                    "properties": {
                        "Status": {"type": "status", "status": {"name": "In Progress"}},
                        "Name": {"type": "title", "title": [{"plain_text": "CHG-99 DERMS"}]},
                    },
                }
            ]
        }
        fake_http.post = AsyncMock(return_value=notion_resp)
        notion = NotionTicketProvider(token="secret_ntn", database_id="db-123")
        nres = await notion.verify_ticket("CHG-99")
        assert nres.valid is True
        assert nres.status == "In Progress"

        # Jira
        jira_resp = MagicMock()
        jira_resp.status_code = 200
        jira_resp.raise_for_status = MagicMock()
        jira_resp.json.return_value = {
            "key": "OT-108",
            "fields": {
                "summary": "Substation RTU patch",
                "status": {"name": "Approved", "statusCategory": {"key": "indeterminate"}},
            },
        }
        fake_http.get = AsyncMock(return_value=jira_resp)
        jira = JiraTicketProvider(base_url="https://jira.coop.example", token="jtok")
        jres = await jira.verify_ticket("OT-108")
        assert jres.valid is True

        # ServiceNow active vs outside maintenance window
        now = datetime.now(UTC)
        snow_ok = MagicMock()
        snow_ok.raise_for_status = MagicMock()
        snow_ok.json.return_value = {
            "result": [
                {
                    "sys_id": "abc123",
                    "number": "CHG003001",
                    "state": "-2",
                    "short_description": "Feeder automation tuning",
                    "start_date": (now - timedelta(hours=1)).isoformat(),
                    "end_date": (now + timedelta(hours=2)).isoformat(),
                }
            ]
        }
        fake_http.get = AsyncMock(return_value=snow_ok)
        snow = ServiceNowTicketProvider(base_url="https://coop.service-now.com", token="st")
        sres = await snow.verify_ticket("CHG003001")
        assert sres.valid is True
        assert sres.maintenance_window_active is True

        # Expired maintenance window must reject
        expired_end = (now - timedelta(minutes=5)).isoformat()
        snow_ok.json.return_value["result"][0]["end_date"] = expired_end
        sres_expired = await snow.verify_ticket("CHG003001")
        assert sres_expired.valid is False
        assert sres_expired.maintenance_window_active is False


async def test_ot_break_glass_fail_open_when_itsm_unreachable() -> None:
    """Verify OT zones allow emergency break-glass if external ITSM API is unreachable."""
    jira = JiraTicketProvider(base_url="https://jira.coop.example", token="jtok")
    with patch.object(jira, "verify_ticket", side_effect=ConnectionError("ITSM unreachable")):
        res = await verify_with_ot_break_glass(
            jira,
            ticket_ref="CHG-911",
            asset_id="ast:scada-hmi",
            zone="ot-scada",
            reason="Emergency substation feeder trip recovery",
            enforce=True,
        )
    assert res.valid is True
    assert res.break_glass_bypass is True
    assert res.status == "break_glass_bypass"


def test_ticket_provider_factory_routing() -> None:
    """Verify `build_ticket_provider` selects each configured provider class."""
    for name in ("builtin", "github", "notion", "jira", "servicenow"):
        cfg = AirlockSettings(master_key=generate_master_key(), ticket_provider=name)
        assert build_ticket_provider(cfg).name == name
