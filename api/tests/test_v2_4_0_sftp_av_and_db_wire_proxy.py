"""TDD tests for Wave 3B: SFTP AV/CDR hooks & native PG/MSSQL wire-protocol proxy."""

from __future__ import annotations

import asyncio
import base64
import contextlib
import struct
from unittest.mock import AsyncMock

import asyncssh
import pytest
from fastapi.testclient import TestClient

from onepam.auth.tokens import issue_token
from onepam.core.config import AirlockSettings, generate_master_key
from onepam.core.factory import create_app
from onepam.gateways.av_scanner import EICAR_TEST_SIGNATURE, AVScanConfig, SFTPAVScanner
from onepam.gateways.db_wire_proxy import (
    DatabaseWireProxyManager,
    DBWireSessionCreateIn,
    build_tds_error_response,
    extract_pg_sql_messages,
    extract_tds_sql_batch,
)
from onepam.gateways.sftp_quarantine import AirlockSFTPQuarantineServer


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


@pytest.mark.asyncio
async def test_sftp_av_scanner_builtin_clamav_icap_and_quarantine_block() -> None:
    """Verify built-in CDR/EICAR, mock ClamAV/ICAP TCP protocols, and SFTP upload block."""
    scanner = SFTPAVScanner()
    clean_v = await scanner.scan_bytes("substation.cid", b"<SCL>ok</SCL>")
    assert clean_v.clean is True
    assert clean_v.verdict == "clean"

    eicar_v = await scanner.scan_bytes("test.txt", EICAR_TEST_SIGNATURE)
    assert eicar_v.clean is False
    assert eicar_v.verdict == "infected"

    cdr_v = await scanner.scan_bytes("relay.cid", b"MZ\x90\x00disguised-pe")
    assert cdr_v.clean is False
    assert cdr_v.verdict == "blocked_cdr"

    # Mock ClamAV INSTREAM daemon
    async def _mock_clamd(r: asyncio.StreamReader, w: asyncio.StreamWriter) -> None:
        cmd = await r.readuntil(b"\x00")
        assert cmd == b"zINSTREAM\x00"
        data_buf = bytearray()
        while True:
            (chunk_len,) = struct.unpack("!I", await r.readexactly(4))
            if chunk_len == 0:
                break
            data_buf.extend(await r.readexactly(chunk_len))
        if b"BAD" in data_buf:
            w.write(b"stream: Trojan.OT.Fake FOUND\x00")
        else:
            w.write(b"stream: OK\x00")
        await w.drain()
        w.close()

    clam_srv = await asyncio.start_server(_mock_clamd, host="127.0.0.1", port=0)
    clam_port = int(clam_srv.sockets[0].getsockname()[1])
    try:
        clam_scanner = SFTPAVScanner(
            AVScanConfig(engine="clamav", endpoint_host="127.0.0.1", endpoint_port=clam_port)
        )
        ok_res = await clam_scanner.scan_bytes("ok.scd", b"GOOD_SCL")
        assert ok_res.clean is True
        bad_res = await clam_scanner.scan_bytes("bad.scd", b"CONTAINS_BAD_MARKER")
        assert bad_res.clean is False
        assert bad_res.verdict == "infected"
    finally:
        clam_srv.close()
        await clam_srv.wait_closed()

    # Mock ICAP RESPMOD server
    async def _mock_icap(r: asyncio.StreamReader, w: asyncio.StreamWriter) -> None:
        _ = await r.read(4096)
        w.write(
            b"ICAP/1.0 200 OK\r\n"
            b"X-Infection-Found: Type=0; Resolution=2; Threat=ICAP-Trojan\r\n\r\n"
        )
        await w.drain()
        w.close()

    icap_srv = await asyncio.start_server(_mock_icap, host="127.0.0.1", port=0)
    icap_port = int(icap_srv.sockets[0].getsockname()[1])
    try:
        icap_scanner = SFTPAVScanner(
            AVScanConfig(engine="icap", endpoint_host="127.0.0.1", endpoint_port=icap_port)
        )
        icap_res = await icap_scanner.scan_bytes("fw.bin", b"payload")
        assert icap_res.clean is False
        assert "ICAP-Trojan" in icap_res.signature
    finally:
        icap_srv.close()
        await icap_srv.wait_closed()

    # Verify AirlockSFTPQuarantineServer aborts upstream write on AV block
    upstream = AsyncMock()
    blocked_calls: list[tuple[str, str]] = []

    async def _on_block(fname: str, reason: str) -> None:
        blocked_calls.append((fname, reason))

    class _DummyChan:
        def get_connection(self) -> None:
            return None

    sftp_srv = AirlockSFTPQuarantineServer(
        _DummyChan(),  # type: ignore[arg-type]
        upstream_sftp=upstream,
        av_scanner=scanner,
        on_block=_on_block,
    )
    handle = await sftp_srv.open(b"/upload/evil.cid", asyncssh.FXF_WRITE | asyncssh.FXF_CREAT, None)  # type: ignore[arg-type]
    await sftp_srv.write(handle, 0, EICAR_TEST_SIGNATURE)
    with pytest.raises(asyncssh.SFTPPermissionDenied):
        await sftp_srv.close(handle)
    upstream.open.assert_not_called()
    assert len(blocked_calls) == 1


