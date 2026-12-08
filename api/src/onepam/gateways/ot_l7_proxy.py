"""Layer-7 OT binary wire inspection & read-only guard for Modbus, DNP3, OPC-UA & IEC 61850."""

from __future__ import annotations

import asyncio
import contextlib
import struct
import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

from onepam.core.logging import get_logger

_logger = get_logger(__name__)

OTProtocol = Literal["modbus_tcp", "dnp3", "opcua", "iec61850"]

_MODBUS_READ_FCS: dict[int, str] = {
    0x01: "Read Coils",
    0x02: "Read Discrete Inputs",
    0x03: "Read Holding Registers",
    0x04: "Read Input Registers",
}

_MODBUS_WRITE_FCS: dict[int, str] = {
    0x05: "Write Single Coil",
    0x06: "Write Single Register",
    0x0F: "Write Multiple Coils",
    0x10: "Write Multiple Registers",
    0x16: "Mask Write Register",
    0x17: "Read/Write Multiple Registers",
}

_DNP3_READ_FCS: dict[int, str] = {
    0x00: "CONFIRM",
    0x01: "READ",
}

_DNP3_CONTROL_FCS: dict[int, str] = {
    0x02: "WRITE",
    0x03: "SELECT",
    0x04: "OPERATE",
    0x05: "DIRECT_OPERATE",
    0x06: "DIRECT_OPERATE_NR",
    0x0D: "COLD_RESTART",
    0x0E: "WARM_RESTART",
}

_OPCUA_READ_NODE_IDS: dict[int, str] = {
    527: "BrowseRequest",
    533: "BrowseNextRequest",
    631: "ReadRequest",
}

_OPCUA_WRITE_NODE_IDS: dict[int, str] = {
    673: "WriteRequest",
    712: "CallRequest",
}


def _build_modbus_read_coils_preset() -> bytes:
    # MBAP: tx_id=0x0001, proto=0x0000, len=6, unit=1 | FC=0x01, addr=0, qty=8
    return struct.pack("!HHHBBHH", 1, 0, 6, 1, 0x01, 0, 8)


def _build_modbus_write_coil_preset() -> bytes:
    # MBAP: tx_id=0x0002, proto=0x0000, len=6, unit=1 | FC=0x05, addr=1, val=0xFF00 (ON)
    return struct.pack("!HHHBBHH", 2, 0, 6, 1, 0x05, 1, 0xFF00)


def _build_modbus_write_regs_preset() -> bytes:
    # MBAP: tx_id=0x0003, proto=0x0000, len=9, unit=1 | FC=0x10, addr=10, qty=1, bytes=2, val=42
    return struct.pack("!HHHBBHHBH", 3, 0, 9, 1, 0x10, 10, 1, 2, 42)


def _build_dnp3_preset(fc: int) -> bytes:
    # 0..1: start 0x0564, 2: len, 3: ctrl, 4..5: dest, 6..7: src, 8: app_ctrl, 9: fc
    return struct.pack("<BBBBHHBB", 0x05, 0x64, 8, 0xC4, 1, 2, 0xC0, fc)


def _build_opcua_msg_preset(node_id: int) -> bytes:
    # 'MSG' 'F' chunk + u32 size(24) + u32 chan(1) + u32 tok(1) + u32 seq(1) + req(1) + u16 type
    # ExpandedNodeId encoding 0x01 + ns=0 + u16 node_id (LE)
    header = b"MSGF" + struct.pack("<IIIII", 24, 1, 1, 1, 1)
    node = struct.pack("<BBH", 0x01, 0x00, node_id)
    return header + node


def _build_iec61850_preset(operation: str) -> bytes:
    body = operation.encode("ascii")
    tpkt = struct.pack("!BBH", 0x03, 0x00, 4 + len(body))
    return tpkt + body


PRESET_OT_FRAMES: dict[str, tuple[OTProtocol, bytes]] = {
    "modbus_read_coils": ("modbus_tcp", _build_modbus_read_coils_preset()),
    "modbus_write_coil": ("modbus_tcp", _build_modbus_write_coil_preset()),
    "modbus_write_registers": ("modbus_tcp", _build_modbus_write_regs_preset()),
    "dnp3_read": ("dnp3", _build_dnp3_preset(0x01)),
    "dnp3_breaker_operate": ("dnp3", _build_dnp3_preset(0x04)),
    "dnp3_cold_restart": ("dnp3", _build_dnp3_preset(0x0D)),
    "opcua_read": ("opcua", _build_opcua_msg_preset(631)),
    "opcua_write": ("opcua", _build_opcua_msg_preset(673)),
    "iec61850_read": ("iec61850", _build_iec61850_preset("MMS:GetNameList")),
    "iec61850_operate": ("iec61850", _build_iec61850_preset("MMS:Operate BreakerXCBR1")),
}


