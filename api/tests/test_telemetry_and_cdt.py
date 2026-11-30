"""Tests for OCSF v1.3, RFC 5424, CEF, LEEF, multi-SIEM sinks, CDT Merkle+Ed25519 provenance."""

from __future__ import annotations

from unittest.mock import AsyncMock, MagicMock, patch

from fastapi.testclient import TestClient

from onepam.core.config import AirlockSettings, generate_master_key
from onepam.core.factory import create_app
from onepam.core.telemetry import (
    CDTProvenanceSink,
    ElasticHTTPSink,
    GoogleChronicleSink,
    MicrosoftSentinelSink,
    SplunkHECSink,
    SyslogTLSSink,
    TelemetryShipper,
    build_telemetry_shipper,
)
from onepam.core.telemetry_formats import (
    build_cdt_provenance_batch,
    compute_merkle_root,
    derive_cdt_keypair,
    format_cef,
    format_leef,
    format_ocsf,
    format_rfc5424,
    verify_cdt_provenance_batch,
)


def _sample_event(seq: int = 1, action: str = "AUTO_KILL") -> dict[str, object]:
    return {
        "seq": seq,
        "timestamp": "2026-11-30T10:00:00+00:00",
        "actor": "marco",
        "action": action,
        "target": "ast:scada-hmi",
        "detail": "Blocked unapproved relay write command",
        "source_ip": "10.10.1.5",
        "prev_hash": "0" * 64,
        "event_hash": f"{seq:064x}",
    }


def test_siem_standard_formats_ocsf_rfc5424_cef_leef() -> None:
    """Verify OCSF v1.3, RFC 5424, CEF:0, and LEEF:2.0 formatters produce spec-valid records."""
    ev = _sample_event()
    ocsf = format_ocsf(ev)
    assert ocsf["version"] == "1.3.0"
    assert ocsf["severity_id"] == 4
    assert ocsf["actor"]["user"]["name"] == "marco"
    assert ocsf["metadata"]["product"]["name"] == "Eigenia Airlock"

    syslog_msg = format_rfc5424(ev)
    assert syslog_msg.startswith("<83>1 2026-11-30T10:00:00+00:00 airlock-core eigenia-airlock")
    assert "[airlock@59820 " in syslog_msg

    cef = format_cef({"action": "EXEC|CMD", "actor": "a=b", "target": "hmi\\1", "detail": "ok"})
    assert cef.startswith("CEF:0|Eigenia|Airlock|1.2.0|EXEC\\|CMD|EXEC\\|CMD|")
    assert "suser=a\\=b" in cef

    leef = format_leef(ev)
    assert leef.startswith("LEEF:2.0|Eigenia|Airlock|1.2.0|AUTO_KILL|^|")
    assert "usrName=marco" in leef


def test_cdt_merkle_root_and_ed25519_verification_tamper_detection() -> None:
    """Verify binary SHA-256 Merkle tree and Ed25519 signature detect any tampering."""
    master = generate_master_key()
    priv, pub_pem = derive_cdt_keypair(master)
    events = [
        _sample_event(seq=1, action="LOGIN_OK"),
        _sample_event(seq=2, action="STEP_UP_FREEZE"),
    ]
    batch = build_cdt_provenance_batch(events, priv, batch_id="batch-test-1")

    assert batch["schema"] == "eigenia.cdt.provenance.v1"
    assert batch["event_count"] == 2
    assert verify_cdt_provenance_batch(batch, pub_pem) is True

    # Tamper with event payload -> Merkle root verification must fail
    tampered_event = {
        **batch,
        "events": [{**batch["events"][0], "status": "Tampered"}, batch["events"][1]],
    }
    assert verify_cdt_provenance_batch(tampered_event, pub_pem) is False

    # Wrong public key -> Ed25519 signature verification must fail
    _, other_pub = derive_cdt_keypair(generate_master_key())
    assert verify_cdt_provenance_batch(batch, other_pub) is False

    # Single-leaf and empty Merkle invariants
    assert len(compute_merkle_root([])) == 32
    assert len(compute_merkle_root([b"leaf1", b"leaf2", b"leaf3"])) == 32


