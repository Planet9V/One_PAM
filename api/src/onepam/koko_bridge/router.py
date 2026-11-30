"""Upstream jumpserver/koko:v5.2.1-ce HTTP bridge endpoints (Apache-2.0 clean-room)."""

from __future__ import annotations

import secrets
import uuid
from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, Field

from onepam.core.state import StateDep
from onepam.koko_bridge.handshake import _default_koko_host_key
from onepam.koko_bridge.signatures import SignatureError, require_koko_component_auth
from onepam.sentinel.deobfuscator import evaluate_tier1a

router = APIRouter(tags=["koko-bridge"])


class TerminalRegistrationIn(BaseModel):
    """KoKo sidecar registration payload."""

    name: str
    comment: str = "Eigenia Airlock KoKo Bastion"
    type: str = "koko"


class SuperTokenIssueIn(BaseModel):
    """Request to mint a single-use KoKo connection token."""

    user: str
    asset: str
    account: str
    protocol: str = "ssh"


class SuperTokenSecretIn(BaseModel):
    """KoKo consumption payload containing the one-time token ID."""

    token: str = Field(min_length=4)


class KoKoCommandIn(BaseModel):
    """Live session command reported by KoKo."""

    session: str
    input: str
    output: str = ""
    zone: str = "eu-prod"


class KoKoKillTaskIn(BaseModel):
    """Remote session kill-switch task issued to KoKo."""

    session_ids: list[str]
    reason: str = "Active AI Sentinel AUTO_KILL intervention"


class KoKoSessionCreateIn(BaseModel):
    """Session creation metadata reported by KoKo."""

    id: str | None = None
    user: str
    asset: str
    account: str
    protocol: str = "ssh"


class KoKoReplayUploadIn(BaseModel):
    """Asciinema / replay upload payload forwarded from KoKo to StorageService."""

    content_b64: str = ""
    raw_text: str = ""


@router.get("/api/v1/settings/public/")
async def get_koko_public_settings(state: StateDep) -> dict[str, object]:
    """Expose single-tenant public settings expected by KoKo on boot."""
    return {
        "BRAND_NAME": state.settings.brand_name,
        "TERMINAL_ASSET_LIST_SORT_BY": "name",
        "SECURITY_MFA_AUTH_ENABLED_FOR_LOGIN": True,
        "TERMINAL_PASSWORD_AUTH": True,
        "TERMINAL_PUBLIC_KEY_AUTH": True,
    }


@router.post("/api/v1/terminal/terminal-registrations/")
async def register_koko_terminal(
    payload: TerminalRegistrationIn,
    state: StateDep,
    authorization: str = Header(default=""),
    x_airlock_nonce: str = Header(default=""),
) -> dict[str, object]:
    """Register an external ``jumpserver/koko`` container using ``BOOTSTRAP_TOKEN``."""
    presented = authorization.removeprefix("BootstrapToken ").removeprefix("Bearer ").strip()
    if not state.koko_verifier.verify_bootstrap_token(presented):
        raise HTTPException(status_code=403, detail="Invalid KoKo BOOTSTRAP_TOKEN")
    if x_airlock_nonce:
        try:
            state.koko_verifier.verify_nonce(x_airlock_nonce)
        except SignatureError as exc:
            raise HTTPException(status_code=403, detail=str(exc)) from exc

    terminal_id = str(uuid.uuid4())
    ak_id = f"ak_{secrets.token_hex(8)}"
    ak_secret = secrets.token_hex(16)
    await state.koko_verifier.register_access_key_async(ak_id, ak_secret)
    entry = {
        "id": terminal_id,
        "name": payload.name,
        "type": payload.type,
        "comment": payload.comment,
        "registered_at": datetime.now(UTC).isoformat(),
    }
    state.koko_registrations.append(entry)
    return {
        "id": terminal_id,
        "name": payload.name,
        "type": payload.type,
        "service_account": {
            "id": f"svc-{terminal_id[:8]}",
            "access_key": {"id": ak_id, "secret": ak_secret},
        },
    }


