"""Extended JumpServer KoKo v5.2.1 startup handshake and lifecycle bridge routes."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter
from pydantic import BaseModel

from onepam.core.state import StateDep

router = APIRouter(prefix="/api/v1", tags=["koko-handshake"])


class LifecycleLogIn(BaseModel):
    """Session or asset lifecycle event pushed by KoKo gateway workers."""

    asset_id: str = ""
    user: str = "koko-service"
    event: str = "session_sync"
    reason: str = ""
    session_id: str = ""


@router.get("/terminal/encrypted-config/")
async def get_koko_encrypted_config() -> dict[str, Any]:
    """Return runtime terminal configuration expected during KoKo boot."""
    return {
        "TERMINAL_ASSET_LIST_SORT_BY": "name",
        "TERMINAL_ASSET_LIST_PAGE_SIZE": "auto",
        "TERMINAL_SESSION_KEEP_DURATION": 9999,
        "TERMINAL_TELNET_REGEX": "",
        "TERMINAL_MAGNIFIER_ENABLED": False,
        "TERMINAL_COMMAND_STORAGE": {"TYPE": "server"},
        "TERMINAL_REPLAY_STORAGE": {"TYPE": "server"},
        "SECURITY_COMMAND_EXECUTION": True,
        "SECURITY_WATERMARK_ENABLED": True,
        "SECURITY_SESSION_SHARE": True,
    }


@router.get("/assets/platforms/")
async def list_koko_platforms() -> list[dict[str, Any]]:
    """Return supported OS/DB/K8s platform definitions expected by KoKo SSH/DB routers."""
    return [
        {"id": 1, "name": "Linux", "category": "host", "charset": "utf-8", "type": "linux"},
        {"id": 2, "name": "Unix", "category": "host", "charset": "utf-8", "type": "unix"},
        {"id": 3, "name": "Windows", "category": "host", "charset": "utf-8", "type": "windows"},
        {
            "id": 4,
            "name": "PostgreSQL",
            "category": "database",
            "charset": "utf-8",
            "type": "postgresql",
        },
        {"id": 5, "name": "Kubernetes", "category": "cloud", "charset": "utf-8", "type": "k8s"},
        {
            "id": 6,
            "name": "MSSQL",
            "category": "database",
            "charset": "utf-8",
            "type": "sqlserver",
        },
    ]


@router.post("/terminal/lifecycle_log/")
async def record_koko_lifecycle_log(
    payload: LifecycleLogIn,
    state: StateDep,
) -> dict[str, str]:
    """Append KoKo gateway lifecycle telemetry into the immutable hash-chained audit ledger."""
    await state.audit_service.record_event(
        event_category="koko_lifecycle",
        actor=payload.user,
        zone="dmz",
        action=payload.event,
        target=payload.session_id or payload.asset_id or "koko-gateway",
        payload={
            "reason": payload.reason,
            "recorded_at": datetime.now(UTC).isoformat(),
        },
    )
    return {"status": "recorded"}


@router.get("/users/users/profile/")
async def get_koko_service_profile(state: StateDep) -> dict[str, Any]:
    """Return service-account identity metadata for registered KoKo gateway instances."""
    return {
        "id": "svc-koko-gateway",
        "username": "koko-service-eu",
        "name": f"{state.settings.organization_name} KoKo Gateway",
        "email": "koko-gateway@eigenia.local",
        "role": "Component",
        "is_valid": True,
        "is_active": True,
        "mfa_level": 0,
        "source": "airlock_bridge",
    }


@router.get("/terminal/terminal-registrations/")
async def list_koko_registrations(state: StateDep) -> list[dict[str, object]]:
    """Return active KoKo terminal gateway registrations observed by Airlock."""
    return list(state.koko_registrations)
