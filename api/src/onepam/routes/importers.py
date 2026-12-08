"""REST endpoints for read-only OT inventory & CMDB importers."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException

from onepam.auth.rbac import PrincipalDep, require_permission
from onepam.core.state import StateDep
from onepam.graph.sync import publish_graph_invalidation
from onepam.importers.models import ImportPreviewOut, ImportPreviewRequest, ImportRunOut

router = APIRouter(prefix="/api/v1/importers", tags=["importers"])


def _extra_ca_pems(state: StateDep) -> list[str]:
    if state.runtime_settings is None:
        return []
    return [c.pem_bundle for c in state.runtime_settings.list_ca_certs() if c.enabled]


@router.get(
    "/sources",
    dependencies=[Depends(require_permission("assets:read"))],
)
async def list_import_sources(state: StateDep) -> list[dict[str, Any]]:
    """List supported read-only OT discovery and CMDB import presets."""
    if state.importer_service is None:
        return []
    return state.importer_service.list_sources()


@router.get(
    "/runs",
    response_model=list[ImportRunOut],
    dependencies=[Depends(require_permission("assets:read"))],
)
async def list_import_runs(state: StateDep) -> list[ImportRunOut]:
    """List recent OT asset import execution runs."""
    if state.importer_service is None:
        return []
    return state.importer_service.list_runs()


@router.post(
    "/preview",
    response_model=ImportPreviewOut,
    dependencies=[Depends(require_permission("assets:write"))],
)
async def preview_asset_import(
    payload: ImportPreviewRequest,
    state: StateDep,
    principal: PrincipalDep,
) -> ImportPreviewOut:
    """Dry-run normalization and diff preview against existing ``AssetStore`` inventory."""
    if state.importer_service is None:
        raise HTTPException(status_code=503, detail="AssetImporterService unavailable")
    try:
        return await state.importer_service.run_import(
            source=payload.source,
            payload=payload.payload,
            csv_text=payload.csv_text,
            endpoint_url=payload.endpoint_url,
            api_token=payload.api_token,
            default_zone=payload.default_zone,
            default_gateway=payload.default_gateway,
            dry_run=True,
            actor=principal.username,
            verify_ssl=state.settings.verify_ssl,
            extra_ca_pems=_extra_ca_pems(state),
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"Upstream pull failed: {exc}") from exc


@router.post(
    "/commit",
    response_model=ImportPreviewOut,
    dependencies=[Depends(require_permission("assets:write"))],
)
async def commit_asset_import(
    payload: ImportPreviewRequest,
    state: StateDep,
    principal: PrincipalDep,
) -> ImportPreviewOut:
    """Commit normalized OT assets into ``AssetStore`` and record audit provenance."""
    if state.importer_service is None:
        raise HTTPException(status_code=503, detail="AssetImporterService unavailable")
    try:
        res = await state.importer_service.run_import(
            source=payload.source,
            payload=payload.payload,
            csv_text=payload.csv_text,
            endpoint_url=payload.endpoint_url,
            api_token=payload.api_token,
            default_zone=payload.default_zone,
            default_gateway=payload.default_gateway,
            dry_run=False,
            actor=principal.username,
            verify_ssl=state.settings.verify_ssl,
            extra_ca_pems=_extra_ca_pems(state),
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=502, detail=f"Upstream pull failed: {exc}") from exc

    state.graph_engine.materialize_from_stores(
        asset_store=state.asset_store,
        vault_store=state.vault_store,
        policy_store=state.policy_store,
        workflow_store=state.workflow_store,
    )
    await publish_graph_invalidation(state.settings.redis_url, reason="assets_imported")
    await state.audit_service.record_event(
        event_category="assets",
        actor=principal.username,
        zone=payload.default_zone,
        action="ASSETS_IMPORTED",
        target=payload.source,
        payload={
            "created": res.created_count,
            "updated": res.updated_count,
            "nodes_created": len(res.nodes_to_create),
        },
    )
    return res
