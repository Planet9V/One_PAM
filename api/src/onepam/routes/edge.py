"""Control-plane REST & WebSocket endpoints for outbound-only ``airlock-edge`` connectors."""

from __future__ import annotations

from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    WebSocket,
    WebSocketDisconnect,
)

from onepam.auth.rbac import PrincipalDep, require_permission
from onepam.core.logging import get_logger
from onepam.core.state import StateDep
from onepam.edge.store import EdgeNodeCreateIn, EdgeNodeEnrolledOut, EdgeNodeOut

_logger = get_logger(__name__)

router = APIRouter(tags=["edge-connectors"])


def _extract_edge_token(websocket: WebSocket) -> str:
    auth_header = websocket.headers.get("authorization", "")
    if auth_header.startswith("Bearer "):
        return auth_header.removeprefix("Bearer ").strip()
    return websocket.query_params.get("token", "").strip()


@router.get(
    "/api/v1/edge/nodes",
    response_model=list[EdgeNodeOut],
    dependencies=[Depends(require_permission("assets:read"))],
)
async def list_edge_nodes(state: StateDep) -> list[EdgeNodeOut]:
    """List all registered outbound-only ``airlock-edge`` OT connectors."""
    if state.edge_store is None or state.edge_broker is None:
        return []
    nodes = state.edge_store.list_nodes()
    online_ids = state.edge_broker.online_node_ids()
    enriched: list[EdgeNodeOut] = []
    for node in nodes:
        is_connected = node.id in online_ids and node.status != "revoked"
        enriched.append(
            node.model_copy(
                update={
                    "status": "online" if is_connected else node.status,
                    "active_streams": state.edge_broker.active_stream_count(node.id),
                }
            )
        )
    return enriched


@router.post(
    "/api/v1/edge/nodes",
    response_model=EdgeNodeEnrolledOut,
    dependencies=[Depends(require_permission("assets:write"))],
)
async def create_edge_node(
    payload: EdgeNodeCreateIn,
    state: StateDep,
    principal: PrincipalDep,
) -> EdgeNodeEnrolledOut:
    """Enroll a new ``airlock-edge`` connector and return its one-time token."""
    if state.edge_store is None:
        raise HTTPException(status_code=503, detail="EdgeNodeStore not configured")
    enrolled = await state.edge_store.create_node(
        payload,
        public_url=state.settings.public_url,
    )
    await state.audit_service.record_event(
        event_category="gateway",
        actor=principal.username,
        zone=enrolled.node.zone,
        action="EDGE_NODE_CREATED",
        target=enrolled.node.id,
        payload={"name": enrolled.node.name, "zone": enrolled.node.zone},
    )
    return enrolled


@router.post(
    "/api/v1/edge/nodes/{node_id}/rotate-token",
    response_model=EdgeNodeEnrolledOut,
    dependencies=[Depends(require_permission("assets:write"))],
)
async def rotate_edge_node_token(
    node_id: str,
    state: StateDep,
    principal: PrincipalDep,
) -> EdgeNodeEnrolledOut:
    """Rotate an edge node token and disconnect any existing tunnel session."""
    if state.edge_store is None:
        raise HTTPException(status_code=503, detail="EdgeNodeStore not configured")
    try:
        enrolled = await state.edge_store.rotate_token(
            node_id,
            public_url=state.settings.public_url,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    if state.edge_broker is not None:
        await state.edge_broker.disconnect_node(node_id, reason="token_rotated")
    await state.audit_service.record_event(
        event_category="security",
        actor=principal.username,
        zone=enrolled.node.zone,
        action="EDGE_NODE_TOKEN_ROTATED",
        target=node_id,
        payload={},
    )
    return enrolled


@router.post(
    "/api/v1/edge/nodes/{node_id}/revoke",
    response_model=EdgeNodeOut,
    dependencies=[Depends(require_permission("assets:write"))],
)
async def revoke_edge_node(
    node_id: str,
    state: StateDep,
    principal: PrincipalDep,
) -> EdgeNodeOut:
    """Revoke an edge connector token and immediately sever its live tunnel."""
    if state.edge_store is None:
        raise HTTPException(status_code=503, detail="EdgeNodeStore not configured")
    try:
        revoked = await state.edge_store.revoke_node(node_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    if state.edge_broker is not None:
        await state.edge_broker.disconnect_node(node_id, reason="revoked_by_admin")
    await state.audit_service.record_event(
        event_category="security",
        actor=principal.username,
        zone=revoked.zone,
        action="EDGE_NODE_REVOKED",
        target=node_id,
        payload={"name": revoked.name},
    )
    return revoked


@router.delete(
    "/api/v1/edge/nodes/{node_id}",
    dependencies=[Depends(require_permission("assets:write"))],
)
async def delete_edge_node(
    node_id: str,
    state: StateDep,
    principal: PrincipalDep,
) -> dict[str, object]:
    """Disconnect and delete an edge connector registration."""
    if state.edge_store is None:
        raise HTTPException(status_code=503, detail="EdgeNodeStore not configured")
    existing = state.edge_store.get_node(node_id)
    if state.edge_broker is not None:
        await state.edge_broker.disconnect_node(node_id, reason="deleted")
    deleted = await state.edge_store.delete_node(node_id)
    if not deleted:
        raise HTTPException(status_code=404, detail=f"Edge node '{node_id}' not found")
    await state.audit_service.record_event(
        event_category="gateway",
        actor=principal.username,
        zone=existing.zone if existing else "corp",
        action="EDGE_NODE_DELETED",
        target=node_id,
        payload={},
    )
    return {"deleted": True, "id": node_id}


@router.websocket("/ws/edge/{node_id}")
async def edge_reverse_tunnel_ws(websocket: WebSocket, node_id: str) -> None:
    """Accept outbound WebSocket tunnel registration from an ``airlock-edge`` connector."""
    state = websocket.app.state.airlock
    if state.edge_store is None or state.edge_broker is None:
        await websocket.close(code=1013, reason="Edge broker unavailable")
        return

    token = _extract_edge_token(websocket)
    node = state.edge_store.authenticate_token(node_id, token)
    if node is None:
        await websocket.close(code=4401, reason="Invalid or revoked edge connector token")
        return

    await websocket.accept()
    state.edge_broker.register_connection(node_id, websocket)
    remote = websocket.client.host if websocket.client else ""
    await state.edge_store.mark_online(node_id, remote_addr=remote)
    await state.audit_service.record_event(
        event_category="gateway",
        actor=f"edge:{node_id}",
        zone=node.zone,
        action="EDGE_NODE_CONNECTED",
        target=node_id,
        payload={"remote_addr": remote},
    )

    try:
        while True:
            raw = await websocket.receive_text()
            frame = state.edge_broker.handle_incoming_frame(node_id, raw)
            if frame.type == "hello":
                await state.edge_store.mark_online(
                    node_id,
                    agent_version=frame.agent_version,
                    remote_addr=remote,
                    capabilities=frame.capabilities,
                )
            elif frame.type == "heartbeat":
                await state.edge_store.record_heartbeat(
                    node_id,
                    agent_version=frame.agent_version,
                )
    except WebSocketDisconnect:
        pass
    except Exception as exc:  # noqa: BLE001
        _logger.warning(f"[onepam-edge] WebSocket tunnel error for {node_id}: {exc}")
    finally:
        state.edge_broker.unregister_connection(node_id, websocket)
        await state.edge_store.mark_offline(node_id)
