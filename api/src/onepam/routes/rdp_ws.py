"""HTML5 RDP/VNC Guacamole protocol WebSocket proxy with Policy ACL & .guac archival."""

from __future__ import annotations

import asyncio
import contextlib
import sys

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect

from onepam.auth.rbac import WebSocketAuthError, authenticate_websocket
from onepam.core.state import AirlockState
from onepam.gateways.guac_inspector import GuacPolicyEnforcer

router = APIRouter(tags=["rdp-ws"])

_MAX_GUAC_RECORDING_BYTES = 16 * 1024 * 1024


async def _connect_guacd(host: str, port: int):
    """Open async TCP connection to guacd daemon with bounded timeout."""
    return await asyncio.wait_for(asyncio.open_connection(host, port), timeout=2.0)


@router.websocket("/ws/rdp/{session_id}")
async def rdp_guacd_websocket(
    websocket: WebSocket,
    session_id: str,
    zone: str = Query(default="ot-scada"),
    asset_id: str = Query(default="ast:scada-hmi"),
    protocol: str = Query(default="rdp"),
    operator: str = Query(default="elena"),
) -> None:
    """Proxy Guacamole frames between browser & ``guacd:4822`` with ACLs & ``.guac`` archival."""
    state: AirlockState = websocket.app.state.airlock
    try:
        principal = await authenticate_websocket(
            websocket,
            state,
            permission="sessions:connect",
            target_zone=zone,
        )
    except WebSocketAuthError as exc:
        await websocket.close(code=exc.code, reason=exc.reason)
        return

    effective_operator = principal.username if principal.authenticated else operator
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

    await websocket.accept()
    await websocket.send_json(
        {
            "type": "status",
            "session_id": session_id,
            "operator": effective_operator,
            "asset_id": asset_id,
            "protocol": protocol,
            "guacd_target": f"{state.settings.guacd_host}:{state.settings.guacd_port}",
            "clipboard_acl": clipboard,
            "file_transfer_acl": file_transfer,
            "require_step_up_mfa": access_acl.get("require_step_up_mfa", False),
        }
    )

    try:
        reader, writer = await _connect_guacd(
            state.settings.guacd_host, state.settings.guacd_port
        )
    except (OSError, TimeoutError) as exc:
        print(f"[onepam-rdp] guacd bridge unreachable: {exc}", file=sys.stderr)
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

    async def _browser_to_guacd() -> None:
        while True:
            data = await websocket.receive_text()
            if data:
                filtered, blocked = enforcer.filter_client_chunk(data)
                if blocked:
                    await _audit_blocks(blocked, "client_to_guacd")
                if filtered:
                    writer.write(filtered.encode("utf-8"))
                    await writer.drain()

    async def _guacd_to_browser() -> None:
        while True:
            chunk = await reader.read(8192)
            if not chunk:
                break
            decoded = chunk.decode("utf-8", errors="ignore")
            filtered, blocked = enforcer.filter_server_chunk(decoded)
            if blocked:
                await _audit_blocks(blocked, "guacd_to_client")
            if filtered:
                encoded = filtered.encode("utf-8")
                if len(guac_recording) + len(encoded) <= _MAX_GUAC_RECORDING_BYTES:
                    guac_recording.extend(encoded)
                await websocket.send_text(filtered)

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
                        "protocol": protocol,
                        "recording_sha256": stored.sha256,
                        "bytes": len(guac_recording),
                    },
                )
