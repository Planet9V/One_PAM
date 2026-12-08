"""Native PostgreSQL v3 and MSSQL TDS wire-protocol inspection proxy."""

from __future__ import annotations

import asyncio
import contextlib
import re
import struct
import uuid
from datetime import UTC, datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

from onepam.core.logging import get_logger
from onepam.gateways.historian_sql_proxy import HistorianSQLBlockedError, HistorianSQLGuard

_logger = get_logger(__name__)

_WRITE_DANGEROUS_RE = re.compile(
    r"\b(?:DROP\s+DATABASE|DROP\s+TABLE|TRUNCATE|XP_CMDSHELL|SP_CONFIGURE|OPENROWSET)\b",
    re.IGNORECASE,
)


def extract_pg_sql_messages(buf: bytearray) -> list[str]:
    """Parse PostgreSQL v3.0 wire frames returning SQL from Query ('Q') or Parse ('P') frames.

    Complete frames are consumed from ``buf`` in place; incomplete frames wait for more bytes.
    """
    sql_queries: list[str] = []
    # Keep track of whether buf holds an un-typed startup packet vs typed 1-byte messages.
    while len(buf) >= 4:
        # Regular PG v3 message: 1-byte type tag + 4-byte int32 length (includes the 4 length bytes)
        msg_type = chr(buf[0])
        if msg_type in {"Q", "P", "B", "E", "D", "F", "H", "S", "X", "C", "p", "c", "d", "f"}:
            if len(buf) < 5:
                break
            length = struct.unpack("!I", buf[1:5])[0]
            if length < 4 or length > 16 * 1024 * 1024:
                break
            total = 1 + length
            if len(buf) < total:
                break
            payload = bytes(buf[5:total])
            del buf[:total]
            if msg_type == "Q":
                sql = payload.split(b"\x00", 1)[0].decode("utf-8", errors="replace").strip()
                if sql:
                    sql_queries.append(sql)
            elif msg_type == "P":
                parts = payload.split(b"\x00", 2)
                if len(parts) >= 2:
                    sql = parts[1].decode("utf-8", errors="replace").strip()
                    if sql:
                        sql_queries.append(sql)
            continue

        # Startup / SSLRequest packet starts directly with 4-byte int32 total length.
        startup_len = struct.unpack("!I", buf[:4])[0]
        if startup_len < 8 or startup_len > 65536 or len(buf) < startup_len:
            break
        del buf[:startup_len]
    return sql_queries


def build_pg_error_response(message: str) -> bytes:
    """Build valid PG v3.0 'E' ErrorResponse + 'Z' ReadyForQuery wire frames."""
    fields = (
        b"SERROR\x00"
        + b"C42501\x00"
        + b"M"
        + message.encode("utf-8", errors="replace")
        + b"\x00\x00"
    )
    err_frame = b"E" + struct.pack("!I", 4 + len(fields)) + fields
    ready_frame = b"Z" + struct.pack("!I", 5) + b"I"
    return err_frame + ready_frame


def extract_tds_sql_batch(buf: bytearray) -> list[str]:
    """Parse MSSQL TDS v7+ SQL_BATCH (0x01) packets yielding UTF-16LE SQL text."""
    queries: list[str] = []
    while len(buf) >= 8:
        pkt_type = buf[0]
        pkt_len = struct.unpack("!H", buf[2:4])[0]
        if pkt_len < 8 or len(buf) < pkt_len:
            break
        pkt_status = buf[1]
        payload = bytes(buf[8:pkt_len])
        del buf[:pkt_len]
        if pkt_type != 0x01 or pkt_status == 0x00:
            # Inspect standalone/final SQL_BATCH packets
            if pkt_type != 0x01:
                continue
        # TDS 7.2+ starts SQL_BATCH payload with ALL_HEADERS uint32 total length
        body = payload
        if len(payload) >= 4:
            all_hdr_len = struct.unpack("<I", payload[:4])[0]
            if 4 <= all_hdr_len <= len(payload) and len(payload[all_hdr_len:]) % 2 == 0:
                body = payload[all_hdr_len:]
        sql = body.decode("utf-16-le", errors="ignore").strip().rstrip("\x00")
        if sql:
            queries.append(sql)
    return queries


