"""OpenTelemetry OTLP instrumentation and SIEM webhook event forwarding."""

from __future__ import annotations

import hashlib
import hmac
import json
import sys
from typing import TYPE_CHECKING, Any

import httpx
from opentelemetry import trace
from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
from opentelemetry.instrumentation.fastapi import FastAPIInstrumentor
from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor

from onepam import __version__
from onepam.core.retry import async_retry

if TYPE_CHECKING:
    from fastapi import FastAPI

    from onepam.core.config import AirlockSettings


def configure_opentelemetry(app: FastAPI, settings: AirlockSettings) -> bool:
    """Instrument FastAPI with OpenTelemetry OTLP tracing when ``otel_endpoint`` is set."""
    if not settings.otel_endpoint:
        return False
    try:
        resource = Resource.create(
            {
                "service.name": "eigenia-airlock-api",
                "service.version": __version__,
                "deployment.environment": settings.organization_name,
            }
        )
        provider = TracerProvider(resource=resource)
        exporter = OTLPSpanExporter(endpoint=settings.otel_endpoint)
        provider.add_span_processor(BatchSpanProcessor(exporter))
        trace.set_tracer_provider(provider)
        FastAPIInstrumentor.instrument_app(app, tracer_provider=provider)
        return True
    except Exception as exc:  # noqa: BLE001
        print(f"[onepam-otel] OpenTelemetry setup skipped: {exc}", file=sys.stderr)
        return False


class SIEMForwarder:
    """Forwards hash-chained audit & Sentinel events to external SIEM/OTLP webhooks."""

    def __init__(self, *, webhook_url: str, signing_secret: str, verify_ssl: bool = True) -> None:
        self.webhook_url = webhook_url.strip()
        self._secret = signing_secret.encode("utf-8")
        self.verify_ssl = verify_ssl

    async def forward_event(self, event_payload: dict[str, Any]) -> bool:
        """Send signed JSON audit record to SIEM endpoint with 3x bounded retry."""
        if not self.webhook_url:
            return False
        body = json.dumps(event_payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
        sig = hmac.new(self._secret, body, hashlib.sha256).hexdigest()
        headers = {
            "Content-Type": "application/json",
            "X-Airlock-SIEM-Signature": f"sha256={sig}",
        }

        async def _post() -> bool:
            async with httpx.AsyncClient(timeout=5.0, verify=self.verify_ssl) as client:
                resp = await client.post(self.webhook_url, content=body, headers=headers)
                resp.raise_for_status()
            return True

        try:
            return await async_retry(
                _post, max_attempts=3, base_delay=0.2, operation_name="siem_forward"
            )
        except Exception as exc:  # noqa: BLE001
            print(f"[onepam-siem] SIEM forwarding error: {exc}", file=sys.stderr)
            return False
