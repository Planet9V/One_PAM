"""HTML5 RDP/VNC Guacamole protocol WebSocket proxy with Policy ACL & .guac archival."""

from __future__ import annotations

import asyncio
import contextlib
from typing import Any

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect

from onepam.auth.rbac import WebSocketAuthError, authenticate_websocket
from onepam.core.logging import get_logger
from onepam.core.state import AirlockState
from onepam.gateways.guac_inspector import GuacInstructionParser, GuacPolicyEnforcer
from onepam.koko_bridge.ssh_proxy import parse_host_port
from onepam.policies.enforcer import (
    SessionAuthorizationError,
    authorize_session_access,
    validate_websocket_origin,
)
from onepam.search.models import SessionEventIn, SessionIngestIn
from onepam.sentinel.session_guard import SessionGuardStateMachine

_logger = get_logger(__name__)

router = APIRouter(tags=["rdp-ws"])

_MAX_GUAC_RECORDING_BYTES = 16 * 1024 * 1024


def encode_guac_instruction(*elements: str) -> str:
    """Encode elements into an Apache Guacamole wire instruction (``len.val,...;``)."""
    return ",".join(f"{len(el)}.{el}" for el in elements) + ";"


async def _connect_guacd(host: str, port: int):
    """Open async TCP connection to guacd daemon with cellular-tolerant timeout."""
    return await asyncio.wait_for(asyncio.open_connection(host, port), timeout=5.0)


async def perform_guacd_handshake(
    reader: Any,
    writer: Any,
    *,
    protocol: str,
    hostname: str,
    port: int,
    username: str,
    password: str,
    width: int = 1280,
    height: int = 720,
    dpi: int = 96,
    leftover_chunks: list[str] | None = None,
) -> str:
    """Execute the Apache Guacamole ``select`` -> ``args`` -> ``connect`` -> ``ready`` handshake.

    Args:
        reader: Async stream reader connected to ``guacd:4822``.
        writer: Async stream writer connected to ``guacd:4822``.
        protocol: Target Guacamole protocol (``rdp`` or ``vnc``).
        hostname: Target host IP or DNS name resolved server-side from ``AssetStore``.
        port: Target protocol port (e.g., ``3389`` or ``5900``).
        username: Target credential username resolved server-side from ``VaultAccountStore``.
        password: Target credential password resolved server-side from ``VaultAccountStore``.
        width: Display width in pixels.
        height: Display height in pixels.
        dpi: Display resolution in DPI.
        leftover_chunks: Optional output list receiving any server instructions delivered in the
            same read chunk after ``ready``.

    Returns:
        str: Assigned Guacamole connection ID from the ``ready`` instruction.

    Raises:
        RuntimeError: If ``guacd`` returns an ``error`` instruction or closes mid-handshake.
        TimeoutError: If ``guacd`` fails to respond within the handshake window.
    """
    writer.write(encode_guac_instruction("select", protocol).encode("utf-8"))
    await writer.drain()

    parser = GuacInstructionParser()
    args_instr = None
    buffered_after_args: list[str] = []

    while args_instr is None:
        chunk = await asyncio.wait_for(reader.read(4096), timeout=15.0)
        if not chunk:
            raise RuntimeError("guacd closed connection before sending args")
        parsed = parser.feed(chunk.decode("utf-8", errors="ignore"))
        for idx, instr in enumerate(parsed):
            if instr.opcode == "error":
                raise RuntimeError(f"guacd args error: {','.join(instr.args)}")
            if instr.opcode == "args":
                args_instr = instr
                buffered_after_args.extend(item.raw for item in parsed[idx + 1 :])
                break

    param_map = {
        "hostname": hostname,
        "port": str(port),
        "username": username,
        "password": password,
        "security": "any",
        "ignore-cert": "true",
        "width": str(width),
        "height": str(height),
        "dpi": str(dpi),
        "resize-method": "display-update",
        "disable-audio": "true",
    }
    connect_values = [
        param if param.startswith("VERSION_") else param_map.get(param, "")
        for param in args_instr.args
    ]
    handshake_frames = (
        encode_guac_instruction("size", str(width), str(height), str(dpi))
        + encode_guac_instruction("audio")
        + encode_guac_instruction("video")
        + encode_guac_instruction("image", "image/png", "image/jpeg", "image/webp")
        + encode_guac_instruction("connect", *connect_values)
    )
    writer.write(handshake_frames.encode("utf-8"))
    await writer.drain()

    # Inspect any already-received post-args instructions before reading again
    pending_instrs = []
    if buffered_after_args:
        tmp_parser = GuacInstructionParser()
        pending_instrs = tmp_parser.feed("".join(buffered_after_args))

    while True:
        for idx, instr in enumerate(pending_instrs):
            if instr.opcode == "error":
                raise RuntimeError(f"guacd connect error: {','.join(instr.args)}")
            if instr.opcode == "ready":
                conn_id = instr.args[0] if instr.args else ""
                if leftover_chunks is not None:
                    tail = "".join(item.raw for item in pending_instrs[idx + 1 :])
                    if parser._buf:
                        tail += parser._buf
                        parser._buf = ""
                    if tail:
                        leftover_chunks.append(tail)
                return conn_id

        chunk = await asyncio.wait_for(reader.read(4096), timeout=15.0)
        if not chunk:
            raise RuntimeError("guacd closed connection before sending ready")
        pending_instrs = parser.feed(chunk.decode("utf-8", errors="ignore"))


