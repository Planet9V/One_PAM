"""HTML5 RDP/VNC Guacamole protocol WebSocket proxy (guacd:4822) with Policy ACL gates."""

from __future__ import annotations

import asyncio
import contextlib
import sys

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect

from onepam.auth.rbac import WebSocketAuthError, authenticate_websocket
from onepam.core.state import AirlockState

router = APIRouter(tags=["rdp-ws"])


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
    """Proxy Guacamole protocol frames between browser canvas and ``guacd:4822``."""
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

    async def _browser_to_guacd() -> None:
        while True:
            data = await websocket.receive_text()
            if data:
                writer.write(data.encode("utf-8"))
                await writer.drain()

    async def _guacd_to_browser() -> None:
        while True:
            chunk = await reader.read(8192)
            if not chunk:
                break
            await websocket.send_text(chunk.decode("utf-8", errors="ignore"))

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
