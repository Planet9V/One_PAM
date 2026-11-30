"""OpenTelemetry OTLP instrumentation, multi-SIEM sinks, and CDT Provenance telemetry shipper."""

from __future__ import annotations

import asyncio
import base64
import hashlib
import hmac
import json
import ssl
import sys
from contextlib import suppress
from datetime import UTC, datetime
from typing import TYPE_CHECKING, Any, Protocol

import httpx
from opentelemetry import trace
from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
from opentelemetry.instrumentation.fastapi import FastAPIInstrumentor
from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor

from onepam import __version__
from onepam.core.retry import async_retry
from onepam.core.telemetry_formats import (
    build_cdt_provenance_batch,
    derive_cdt_keypair,
    format_cef,
    format_leef,
    format_ocsf,
    format_rfc5424,
)

if TYPE_CHECKING:
    from fastapi import FastAPI

    from onepam.core.config import AirlockSettings


def configure_opentelemetry(app: FastAPI, settings: AirlockSettings) -> bool:
    """Instrument FastAPI with OTLP traces and optional OTLP logs export."""
    configured = False
    resource = Resource.create(
        {
            "service.name": "eigenia-airlock-api",
            "service.version": __version__,
            "deployment.environment": settings.organization_name,
        }
    )
    if settings.otel_endpoint:
        try:
            provider = TracerProvider(resource=resource)
            exporter = OTLPSpanExporter(endpoint=settings.otel_endpoint)
            provider.add_span_processor(BatchSpanProcessor(exporter))
            trace.set_tracer_provider(provider)
            FastAPIInstrumentor.instrument_app(app, tracer_provider=provider)
            configured = True
        except Exception as exc:  # noqa: BLE001
            print(f"[onepam-otel] OpenTelemetry trace setup skipped: {exc}", file=sys.stderr)

    if settings.otel_logs_endpoint:
        try:
            from opentelemetry._logs import set_logger_provider
            from opentelemetry.exporter.otlp.proto.http._log_exporter import OTLPLogExporter
            from opentelemetry.sdk._logs import LoggerProvider
            from opentelemetry.sdk._logs.export import BatchLogRecordProcessor

            log_provider = LoggerProvider(resource=resource)
            log_provider.add_log_record_processor(
                BatchLogRecordProcessor(OTLPLogExporter(endpoint=settings.otel_logs_endpoint))
            )
            set_logger_provider(log_provider)
            configured = True
        except Exception as exc:  # noqa: BLE001
            print(f"[onepam-otel] OpenTelemetry logs setup skipped: {exc}", file=sys.stderr)

    return configured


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


class LogSink(Protocol):
    """Protocol implemented by every non-blocking SIEM or provenance sink."""

    name: str

    async def send(self, event: dict[str, Any]) -> bool: ...


class WebhookSIEMSink:
    """OCSF v1.3 + HMAC-signed HTTP webhook SIEM sink wrapping `SIEMForwarder`."""

    name = "webhook"

    def __init__(self, forwarder: SIEMForwarder) -> None:
        self._forwarder = forwarder

    async def send(self, event: dict[str, Any]) -> bool:
        """Forward event enriched with OCSF v1.3 normalization."""
        payload = {**event, "ocsf": format_ocsf(event)}
        return await self._forwarder.forward_event(payload)


class SyslogTLSSink:
    """RFC 5424 / CEF / LEEF Syslog sink over TLS or plain TCP."""

    name = "syslog"

    def __init__(
        self,
        *,
        host: str,
        port: int = 6514,
        fmt: str = "rfc5424",
        use_tls: bool = True,
        verify_ssl: bool = True,
    ) -> None:
        self.host = host.strip()
        self.port = port
        self.fmt = fmt.strip().lower()
        self.use_tls = use_tls
        self.verify_ssl = verify_ssl

    def format_line(self, event: dict[str, Any]) -> str:
        """Render the event using the configured syslog wire format."""
        if self.fmt == "cef":
            return format_cef(event)
        if self.fmt == "leef":
            return format_leef(event)
        return format_rfc5424(event)

    async def send(self, event: dict[str, Any]) -> bool:
        """Open a bounded TCP/TLS connection and transmit one formatted syslog frame."""
        if not self.host:
            return False
        line = (self.format_line(event) + "\n").encode("utf-8")
        ssl_ctx: ssl.SSLContext | None = None
        if self.use_tls:
            ssl_ctx = ssl.create_default_context()
            if not self.verify_ssl:
                ssl_ctx.check_hostname = False
                ssl_ctx.verify_mode = ssl.CERT_NONE

        async def _write() -> bool:
            reader, writer = await asyncio.open_connection(self.host, self.port, ssl=ssl_ctx)
            _ = reader
            try:
                writer.write(line)
                await writer.drain()
            finally:
                writer.close()
                with suppress(Exception):
                    await writer.wait_closed()
            return True

        try:
            return await async_retry(
                _write, max_attempts=3, base_delay=0.2, operation_name="syslog_send"
            )
        except Exception as exc:  # noqa: BLE001
            print(f"[onepam-siem] Syslog delivery failed: {exc}", file=sys.stderr)
            return False