async def _resolve_rdp_target(
    state: AirlockState,
    *,
    asset_id: str,
    protocol: str,
    fallback_operator: str,
) -> tuple[str, int, str, str]:
    """Resolve target host/port and vaulted target credentials server-side."""
    default_port = 5900 if protocol == "vnc" else 3389
    asset = state.asset_store.get_asset(asset_id)
    if asset is not None:
        hostname, port = parse_host_port(asset.address, default_port=default_port)
    else:
        hostname, port = asset_id, default_port

    if not hostname:
        hostname = asset_id

    accounts = state.vault_store.list_accounts(asset_id=asset_id)
    if accounts:
        acct = next((item for item in accounts if item.privileged), accounts[0])
        secret = await state.vault_store.reveal_secret(acct.id)
        return hostname, port, acct.username, secret

    if state.settings.production_mode:
        raise SessionAuthorizationError(
            f"No vaulted credentials configured for asset '{asset_id}'",
            status_code=403,
            ws_code=4403,
        )
    return hostname, port, fallback_operator, ""


@router.websocket("/ws/rdp/{session_id}")
async def rdp_guacd_websocket(
    websocket: WebSocket,
    session_id: str,
    zone: str = Query(default="ot-scada"),
    asset_id: str = Query(default="ast:scada-hmi"),
    protocol: str = Query(default="rdp"),
    operator: str = Query(default=""),
    token_id: str = Query(default=""),
    mode: str = Query(default="raw"),
    width: int = Query(default=1280, ge=320, le=3840),
    height: int = Query(default=720, ge=240, le=2160),
    dpi: int = Query(default=96, ge=72, le=300),
) -> None:
    """Proxy Guacamole frames between browser & ``guacd:4822`` with ACLs & ``.guac`` archival."""
    state: AirlockState = websocket.app.state.airlock
    clean_protocol = protocol.rstrip("?").strip().lower() or "rdp"
    try:
        validate_websocket_origin(websocket, state)
        principal = await authenticate_websocket(
            websocket,
            state,
            permission="sessions:connect",
            target_zone=zone,
        )
        await authorize_session_access(
            state,
            principal,
            zone=zone,
            asset_id=asset_id,
            action="connect",
            protocol=clean_protocol,
        )
    except WebSocketAuthError as exc:
        await websocket.close(code=exc.code, reason=exc.reason)
        return
    except SessionAuthorizationError as exc:
        await websocket.close(code=exc.ws_code, reason=exc.reason)
        return

    effective_operator = (
        principal.username if principal.authenticated else (operator.strip() or principal.username)
    )
    effective_role = principal.role if principal.authenticated else "Operator"
    caps = state.policy_store.session_capabilities(zone=zone, role=effective_role)
    access_acl = caps.get("access_requirements") or {}
    if not isinstance(access_acl, dict):
        access_acl = {}
    clipboard = caps.get("clipboard", {})
    file_transfer = caps.get("file_transfer", {})
    clip_dict = clipboard if isinstance(clipboard, dict) else {}
    ft_dict = file_transfer if isinstance(file_transfer, dict) else {}

    enforcer = GuacPolicyEnforcer(
        allow_copy=bool(clip_dict.get("allow_copy", True)),
        allow_paste=bool(clip_dict.get("allow_paste", True)),
        allow_upload=bool(ft_dict.get("allow_upload", True)),
        allow_download=bool(ft_dict.get("allow_download", True)),
    )

    requested_protos = {
        item.strip().lower()
        for item in websocket.headers.get("sec-websocket-protocol", "").split(",")
        if item.strip()
    }
    subprotocol = "guacamole" if "guacamole" in requested_protos else None
    await websocket.accept(subprotocol=subprotocol)

    if token_id:
        try:
            await state.single_use.consume_token(token_id)
        except (KeyError, ValueError) as exc:
            if mode == "guac":
                await websocket.send_text(encode_guac_instruction("error", str(exc), "514"))
            else:
                await websocket.send_json(
                    {
                        "type": "terminated",
                        "detail": f"Single-use token rejected: {exc}",
                    }
                )
            await websocket.close(code=4403, reason=f"Single-use token rejected: {exc}")
            return

    if mode != "guac":
        await websocket.send_json(
            {
                "type": "status",
                "session_id": session_id,
                "operator": effective_operator,
                "asset_id": asset_id,
                "protocol": clean_protocol,
                "guacd_target": f"{state.settings.guacd_host}:{state.settings.guacd_port}",
                "clipboard_acl": clipboard,
                "file_transfer_acl": file_transfer,
                "require_step_up_mfa": access_acl.get("require_step_up_mfa", False),
            }
        )

    try:
        reader, writer = await _connect_guacd(state.settings.guacd_host, state.settings.guacd_port)
    except (OSError, TimeoutError) as exc:
        _logger.warning(f"[onepam-rdp] guacd bridge unreachable: {exc}")
        if mode == "guac":
            with contextlib.suppress(Exception):
                await websocket.send_text(
                    encode_guac_instruction("error", f"guacd unreachable: {exc}", "519")
                )
            await websocket.close(code=1011, reason="guacd offline")
        else:
            await websocket.send_json(
                {
                    "type": "guacd_offline",
                    "detail": (
                        f"guacd ({state.settings.guacd_host}:{state.settings.guacd_port}) "
                        "is offline in this profile; start docker compose with '--profile rdp'."
                    ),
                }
            )
            await websocket.close(code=1000)
        return

    guac_recording = bytearray()
    leftover_chunks: list[str] = []

    if mode == "guac":
        try:
            hostname, port, target_user, target_pass = await _resolve_rdp_target(
                state,
                asset_id=asset_id,
                protocol=clean_protocol,
                fallback_operator=effective_operator,
            )
            connection_id = await perform_guacd_handshake(
                reader,
                writer,
                protocol=clean_protocol,
                hostname=hostname,
                port=port,
                username=target_user,
                password=target_pass,
                width=width,
                height=height,
                dpi=dpi,
                leftover_chunks=leftover_chunks,
            )
            await websocket.send_text(encode_guac_instruction("", connection_id))
        except SessionAuthorizationError as exc:
            writer.close()
            with contextlib.suppress(Exception):
                await websocket.send_text(encode_guac_instruction("error", exc.reason, "514"))
            await websocket.close(code=exc.ws_code, reason=exc.reason)
            return
        except (OSError, TimeoutError, RuntimeError, ValueError) as exc:
            _logger.warning(f"[onepam-rdp] guacd handshake failed: {exc}")
            writer.close()
            with contextlib.suppress(Exception):
                await websocket.send_text(encode_guac_instruction("error", str(exc), "519"))
            await websocket.close(code=1011, reason="guacd handshake failed")
            return

    canonical_vendor_sid = (
        f"vendor-{effective_operator.removeprefix('vendor:')}"
        if effective_operator.startswith("vendor:")
        else ""
    )
    existing_vendor_guard = (
        state.active_session_guards.get(canonical_vendor_sid) if canonical_vendor_sid else None
    )
    reused_vendor_guard = existing_vendor_guard is not None
    if existing_vendor_guard is not None:
        guard = existing_vendor_guard
    else:
        guard = SessionGuardStateMachine(
            session_id=session_id,
            zone=zone,
            operator=effective_operator,
            asset_id=asset_id,
        )
        state.active_session_guards[session_id] = guard
    closers = getattr(state, "active_session_closers", None)

    async def _close_rdp_session() -> None:
        with contextlib.suppress(Exception):
            writer.close()
        with contextlib.suppress(Exception):
            await websocket.close(code=4403, reason="Session closed by Airlock policy/JIT reaper")

    _close_rdp_session._session_meta = {  # type: ignore[attr-defined]
        "operator": effective_operator,
        "zone": zone,
        "asset_id": asset_id,
    }
    if isinstance(closers, dict):
        closers[session_id] = _close_rdp_session

    async def _audit_blocks(blocked: list[str], direction: str) -> None:
        if not blocked:
            return
        with contextlib.suppress(Exception):
            await state.audit_service.record_event(
                event_category="policy",
                actor=effective_operator,
                zone=zone,
                action="RDP_POLICY_BLOCKED",
                target=session_id,
                payload={"asset_id": asset_id, "direction": direction, "blocked": blocked},
            )

    tunnel_parser = GuacInstructionParser()

    async def _browser_to_guacd() -> None:
        while True:
            data = await websocket.receive_text()
            if not data:
                continue
            if mode == "guac":
                forward_parts: list[str] = []
                for instr in tunnel_parser.feed(data):
                    if instr.opcode == "":
                        await websocket.send_text(instr.raw)
                    else:
                        forward_parts.append(instr.raw)
                if not forward_parts:
                    continue
                payload_chunk = "".join(forward_parts)
            else:
                payload_chunk = data

            filtered, blocked = enforcer.filter_client_chunk(payload_chunk)
            if blocked:
                await _audit_blocks(blocked, "client_to_guacd")
            if filtered:
                writer.write(filtered.encode("utf-8"))
                await writer.drain()

    async def _forward_server_text(decoded: str) -> None:
        filtered, blocked = enforcer.filter_server_chunk(decoded)
        if blocked:
            await _audit_blocks(blocked, "guacd_to_client")
        if filtered:
            encoded = filtered.encode("utf-8")
            if len(guac_recording) + len(encoded) <= _MAX_GUAC_RECORDING_BYTES:
                guac_recording.extend(encoded)
            await websocket.send_text(filtered)

    async def _guacd_to_browser() -> None:
        for tail in leftover_chunks:
            await _forward_server_text(tail)
        while True:
            chunk = await reader.read(8192)
            if not chunk:
                break
            await _forward_server_text(chunk.decode("utf-8", errors="ignore"))

    try:
        t_in = asyncio.create_task(_browser_to_guacd())
        t_out = asyncio.create_task(_guacd_to_browser())
        _, pending = await asyncio.wait(
            [t_in, t_out],
            return_when=asyncio.FIRST_COMPLETED,
        )
        for task in pending:
            task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await task
    except WebSocketDisconnect:
        pass
    finally:
        if not reused_vendor_guard:
            state.active_session_guards.pop(session_id, None)
        if isinstance(closers, dict):
            closers.pop(session_id, None)
        writer.close()
        with contextlib.suppress(Exception):
            await writer.wait_closed()
        if guac_recording:
            with contextlib.suppress(Exception):
                stored = await state.storage_service.put_bytes_async(
                    object_key=f"recordings/{session_id}.guac",
                    data=bytes(guac_recording),
                    content_type="application/x-guacamole",
                )
                await state.audit_service.record_event(
                    event_category="rdp",
                    actor=effective_operator,
                    zone=zone,
                    action="rdp_session_closed",
                    target=session_id,
                    payload={
                        "asset_id": asset_id,
                        "protocol": clean_protocol,
                        "recording_sha256": stored.sha256,
                        "bytes": len(guac_recording),
                    },
                )
                asset = state.asset_store.get_asset(asset_id)
                asset_name = asset.name if asset is not None else asset_id
                await state.search_store.ingest_session(
                    SessionIngestIn(
                        session_key=session_id,
                        operator=effective_operator,
                        identity_source="airlock-rdp",
                        asset_name=asset_name,
                        asset_zone=zone,
                        protocol=clean_protocol.upper(),
                        account_used=effective_operator,
                        approval_mode="jit_4eyes" if "ot" in zone else "rbac",
                        summary=(
                            f"Remote Desktop ({clean_protocol.upper()}) session to "
                            f"{asset_name} ({len(guac_recording)} bytes recorded)."
                        ),
                        recording_uri=stored.storage_uri,
                        recording_sha256=stored.sha256,
                        events=[
                            SessionEventIn(
                                seq=1,
                                event_type="rdp_stream",
                                content=(
                                    f"{clean_protocol.upper()} session {session_id} -> {asset_name}"
                                ),
                                risk_score=0,
                                sentinel_action="OBSERVE",
                            )
                        ],
                    )
                )
