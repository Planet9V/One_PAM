"""Active AI Session Sentinel evaluation and capability status endpoints."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from onepam.sentinel.rules import SentinelAssessment, evaluate_command_risk

router = APIRouter(prefix="/api/v1/sentinel", tags=["sentinel"])


class SentinelEvaluateRequest(BaseModel):
    """Input payload for Tier-1 Active AI Sentinel command evaluation.

    Attributes:
        command: Terminal command or SQL query to inspect.
        zone: Target infrastructure zone name.
    """

    command: str = Field(min_length=1, max_length=4096)
    zone: str = Field(default="eu-prod", max_length=64)


@router.post("/evaluate", response_model=SentinelAssessment)
async def evaluate_sentinel(payload: SentinelEvaluateRequest) -> SentinelAssessment:
    """Evaluate a command or SQL statement using the Tier-1 Sentinel classifier."""
    try:
        return evaluate_command_risk(payload.command, zone=payload.zone)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/status")
async def get_sentinel_status() -> dict[str, object]:
    """Report Active AI Sentinel engine capabilities and intervention modes."""
    return {
        "engine": "Eigenia Airlock Active Sentinel",
        "tier1_rules_active": True,
        "tier2_llm_streaming": "ready_phase_3",
        "intervention_modes": ["OBSERVE", "WARN", "STEP_UP", "AUTO_KILL"],
    }