class SplunkHECSink:
    """Splunk HTTP Event Collector (HEC) OCSF sink."""

    name = "splunk_hec"

    def __init__(self, *, url: str, token: str, verify_ssl: bool = True) -> None:
        self.url = url.strip()
        self.token = token.strip()
        self.verify_ssl = verify_ssl

    async def send(self, event: dict[str, Any]) -> bool:
        """POST an OCSF-formatted event envelope to Splunk HEC."""
        if not self.url:
            return False
        body = {
            "sourcetype": "airlock:ocsf:v1_3",
            "source": "eigenia-airlock",
            "event": format_ocsf(event),
        }
        headers = {
            "Authorization": f"Splunk {self.token}",
            "Content-Type": "application/json",
        }

        async def _post() -> bool:
            async with httpx.AsyncClient(timeout=5.0, verify=self.verify_ssl) as client:
                resp = await client.post(self.url, json=body, headers=headers)
                resp.raise_for_status()
            return True

        try:
            return await async_retry(
                _post, max_attempts=3, base_delay=0.2, operation_name="splunk_hec"
            )
        except Exception as exc:  # noqa: BLE001
            print(f"[onepam-siem] Splunk HEC delivery failed: {exc}", file=sys.stderr)
            return False


class ElasticHTTPSink:
    """Elasticsearch / OpenSearch HTTPS JSON ingestion sink."""

    name = "elastic"

    def __init__(self, *, url: str, api_key: str = "", verify_ssl: bool = True) -> None:
        self.url = url.strip().rstrip("/")
        self.api_key = api_key.strip()
        self.verify_ssl = verify_ssl

    async def send(self, event: dict[str, Any]) -> bool:
        """Index an OCSF-normalized audit document into Elastic/OpenSearch."""
        if not self.url:
            return False
        ocsf = format_ocsf(event)
        doc = {"@timestamp": ocsf["time"], **ocsf}
        target_url = self.url if self.url.endswith("/_doc") else f"{self.url}/_doc"
        headers = {"Content-Type": "application/json"}
        if self.api_key:
            headers["Authorization"] = f"ApiKey {self.api_key}"

        async def _post() -> bool:
            async with httpx.AsyncClient(timeout=5.0, verify=self.verify_ssl) as client:
                resp = await client.post(target_url, json=doc, headers=headers)
                resp.raise_for_status()
            return True

        try:
            return await async_retry(
                _post, max_attempts=3, base_delay=0.2, operation_name="elastic_sink"
            )
        except Exception as exc:  # noqa: BLE001
            print(f"[onepam-siem] Elastic/OpenSearch delivery failed: {exc}", file=sys.stderr)
            return False


class MicrosoftSentinelSink:
    """Microsoft Sentinel Log Analytics Data Collector API sink."""

    name = "microsoft_sentinel"

    def __init__(
        self,
        *,
        workspace_id: str,
        shared_key: str,
        log_type: str = "AirlockAudit",
        verify_ssl: bool = True,
    ) -> None:
        self.workspace_id = workspace_id.strip()
        self.shared_key = shared_key.strip()
        self.log_type = log_type
        self.verify_ssl = verify_ssl

    def _build_signature(self, content_length: int, rfc1123_date: str) -> str:
        string_to_sign = (
            f"POST\n{content_length}\napplication/json\nx-ms-date:{rfc1123_date}\n/api/logs"
        )
        decoded_key = base64.b64decode(self.shared_key)
        digest = hmac.new(decoded_key, string_to_sign.encode("utf-8"), hashlib.sha256).digest()
        return f"SharedKey {self.workspace_id}:{base64.b64encode(digest).decode('ascii')}"

    async def send(self, event: dict[str, Any]) -> bool:
        """Transmit signed OCSF JSON array to Azure Log Analytics Ingestion endpoint."""
        if not self.workspace_id or not self.shared_key:
            return False
        body = json.dumps([format_ocsf(event)], separators=(",", ":")).encode("utf-8")
        rfc1123_date = datetime.now(UTC).strftime("%a, %d %b %Y %H:%M:%S GMT")
        try:
            auth_header = self._build_signature(len(body), rfc1123_date)
        except Exception as exc:  # noqa: BLE001
            print(f"[onepam-siem] Sentinel key error: {exc}", file=sys.stderr)
            return False
        url = (
            f"https://{self.workspace_id}.ods.opinsights.azure.com"
            "/api/logs?api-version=2016-04-01"
        )
        headers = {
            "Content-Type": "application/json",
            "Authorization": auth_header,
            "Log-Type": self.log_type,
            "x-ms-date": rfc1123_date,
        }

        async def _post() -> bool:
            async with httpx.AsyncClient(timeout=5.0, verify=self.verify_ssl) as client:
                resp = await client.post(url, content=body, headers=headers)
                resp.raise_for_status()
            return True

        try:
            return await async_retry(
                _post, max_attempts=3, base_delay=0.2, operation_name="sentinel_sink"
            )
        except Exception as exc:  # noqa: BLE001
            print(f"[onepam-siem] Microsoft Sentinel delivery failed: {exc}", file=sys.stderr)
            return False


