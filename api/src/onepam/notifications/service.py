"""Zero-dependency SMTP / Resend / SendGrid email delivery and audit log."""

from __future__ import annotations

import asyncio
import smtplib
import ssl
import uuid
from datetime import UTC, datetime
from email.message import EmailMessage
from typing import Any

import httpx
from pydantic import BaseModel, Field

from onepam.core.logging import get_logger

_logger = get_logger(__name__)


class DeliveryResult(BaseModel):
    """Explicit result of an outbound email notification attempt."""

    delivery_id: str = Field(default_factory=lambda: f"ntf_{uuid.uuid4().hex[:10]}")
    channel: str = "email"
    provider: str = "disabled"
    recipient: str
    subject: str
    status: str  # "sent" | "not_configured" | "failed"
    detail: str = ""
    preview_text: str = ""
    created_at: str = Field(default_factory=lambda: datetime.now(UTC).isoformat())

    @property
    def delivered(self) -> bool:
        """Return True when the outbound notification provider confirmed delivery."""
        return self.status == "sent"


class NotificationService:
    """Zero-dependency outbound notification bus using stdlib ``smtplib`` and ``httpx``."""

    def __init__(
        self,
        *,
        provider: str = "disabled",
        email_from: str = "airlock@eigenia.nl",
        smtp_host: str = "",
        smtp_port: int = 587,
        smtp_username: str = "",
        smtp_password: str = "",
        smtp_use_tls: bool = True,
        email_api_key: str = "",
        ntfy_enabled: bool = False,
        ntfy_url: str = "http://ntfy:80",
        ntfy_topic: str = "airlock-ops",
        ntfy_token: str = "",
        ntfy_priority: str = "high",
        verify_ssl: bool = True,
        extra_ca_pems: list[str] | None = None,
    ) -> None:
        self.provider = (provider or "disabled").strip().lower()
        self.email_from = (email_from or "airlock@eigenia.nl").strip()
        self.smtp_host = smtp_host.strip()
        self.smtp_port = int(smtp_port or 587)
        self.smtp_username = smtp_username.strip()
        self.smtp_password = smtp_password
        self.smtp_use_tls = bool(smtp_use_tls)
        self.email_api_key = email_api_key.strip()
        self.ntfy_enabled = bool(ntfy_enabled)
        self.ntfy_url = (ntfy_url or "http://ntfy:80").strip().rstrip("/")
        self.ntfy_topic = (ntfy_topic or "airlock-ops").strip().strip("/")
        self.ntfy_token = (ntfy_token or "").strip()
        self.ntfy_priority = (ntfy_priority or "high").strip().lower()
        self.verify_ssl = bool(verify_ssl)
        self.extra_ca_pems = list(extra_ca_pems or [])
        self._deliveries: list[DeliveryResult] = []

    def configure_from_settings(self, cfg: Any, *, extra_ca_pems: list[str] | None = None) -> None:
        """Hot-reload mail and self-hosted ntfy push parameters from live ``AirlockSettings``."""
        self.provider = (getattr(cfg, "email_provider", "disabled") or "disabled").strip().lower()
        raw_from = getattr(cfg, "email_from", "airlock@eigenia.nl") or "airlock@eigenia.nl"
        self.email_from = raw_from.strip()
        self.smtp_host = (getattr(cfg, "smtp_host", "") or "").strip()
        self.smtp_port = int(getattr(cfg, "smtp_port", 587) or 587)
        self.smtp_username = (getattr(cfg, "smtp_username", "") or "").strip()
        self.smtp_password = str(getattr(cfg, "smtp_password", "") or "")
        self.smtp_use_tls = bool(getattr(cfg, "smtp_use_tls", True))
        self.email_api_key = (getattr(cfg, "email_api_key", "") or "").strip()
        self.ntfy_enabled = bool(getattr(cfg, "ntfy_enabled", False))
        self.ntfy_url = (getattr(cfg, "ntfy_url", "http://ntfy:80") or "http://ntfy:80").strip().rstrip("/")
        self.ntfy_topic = (getattr(cfg, "ntfy_topic", "airlock-ops") or "airlock-ops").strip().strip("/")
        self.ntfy_token = (getattr(cfg, "ntfy_token", "") or "").strip()
        self.ntfy_priority = (getattr(cfg, "ntfy_priority", "high") or "high").strip().lower()
        self.verify_ssl = bool(getattr(cfg, "verify_ssl", True))
        if extra_ca_pems is not None:
            self.extra_ca_pems = list(extra_ca_pems)

    def _record(self, result: DeliveryResult) -> DeliveryResult:
        self._deliveries.insert(0, result)
        self._deliveries = self._deliveries[:100]
        return result

    def list_recent_deliveries(self, limit: int = 25) -> list[DeliveryResult]:
        """Return recent outbound email delivery attempts newest first."""
        return self._deliveries[:limit]

    def _build_ssl_context(self) -> ssl.SSLContext:
        ctx = ssl.create_default_context()
        for pem in self.extra_ca_pems:
            if pem.strip():
                ctx.load_verify_locations(cadata=pem)
        if not self.verify_ssl:
            ctx.check_hostname = False
            ctx.verify_mode = ssl.CERT_NONE
        return ctx

    def _send_smtp_sync(self, to_email: str, subject: str, body_text: str) -> None:
        msg = EmailMessage()
        msg["From"] = self.email_from
        msg["To"] = to_email
        msg["Subject"] = subject
        msg.set_content(body_text)

        ssl_ctx = self._build_ssl_context()
        if self.smtp_port == 465 and self.smtp_use_tls:
            with smtplib.SMTP_SSL(
                self.smtp_host, self.smtp_port, timeout=8, context=ssl_ctx
            ) as server:
                if self.smtp_username:
                    server.login(self.smtp_username, self.smtp_password)
                server.send_message(msg)
        else:
            with smtplib.SMTP(self.smtp_host, self.smtp_port, timeout=8) as server:
                if self.smtp_use_tls:
                    server.starttls(context=ssl_ctx)
                if self.smtp_username:
                    server.login(self.smtp_username, self.smtp_password)
                server.send_message(msg)

    async def send_email(self, *, to_email: str, subject: str, body_text: str) -> DeliveryResult:
        """Send an email using the configured provider or record ``not_configured`` explicitly."""
        recipient = to_email.strip()
        preview = body_text[:280]
        if not recipient:
            return self._record(
                DeliveryResult(
                    provider=self.provider,
                    recipient="(none)",
                    subject=subject,
                    status="failed",
                    detail="No recipient email address provided",
                    preview_text=preview,
                )
            )

        if self.provider == "disabled":
            return self._record(
                DeliveryResult(
                    provider="disabled",
                    recipient=recipient,
                    subject=subject,
                    status="not_configured",
                    detail=(
                        "Email provider is set to 'disabled' in Settings -> Email & Notifications."
                    ),
                    preview_text=preview,
                )
            )

        if self.provider == "smtp":
            if not self.smtp_host:
                return self._record(
                    DeliveryResult(
                        provider="smtp",
                        recipient=recipient,
                        subject=subject,
                        status="not_configured",
                        detail="SMTP host is not configured.",
                        preview_text=preview,
                    )
                )
            try:
                await asyncio.to_thread(self._send_smtp_sync, recipient, subject, body_text)
                return self._record(
                    DeliveryResult(
                        provider="smtp",
                        recipient=recipient,
                        subject=subject,
                        status="sent",
                        detail=f"Sent via {self.smtp_host}:{self.smtp_port}",
                        preview_text=preview,
                    )
                )
            except Exception as exc:  # noqa: BLE001
                _logger.warning(f"[onepam-email] SMTP delivery failed: {exc}")
                return self._record(
                    DeliveryResult(
                        provider="smtp",
                        recipient=recipient,
                        subject=subject,
                        status="failed",
                        detail=str(exc),
                        preview_text=preview,
                    )
                )

        if self.provider == "resend":
            if not self.email_api_key:
                return self._record(
                    DeliveryResult(
                        provider="resend",
                        recipient=recipient,
                        subject=subject,
                        status="not_configured",
                        detail="Resend API key is not configured.",
                        preview_text=preview,
                    )
                )
            try:
                async with httpx.AsyncClient(timeout=8.0, verify=self.verify_ssl) as client:
                    resp = await client.post(
                        "https://api.resend.com/emails",
                        headers={"Authorization": f"Bearer {self.email_api_key}"},
                        json={
                            "from": self.email_from,
                            "to": [recipient],
                            "subject": subject,
                            "text": body_text,
                        },
                    )
                    resp.raise_for_status()
                return self._record(
                    DeliveryResult(
                        provider="resend",
                        recipient=recipient,
                        subject=subject,
                        status="sent",
                        detail="Sent via Resend API",
                        preview_text=preview,
                    )
                )
            except Exception as exc:  # noqa: BLE001
                _logger.warning(f"[onepam-email] Resend delivery failed: {exc}")
                return self._record(
                    DeliveryResult(
                        provider="resend",
                        recipient=recipient,
                        subject=subject,
                        status="failed",
                        detail=str(exc),
                        preview_text=preview,
                    )
                )

        if self.provider == "sendgrid":
            if not self.email_api_key:
                return self._record(
                    DeliveryResult(
                        provider="sendgrid",
                        recipient=recipient,
                        subject=subject,
                        status="not_configured",
                        detail="SendGrid API key is not configured.",
                        preview_text=preview,
                    )
                )
            try:
                async with httpx.AsyncClient(timeout=8.0, verify=self.verify_ssl) as client:
                    resp = await client.post(
                        "https://api.sendgrid.com/v3/mail/send",
                        headers={"Authorization": f"Bearer {self.email_api_key}"},
                        json={
                            "personalizations": [{"to": [{"email": recipient}]}],
                            "from": {"email": self.email_from},
                            "subject": subject,
                            "content": [{"type": "text/plain", "value": body_text}],
                        },
                    )
                    resp.raise_for_status()
                return self._record(
                    DeliveryResult(
                        provider="sendgrid",
                        recipient=recipient,
                        subject=subject,
                        status="sent",
                        detail="Sent via SendGrid API",
                        preview_text=preview,
                    )
                )
            except Exception as exc:  # noqa: BLE001
                _logger.warning(f"[onepam-email] SendGrid delivery failed: {exc}")
                return self._record(
                    DeliveryResult(
                        provider="sendgrid",
                        recipient=recipient,
                        subject=subject,
                        status="failed",
                        detail=str(exc),
                        preview_text=preview,
                    )
                )

        return self._record(
            DeliveryResult(
                provider=self.provider,
                recipient=recipient,
                subject=subject,
                status="failed",
                detail=f"Unsupported email provider '{self.provider}'",
                preview_text=preview,
            )
        )

    async def send_ntfy_push(
        self,
        *,
        title: str,
        message: str,
        priority: str | None = None,
        tags: list[str] | None = None,
        click_url: str = "",
        actions: list[str] | None = None,
        topic: str | None = None,
        force: bool = False,
    ) -> DeliveryResult:
        """Publish a mobile push notification to the self-hosted ``ntfy`` Docker server."""
        target_topic = (topic or self.ntfy_topic or "airlock-ops").strip().strip("/")
        preview = message[:280]
        if not self.ntfy_enabled and not force:
            return self._record(
                DeliveryResult(
                    channel="ntfy",
                    provider="ntfy",
                    recipient=target_topic,
                    subject=title,
                    status="not_configured",
                    detail="Self-hosted ntfy push is disabled in Settings -> Email & Mobile Push.",
                    preview_text=preview,
                )
            )
        if not self.ntfy_url:
            return self._record(
                DeliveryResult(
                    channel="ntfy",
                    provider="ntfy",
                    recipient=target_topic,
                    subject=title,
                    status="not_configured",
                    detail="Self-hosted ntfy server URL is not configured.",
                    preview_text=preview,
                )
            )

        resolved_prio = (priority or self.ntfy_priority or "high").strip().lower()
        if resolved_prio not in {"min", "low", "default", "high", "urgent", "1", "2", "3", "4", "5"}:
            resolved_prio = "high"
        headers: dict[str, str] = {
            "Title": title[:160],
            "Priority": resolved_prio,
        }
        if tags:
            headers["Tags"] = ",".join(t.strip() for t in tags if t.strip())
        if click_url.strip():
            headers["Click"] = click_url.strip()
        if actions:
            headers["Actions"] = "; ".join(a.strip() for a in actions if a.strip())
        if self.ntfy_token:
            headers["Authorization"] = f"Bearer {self.ntfy_token}"

        endpoint = f"{self.ntfy_url}/{target_topic}"
        try:
            async with httpx.AsyncClient(timeout=5.0, verify=self.verify_ssl) as client:
                resp = await client.post(
                    endpoint,
                    content=message.encode("utf-8"),
                    headers=headers,
                )
                resp.raise_for_status()
            return self._record(
                DeliveryResult(
                    channel="ntfy",
                    provider="ntfy",
                    recipient=target_topic,
                    subject=title,
                    status="sent",
                    detail=f"Pushed to {endpoint} (priority={resolved_prio})",
                    preview_text=preview,
                )
            )
        except Exception as exc:  # noqa: BLE001
            _logger.warning(f"[onepam-ntfy] Push delivery failed to {endpoint}: {exc}")
            return self._record(
                DeliveryResult(
                    channel="ntfy",
                    provider="ntfy",
                    recipient=target_topic,
                    subject=title,
                    status="failed",
                    detail=str(exc),
                    preview_text=preview,
                )
            )

    async def notify_soft_freeze_alert(
        self,
        *,
        session_id: str,
        asset_name: str,
        operator: str,
        reason: str,
        review_url: str = "",
    ) -> DeliveryResult | None:
        """Send an urgent mobile alarm via self-hosted ntfy when OT-Safe Soft-Freeze fires."""
        if not self.ntfy_enabled:
            return None
        actions = [f"view, Open Live Glass, {review_url}"] if review_url else None
        return await self.send_ntfy_push(
            title=f"OT Soft-Freeze Engaged: {asset_name}",
            message=(
                f"Operator/Vendor: {operator}\n"
                f"Session: {session_id}\n"
                f"Reason: {reason}\n"
                f"PLC/HMI telemetry held online while unsafe input is locked."
            ),
            priority="urgent",
            tags=["rotating_light", "shield"],
            click_url=review_url,
            actions=actions,
        )

    async def notify_vendor_pass_issued(
        self,
        *,
        vendor_email: str,
        host_username: str,
        target_system: str,
        share_url: str,
        verification_code: str,
        ttl_seconds: int = 1800,
        include_pin: bool = False,
    ) -> DeliveryResult:
        """Notify an invited vendor via email (omitting the 6-digit PIN out-of-band by default)."""
        mins = max(1, ttl_seconds // 60)
        pin_line = (
            f"Verification PIN: {verification_code}\n"
            if include_pin
            else (
                "6-Digit Verification PIN: Obtain your 6-digit code directly "
                "from your host sponsor out-of-band.\n"
            )
        )
        body = (
            f"Hello,\n\n"
            f"{host_username} has invited you to a supervised Eigenia Airlock session.\n\n"
            f"Target System: {target_system}\n"
            f"Session Window: {mins} minutes (recorded & supervised)\n"
            f"Access Link: {share_url}\n"
            f"{pin_line}\n"
            f"Do not forward this link. Access expires automatically once used or timed out.\n"
        )
        email_res = await self.send_email(
            to_email=vendor_email,
            subject=f"Eigenia Airlock: Supervised Access Invitation ({target_system})",
            body_text=body,
        )
        if self.ntfy_enabled:
            pin_note = f"PIN: {verification_code}" if include_pin else "PIN held out-of-band"
            actions = [f"view, Open Vendor Portal, {share_url}"] if share_url.startswith("http") else None
            await self.send_ntfy_push(
                title=f"Vendor Access Issued: {target_system}",
                message=(
                    f"Host {host_username} issued {mins}m supervised pass for {vendor_email}.\n"
                    f"Portal: {share_url}\n{pin_note}"
                ),
                priority=self.ntfy_priority or "high",
                tags=["key", "white_check_mark"],
                click_url=share_url if share_url.startswith("http") else "",
                actions=actions,
            )
        return email_res

    async def notify_approval_requested(
        self,
        *,
        approver_emails: list[str],
        requester: str,
        asset_id: str,
        zone: str,
        ticket_ref: str,
        reason: str,
        review_url: str,
    ) -> list[DeliveryResult]:
        """Notify approvers by email when a ticketed access request is waiting."""
        ticket_label = ticket_ref or "No Ticket #"
        subject = f"Approval Needed ({ticket_label}): {requester} -> {asset_id}"
        body = (
            f"An access request is waiting for your review in Eigenia Airlock.\n\n"
            f"Requester: {requester}\n"
            f"Target System: {asset_id} ({zone})\n"
            f"Work Order / Ticket: {ticket_label}\n"
            f"Reason: {reason}\n\n"
            f"Review & Decide: {review_url}\n"
        )
        results: list[DeliveryResult] = []
        for email_addr in approver_emails:
            if email_addr.strip():
                results.append(
                    await self.send_email(to_email=email_addr, subject=subject, body_text=body)
                )
        if self.ntfy_enabled:
            actions = [f"view, Review & Approve, {review_url}"] if review_url.startswith("http") else None
            results.append(
                await self.send_ntfy_push(
                    title=subject,
                    message=(
                        f"{requester} requested access to {asset_id} ({zone}).\n"
                        f"Ticket: {ticket_label}\nReason: {reason}"
                    ),
                    priority=self.ntfy_priority or "high",
                    tags=["bell", "lock"],
                    click_url=review_url if review_url.startswith("http") else "",
                    actions=actions,
                )
            )
        return results


def build_notification_service(cfg: Any) -> NotificationService:
    """Construct ``NotificationService`` from runtime ``AirlockSettings``."""
    return NotificationService(
        provider=getattr(cfg, "email_provider", "disabled"),
        email_from=getattr(cfg, "email_from", "airlock@eigenia.nl"),
        smtp_host=getattr(cfg, "smtp_host", ""),
        smtp_port=int(getattr(cfg, "smtp_port", 587) or 587),
        smtp_username=getattr(cfg, "smtp_username", ""),
        smtp_password=getattr(cfg, "smtp_password", ""),
        smtp_use_tls=bool(getattr(cfg, "smtp_use_tls", True)),
        email_api_key=getattr(cfg, "email_api_key", ""),
        ntfy_enabled=bool(getattr(cfg, "ntfy_enabled", False)),
        ntfy_url=getattr(cfg, "ntfy_url", "http://ntfy:80"),
        ntfy_topic=getattr(cfg, "ntfy_topic", "airlock-ops"),
        ntfy_token=getattr(cfg, "ntfy_token", ""),
        ntfy_priority=getattr(cfg, "ntfy_priority", "high"),
        verify_ssl=bool(getattr(cfg, "verify_ssl", True)),
    )