def build_tds_error_response(message: str) -> bytes:
    """Build a valid MSSQL TDS 0x04 Tabular Result containing ERROR (0xAA) + DONE (0xFD)."""
    msg_utf16 = message.encode("utf-16-le")
    srv_utf16 = "EigeniaAirlock".encode("utf-16-le")
    proc_utf16 = b""
    token_body = (
        struct.pack("<IBB", 50000, 1, 16)
        + struct.pack("<H", len(msg_utf16) // 2)
        + msg_utf16
        + struct.pack("<B", len(srv_utf16) // 2)
        + srv_utf16
        + struct.pack("<B", 0)
        + proc_utf16
        + struct.pack("<i", 1)
    )
    err_token = b"\xaa" + struct.pack("<H", len(token_body)) + token_body
    done_token = b"\xfd" + struct.pack("<HHQ", 0x0002, 0x00C1, 0)
    full_payload = err_token + done_token
    total_len = 8 + len(full_payload)
    header = struct.pack("!BBHHBB", 0x04, 0x01, total_len, 0, 1, 0)
    return header + full_payload


class DBWireSessionCreateIn(BaseModel):
    """Configuration for starting a native PG/MSSQL wire-protocol proxy listener."""

    engine: Literal["postgres", "mssql"]
    target_host: str = Field(min_length=1, max_length=253)
    target_port: int = Field(ge=1, le=65535)
    zone: str = Field(default="ot-scada", min_length=1, max_length=64)
    listen_port: int = Field(default=0, ge=0, le=65535)
    read_only: bool = True
    actor: str = "operator"


class DBWireSessionOut(BaseModel):
    """Live wire-protocol proxy session telemetry."""

    id: str
    engine: Literal["postgres", "mssql"]
    listen_host: str
    listen_port: int
    target_host: str
    target_port: int
    zone: str
    read_only: bool
    actor: str
    queries_allowed: int = 0
    queries_blocked: int = 0
    created_at: str


class _RunningProxy:
    def __init__(
        self,
        meta: DBWireSessionOut,
        server: asyncio.AbstractServer,
        tasks: set[asyncio.Task[Any]],
    ) -> None:
        self.meta = meta
        self.server = server
        self.tasks = tasks


class DatabaseWireProxyManager:
    """Manages audited PostgreSQL v3 & MSSQL TDS native client proxy listeners."""

    def __init__(self, *, audit_service: Any = None) -> None:
        self._audit = audit_service
        self._sessions: dict[str, _RunningProxy] = {}

    def set_audit_service(self, audit_service: Any) -> None:
        """Attach shared AuditService after control-plane wiring."""
        self._audit = audit_service

    def list_sessions(self) -> list[DBWireSessionOut]:
        """List all active native database wire proxy listeners."""
        return [entry.meta for entry in self._sessions.values()]

    async def _record_query_audit(
        self,
        *,
        meta: DBWireSessionOut,
        allowed: bool,
        sql: str,
        reason: str = "",
    ) -> None:
        if self._audit is None:
            return
        with contextlib.suppress(Exception):
            await self._audit.record_event(
                event_category="gateway",
                actor=meta.actor,
                zone=meta.zone,
                action="DB_WIRE_QUERY_ALLOWED" if allowed else "DB_WIRE_QUERY_BLOCKED",
                target=f"{meta.engine}:{meta.target_host}:{meta.target_port}",
                payload={
                    "session_id": meta.id,
                    "read_only": meta.read_only,
                    "sql_preview": sql[:160],
                    "reason": reason,
                },
            )

    @staticmethod
    def inspect_sql(sql: str, *, read_only: bool) -> str | None:
        """Return rejection reason if ``sql`` violates read-only or safety policy."""
        if read_only:
            try:
                HistorianSQLGuard.validate_readonly(sql)
            except HistorianSQLBlockedError as exc:
                return exc.detail
            return None
        match = _WRITE_DANGEROUS_RE.search(sql)
        if match:
            return f"Destructive DB statement '{match.group(0)}' blocked by wire policy."
        return None

    async def start_session(self, req: DBWireSessionCreateIn) -> DBWireSessionOut:
        """Bind a local TCP proxy inspecting native psql/DBeaver or SSMS/sqlcmd wire traffic."""
        sid = f"dbw-{uuid.uuid4().hex[:10]}"
        tasks: set[asyncio.Task[Any]] = set()
        meta = DBWireSessionOut(
            id=sid,
            engine=req.engine,
            listen_host="127.0.0.1",
            listen_port=req.listen_port,
            target_host=req.target_host.strip(),
            target_port=int(req.target_port),
            zone=req.zone.strip(),
            read_only=bool(req.read_only),
            actor=req.actor.strip() or "operator",
            created_at=datetime.now(UTC).isoformat(),
        )

        async def _handle_client(
            c_reader: asyncio.StreamReader,
            c_writer: asyncio.StreamWriter,
        ) -> None:
            u_reader: asyncio.StreamReader | None = None
            u_writer: asyncio.StreamWriter | None = None
            try:
                u_reader, u_writer = await asyncio.open_connection(
                    meta.target_host,
                    meta.target_port,
                )
                parse_buf = bytearray()

                async def _upstream_loop() -> None:
                    while True:
                        chunk = await c_reader.read(8192)
                        if not chunk:
                            break
                        parse_buf.extend(chunk)
                        if meta.engine == "postgres":
                            queries = extract_pg_sql_messages(parse_buf)
                        else:
                            queries = extract_tds_sql_batch(parse_buf)

                        blocked_reason: str | None = None
                        for sql in queries:
                            blocked_reason = self.inspect_sql(sql, read_only=meta.read_only)
                            if blocked_reason is not None:
                                meta.queries_blocked += 1
                                await self._record_query_audit(
                                    meta=meta,
                                    allowed=False,
                                    sql=sql,
                                    reason=blocked_reason,
                                )
                                break
                            meta.queries_allowed += 1
                            await self._record_query_audit(
                                meta=meta,
                                allowed=True,
                                sql=sql,
                            )

                        if blocked_reason is not None:
                            err_bytes = (
                                build_pg_error_response(f"[Eigenia Airlock] {blocked_reason}")
                                if meta.engine == "postgres"
                                else build_tds_error_response(
                                    f"[Eigenia Airlock] {blocked_reason}"
                                )
                            )
                            c_writer.write(err_bytes)
                            await c_writer.drain()
                            continue

                        assert u_writer is not None
                        u_writer.write(chunk)
                        await u_writer.drain()

                async def _downstream_loop() -> None:
                    assert u_reader is not None
                    while True:
                        chunk = await u_reader.read(8192)
                        if not chunk:
                            break
                        c_writer.write(chunk)
                        await c_writer.drain()

                done, pending = await asyncio.wait(
                    [
                        asyncio.create_task(_upstream_loop()),
                        asyncio.create_task(_downstream_loop()),
                    ],
                    return_when=asyncio.FIRST_COMPLETED,
                )
                for task in pending:
                    task.cancel()
                    with contextlib.suppress(asyncio.CancelledError):
                        await task
                for task in done:
                    with contextlib.suppress(Exception):
                        await task
            except Exception as exc:  # noqa: BLE001
                _logger.warning(f"[onepam-db-wire] Proxy client error on {sid}: {exc}")
            finally:
                if u_writer is not None:
                    with contextlib.suppress(Exception):
                        u_writer.close()
                        await u_writer.wait_closed()
                with contextlib.suppress(Exception):
                    c_writer.close()
                    await c_writer.wait_closed()

        def _spawn(r: asyncio.StreamReader, w: asyncio.StreamWriter) -> None:
            t = asyncio.create_task(_handle_client(r, w))
            tasks.add(t)
            t.add_done_callback(tasks.discard)

        server = await asyncio.start_server(_spawn, host="127.0.0.1", port=req.listen_port)
        socks = server.sockets or []
        if socks:
            meta.listen_port = int(socks[0].getsockname()[1])
        self._sessions[sid] = _RunningProxy(meta=meta, server=server, tasks=tasks)
        return meta

    async def stop_session(self, session_id: str) -> bool:
        """Close an active database wire proxy listener."""
        entry = self._sessions.pop(session_id, None)
        if entry is None:
            return False
        entry.server.close()
        with contextlib.suppress(Exception):
            await entry.server.wait_closed()
        for t in list(entry.tasks):
            t.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await t
        return True

    async def stop_all(self) -> None:
        """Stop all active database wire proxy listeners cleanly on shutdown."""
        for sid in list(self._sessions.keys()):
            await self.stop_session(sid)
