"""Client onboarding blueprint JSON export and idempotent import endpoints."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from onepam.assets.store import AssetOut
from onepam.auth.rbac import require_permission
from onepam.board.catalog import BoardBlueprint
from onepam.core.state import StateDep
from onepam.workflows.models import WorkflowDefinition

router = APIRouter(prefix="/api/v1/blueprint", tags=["blueprint"])


class ClientBlueprintBundle(BaseModel):
    """Portable client configuration bundle covering board, workflows, assets, and runbooks."""

    schema_version: str = "1.0"
    organization: str
    exported_at: str = Field(default_factory=lambda: datetime.now(UTC).isoformat())
    board: BoardBlueprint
    workflows: list[WorkflowDefinition] = Field(default_factory=list)
    assets: list[AssetOut] = Field(default_factory=list)
    runbooks: list[dict[str, Any]] = Field(default_factory=list)


@router.get(
    "/export",
    response_model=ClientBlueprintBundle,
    dependencies=[Depends(require_permission("blueprint:export"))],
)
async def export_client_blueprint(state: StateDep) -> ClientBlueprintBundle:
    """Export the full client onboarding state (Kanban, workflows, assets, runbooks)."""
    return ClientBlueprintBundle(
        organization=state.settings.organization_name,
        board=state.board_store.get_blueprint(),
        workflows=state.workflow_store.list_workflows(),
        assets=state.asset_store.list_assets(),
        runbooks=state.operator_copilot.list_runbooks(),
    )


@router.post(
    "/import",
    response_model=ClientBlueprintBundle,
    dependencies=[Depends(require_permission("blueprint:import"))],
)
async def import_client_blueprint(
    bundle: ClientBlueprintBundle,
    state: StateDep,
) -> ClientBlueprintBundle:
    """Import a validated client blueprint bundle across persisted Airlock stores."""
    await state.board_store.replace_blueprint(bundle.board)
    for wf in bundle.workflows:
        await state.workflow_store.upsert_workflow(wf)
    for asset in bundle.assets:
        await state.asset_store.create_asset(asset)
    if bundle.runbooks:
        state.operator_copilot.replace_runbooks(bundle.runbooks)

    await state.audit_service.record_event(
        event_category="governance",
        actor="airlock-admin",
        zone="corp",
        action="client_blueprint_imported",
        target=bundle.organization,
        payload={
            "schema_version": bundle.schema_version,
            "workflow_count": len(bundle.workflows),
            "asset_count": len(bundle.assets),
            "runbook_count": len(bundle.runbooks),
        },
    )
    return ClientBlueprintBundle(
        organization=bundle.organization,
        board=state.board_store.get_blueprint(),
        workflows=state.workflow_store.list_workflows(),
        assets=state.asset_store.list_assets(),
        runbooks=state.operator_copilot.list_runbooks(),
    )