class OTInspectionVerdict(BaseModel):
    """Structured inspection outcome for a Layer-7 OT wire-protocol frame."""

    protocol: OTProtocol
    allowed: bool
    action: Literal["ALLOW", "BLOCK"]
    operation: str
    function_code: str
    reason: str
    read_only_enforced: bool
    response_frame_hex: str = ""


class OTInspectRequestIn(BaseModel):
    """On-demand OT wire frame or preset inspection request."""

    protocol: OTProtocol
    payload_hex: str = ""
    preset: str = ""
    read_only: bool = True
    zone: str = "ot-scada"


class OTProxySessionCreateIn(BaseModel):
    """Request to open an audited Layer-7 OT inspection proxy listener."""

    protocol: OTProtocol
    target_host: str = Field(min_length=1, max_length=255)
    target_port: int = Field(ge=1, le=65535)
    zone: str = "ot-scada"
    read_only: bool = True
    actor: str = "operator"
    listen_host: str = "127.0.0.1"
    listen_port: int = Field(default=0, ge=0, le=65535)


class OTProxySessionOut(BaseModel):
    """Metadata and counters for an active or stopped OT Layer-7 proxy listener."""

    id: str
    protocol: OTProtocol
    target_host: str
    target_port: int
    listen_host: str
    listen_port: int
    zone: str
    read_only: bool
    actor: str
    started_at: str
    frames_inspected: int = 0
    frames_blocked: int = 0
    status: Literal["active", "stopped"] = "active"


def build_modbus_exception_frame(tx_id: int, unit_id: int, fc: int, exc_code: int = 0x01) -> bytes:
    """Construct a valid Modbus/TCP Exception PDU (FC | 0x80) for safe write rejection.

    Args:
        tx_id: Original MBAP transaction identifier.
        unit_id: Target PLC/RTU unit identifier.
        fc: Original Modbus function code.
        exc_code: Modbus exception code (default 0x01 Illegal Function).

    Returns:
        bytes: Complete 9-byte Modbus/TCP exception frame.
    """
    return struct.pack("!HHHBBB", tx_id, 0, 3, unit_id, (fc & 0x7F) | 0x80, exc_code)


def inspect_modbus_tcp_frame(frame: bytes, *, read_only: bool = True) -> OTInspectionVerdict:
    """Inspect a Modbus/TCP MBAP + PDU frame and enforce read-only function filtering.

    Args:
        frame: Raw Modbus/TCP packet bytes.
        read_only: When True, reject coil/register write function codes cleanly.

    Returns:
        OTInspectionVerdict: Allow/block verdict plus optional Modbus exception PDU.
    """
    if len(frame) < 8:
        return OTInspectionVerdict(
            protocol="modbus_tcp",
            allowed=False,
            action="BLOCK",
            operation="Malformed Frame",
            function_code="0x00",
            reason="Modbus/TCP frame shorter than 8-byte MBAP + FC header.",
            read_only_enforced=read_only,
        )
    tx_id, proto_id, _length, unit_id, fc = struct.unpack("!HHHBB", frame[:8])
    if proto_id != 0:
        return OTInspectionVerdict(
            protocol="modbus_tcp",
            allowed=False,
            action="BLOCK",
            operation="Invalid Protocol ID",
            function_code=f"0x{fc:02X}",
            reason=f"Non-Modbus MBAP protocol identifier {proto_id}.",
            read_only_enforced=read_only,
        )
    if fc in _MODBUS_READ_FCS:
        return OTInspectionVerdict(
            protocol="modbus_tcp",
            allowed=True,
            action="ALLOW",
            operation=_MODBUS_READ_FCS[fc],
            function_code=f"0x{fc:02X}",
            reason="Permitted read-only Modbus register/coil query.",
            read_only_enforced=read_only,
        )
    if fc in _MODBUS_WRITE_FCS:
        if read_only:
            exc_frame = build_modbus_exception_frame(tx_id, unit_id, fc, 0x01)
            return OTInspectionVerdict(
                protocol="modbus_tcp",
                allowed=False,
                action="BLOCK",
                operation=_MODBUS_WRITE_FCS[fc],
                function_code=f"0x{fc:02X}",
                reason=(
                    f"Blocked Modbus write operation '{_MODBUS_WRITE_FCS[fc]}' "
                    "(FC 0x" + f"{fc:02X}) under read-only OT guard."
                ),
                read_only_enforced=True,
                response_frame_hex=exc_frame.hex(),
            )
        return OTInspectionVerdict(
            protocol="modbus_tcp",
            allowed=True,
            action="ALLOW",
            operation=_MODBUS_WRITE_FCS[fc],
            function_code=f"0x{fc:02X}",
            reason="Write function permitted under approved JIT write session.",
            read_only_enforced=False,
        )
    if read_only:
        exc_frame = build_modbus_exception_frame(tx_id, unit_id, fc, 0x01)
        return OTInspectionVerdict(
            protocol="modbus_tcp",
            allowed=False,
            action="BLOCK",
            operation=f"Diagnostics/Vendor FC 0x{fc:02X}",
            function_code=f"0x{fc:02X}",
            reason=f"Unallowlisted Modbus function 0x{fc:02X} blocked in read-only mode.",
            read_only_enforced=True,
            response_frame_hex=exc_frame.hex(),
        )
    return OTInspectionVerdict(
        protocol="modbus_tcp",
        allowed=True,
        action="ALLOW",
        operation=f"Function 0x{fc:02X}",
        function_code=f"0x{fc:02X}",
        reason="Non-read Modbus function allowed in authorized write mode.",
        read_only_enforced=False,
    )