class GoogleChronicleSink:
    """Google SecOps (Chronicle) REST ingestion API sink using OCSF v1.3 events."""

    name = "google_chronicle"

    def __init__(self, *, endpoint: str, api_key: str = "", verify_ssl: bool = True) -> None:
        self.endpoint = endpoint.strip()
        self.api_key = api_key.strip()
        self.verify_ssl = verify_ssl

    async def send(self, event: dict[str, Any]) -> bool:
        """POST OCSF log payload to Google SecOps Chronicle ingestion endpoint."""
        if not self.endpoint:
            return False
        payload = {"entries": [{"log_text": json.dumps(format_ocsf(event))}]}
        headers = {"Content-Type": "application/json"}
        if self.api_key:
            headers["X-Goog-Api-Key"] = self.api_key

        async def _post() -> bool:
            async with httpx.AsyncClient(timeout=5.0, verify=self.verify_ssl) as client:
                resp = await client.post(self.endpoint, json=payload, headers=headers)
                resp.raise_for_status()
            return True

        try:
            return await async_retry(
                _post, max_attempts=3, base_delay=0.2, operation_name="chronicle_sink"
            )
        except Exception as exc:  # noqa: BLE001
            print(f"[onepam-siem] Google Chronicle delivery failed: {exc}", file=sys.stderr)
            return False


class CDTProvenanceSink:
    """Batched Merkle-root + Ed25519 signed sink for Eigenia Cyber Digital Twin (CDT)."""

    name = "eigenia_cdt"

    def __init__(
        self,
        *,
        endpoint_url: str,
        master_key: str,
        signing_key_pem: str = "",
        bearer_token: str = "",
        batch_size: int = 50,
        verify_ssl: bool = True,
    ) -> None:
        self.endpoint_url = endpoint_url.strip()
        self.bearer_token = bearer_token.strip()
        self.batch_size = max(1, batch_size)
        self.verify_ssl = verify_ssl
        self._private_key, self.public_key_pem = derive_cdt_keypair(master_key, signing_key_pem)
        self._buffer: list[dict[str, Any]] = []
        self.batches_sent = 0
        self.last_batch: dict[str, Any] | None = None

    def buffer_size(self) -> int:
        """Return count of un-flushed audit events queued for CDT provenance."""
        return len(self._buffer)

    async def send(self, event: dict[str, Any]) -> bool:
        """Buffer an audit event and auto-flush once `batch_size` is reached."""
        self._buffer.append(event)
        if len(self._buffer) >= self.batch_size:
            return await self.flush()
        return True

    def build_signed_batch(self, events: list[dict[str, Any]]) -> dict[str, Any]:
        """Construct an Ed25519 + SHA-256 Merkle signed `eigenia.cdt.provenance.v1` batch."""
        return build_cdt_provenance_batch(events, self._private_key)

    async def flush(self) -> bool:
        """Sign and transmit buffered events to CDT Provenance Engine, or return batch."""
        if not self._buffer:
            return True
        pending = list(self._buffer)
        self._buffer.clear()
        batch = self.build_signed_batch(pending)
        self.last_batch = batch
        if not self.endpoint_url:
            return True

        headers = {"Content-Type": "application/json"}
        if self.bearer_token:
            headers["Authorization"] = f"Bearer {self.bearer_token}"

        async def _post() -> bool:
            async with httpx.AsyncClient(timeout=6.0, verify=self.verify_ssl) as client:
                resp = await client.post(self.endpoint_url, json=batch, headers=headers)
                resp.raise_for_status()
            return True

        try:
            ok = await async_retry(
                _post, max_attempts=3, base_delay=0.2, operation_name="cdt_provenance"
            )
            if ok:
                self.batches_sent += 1
            return ok
        except Exception as exc:  # noqa: BLE001
            print(f"[onepam-cdt] CDT provenance flush failed: {exc}", file=sys.stderr)
            return False


