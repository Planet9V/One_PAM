"""Instant offboarding kill-switch tying SCIM deactivation to tokens, JIT, and sessions."""

from __future__ import annotations

import contextlib
import time
from typing import TYPE_CHECKING, Any

from onepam.core.logging import get_logger

if TYPE_CHECKING:
    from onepam.core.state import AirlockState

_logger = get_logger(__name__)


async def execute_instant_offboarding(
    state: AirlockState,
    *,
    username: str,
    actor: str = "scim-idp",
    reason: str = "SCIM 2.0 user deprovisioning",
) -> dict[str, Any]:
    """Immediately revoke user tokens, JIT grants, and active sessions upon offboarding.

    Args:
        state: Shared ``AirlockState`` control plane state.
        username: Account identifier being deactivated or deleted.
        actor: Provisioning actor or SystemAdmin initiating offboarding.
        reason: Audit justification recorded in the hash chain.

    Returns:
        dict[str, Any]: Summary counts of revoked tokens, JIT grants, and closed sessions.
    """
    revoked_cutoff = int(time.time()) + 1
    deactivated_user = await state.auth_store.deactivate_user(
        username,
        revoked_before=revoked_cutoff,
    )

    revoked_grants: list[str] = []
    for req in list(state.workflow_store.list_requests()):
        if req.requester == username and req.status in {"pending", "approved"}:
            revoked = req.model_copy(update={"status": "revoked"})
            state.workflow_store._requests[req.id] = revoked
            with contextlib.suppress(Exception):
                await state.workflow_store.persist_request(revoked)
            revoked_grants.append(req.id)

    terminated_sessions: list[str] = []
    for sid, meta in list(state.koko_active_sessions.items()):
        if meta.get("user") == username:
            state.koko_kill_queue.add(sid)
            terminated_sessions.append(sid)

    for sid, guard in list(state.active_session_guards.items()):
        if getattr(guard, "operator", None) == username:
            with contextlib.suppress(Exception):
                if hasattr(guard, "authorizer_emergency_stop"):
                    guard.authorizer_emergency_stop(
                        confirm_ot_kill=True,
                        reason=reason or "SCIM instant offboarding",
                    )
                else:
                    guard.phase = "EMERGENCY_STOP"
            closer = state.active_session_closers.get(sid)
            if closer is not None:
                try:
                    await closer()
                except Exception as exc:  # noqa: BLE001
                    _logger.warning(
                        f"[onepam-scim] Active session closer failed for {sid}: {exc}"
                    )
            if sid not in terminated_sessions:
                terminated_sessions.append(sid)

    if state.scim_store is not None:
        state.scim_store.remove_user_from_all_groups(username)

    await state.audit_service.record_event(
        event_category="security",
        actor=actor,
        zone="corp",
        action="SCIM_USER_DEPROVISIONED",
        target=username,
        payload={
            "reason": reason,
            "deactivated": deactivated_user is not None,
            "revoked_before": revoked_cutoff,
            "revoked_grants": revoked_grants,
            "terminated_sessions": terminated_sessions,
        },
    )
    return {
        "username": username,
        "deactivated": deactivated_user is not None,
        "revoked_before": revoked_cutoff,
        "revoked_grants": len(revoked_grants),
        "terminated_sessions": len(terminated_sessions),
    }