def inspect_dnp3_frame(frame: bytes, *, read_only: bool = True) -> OTInspectionVerdict:
    """Inspect a DNP3 link/application frame and block breaker/control or restart codes.

    Args:
        frame: Raw DNP3 frame bytes beginning with ``0x05 0x64``.
        read_only: When True, block SELECT, OPERATE, WRITE, and RESTART codes.

    Returns:
        OTInspectionVerdict: Inspection outcome.
    """
    if len(frame) < 10 or frame[0] != 0x05 or frame[1] != 0x64:
        return OTInspectionVerdict(
            protocol="dnp3",
            allowed=False,
            action="BLOCK",
            operation="Invalid DNP3 Frame",
            function_code="0x00",
            reason="Frame missing mandatory 0x0564 DNP3 start delimiter.",
            read_only_enforced=read_only,
        )
    fc = frame[9]
    if fc in _DNP3_READ_FCS:
        return OTInspectionVerdict(
            protocol="dnp3",
            allowed=True,
            action="ALLOW",
            operation=_DNP3_READ_FCS[fc],
            function_code=f"0x{fc:02X}",
            reason="Permitted read-only DNP3 telemetry request.",
            read_only_enforced=read_only,
        )
    op = _DNP3_CONTROL_FCS.get(fc, f"FC_0x{fc:02X}")
    if read_only:
        return OTInspectionVerdict(
            protocol="dnp3",
            allowed=False,
            action="BLOCK",
            operation=op,
            function_code=f"0x{fc:02X}",
            reason=f"Blocked DNP3 control/restart command '{op}' under read-only guard.",
            read_only_enforced=True,
        )
    return OTInspectionVerdict(
        protocol="dnp3",
        allowed=True,
        action="ALLOW",
        operation=op,
        function_code=f"0x{fc:02X}",
        reason="DNP3 control command permitted under approved JIT write session.",
        read_only_enforced=False,
    )


