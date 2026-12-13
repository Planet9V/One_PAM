"""Native Apache-2.0 Gateway Status, Serial/Telnet RFC 2217 WS, and HTTPS OT Reverse Proxy."""

from __future__ import annotations

import base64
import contextlib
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
from pydantic import BaseModel, Field

from onepam.auth.rbac import (
    Principal,
    PrincipalDep,
    WebSocketAuthError,
    authenticate_websocket,
    has_permission,
    require_permission,
)
from onepam.core.state import AirlockState, StateDep
from onepam.gateways.av_scanner import AVScanConfig, AVScanVerdict
from onepam.gateways.db_wire_proxy import DBWireSessionCreateIn, DBWireSessionOut
from onepam.gateways.historian_sql_proxy import (
    HistorianQueryIn,
    HistorianQueryOut,
    HistorianSQLBlockedError,
)
from onepam.gateways.https_ot_proxy import HTTPSProxyBlockedError, validate_ot_proxy_url
from onepam.gateways.ot_l7_proxy import (
    PRESET_OT_FRAMES,
    OTInspectionVerdict,
    OTInspectRequestIn,
    OTProxySessionCreateIn,
    OTProxySessionOut,
    inspect_ot_frame,
)
from onepam.gateways.serial_bridge import SerialConsoleBridge
from onepam.policies.enforcer import (
    SessionAuthorizationError,
    authorize_session_access,
    validate_websocket_origin,
)
from onepam.sentinel.session_guard import SessionGuardStateMachine

router = APIRouter(tags=["gateways"])

_MUTATING_HTTP_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})


@router.get(
    "/api/v1/gateways/status",
    dependencies=[Depends(require_permission("assets:read"))],
)
async def gateway_status(state: StateDep) -> dict[str, object]:
    """Report native MPL-2.0 gateway capabilities and zero-GPLv3 KoKo retirement state."""
    ssh_gw = state.native_ssh_gateway
    return {
        "koko_retired": True,
        "license_posture": "MPL-2.0",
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
            "sftp_av_cdr": {
                "enabled": (
                    state.sftp_av_scanner.config.enabled if state.sftp_av_scanner else False
                ),
                "engine": (
                    state.sftp_av_scanner.config.engine if state.sftp_av_scanner else "builtin"
                ),
            },
            "db_wire_proxy": {
                "active_sessions": (
                    len(state.db_wire_proxy.list_sessions()) if state.db_wire_proxy else 0
                ),
                "engines": ["postgres", "mssql"],
            },
        },
    }


async def proxy_ot_web_console(
    asset_id: str,
    request: Request,
    state: StateDep,
    principal: Annotated[Principal, Depends(require_permission("assets:read"))],
    subpath: str = "",
) -> Response:
    """Forward audited HTTPS requests to registered DERMS, RTAC, or Ignition consoles."""
    if state.https_ot_proxy is None:
        raise HTTPException(status_code=503, detail="HTTPS OT proxy is not initialized.")

    asset = state.asset_store.get_asset(asset_id)
    if request.method.upper() in _MUTATING_HTTP_METHODS:
        target_zone = asset.zone if asset is not None else None
        if not has_permission(
            principal.role,
            "sessions:connect",
            zones=principal.zones,
            target_zone=target_zone,
        ):
            raise HTTPException(
                status_code=403,
                detail=(
                    f"Role '{principal.role}' lacks permission 'sessions:connect' for OT mutation"
                ),
            )
        if asset is not None:
            try:
                await authorize_session_access(
                    state,
                    principal,
                    zone=asset.zone,
                    asset_id=asset_id,
                    action="connect",
                    protocol="https",
                )
            except SessionAuthorizationError as exc:
                raise HTTPException(status_code=exc.status_code, detail=exc.reason) from exc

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

    resp_headers = dict(result.headers)
    media_lower = (result.content_type or "").lower()
    if any(kind in media_lower for kind in ("html", "svg", "xml")):
        resp_headers["Content-Security-Policy"] = "sandbox allow-scripts allow-forms;"
        resp_headers["X-Content-Type-Options"] = "nosniff"

    return Response(
        content=result.body,
        status_code=result.status_code,
        media_type=result.content_type,
        headers=resp_headers,
    )