@router.get(
    "/api/v1/terminal/terminals/config/",
    dependencies=[Depends(require_koko_component_auth)],
)
async def get_koko_config(state: StateDep) -> dict[str, object]:
    """Return runtime KoKo terminal configuration."""
    host_key = _default_koko_host_key()
    return {
        "HOST_KEY": host_key,
        "TERMINAL_HOST_KEY": host_key,
        "TERMINAL_ASSET_LIST_SORT_BY": "name",
        "TERMINAL_ASSET_LIST_PAGE_SIZE": "auto",
        "TERMINAL_SESSION_KEEP_DURATION": 9999,
        "TERMINAL_TELNET_REGEX": "",
        "TERMINAL_COMMAND_STORAGE": {"TYPE": "server"},
        "TERMINAL_REPLAY_STORAGE": {"TYPE": "server"},
        "SECURITY_COMMAND_EXECUTION": True,
        "SECURITY_MAX_IDLE_TIME": 30,
        "SECURITY_WATERMARK_ENABLED": True,
        "SECURITY_SESSION_SHARE": True,
        "ASSET_LOAD_POLICY": "all",
        "ORGANIZATION": state.settings.organization_name,
    }


@router.post(
    "/api/v1/terminal/terminals/status/",
    dependencies=[Depends(require_koko_component_auth)],
)
async def post_koko_heartbeat(payload: dict[str, Any]) -> dict[str, object]:
    """Receive KoKo heartbeat telemetry."""
    return {"status": "ok", "received_at": datetime.now(UTC).isoformat(), "stats": payload}


@router.post(
    "/api/v1/authentication/super-connection-token/",
    dependencies=[Depends(require_koko_component_auth)],
)
async def issue_super_connection_token(
    payload: SuperTokenIssueIn,
    state: StateDep,
) -> dict[str, object]:
    """Issue a single-use connection token for KoKo Web/SSH/RDP handoff."""
    from onepam.accounts.single_use import SingleUseIssueIn

    account_id = payload.account if ":" in payload.account else f"{payload.asset}:{payload.account}"
    issued = await state.single_use.issue_token(
        SingleUseIssueIn(
            username=payload.user,
            asset_id=payload.asset,
            account_id=account_id,
            protocol=payload.protocol,
            mode="connection_token",
        )
    )
    return {
        "id": issued.token_id,
        "token": issued.token_id,
        "one_time_password": issued.one_time_ssh_password,
        "date_expired": datetime.fromtimestamp(issued.expires_at, tz=UTC).isoformat(),
    }


@router.post(
    "/api/v1/authentication/super-connection-token/secret/",
    dependencies=[Depends(require_koko_component_auth)],
)
async def consume_super_connection_token_secret(
    payload: SuperTokenSecretIn,
    state: StateDep,
) -> dict[str, object]:
    """Atomically consume a single-use token and return vaulted target credentials to KoKo."""
    try:
        consumed = await state.single_use.consume_token(payload.token)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=410, detail=str(exc)) from exc

    asset = state.asset_store.get_asset(consumed["asset_id"])
    caps = state.policy_store.session_capabilities(
        zone=asset.zone if asset else "eu-prod",
        role="Operator",
    )
    return {
        "id": consumed["token_id"],
        "user": {"username": consumed["username"]},
        "asset": asset.model_dump() if asset else {"id": consumed["asset_id"]},
        "account": {
            "id": consumed["account_id"],
            "secret": consumed["secret"],
        },
        "ephemeral_cert": consumed["ephemeral_cert"],
        "protocol": consumed["protocol"],
        "actions": caps["actions"],
        "clipboard_acl": caps["clipboard"],
        "file_transfer_acl": caps["file_transfer"],
    }


@router.get(
    "/api/v1/authentication/super-connection-token/{token_id}/check/",
    dependencies=[Depends(require_koko_component_auth)],
)
async def check_super_connection_token(token_id: str, state: StateDep) -> dict[str, Any]:
    """Verify whether a single-use token remains active and unconsumed."""
    return state.single_use.check_token(token_id)


@router.get(
    "/api/v1/perms/users/{user_id}/assets/",
    dependencies=[Depends(require_koko_component_auth)],
)
async def list_koko_user_assets(user_id: str, state: StateDep) -> list[dict[str, Any]]:
    """Return authorized assets for KoKo's searchable TUI browser."""
    assets = state.asset_store.list_assets()
    return [
        {
            "id": a.id,
            "name": a.name,
            "address": a.address,
            "zone": a.zone,
            "protocols": a.protocols,
            "platform": a.platform,
            "user_id": user_id,
        }
        for a in assets
    ]


