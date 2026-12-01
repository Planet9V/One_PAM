"""Native Apache-2.0 Gateway Status, Serial/Telnet RFC 2217 WS, and HTTPS OT Reverse Proxy."""

from __future__ import annotations

from typing import Annotated

from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Query,
    Request,
    Response,
    WebSocket,
    WebSocketDisconnect,
)

from onepam.auth.rbac import (
    Principal,
    WebSocketAuthError,
    authenticate_websocket,
    require_permission,
)
from onepam.core.state import AirlockState, StateDep
from onepam.gateways.historian_sql_proxy import (
    HistorianQueryIn,
    HistorianQueryOut,
    HistorianSQLBlockedError,
)
from onepam.gateways.https_ot_proxy import HTTPSProxyBlockedError
from onepam.gateways.serial_bridge import SerialConsoleBridge

router = APIRouter(tags=["gateways"])


@router.get(
    "/api/v1/gateways/status",
    dependencies=[Depends(require_permission("assets:read"))],
)
async def gateway_status(state: StateDep) -> dict[str, object]:
    """Report native Apache-2.0 gateway capabilities and zero-GPLv3 KoKo retirement state."""
    ssh_gw = state.native_ssh_gateway
    return {
        "koko_retired": True,
        "license_posture": "Apache-2.0",
        "active_sector_pack": state.active_pack.id if state.active_pack else "default_ci",
        "gateways": {
            "native_ssh_sftp": {
                "engine": "asyncssh",
                "enabled": bool(state.settings.native_ssh_gateway_enabled),
                "running": ssh_gw.running if ssh_gw is not None else False,
                "port": (
                    ssh_gw.port if ssh_gw is not None else state.settings.native_ssh_gateway_port
                ),
                "sftp_sha256_quarantine": True,
            },
            "serial_telnet_rfc2217": {
                "engine": "RFC2217Codec + SerialConsoleBridge",
                "websocket_path": "/ws/serial/{session_id}",
                "ot_soft_exit": True,
            },
            "rdp_vnc": {
                "engine": "guacd (Apache-2.0)",
                "host": state.settings.guacd_host,
                "port": state.settings.guacd_port,
            },
            "https_ot_proxy": {
                "engine": "HTTPSOTPortalProxy",
                "path": "/api/v1/proxy/ot/{asset_id}/{subpath}",
                "ssrf_guard": True,
                "read_only_sis_enforced": True,
            },
        },
    }


@router.api_route(
    "/api/v1/proxy/ot/{asset_id}/{subpath:path}",
    methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
)
async def proxy_ot_web_console(
    asset_id: str,
    subpath: str,
    request: Request,
    state: StateDep,
    principal: Annotated[Principal, Depends(require_permission("assets:read"))],
) -> Response:
    """Forward audited HTTPS requests to registered DERMS, RTAC, or Ignition consoles."""
    if state.https_ot_proxy is None:
        raise HTTPException(status_code=503, detail="HTTPS OT proxy is not initialized.")

    body = await request.body()
    try:
        result = await state.https_ot_proxy.forward(
            asset_id=asset_id,
            method=request.method,
            subpath=subpath,
            query=request.url.query,
            headers=dict(request.headers),
            body=body,
            audit_service=state.audit_service,
            actor=principal.username,
        )
    except HTTPSProxyBlockedError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc

    return Response(
        content=result.body,
        status_code=result.status_code,
        media_type=result.content_type,
        headers=result.headers,
    )


@router.post(
    "/api/v1/proxy/historian/{asset_id}/query",
    response_model=HistorianQueryOut,
)
async def query_historian_readonly(
    asset_id: str,
    payload: HistorianQueryIn,
    state: StateDep,
    principal: Annotated[Principal, Depends(require_permission("assets:read"))],
) -> HistorianQueryOut:
    """Execute a read-only, column-masked SELECT query against a registered historian."""
    if state.historian_proxy is None:
        raise HTTPException(status_code=503, detail="Historian proxy is not initialized.")
    try:
        return await state.historian_proxy.execute(
            asset_id=asset_id,
            sql=payload.sql,
            max_rows=payload.max_rows,
            audit_service=state.audit_service,
            actor=principal.username,
        )
    except HistorianSQLBlockedError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc


@router.websocket("/ws/serial/{session_id}")
async def serial_console_ws(
    websocket: WebSocket,
    session_id: str,
    asset_id: str = Query(default="ast:sel-451-relay"),
    zone: str = Query(default="ot-substation"),
    host: str = Query(default=""),
    port: int = Query(default=2217),
    baud_rate: int = Query(default=9600),
) -> None:
    """Serve an OT-Soft-Exit-guarded interactive Serial/RFC-2217 console WebSocket."""
    state: AirlockState = websocket.app.state.airlock
    try:
        principal = await authenticate_websocket(
            websocket,
            state,
            permission="assets:read",
            target_zone=zone,
        )
    except WebSocketAuthError:
        await websocket.close(code=1008)
        return

    await websocket.accept()
    await state.audit_service.record_event(
        event_category="gateway",
        actor=principal.username,
        zone=zone,
        action="SERIAL_SESSION_OPENED",
        target=session_id,
        payload={"asset_id": asset_id},
    )
    target_host = host
    target_port = port
    asset = state.asset_store.get_asset(asset_id)
    if asset is not None and not target_host and asset.serial_host:
        target_host = asset.serial_host
        target_port = asset.serial_port or port

    profile = state.sentinel_profile
    bridge = SerialConsoleBridge(
        host=target_host,
        port=target_port,
        baud_rate=baud_rate,
        zone=zone,
        timeout_seconds=state.settings.serial_console_timeout_seconds,
        extra_rules=profile.extra_rules if profile is not None else (),
        extra_high_criticality_zones=(
            profile.high_criticality_zones if profile is not None else ()
        ),
        extra_ot_zones=(
            profile.safe_mode_zones if profile is not None else tuple(state.settings.ot_zones)
        ),
    )
    if target_host:
        await bridge.connect()

    try:
        await websocket.send_json(
            {
                "type": "ready",
                "session_id": session_id,
                "asset_id": asset_id,
                "zone": zone,
                "mode": "rfc2217-live" if bridge.connected else "rfc2217-sandbox",
            }
        )
        while True:
            cmd = await websocket.receive_text()
            if not cmd.strip():
                continue
            outcome = await bridge.send_command(cmd)
            await websocket.send_json(outcome)
    except WebSocketDisconnect:
        pass
    finally:
        await bridge.close()
        await state.audit_service.record_event(
            event_category="gateway",
            actor=principal.username,
            zone=zone,
            action="SERIAL_SESSION_CLOSED",
            target=session_id,
            payload={"asset_id": asset_id},
        )