async def test_multi_siem_sinks_and_nonblocking_shipper() -> None:
    """Verify Splunk, Elastic, Sentinel, Chronicle, Syslog, CDT sink, and TelemetryShipper."""
    ok_resp = MagicMock()
    ok_resp.raise_for_status = MagicMock()
    fake_http = AsyncMock()
    fake_http.__aenter__ = AsyncMock(return_value=fake_http)
    fake_http.__aexit__ = AsyncMock(return_value=False)
    fake_http.post = AsyncMock(return_value=ok_resp)

    ev = _sample_event()
    with patch("onepam.core.telemetry.httpx.AsyncClient", return_value=fake_http):
        splunk = SplunkHECSink(
            url="https://splunk.local:8088/services/collector/event", token="tok"
        )
        assert await splunk.send(ev) is True
        assert fake_http.post.call_args.kwargs["headers"]["Authorization"] == "Splunk tok"

        elastic = ElasticHTTPSink(url="https://es.local:9200/airlock-audit", api_key="k1")
        assert await elastic.send(ev) is True

        sentinel = MicrosoftSentinelSink(
            workspace_id="ws-123",
            shared_key="c2VjcmV0LWtleS1mb3Itc2VudGluZWw=",
        )
        assert await sentinel.send(ev) is True
        auth_hdr = fake_http.post.call_args.kwargs["headers"]["Authorization"]
        assert auth_hdr.startswith("SharedKey ws-123:")

        chronicle = GoogleChronicleSink(
            endpoint="https://malachiteingestion-pa.googleapis.com/v2/unstructuredlogentries:batchCreate",
            api_key="gkey",
        )
        assert await chronicle.send(ev) is True

        cdt = CDTProvenanceSink(
            endpoint_url="https://cdt.eigenia.nl/api/v1/provenance/ingest",
            master_key=generate_master_key(),
            batch_size=1,
        )
        assert await cdt.send(ev) is True
        assert cdt.batches_sent == 1

    # Mock TCP writer for SyslogTLSSink
    writer = MagicMock()
    writer.write = MagicMock()
    writer.drain = AsyncMock()
    writer.close = MagicMock()
    writer.wait_closed = AsyncMock()
    with patch(
        "onepam.core.telemetry.asyncio.open_connection",
        new=AsyncMock(return_value=(MagicMock(), writer)),
    ):
        syslog_sink = SyslogTLSSink(host="siem.local", port=6514, fmt="cef", use_tls=False)
        assert await syslog_sink.send(ev) is True
        assert writer.write.call_args.args[0].startswith(b"CEF:0|Eigenia|Airlock|")

    # Non-blocking shipper queue + drop counter on sink failure
    bad_sink = MagicMock()
    bad_sink.name = "bad"
    bad_sink.send = AsyncMock(return_value=False)
    cdt_only = CDTProvenanceSink(endpoint_url="", master_key=generate_master_key())
    shipper = TelemetryShipper(sinks=[bad_sink], cdt_sink=cdt_only, max_queue=2)
    assert await shipper.enqueue(ev) is True
    assert await shipper.enqueue(ev) is True
    # Queue full increments dropped_total immediately without blocking
    assert await shipper.enqueue(ev) is False
    assert shipper.dropped_total == 1
    await shipper.drain_once()
    assert shipper.dropped_total == 3  # 1 queue-full + 2 failed sink sends


def test_cdt_endpoints_and_prometheus_metrics() -> None:
    """Verify /api/v1/audits/cdt-public-key, /cdt-flush, and /metrics SIEM gauges."""
    settings = AirlockSettings(
        allowed_hosts=["testserver", "localhost"],
        master_key=generate_master_key(),
    )
    shipper = build_telemetry_shipper(settings)
    assert shipper.cdt_sink.public_key_pem.startswith("-----BEGIN PUBLIC KEY-----")

    with TestClient(create_app(settings=settings)) as client:
        pk_resp = client.get("/api/v1/audits/cdt-public-key")
        assert pk_resp.status_code == 200
        pub_pem = pk_resp.json()["public_key_pem"]
        assert "BEGIN PUBLIC KEY" in pub_pem

        flush_resp = client.post("/api/v1/audits/cdt-flush")
        assert flush_resp.status_code == 200
        batch = flush_resp.json()["batch"]
        assert batch is not None
        assert verify_cdt_provenance_batch(batch, pub_pem) is True

        metrics = client.get("/metrics").text
        assert "airlock_siem_shipped_total" in metrics
        assert "airlock_siem_dropped_total" in metrics