@router.post(
    "/api/v1/terminal/sessions/",
    dependencies=[Depends(require_koko_component_auth)],
)
async def create_koko_session(
    payload: KoKoSessionCreateIn,
    state: StateDep,
) -> dict[str, object]:
    """Record session start notification from KoKo."""
    session_id = payload.id or str(uuid.uuid4())
    state.koko_active_sessions[session_id] = {
        "user": payload.user,
        "asset": payload.asset,
        "account": payload.account,
        "protocol": payload.protocol,
    }
    return {
        "id": session_id,
        "user": payload.user,
        "asset": payload.asset,
        "account": payload.account,
        "protocol": payload.protocol,
        "date_start": datetime.now(UTC).isoformat(),
    }


@router.post(
    "/api/v1/terminal/commands/insecure-command/",
    dependencies=[Depends(require_koko_component_auth)],
)
async def inspect_koko_live_command(
    payload: KoKoCommandIn,
    state: StateDep,
) -> dict[str, object]:
    """Stream live KoKo commands into Tier-1A/1B Sentinel and queue AUTO_KILL when critical."""
    break_glass_mode = payload.zone == "ot-scada"
    acl_decision, acl_rule = state.policy_store.evaluate_command_filters(
        payload.input, zone=payload.zone
    )
    try:
        assessment, normalized, transforms = evaluate_tier1a(
            payload.input,
            zone=payload.zone,
            break_glass_safe_mode=break_glass_mode,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    risk_score = assessment.risk_score
    action = assessment.recommended_action
    mitres = list(assessment.mitre_tactics)
    if acl_decision == "deny":
        risk_score = max(risk_score, 85)
        action = "STEP_UP" if break_glass_mode else "AUTO_KILL"
    elif acl_decision == "require_approval" and action == "OBSERVE":
        risk_score = max(risk_score, 75)
        action = "STEP_UP"

    vec_match = state.sequence_monitor.vector_guard.match_command(normalized)
    if vec_match.get("matched"):
        v_mitre = str(vec_match["mitre"])
        if v_mitre not in mitres:
            mitres.append(v_mitre)
        risk_score = max(risk_score, int(vec_match["severity_floor"]))
        if risk_score >= 90 and action != "AUTO_KILL":
            action = "STEP_UP" if break_glass_mode else "AUTO_KILL"

    kill_queued = False
    if action == "AUTO_KILL":
        state.koko_kill_queue.add(payload.session)
        kill_queued = True

    if action in {"WARN", "STEP_UP", "AUTO_KILL"}:
        await state.audit_service.record_event(
            event_category="sentinel",
            actor="koko-gateway",
            zone=payload.zone,
            action=action,
            target=payload.session,
            payload={
                "command": payload.input[:200],
                "normalized": normalized[:200],
                "transforms": transforms,
                "risk_score": risk_score,
                "mitre": mitres,
            },
        )

    return {
        "session": payload.session,
        "risk_score": risk_score,
        "recommended_action": action,
        "kill_queued": kill_queued,
        "mitre_tactics": mitres,
        "transforms": transforms,
    }


@router.post(
    "/api/v1/terminal/tasks/kill-session/",
    dependencies=[Depends(require_koko_component_auth)],
)
async def queue_koko_kill_session(
    payload: KoKoKillTaskIn,
    state: StateDep,
) -> dict[str, object]:
    """Queue immediate session termination tasks for KoKo polling."""
    for sid in payload.session_ids:
        state.koko_kill_queue.add(sid)
    return {
        "queued": list(payload.session_ids),
        "reason": payload.reason,
        "pending_total": len(state.koko_kill_queue),
    }


@router.get(
    "/api/v1/terminal/tasks/pending/",
    dependencies=[Depends(require_koko_component_auth)],
)
async def pop_koko_pending_kills(state: StateDep) -> dict[str, list[str]]:
    """Return and acknowledge pending session kill tasks for the active KoKo gateway."""
    kills = sorted(state.koko_kill_queue)
    state.koko_kill_queue.clear()
    return {"kill_sessions": kills}


@router.post(
    "/api/v1/terminal/sessions/{session_id}/replay/",
    dependencies=[Depends(require_koko_component_auth)],
)
async def upload_koko_session_replay(
    session_id: str,
    payload: KoKoReplayUploadIn,
    state: StateDep,
) -> dict[str, object]:
    """Store uploaded KoKo `.cast.gz` / terminal replay encrypted in ``StorageService``."""
    text_payload = payload.raw_text or payload.content_b64
    raw = text_payload.encode("utf-8")
    stored = await state.storage_service.put_bytes_async(
        object_key=f"replays/{session_id}.cast.enc",
        data=raw,
        content_type="application/x-asciicast",
    )
    return stored.model_dump()
