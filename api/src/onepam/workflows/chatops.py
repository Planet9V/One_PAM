"""Signed Slack Block Kit / Microsoft Teams / Webhook ChatOps dispatcher."""

from __future__ import annotations

import hashlib
import hmac
import json
from typing import Any

import httpx

from onepam.core.logging import get_logger
from onepam.core.retry import async_retry
from onepam.workflows.models import JITRequestOut

_logger = get_logger(__name__)


class ChatOpsDispatcher:
    """Builds and sends signed 1-click approve/deny cards to Slack, Teams, or Webhooks."""

    def __init__(self, *, signing_secret: str, verify_ssl: bool = True) -> None:
        self._signing_secret = signing_secret.encode("utf-8")
        self.verify_ssl = verify_ssl

    def sign_body(self, body: bytes) -> str:
        """Compute HMAC-SHA256 webhook signature header value."""
        digest = hmac.new(self._signing_secret, body, hashlib.sha256).hexdigest()
        return f"sha256={digest}"

    def build_approval_card(
        self,
        request: JITRequestOut,
        *,
        target_url: str = "",
    ) -> dict[str, Any]:
        """Generate structured Slack Block Kit, Teams Adaptive Card, or generic JSON payload."""
        lower_url = target_url.lower()
        ticket_label = request.ticket_ref or "None"
        summary_text = (
            f"Eigenia Airlock · Approval Needed: {request.requester} -> "
            f"{request.asset_id} ({request.zone}) · Ticket: {ticket_label}"
        )
        if "hooks.slack.com" in lower_url:
            return {
                "text": summary_text,
                "blocks": [
                    {
                        "type": "header",
                        "text": {
                            "type": "plain_text",
                            "text": f"Access Approval Needed: {request.asset_id}",
                        },
                    },
                    {
                        "type": "section",
                        "fields": [
                            {"type": "mrkdwn", "text": f"*Requester:*\n{request.requester}"},
                            {"type": "mrkdwn", "text": f"*Zone:*\n{request.zone}"},
                            {"type": "mrkdwn", "text": f"*Ticket:*\n{ticket_label}"},
                            {
                                "type": "mrkdwn",
                                "text": (
                                    f"*Approvals:*\n"
                                    f"{len(request.approvers)}/{request.approvals_required}"
                                ),
                            },
                        ],
                    },
                    {
                        "type": "section",
                        "text": {"type": "mrkdwn", "text": f"*Reason:* {request.reason}"},
                    },
                ],
            }
        if "webhook.office.com" in lower_url or "logic.azure.com" in lower_url:
            return {
                "type": "message",
                "attachments": [
                    {
                        "contentType": "application/vnd.microsoft.card.adaptive",
                        "content": {
                            "$schema": "http://adaptivecards.io/schemas/adaptive-card.json",
                            "type": "AdaptiveCard",
                            "version": "1.4",
                            "body": [
                                {
                                    "type": "TextBlock",
                                    "size": "Medium",
                                    "weight": "Bolder",
                                    "text": (
                                        "Eigenia Airlock · Access Request "
                                        f"({request.asset_id})"
                                    ),
                                },
                                {
                                    "type": "FactSet",
                                    "facts": [
                                        {"title": "Requester", "value": request.requester},
                                        {"title": "Zone", "value": request.zone},
                                        {"title": "Ticket", "value": ticket_label},
                                        {"title": "Reason", "value": request.reason},
                                    ],
                                },
                            ],
                        },
                    }
                ],
            }
        return {
            "brand": "Eigenia Airlock",
            "title": f"JIT Access Request · {request.asset_id} ({request.zone})",
            "requester": request.requester,
            "ticket": request.ticket_ref,
            "reason": request.reason,
            "approvals_progress": f"{len(request.approvers)}/{request.approvals_required}",
            "actions": [
                {"id": "approve", "style": "primary", "request_id": request.id},
                {"id": "deny", "style": "danger", "request_id": request.id},
            ],
        }

    async def dispatch_webhook(self, url: str, request: JITRequestOut) -> bool:
        """POST signed approval card to external Slack/Teams/SIEM webhook with 3x retry."""
        payload = self.build_approval_card(request, target_url=url)
        raw = json.dumps(payload, separators=(",", ":")).encode("utf-8")
        headers = {
            "Content-Type": "application/json",
            "X-Airlock-Signature": self.sign_body(raw),
        }

        async def _send() -> None:
            async with httpx.AsyncClient(timeout=5.0, verify=self.verify_ssl) as client:
                resp = await client.post(url, content=raw, headers=headers)
                resp.raise_for_status()

        try:
            await async_retry(_send, max_attempts=3, operation_name="chatops_webhook")
            return True
        except Exception as exc:  # noqa: BLE001
            _logger.warning(f"[onepam-api] ChatOps webhook dispatch failed: {exc}")
            return False

    async def dispatch_session_alert(
        self,
        url: str,
        *,
        session_id: str,
        operator: str,
        zone: str,
        phase: str,
        reason: str,
        countdown_sec: int = 0,
    ) -> bool:
        """Send signed OT dual-warning / soft-exit / freeze notice to authorizers."""
        if not url.strip():
            return False
        payload = {
            "brand": "Eigenia Airlock",
            "title": f"OT Session Guard ({phase}) · {session_id} [{zone}]",
            "session_id": session_id,
            "operator": operator,
            "zone": zone,
            "phase": phase,
            "countdown_sec": countdown_sec,
            "reason": reason,
            "actions": [
                {"id": "pause_exit", "style": "primary", "session_id": session_id},
                {"id": "unlock", "style": "default", "session_id": session_id},
                {"id": "emergency_stop", "style": "danger", "session_id": session_id},
            ],
        }
        raw = json.dumps(payload, separators=(",", ":")).encode("utf-8")
        headers = {
            "Content-Type": "application/json",
            "X-Airlock-Signature": self.sign_body(raw),
        }

        async def _send() -> None:
            async with httpx.AsyncClient(timeout=5.0, verify=self.verify_ssl) as client:
                resp = await client.post(url, content=raw, headers=headers)
                resp.raise_for_status()

        try:
            await async_retry(_send, max_attempts=3, operation_name="chatops_session_alert")
            return True
        except Exception as exc:  # noqa: BLE001
            _logger.warning(f"[onepam-api] ChatOps session alert failed: {exc}")
            return False