def inspect_opcua_frame(frame: bytes, *, read_only: bool = True) -> OTInspectionVerdict:
    """Inspect an OPC-UA binary TCP frame (`HEL`/`OPN`/`MSG`) for Read vs Write/Call nodes.

    Args:
        frame: Raw OPC-UA binary protocol bytes.
        read_only: When True, block ``WriteRequest`` (673) and ``CallRequest`` (712).

    Returns:
        OTInspectionVerdict: Inspection outcome.
    """
    if len(frame) < 8:
        return OTInspectionVerdict(
            protocol="opcua",
            allowed=False,
            action="BLOCK",
            operation="Malformed OPC-UA Frame",
            function_code="unknown",
            reason="OPC-UA frame shorter than 8-byte header.",
            read_only_enforced=read_only,
        )
    msg_type = frame[:3].decode("ascii", errors="replace")
    if msg_type in {"HEL", "ACK", "OPN", "CLO"}:
        return OTInspectionVerdict(
            protocol="opcua",
            allowed=True,
            action="ALLOW",
            operation=f"Session {msg_type}",
            function_code=msg_type,
            reason="OPC-UA session handshake/channel frame permitted.",
            read_only_enforced=read_only,
        )
    if msg_type != "MSG":
        return OTInspectionVerdict(
            protocol="opcua",
            allowed=False,
            action="BLOCK",
            operation=f"Unknown Chunk {msg_type}",
            function_code=msg_type,
            reason="Unrecognized OPC-UA message chunk header.",
            read_only_enforced=read_only,
        )

    node_id = 0
    if len(frame) >= 28 and frame[24] == 0x01:
        node_id = struct.unpack("<H", frame[26:28])[0]
    text_probe = frame.decode("utf-8", errors="ignore").lower()
    if (
        node_id in _OPCUA_WRITE_NODE_IDS
        or "writerequest" in text_probe
        or "callrequest" in text_probe
    ):
        op = _OPCUA_WRITE_NODE_IDS.get(node_id, "WriteRequest/CallRequest")
        if read_only:
            return OTInspectionVerdict(
                protocol="opcua",
                allowed=False,
                action="BLOCK",
                operation=op,
                function_code=f"NodeId:{node_id or 'marker'}",
                reason=f"Blocked OPC-UA '{op}' under read-only OT guard.",
                read_only_enforced=True,
            )
        return OTInspectionVerdict(
            protocol="opcua",
            allowed=True,
            action="ALLOW",
            operation=op,
            function_code=f"NodeId:{node_id or 'marker'}",
            reason="OPC-UA write/method call allowed under JIT write session.",
            read_only_enforced=False,
        )

    op = _OPCUA_READ_NODE_IDS.get(node_id, "Browse/ReadRequest")
    return OTInspectionVerdict(
        protocol="opcua",
        allowed=True,
        action="ALLOW",
        operation=op,
        function_code=f"NodeId:{node_id or 631}",
        reason="Permitted read-only OPC-UA telemetry browse/read.",
        read_only_enforced=read_only,
    )


def inspect_iec61850_frame(frame: bytes, *, read_only: bool = True) -> OTInspectionVerdict:
    """Inspect an IEC 61850 MMS TPKT frame (``0x03 0x00``) for control/operate commands.

    Args:
        frame: Raw TPKT + MMS payload bytes.
        read_only: When True, block ``Operate``, ``SelectWithValue``, and ``Write``.

    Returns:
        OTInspectionVerdict: Inspection outcome.
    """
    if len(frame) < 5 or frame[0] != 0x03 or frame[1] != 0x00:
        return OTInspectionVerdict(
            protocol="iec61850",
            allowed=False,
            action="BLOCK",
            operation="Malformed TPKT",
            function_code="unknown",
            reason="Frame missing RFC 1006 TPKT header (0x03 0x00) used by IEC 61850 MMS.",
            read_only_enforced=read_only,
        )
    text_probe = frame[4:].decode("utf-8", errors="ignore").lower()
    blocked_markers = ("operate", "selectwithvalue", "cancel", "mms:write", "write ")
    if any(marker in text_probe for marker in blocked_markers):
        op = "MMS:Operate/Write"
        if read_only:
            return OTInspectionVerdict(
                protocol="iec61850",
                allowed=False,
                action="BLOCK",
                operation=op,
                function_code="MMS-CTRL",
                reason="Blocked IEC 61850 substation breaker Operate/Write in read-only mode.",
                read_only_enforced=True,
            )
        return OTInspectionVerdict(
            protocol="iec61850",
            allowed=True,
            action="ALLOW",
            operation=op,
            function_code="MMS-CTRL",
            reason="IEC 61850 control allowed under JIT write authorization.",
            read_only_enforced=False,
        )

    return OTInspectionVerdict(
        protocol="iec61850",
        allowed=True,
        action="ALLOW",
        operation="MMS:Read/GetNameList",
        function_code="MMS-READ",
        reason="Permitted read-only IEC 61850 logical node query.",
        read_only_enforced=read_only,
    )


def inspect_ot_frame(
    protocol: OTProtocol,
    frame: bytes,
    *,
    read_only: bool = True,
) -> OTInspectionVerdict:
    """Dispatch binary OT frame inspection to the matching protocol decoder."""
    if protocol == "modbus_tcp":
        return inspect_modbus_tcp_frame(frame, read_only=read_only)
    if protocol == "dnp3":
        return inspect_dnp3_frame(frame, read_only=read_only)
    if protocol == "opcua":
        return inspect_opcua_frame(frame, read_only=read_only)
    return inspect_iec61850_frame(frame, read_only=read_only)


