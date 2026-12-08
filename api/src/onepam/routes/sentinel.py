"""Active 3-Tier AI Session Sentinel, Sequence Monitor, and Operator Copilot endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from onepam.auth.rbac import require_permission
from onepam.core.state import StateDep
from onepam.sentinel.copilot import CopilotAdviceOut
from onepam.sentinel.deobfuscator import evaluate_tier1a
from onepam.sentinel.rules import SentinelAssessment
from onepam.sentinel.sequence_monitor import SequenceEventInput, SequenceVerdictOut

router = APIRouter(prefix="/api/v1/sentinel", tags=["sentinel"])


class SentinelEvaluateRequest(BaseModel):
    """Input payload for Tier-1A/1B Active AI Sentinel command evaluation."""

    command: str = Field(min_length=1, max_length=4096)
    zone: str = Field(default="eu-prod", max_length=64)
    break_glass_safe_mode: bool = False


class SequenceAnalyzeRequest(BaseModel):
    """Sliding-window sequence request evaluated under prompt-injection quarantine."""

    zone: str = Field(default="eu-prod", max_length=64)
    break_glass_safe_mode: bool = False
    events: list[SequenceEventInput] = Field(min_length=1, max_length=50)


class CopilotRequest(BaseModel):
    """Operator Copilot read-only troubleshooting request."""

    question: str = Field(min_length=3, max_length=500)
    zone: str = Field(default="eu-prod", max_length=64)


@router.post(
    "/evaluate",
    response_model=SentinelAssessment,
    dependencies=[Depends(require_permission("sentinel:evaluate"))],
)
async def evaluate_sentinel(
    payload: SentinelEvaluateRequest,
    state: StateDep,
) -> SentinelAssessment:
    """Evaluate a command via Tier-1A de-obfuscation, Tier-1B threat vectors, and OT safe-mode."""
    profile = state.sentinel_profile
    try:
        assessment, normalized, _ = evaluate_tier1a(
            payload.command,
            zone=payload.zone,
            break_glass_safe_mode=payload.break_glass_safe_mode,
            extra_rules=profile.extra_rules if profile is not None else (),
            extra_high_criticality_zones=(
                profile.high_criticality_zones if profile is not None else ()
            ),
            extra_ot_zones=(
                profile.safe_mode_zones
                if profile is not None
                else tuple(state.settings.ot_zones)
            ),
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    vec_match = await state.sequence_monitor.vector_guard.match_command_async(normalized)
    if vec_match.get("matched"):
        reasons = list(assessment.reasons)
        reasons.append(
            f"Tier-1B threat match: {vec_match['title']} (sim={vec_match['similarity']})"
        )
        mitres = list(assessment.mitre_tactics)
        v_mitre = str(vec_match["mitre"])
        if v_mitre not in mitres:
            mitres.append(v_mitre)
        new_score = max(assessment.risk_score, int(vec_match["severity_floor"]))
        assessment = assessment.model_copy(
            update={
                "risk_score": new_score,
                "mitre_tactics": mitres,
                "reasons": reasons,
            }
        )
    return assessment


@router.post(
    "/analyze-sequence",
    response_model=SequenceVerdictOut,
    dependencies=[Depends(require_permission("sentinel:evaluate"))],
)
async def analyze_command_sequence(
    payload: SequenceAnalyzeRequest,
    state: StateDep,
) -> SequenceVerdictOut:
    """Evaluate multi-step command escalation safely inside prompt-injection quarantine."""
    extra_cas = (
        [c.pem_bundle for c in state.runtime_settings.list_ca_certs() if c.enabled]
        if state.runtime_settings is not None
        else []
    )
    return await state.sequence_monitor.analyze_sequence_with_llm(
        events=payload.events,
        zone=payload.zone,
        break_glass_safe_mode=payload.break_glass_safe_mode,
        base_url=state.settings.llm_base_url,
        model=state.settings.llm_model,
        api_key=state.settings.llm_api_key,
        timeout_seconds=state.settings.llm_timeout_seconds,
        provider=state.settings.llm_provider,
        api_version=state.settings.llm_api_version,
        extra_headers=state.settings.llm_extra_headers,
        site_url=state.settings.llm_site_url,
        app_name=state.settings.llm_app_name,
        verify_ssl=state.settings.verify_ssl,
        extra_ca_pems=extra_cas,
    )


@router.post(
    "/copilot",
    response_model=CopilotAdviceOut,
    dependencies=[Depends(require_permission("sentinel:evaluate"))],
)
async def ask_operator_copilot(
    payload: CopilotRequest,
    state: StateDep,
) -> CopilotAdviceOut:
    """Retrieve safe read-only diagnostic commands from curated org runbooks."""
    return await state.operator_copilot.advise_async(
        question=payload.question, zone=payload.zone
    )


@router.get(
    "/status",
    dependencies=[Depends(require_permission("sentinel:read"))],
)
async def get_sentinel_status(state: StateDep) -> dict[str, object]:
    """Report Active AI Sentinel engine capabilities and circuit-breaker state."""
    return {
        "engine": "Eigenia Airlock Active 3-Tier Sentinel",
        "tier1_rules_active": True,
        "tier1b_vector_guard": True,
        "tier2_sequence_quarantine": True,
        "circuit_open": state.sequence_monitor.circuit_open,
        "llm_provider": state.settings.llm_provider,
        "llm_model": state.settings.llm_model,
        "embed_provider": state.settings.embed_provider,
        "embed_model": state.settings.embed_model,
        "intervention_modes": ["OBSERVE", "WARN", "STEP_UP", "AUTO_KILL"],
    }