for _suffix, _route_path in (
    ("root", "/api/v1/proxy/ot/{asset_id}"),
    ("subpath", "/api/v1/proxy/ot/{asset_id}/{subpath:path}"),
):
    for _http_method in ("GET", "POST", "PUT", "PATCH", "DELETE"):
        router.add_api_route(
            _route_path,
            proxy_ot_web_console,
            methods=[_http_method],
            operation_id=f"proxy_ot_web_console_{_suffix}_{_http_method.lower()}",
        )


@router.post(
    "/api/v1/proxy/historian/{asset_id}/query",
    response_model=HistorianQueryOut,
)
async def query_historian_readonly(
    asset_id: str,
    payload: HistorianQueryIn,
    state: StateDep,
    principal: Annotated[Principal, Depends(require_permission("sessions:connect"))],
) -> HistorianQueryOut:
    """Execute a read-only, column-masked SELECT query against a registered historian."""
    if state.historian_proxy is None:
        raise HTTPException(status_code=503, detail="Historian proxy is not initialized.")

    asset = state.asset_store.get_asset(asset_id)
    if asset is not None:
        if not has_permission(
            principal.role,
            "sessions:connect",
            zones=principal.zones,
            target_zone=asset.zone,
        ):
            raise HTTPException(
                status_code=403,
                detail=f"Role '{principal.role}' lacks access to zone '{asset.zone}'",
            )
        try:
            await authorize_session_access(
                state,
                principal,
                zone=asset.zone,
                asset_id=asset_id,
                action="connect",
                protocol="historian",
            )
        except SessionAuthorizationError as exc:
            raise HTTPException(status_code=exc.status_code, detail=exc.reason) from exc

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
            protocol="serial",
        )
    except WebSocketAuthError as exc:
        await websocket.close(code=exc.code, reason=exc.reason)
        return
    except SessionAuthorizationError as exc:
        await websocket.close(code=exc.ws_code, reason=exc.reason)
        return

    asset = state.asset_store.get_asset(asset_id)
    allowed_hosts = tuple(state.settings.https_proxy_allowed_hosts)
    requested_host = host.strip()
    if asset is not None and asset.serial_host:
        if (
            requested_host
            and requested_host != asset.serial_host
            and requested_host not in allowed_hosts
        ):
            await websocket.close(
                code=4403,
                reason="Serial host override prohibited for registered asset",
            )
            return
        target_host = asset.serial_host
        target_port = asset.serial_port or port
    else:
        target_host = requested_host
        target_port = port
        if target_host and state.settings.production_mode and target_host not in allowed_hosts:
            await websocket.close(
                code=4403,
                reason="Arbitrary serial host prohibited in production mode",
            )
            return

    if target_host:
        try:
            validate_ot_proxy_url(
                f"http://{target_host}:{target_port}",
                allowed_hosts=allowed_hosts,
            )
        except HTTPSProxyBlockedError as exc:
            await websocket.close(code=4403, reason=exc.detail)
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

    guard = SessionGuardStateMachine(
        session_id=session_id,
        zone=zone,
        operator=principal.username,
        active_extra_zones=(
            profile.safe_mode_zones if profile is not None else tuple(state.settings.ot_zones)
        ),
    )
    state.active_session_guards[session_id] = guard
    closers = getattr(state, "active_session_closers", None)

    async def _close_serial_session() -> None:
        with contextlib.suppress(Exception):
            await bridge.close()
        with contextlib.suppress(Exception):
            await websocket.close(code=4403, reason="Serial session closed by JIT reaper")

    _close_serial_session._session_meta = {  # type: ignore[attr-defined]
        "operator": principal.username,
        "zone": zone,
        "asset_id": asset_id,
    }
    if isinstance(closers, dict):
        closers[session_id] = _close_serial_session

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
        state.active_session_guards.pop(session_id, None)
        if isinstance(closers, dict):
            closers.pop(session_id, None)
        await bridge.close()
        await state.audit_service.record_event(
            event_category="gateway",
            actor=principal.username,
            zone=zone,
            action="SERIAL_SESSION_CLOSED",
            target=session_id,
            payload={"asset_id": asset_id},
        )


class SftpScanTestIn(BaseModel):
    """Test or pre-upload AV/CDR scan request for staged SFTP files."""

    filename: str = Field(min_length=1, max_length=255)
    content_b64: str = ""
    text: str = ""