@pytest.mark.asyncio
async def test_db_wire_proxy_pg_mssql_inspection_and_blocking() -> None:
    """Verify native PG v3 & TDS wire framing + live PG wire query filtering and blocking."""
    pg_buf = bytearray(b"Q" + struct.pack("!I", 4 + len(b"SELECT 1;\x00")) + b"SELECT 1;\x00")
    assert extract_pg_sql_messages(pg_buf) == ["SELECT 1;"]

    sql_utf16 = "SELECT TOP 5 * FROM dbo.tags".encode("utf-16-le")
    all_hdrs = struct.pack("<I", 4)
    tds_payload = all_hdrs + sql_utf16
    tds_pkt = struct.pack("!BBHHBB", 0x01, 0x01, 8 + len(tds_payload), 0, 1, 0) + tds_payload
    assert extract_tds_sql_batch(bytearray(tds_pkt)) == ["SELECT TOP 5 * FROM dbo.tags"]
    assert b"EigeniaAirlock".decode("ascii").encode("utf-16-le") in build_tds_error_response("deny")

    # Start a mock PostgreSQL server accepting wire frames
    received_upstream: list[bytes] = []

    async def _mock_pg_target(r: asyncio.StreamReader, w: asyncio.StreamWriter) -> None:
        try:
            while True:
                chunk = await r.read(4096)
                if not chunk:
                    break
                received_upstream.append(chunk)
                w.write(b"T\x00\x00\x00\x05\x00Z\x00\x00\x00\x05I")
                await w.drain()
        finally:
            w.close()

    pg_srv = await asyncio.start_server(_mock_pg_target, host="127.0.0.1", port=0)
    pg_port = int(pg_srv.sockets[0].getsockname()[1])

    mgr = DatabaseWireProxyManager()
    try:
        sess = await mgr.start_session(
            DBWireSessionCreateIn(
                engine="postgres",
                target_host="127.0.0.1",
                target_port=pg_port,
                zone="ot-scada",
                read_only=True,
                actor="operator",
            )
        )
        reader, writer = await asyncio.open_connection(sess.listen_host, sess.listen_port)

        # Allowed SELECT forwards to upstream PG server
        ok_frame = b"Q" + struct.pack("!I", 4 + len(b"SELECT 1\x00")) + b"SELECT 1\x00"
        writer.write(ok_frame)
        await writer.drain()
        ok_reply = await asyncio.wait_for(reader.read(1024), timeout=2.0)
        assert ok_reply.startswith(b"T")

        # Blocked DROP TABLE receives PG ErrorResponse ('E') without reaching target DB
        bad_sql = b"DROP TABLE telemetry_tags\x00"
        bad_frame = b"Q" + struct.pack("!I", 4 + len(bad_sql)) + bad_sql
        writer.write(bad_frame)
        await writer.drain()
        err_reply = await asyncio.wait_for(reader.read(1024), timeout=2.0)
        assert err_reply.startswith(b"E")
        assert b"Eigenia Airlock" in err_reply
        assert sess.queries_allowed == 1
        assert sess.queries_blocked == 1
        assert len(received_upstream) == 1

        writer.close()
        with contextlib.suppress(Exception):
            await writer.wait_closed()
    finally:
        await mgr.stop_all()
        pg_srv.close()
        await pg_srv.wait_closed()


def test_sftp_av_and_db_proxy_rest_routes() -> None:
    """Verify Wave 3B gateway REST routes, EICAR scan auditing, and DB proxy lifecycle."""
    settings = _make_settings()
    app = create_app(settings=settings)
    headers = _admin_headers(settings)

    with TestClient(app) as client:
        av_cfg = client.get("/api/v1/gateways/sftp/av-config", headers=headers)
        assert av_cfg.status_code == 200
        assert av_cfg.json()["engine"] == "builtin"

        upd = client.put(
            "/api/v1/gateways/sftp/av-config",
            headers=headers,
            json={
                "enabled": True,
                "engine": "builtin",
                "endpoint_host": "127.0.0.1",
                "endpoint_port": 3310,
                "icap_service": "avscan",
                "fail_closed": True,
                "block_executables_in_ot": True,
                "timeout_seconds": 5.0,
            },
        )
        assert upd.status_code == 200

        scan_eicar = client.post(
            "/api/v1/gateways/sftp/scan",
            headers=headers,
            json={
                "filename": "infected.cfg",
                "content_b64": base64.b64encode(EICAR_TEST_SIGNATURE).decode("ascii"),
            },
        )
        assert scan_eicar.status_code == 200
        assert scan_eicar.json()["clean"] is False
        assert scan_eicar.json()["verdict"] == "infected"

        # Start & stop DB wire proxy session
        start_db = client.post(
            "/api/v1/gateways/db-proxy/sessions",
            headers=headers,
            json={
                "engine": "postgres",
                "target_host": "127.0.0.1",
                "target_port": 5432,
                "zone": "ot-scada",
                "read_only": True,
            },
        )
        assert start_db.status_code == 200
        sid = start_db.json()["id"]
        assert start_db.json()["listen_port"] > 0

        listed = client.get("/api/v1/gateways/db-proxy/sessions", headers=headers).json()
        assert any(s["id"] == sid for s in listed)

        gw_status = client.get("/api/v1/gateways/status", headers=headers).json()
        assert gw_status["gateways"]["sftp_av_cdr"]["enabled"] is True
        assert gw_status["gateways"]["db_wire_proxy"]["active_sessions"] >= 1

        stopped = client.delete(f"/api/v1/gateways/db-proxy/sessions/{sid}", headers=headers)
        assert stopped.status_code == 200
        assert stopped.json()["stopped"] is True
