"""TDD tests for Slice 1: persistent PG18 ticketing, email bus, and ChatOps formatting."""

from __future__ import annotations

import base64
import os
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi.testclient import TestClient

from onepam.core.config import AirlockSettings
from onepam.core.factory import create_app
from onepam.notifications.service import NotificationService  # expected new module
from onepam.workflows.chatops import ChatOpsDispatcher
from onepam.workflows.models import JITRequestOut


def _gen_key() -> str:
    return base64.urlsafe_b64encode(os.urandom(32)).decode("ascii")


def _make_client(**setting_overrides: object) -> TestClient:
    settings = AirlockSettings(
        allowed_hosts=["testserver", "localhost", "127.0.0.1"],
        master_key=_gen_key(),
        auth_enforced=False,
        sandbox_fallback=True,
        **setting_overrides,  # type: ignore[arg-type]
    )
    mock_search = AsyncMock()
    mock_search.list_sessions.return_value = []
    app = create_app(settings=settings, search_store=mock_search)
    return TestClient(app)


@pytest.mark.asyncio
async def test_notification_service_disabled_logs_explicit_not_configured_and_omits_pin() -> None:
    """When email is disabled, delivery returns not_configured; vendor emails omit PIN."""
    svc = NotificationService(provider="disabled", email_from="airlock@eigenia.nl")
    res = await svc.notify_vendor_pass_issued(
        vendor_email="vendor@siemens.example",
        host_username="elena",
        target_system="ast:scada-hmi",
        share_url="https://airlock.eigenia.nl/share/shr_123",
        verification_code="654321",
        ttl_seconds=1800,
    )
    assert res.status == "not_configured"
    assert res.recipient == "vendor@siemens.example"
    assert "654321" not in res.preview_text
    assert "out-of-band" in res.preview_text.lower() or "6-digit" in res.preview_text.lower()
    assert len(svc.list_recent_deliveries()) == 1


@pytest.mark.asyncio
async def test_notification_service_smtp_uses_stdlib_smtplib_cleanly() -> None:
    """SMTP delivery sends MIME email via smtplib.SMTP in a thread without new dependencies."""
    svc = NotificationService(
        provider="smtp",
        email_from="airlock@eigenia.nl",
        smtp_host="smtp.eigenia.internal",
        smtp_port=587,
        smtp_username="mailer",
        smtp_password="secret",
        smtp_use_tls=True,
    )
    fake_smtp = MagicMock()
    fake_smtp.__enter__ = MagicMock(return_value=fake_smtp)
    fake_smtp.__exit__ = MagicMock(return_value=False)

    with patch("onepam.notifications.service.smtplib.SMTP", return_value=fake_smtp) as smtp_cls:
        res = await svc.send_email(
            to_email="approver@eigenia.nl",
            subject="Approval needed: WO-1088",
            body_text="Please review WO-1088 in Eigenia Airlock.",
        )

    assert res.status == "sent"
    assert res.provider == "smtp"
    smtp_cls.assert_called_once()
    fake_smtp.starttls.assert_called_once()
    fake_smtp.login.assert_called_once_with("mailer", "secret")
    fake_smtp.send_message.assert_called_once()


def test_chatops_dispatcher_formats_slack_blocks_and_teams_cards() -> None:
    """ChatOpsDispatcher formats native Slack Block Kit and Teams Adaptive Card payloads."""
    dispatcher = ChatOpsDispatcher(signing_secret=_gen_key())
    req = JITRequestOut(
        id="req-1",
        requester="elena",
        asset_id="ast-lab-rtac",
        zone="ot-scada",
        workflow_id="wf-ot-4eyes",
        ticket_ref="WO-1088",
        reason="Relay calibration",
        status="pending",
        approvals_required=2,
        approvers=[],
        created_at="2026-12-08T00:00:00Z",
    )

    slack_payload = dispatcher.build_approval_card(req, target_url="https://hooks.slack.com/services/T/B/X")
    assert "text" in slack_payload
    assert isinstance(slack_payload.get("blocks"), list)

    teams_payload = dispatcher.build_approval_card(req, target_url="https://contoso.webhook.office.com/webhookb2/123")
    assert teams_payload.get("type") == "message"
    assert isinstance(teams_payload.get("attachments"), list)


def test_ticket_list_create_close_and_notification_test_routes() -> None:
    """Verify GET/POST /tickets, /close, /admin/itsm/test, and /admin/notifications/test."""
    with _make_client() as client:
        created = client.post(
            "/api/v1/tickets",
            json={
                "title": "Substation North feeder relay check",
                "requester": "elena",
                "asset_id": "ast-lab-rtac",
                "zone": "ot-scada",
                "reason": "Inspect relay trip curve",
            },
        )
        assert created.status_code == 200
        ref = created.json()["ticket_ref"]

        listed = client.get("/api/v1/tickets")
        assert listed.status_code == 200
        refs = [t["ticket_ref"] for t in listed.json()]
        assert ref in refs

        closed = client.post(
            f"/api/v1/tickets/{ref}/close",
            json={"comment": "Work completed safely", "session_summary": "0 blocked commands"},
        )
        assert closed.status_code == 200
        assert closed.json()["status"] == "closed"

        verify_closed = client.get(f"/api/v1/tickets/{ref}/verify")
        assert verify_closed.status_code == 200
        assert verify_closed.json()["valid"] is False

        itsm_test = client.post("/api/v1/admin/itsm/test")
        assert itsm_test.status_code == 200
        assert itsm_test.json()["ok"] is True

        email_test = client.post(
            "/api/v1/admin/notifications/test",
            json={"to_email": "ops@eigenia.nl"},
        )
        assert email_test.status_code == 200
        assert email_test.json()["status"] in {"not_configured", "sent"}

        alerts = client.get("/api/v1/sessions/alerts")
        assert alerts.status_code == 200
        assert isinstance(alerts.json(), list)