@router.get(
    "/api/v1/gateways/sftp/av-config",
    response_model=AVScanConfig,
    dependencies=[Depends(require_permission("assets:read"))],
)
async def get_sftp_av_config(state: StateDep) -> AVScanConfig:
    """Return active pluggable SFTP AV/CDR scanning hook configuration."""
    return state.sftp_av_scanner.config if state.sftp_av_scanner else AVScanConfig()


@router.put(
    "/api/v1/gateways/sftp/av-config",
    response_model=AVScanConfig,
    dependencies=[Depends(require_permission("assets:write"))],
)
async def update_sftp_av_config(
    payload: AVScanConfig,
    state: StateDep,
    principal: PrincipalDep,
) -> AVScanConfig:
    """Update pluggable SFTP AV/CDR scanning engine (builtin, ClamAV, ICAP)."""
    if state.sftp_av_scanner is None:
        raise HTTPException(status_code=503, detail="SFTP AV scanner unavailable")
    updated = state.sftp_av_scanner.update_config(payload)
    await state.audit_service.record_event(
        event_category="security",
        actor=principal.username,
        zone="corp",
        action="SFTP_AV_CONFIG_UPDATED",
        target=updated.engine,
        payload=updated.model_dump(),
    )
    return updated


@router.post(
    "/api/v1/gateways/sftp/scan",
    response_model=AVScanVerdict,
    dependencies=[Depends(require_permission("assets:write"))],
)
async def scan_sftp_payload(
    payload: SftpScanTestIn,
    state: StateDep,
    principal: PrincipalDep,
) -> AVScanVerdict:
    """Run an on-demand SFTP AV/CDR scan and record quarantine verdict if flagged."""
    if state.sftp_av_scanner is None:
        raise HTTPException(status_code=503, detail="SFTP AV scanner unavailable")
    if payload.content_b64.strip():
        try:
            raw = base64.b64decode(payload.content_b64.strip(), validate=True)
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Invalid content_b64: {exc}") from exc
    else:
        raw = payload.text.encode("utf-8")

    verdict = await state.sftp_av_scanner.scan_bytes(payload.filename.strip(), raw)
    await state.audit_service.record_event(
        event_category="security" if not verdict.clean else "gateway",
        actor=principal.username,
        zone="corp",
        action="SFTP_FILE_SCANNED" if verdict.clean else "SFTP_FILE_QUARANTINED",
        target=payload.filename.strip(),
        payload=verdict.model_dump(),
    )
    return verdict


@router.get(
    "/api/v1/gateways/db-proxy/sessions",
    response_model=list[DBWireSessionOut],
    dependencies=[Depends(require_permission("assets:read"))],
)
async def list_db_wire_sessions(state: StateDep) -> list[DBWireSessionOut]:
    """List active native PostgreSQL & MSSQL wire-protocol proxy listeners."""
    return state.db_wire_proxy.list_sessions() if state.db_wire_proxy else []


@router.post(
    "/api/v1/gateways/db-proxy/sessions",
    response_model=DBWireSessionOut,
    dependencies=[Depends(require_permission("assets:write"))],
)
async def start_db_wire_session(
    payload: DBWireSessionCreateIn,
    state: StateDep,
    principal: PrincipalDep,
) -> DBWireSessionOut:
    """Start an audited PostgreSQL or MSSQL wire-protocol proxy for psql/SSMS/DBeaver."""
    if state.db_wire_proxy is None:
        raise HTTPException(status_code=503, detail="DatabaseWireProxyManager unavailable")
    req = payload.model_copy(update={"actor": principal.username or payload.actor})
    session = await state.db_wire_proxy.start_session(req)
    await state.audit_service.record_event(
        event_category="gateway",
        actor=principal.username,
        zone=session.zone,
        action="DB_WIRE_PROXY_STARTED",
        target=f"{session.engine}:{session.target_host}:{session.target_port}",
        payload={"session_id": session.id, "listen_port": session.listen_port},
    )
    return session


@router.delete(
    "/api/v1/gateways/db-proxy/sessions/{session_id}",
    dependencies=[Depends(require_permission("assets:write"))],
)
async def stop_db_wire_session(
    session_id: str,
    state: StateDep,
    principal: PrincipalDep,
) -> dict[str, object]:
    """Stop an active native database wire-protocol proxy session."""
    if state.db_wire_proxy is None:
        raise HTTPException(status_code=503, detail="DatabaseWireProxyManager unavailable")
    stopped = await state.db_wire_proxy.stop_session(session_id)
    if not stopped:
        raise HTTPException(
            status_code=404,
            detail=f"DB wire proxy session '{session_id}' not found",
        )
    await state.audit_service.record_event(
        event_category="gateway",
        actor=principal.username,
        zone="corp",
        action="DB_WIRE_PROXY_STOPPED",
        target=session_id,
        payload={},
    )
    return {"stopped": True, "id": session_id}