class TelemetryShipper:
    """Non-blocking `asyncio.Queue` fan-out shipper across all configured SIEM & CDT sinks."""

    def __init__(
        self,
        *,
        sinks: list[LogSink],
        cdt_sink: CDTProvenanceSink,
        max_queue: int = 4096,
    ) -> None:
        self.sinks = sinks
        self.cdt_sink = cdt_sink
        self._queue: asyncio.Queue[dict[str, Any]] = asyncio.Queue(maxsize=max_queue)
        self._worker: asyncio.Task[None] | None = None
        self.shipped_total = 0
        self.dropped_total = 0

    def start(self) -> None:
        """Start the background asyncio queue consumer loop if not already running."""
        if self._worker is None or self._worker.done():
            self._worker = asyncio.create_task(self._worker_loop(), name="onepam-siem-shipper")

    async def stop(self) -> None:
        """Drain remaining events, flush CDT batch, and stop the background worker."""
        await self.drain_once()
        await self.cdt_sink.flush()
        if self._worker is not None and not self._worker.done():
            self._worker.cancel()
            with suppress(asyncio.CancelledError):
                await self._worker
        self._worker = None

    async def enqueue(self, event_payload: dict[str, Any]) -> bool:
        """Push an audit event non-blockingly onto the shipping queue."""
        try:
            self._queue.put_nowait(event_payload)
            return True
        except asyncio.QueueFull:
            self.dropped_total += 1
            print("[onepam-siem] Telemetry queue full; dropping event", file=sys.stderr)
            return False

    async def _deliver_one(self, event_payload: dict[str, Any]) -> None:
        results = await asyncio.gather(
            *(sink.send(event_payload) for sink in self.sinks),
            return_exceptions=True,
        )
        for res in results:
            if res is True:
                self.shipped_total += 1
            elif isinstance(res, Exception) or res is False:
                self.dropped_total += 1

    async def drain_once(self) -> int:
        """Process all currently queued events immediately (used on shutdown or tests)."""
        processed = 0
        while not self._queue.empty():
            item = self._queue.get_nowait()
            try:
                await self._deliver_one(item)
                processed += 1
            finally:
                self._queue.task_done()
        return processed

    async def _worker_loop(self) -> None:
        while True:
            item = await self._queue.get()
            try:
                await self._deliver_one(item)
            except Exception as exc:  # noqa: BLE001
                self.dropped_total += 1
                print(f"[onepam-siem] Worker delivery failure: {exc}", file=sys.stderr)
            finally:
                self._queue.task_done()


def build_telemetry_shipper(settings: AirlockSettings) -> TelemetryShipper:
    """Assemble active SIEM sinks and the CDT provenance sink from settings."""
    sinks: list[LogSink] = []
    if settings.siem_webhook_url:
        sinks.append(
            WebhookSIEMSink(
                SIEMForwarder(
                    webhook_url=settings.siem_webhook_url,
                    signing_secret=settings.master_key,
                    verify_ssl=settings.verify_ssl,
                )
            )
        )
    if settings.siem_syslog_host:
        sinks.append(
            SyslogTLSSink(
                host=settings.siem_syslog_host,
                port=settings.siem_syslog_port,
                fmt=settings.siem_syslog_format,
                use_tls=settings.siem_syslog_tls,
                verify_ssl=settings.verify_ssl,
            )
        )
    if settings.siem_splunk_hec_url:
        sinks.append(
            SplunkHECSink(
                url=settings.siem_splunk_hec_url,
                token=settings.siem_splunk_hec_token,
                verify_ssl=settings.verify_ssl,
            )
        )
    if settings.siem_elastic_url:
        sinks.append(
            ElasticHTTPSink(
                url=settings.siem_elastic_url,
                api_key=settings.siem_elastic_api_key,
                verify_ssl=settings.verify_ssl,
            )
        )
    if settings.siem_sentinel_workspace_id and settings.siem_sentinel_shared_key:
        sinks.append(
            MicrosoftSentinelSink(
                workspace_id=settings.siem_sentinel_workspace_id,
                shared_key=settings.siem_sentinel_shared_key,
                verify_ssl=settings.verify_ssl,
            )
        )
    if settings.siem_chronicle_endpoint:
        sinks.append(
            GoogleChronicleSink(
                endpoint=settings.siem_chronicle_endpoint,
                api_key=settings.siem_chronicle_api_key,
                verify_ssl=settings.verify_ssl,
            )
        )
    cdt_sink = CDTProvenanceSink(
        endpoint_url=settings.cdt_provenance_url,
        master_key=settings.master_key,
        signing_key_pem=settings.cdt_signing_key_pem,
        bearer_token=settings.cdt_provenance_token,
        batch_size=settings.cdt_batch_size,
        verify_ssl=settings.verify_ssl,
    )
    if settings.cdt_provenance_url:
        sinks.append(cdt_sink)
    return TelemetryShipper(sinks=sinks, cdt_sink=cdt_sink)