@dataclass
class _RunningOTProxy:
    meta: OTProxySessionOut
    server: asyncio.Server
    tasks: set[asyncio.Task[Any]] = field(default_factory=set)


class OTProtocolProxyManager:
    """Async TCP proxy enforcing Layer-7 read-only OT protocol inspection."""

    def __init__(self, audit_service: Any = None) -> None:
        self._audit = audit_service
        self._sessions: dict[str, _RunningOTProxy] = {}

    def list_sessions(self) -> list[OTProxySessionOut]:
        """List active Layer-7 OT proxy listeners."""
        return [entry.meta for entry in self._sessions.values()]

    async def _audit_frame(
        self,
        meta: OTProxySessionOut,
        verdict: OTInspectionVerdict,
    ) -> None:
        if self._audit is None:
            return
        with contextlib.suppress(Exception):
            await self._audit.record_event(
                event_category="security" if not verdict.allowed else "gateway",
                actor=meta.actor,
                zone=meta.zone,
                action="OT_L7_FRAME_ALLOWED" if verdict.allowed else "OT_L7_FRAME_BLOCKED",
                target=f"{meta.protocol}:{meta.target_host}:{meta.target_port}",
                payload={
                    "session_id": meta.id,
                    "operation": verdict.operation,
                    "function_code": verdict.function_code,
                    "reason": verdict.reason,
                },
            )

    async def start_session(self, req: OTProxySessionCreateIn) -> OTProxySessionOut:
        """Bind a local TCP listener inspecting Modbus/DNP3/OPC-UA/IEC 61850 traffic."""
        sid = f"otl7-{uuid.uuid4().hex[:10]}"
        tasks: set[asyncio.Task[Any]] = set()
        meta = OTProxySessionOut(
            id=sid,
            protocol=req.protocol,
            target_host=req.target_host.strip(),
            target_port=int(req.target_port),
            listen_host=req.listen_host.strip() or "127.0.0.1",
            listen_port=int(req.listen_port),
            zone=req.zone.strip() or "ot-scada",
            read_only=bool(req.read_only),
            actor=req.actor.strip() or "operator",
            started_at=datetime.now(UTC).isoformat(),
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

                async def _upstream_loop() -> None:
                    while True:
                        chunk = await c_reader.read(8192)
                        if not chunk:
                            break
                        meta.frames_inspected += 1
                        verdict = inspect_ot_frame(
                            meta.protocol,
                            chunk,
                            read_only=meta.read_only,
                        )
                        if not verdict.allowed:
                            meta.frames_blocked += 1
                            await self._audit_frame(meta, verdict)
                            if verdict.response_frame_hex:
                                c_writer.write(bytes.fromhex(verdict.response_frame_hex))
                                await c_writer.drain()
                            continue
                        if u_writer is not None:
                            u_writer.write(chunk)
                            await u_writer.drain()

                async def _downstream_loop() -> None:
                    while True:
                        if u_reader is None:
                            break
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
                _logger.warning(f"[onepam-ot-l7] Proxy client error on {sid}: {exc}")
            finally:
                if u_writer is not None:
                    with contextlib.suppress(Exception):
                        u_writer.close()
                        await u_writer.wait_closed()
                with contextlib.suppress(Exception):
                    c_writer.close()
                    await c_writer.wait_closed()

        def _spawn(r: asyncio.StreamReader, w: asyncio.StreamWriter) -> None:
            task = asyncio.create_task(_handle_client(r, w))
            tasks.add(task)
            task.add_done_callback(tasks.discard)

        server = await asyncio.start_server(
            _spawn,
            host=meta.listen_host,
            port=req.listen_port,
        )
        socks = server.sockets or []
        if socks:
            meta.listen_port = int(socks[0].getsockname()[1])
        self._sessions[sid] = _RunningOTProxy(meta=meta, server=server, tasks=tasks)
        return meta

    async def stop_session(self, session_id: str) -> bool:
        """Close an active Layer-7 OT proxy listener and mark it stopped."""
        entry = self._sessions.pop(session_id, None)
        if entry is None:
            return False
        entry.meta.status = "stopped"
        entry.server.close()
        with contextlib.suppress(Exception):
            await entry.server.wait_closed()
        for task in list(entry.tasks):
            task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await task
        return True

    async def stop_all(self) -> None:
        """Stop all active Layer-7 OT proxy listeners on shutdown."""
        for sid in list(self._sessions.keys()):
            await self.stop_session(sid)