@router.get(
    "/api/v1/gateways/ot-l7/sessions",
    response_model=list[OTProxySessionOut],
    dependencies=[Depends(require_permission("assets:read"))],
)
async def list_ot_l7_sessions(state: StateDep) -> list[OTProxySessionOut]:
    """List active Layer-7 OT protocol proxy listeners (Modbus, DNP3, OPC-UA, IEC 61850)."""
    return state.ot_l7_proxy.list_sessions() if state.ot_l7_proxy else []


@router.post(
    "/api/v1/gateways/ot-l7/sessions",
    response_model=OTProxySessionOut,
    dependencies=[Depends(require_permission("assets:write"))],
)
async def start_ot_l7_session(
    payload: OTProxySessionCreateIn,
    state: StateDep,
    principal: PrincipalDep,
) -> OTProxySessionOut:
    """Start an audited Layer-7 OT protocol inspection proxy listener."""
    if state.ot_l7_proxy is None:
        raise HTTPException(status_code=503, detail="OTProtocolProxyManager unavailable")
    req = payload.model_copy(update={"actor": principal.username or payload.actor})
    session = await state.ot_l7_proxy.start_session(req)
    await state.audit_service.record_event(
        event_category="gateway",
        actor=principal.username,
        zone=session.zone,
        action="OT_L7_PROXY_STARTED",
        target=f"{session.protocol}:{session.target_host}:{session.target_port}",
        payload={
            "session_id": session.id,
            "listen_port": session.listen_port,
            "read_only": session.read_only,
        },
    )
    return session


@router.delete(
    "/api/v1/gateways/ot-l7/sessions/{session_id}",
    dependencies=[Depends(require_permission("assets:write"))],
)
async def stop_ot_l7_session(
    session_id: str,
    state: StateDep,
    principal: PrincipalDep,
) -> dict[str, object]:
    """Stop an active Layer-7 OT protocol proxy listener."""
    if state.ot_l7_proxy is None:
        raise HTTPException(status_code=503, detail="OTProtocolProxyManager unavailable")
    stopped = await state.ot_l7_proxy.stop_session(session_id)
    if not stopped:
        raise HTTPException(
            status_code=404,
            detail=f"OT L7 proxy session '{session_id}' not found",
        )
    await state.audit_service.record_event(
        event_category="gateway",
        actor=principal.username,
        zone="corp",
        action="OT_L7_PROXY_STOPPED",
        target=session_id,
        payload={},
    )
    return {"stopped": True, "id": session_id}


@router.post(
    "/api/v1/gateways/ot-l7/inspect",
    response_model=OTInspectionVerdict,
    dependencies=[Depends(require_permission("assets:read"))],
)
async def inspect_ot_l7_payload(
    payload: OTInspectRequestIn,
    state: StateDep,
    principal: PrincipalDep,
) -> OTInspectionVerdict:
    """Inspect a preset or hex-encoded Layer-7 OT wire frame without mutating assets."""
    proto = payload.protocol
    preset_key = payload.preset.strip()
    if preset_key:
        entry = PRESET_OT_FRAMES.get(preset_key)
        if entry is None:
            raise HTTPException(status_code=400, detail=f"Unknown OT preset '{preset_key}'")
        proto, raw = entry
    elif payload.payload_hex.strip():
        try:
            raw = bytes.fromhex(payload.payload_hex.strip().replace(" ", ""))
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=f"Invalid payload_hex: {exc}") from exc
    else:
        raise HTTPException(
            status_code=400,
            detail="Provide either 'preset' or hex-encoded 'payload_hex'",
        )

    verdict = inspect_ot_frame(proto, raw, read_only=payload.read_only)
    if not verdict.allowed:
        await state.audit_service.record_event(
            event_category="security",
            actor=principal.username,
            zone=payload.zone,
            action="OT_L7_FRAME_BLOCKED",
            target=verdict.protocol,
            payload={
                "operation": verdict.operation,
                "function_code": verdict.function_code,
                "reason": verdict.reason,
            },
        )
    return verdict
