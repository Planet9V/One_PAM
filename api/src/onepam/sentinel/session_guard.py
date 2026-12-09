"""OT-aware 5-state Session Guard state machine for Soft Exits and Dual Warnings."""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass, field
from typing import Literal

from pydantic import BaseModel

OT_ZONE_PREFIXES: tuple[str, ...] = (
    "ot-",
    "scada",
    "ics",
    "plc",
    "ems",
    "wtp",
    "wwtp",
    "rtu",
    "substation",
    "derms",
)

GuardPhase = Literal[
    "OBSERVE",
    "WARN",
    "DUAL_WARNING",
    "GRACEFUL_EXIT_COUNTDOWN",
    "STEP_UP_FREEZE",
    "CLEAN_DISCONNECT",
    "EMERGENCY_STOP",
]


def is_ot_zone(zone: str, extra_zones: Iterable[str] = ()) -> bool:
    """Return ``True`` when *zone* belongs to physical/OT critical infrastructure.

    Args:
        zone: Target zone label (e.g. ``ot-scada``, ``ot-dmz``, ``ot-substation``).
        extra_zones: Optional sector-pack override zone names.

    Returns:
        bool: ``True`` if zone matches any OT/SCADA safe-mode prefix or override.
    """
    normalized = zone.strip().lower()
    if not normalized:
        return False
    for extra in extra_zones:
        if normalized == extra.strip().lower():
            return True
    return normalized == "ot" or any(normalized.startswith(prefix) for prefix in OT_ZONE_PREFIXES)


class GuardTransition(BaseModel):
    """Structured state-machine output for live WS/SSH sessions and authorizers."""

    phase: GuardPhase
    notify_user: bool = False
    notify_authorizer: bool = False
    countdown_sec: int = 0
    input_locked: bool = False
    allow_hard_kill: bool = False
    reason: str = ""
    risk_score: int = 0
    action: str = "OBSERVE"


@dataclass
class SessionGuardStateMachine:
    """Finite state machine preventing blind hard disconnects on OT sessions."""

    session_id: str
    zone: str
    operator: str
    asset_id: str = ""
    ot_safe_mode: bool | None = None
    allow_ot_auto_kill: bool = False
    grace_seconds: int = 60
    phase: GuardPhase = "OBSERVE"
    extensions_used: int = 0
    frozen_reason: str = ""
    active_extra_zones: tuple[str, ...] = field(default=())

    def __post_init__(self) -> None:
        if self.ot_safe_mode is None:
            self.ot_safe_mode = is_ot_zone(self.zone, self.active_extra_zones)

    def evaluate_command(self, risk_score: int, action: str, reason: str = "") -> GuardTransition:
        """Advance session guard state from a Tier-1/Tier-2 Sentinel assessment."""
        if self.phase == "STEP_UP_FREEZE":
            return GuardTransition(
                phase="STEP_UP_FREEZE",
                notify_user=True,
                notify_authorizer=False,
                countdown_sec=0,
                input_locked=True,
                allow_hard_kill=False,
                reason=self.frozen_reason or "Session frozen pending authorizer verification",
                risk_score=max(risk_score, 85),
                action="STEP_UP",
            )

        if self.ot_safe_mode and not self.allow_ot_auto_kill:
            if risk_score >= 90 or action == "AUTO_KILL":
                if self.phase in {"DUAL_WARNING", "GRACEFUL_EXIT_COUNTDOWN"}:
                    self.phase = "STEP_UP_FREEZE"
                    self.frozen_reason = reason or "Repeated high-risk OT command; input frozen"
                    return GuardTransition(
                        phase="STEP_UP_FREEZE",
                        notify_user=True,
                        notify_authorizer=True,
                        countdown_sec=0,
                        input_locked=True,
                        allow_hard_kill=False,
                        reason=self.frozen_reason,
                        risk_score=risk_score,
                        action="STEP_UP",
                    )
                self.phase = "DUAL_WARNING"
                return GuardTransition(
                    phase="DUAL_WARNING",
                    notify_user=True,
                    notify_authorizer=True,
                    countdown_sec=self.grace_seconds,
                    input_locked=False,
                    allow_hard_kill=False,
                    reason=reason or "OT Safe-Mode: high-risk command paused; soft exit armed",
                    risk_score=risk_score,
                    action="STEP_UP",
                )

            if risk_score >= 70 or action == "STEP_UP":
                self.phase = "DUAL_WARNING"
                return GuardTransition(
                    phase="DUAL_WARNING",
                    notify_user=True,
                    notify_authorizer=True,
                    countdown_sec=self.grace_seconds,
                    input_locked=False,
                    allow_hard_kill=False,
                    reason=reason or "Elevated OT activity: dual warning dispatched",
                    risk_score=risk_score,
                    action="STEP_UP",
                )

            if risk_score >= 40 or action == "WARN":
                self.phase = "WARN"
                return GuardTransition(
                    phase="WARN",
                    notify_user=True,
                    notify_authorizer=False,
                    reason=reason,
                    risk_score=risk_score,
                    action="WARN",
                )

            return GuardTransition(
                phase=self.phase if self.phase != "OBSERVE" else "OBSERVE",
                risk_score=risk_score,
                action="OBSERVE",
                reason=reason,
            )

        # Non-OT zone or explicitly opt-in hard kill
        if risk_score >= 90 or action == "AUTO_KILL":
            self.phase = "EMERGENCY_STOP"
            return GuardTransition(
                phase="EMERGENCY_STOP",
                notify_user=True,
                notify_authorizer=True,
                allow_hard_kill=True,
                reason=reason or "Session terminated by Active Sentinel",
                risk_score=risk_score,
                action="AUTO_KILL",
            )
        if risk_score >= 70 or action == "STEP_UP":
            self.phase = "DUAL_WARNING"
            return GuardTransition(
                phase="DUAL_WARNING",
                notify_user=True,
                notify_authorizer=True,
                reason=reason,
                risk_score=risk_score,
                action="STEP_UP",
            )
        if risk_score >= 40 or action == "WARN":
            self.phase = "WARN"
            return GuardTransition(
                phase="WARN",
                notify_user=True,
                notify_authorizer=False,
                reason=reason,
                risk_score=risk_score,
                action="WARN",
            )
        return GuardTransition(
            phase="OBSERVE",
            risk_score=risk_score,
            action="OBSERVE",
            reason=reason,
        )

    def evaluate_ttl(self, remaining_seconds: int) -> GuardTransition:
        """Compute soft-exit lifecycle state from remaining JIT grant seconds."""
        if not self.ot_safe_mode:
            if remaining_seconds <= 0:
                self.phase = "EMERGENCY_STOP"
                return GuardTransition(
                    phase="EMERGENCY_STOP",
                    notify_user=True,
                    notify_authorizer=True,
                    allow_hard_kill=True,
                    reason="Non-OT JIT grant expired",
                    action="AUTO_KILL",
                )
            return GuardTransition(phase="OBSERVE", action="OBSERVE")

        if remaining_seconds <= 0:
            self.phase = "STEP_UP_FREEZE"
            self.frozen_reason = "OT maintenance window elapsed; frozen for safe handover"
            return GuardTransition(
                phase="STEP_UP_FREEZE",
                notify_user=True,
                notify_authorizer=True,
                countdown_sec=0,
                input_locked=True,
                allow_hard_kill=False,
                reason=self.frozen_reason,
                action="STEP_UP",
            )
        if remaining_seconds <= self.grace_seconds:
            self.phase = "GRACEFUL_EXIT_COUNTDOWN"
            return GuardTransition(
                phase="GRACEFUL_EXIT_COUNTDOWN",
                notify_user=True,
                notify_authorizer=True,
                countdown_sec=remaining_seconds,
                input_locked=False,
                allow_hard_kill=False,
                reason=f"OT soft-exit countdown active ({remaining_seconds}s remaining)",
                action="STEP_UP",
            )
        if remaining_seconds <= 120:
            self.phase = "DUAL_WARNING"
            return GuardTransition(
                phase="DUAL_WARNING",
                notify_user=True,
                notify_authorizer=True,
                countdown_sec=remaining_seconds,
                reason=f"OT grant expires in {remaining_seconds}s",
                action="WARN",
            )
        if remaining_seconds <= 300:
            self.phase = "WARN"
            return GuardTransition(
                phase="WARN",
                notify_user=True,
                notify_authorizer=False,
                countdown_sec=remaining_seconds,
                reason=f"Maintenance window notice: {remaining_seconds}s remaining",
                action="WARN",
            )
        return GuardTransition(phase="OBSERVE", action="OBSERVE")

    def request_safe_exit(self) -> GuardTransition:
        """Cleanly close the active session when initiated by operator or vendor."""
        self.phase = "CLEAN_DISCONNECT"
        return GuardTransition(
            phase="CLEAN_DISCONNECT",
            notify_user=True,
            notify_authorizer=False,
            reason="Clean operator-initiated safe disconnect",
            action="OBSERVE",
        )

    def authorizer_pause_exit(self, extra_seconds: int = 60) -> GuardTransition:
        """Allow the human authorizer to grant one safe grace extension (+60s)."""
        if self.extensions_used >= 1:
            raise ValueError("Maximum safe-exit extension already used for this session")
        self.extensions_used += 1
        self.phase = "OBSERVE"
        self.frozen_reason = ""
        return GuardTransition(
            phase="OBSERVE",
            notify_user=True,
            notify_authorizer=True,
            countdown_sec=extra_seconds,
            input_locked=False,
            reason=f"Authorizer paused soft exit (+{extra_seconds}s extension granted)",
            action="OBSERVE",
        )

    def authorizer_unlock(self) -> GuardTransition:
        """Unlock a frozen OT session after human 4-eyes / TOTP verification."""
        self.phase = "OBSERVE"
        self.frozen_reason = ""
        return GuardTransition(
            phase="OBSERVE",
            notify_user=True,
            notify_authorizer=True,
            input_locked=False,
            reason="Session unfrozen by authorizer",
            action="OBSERVE",
        )

    def authorizer_emergency_stop(self, *, confirm_ot_kill: bool, reason: str) -> GuardTransition:
        """Explicit emergency kill requiring confirm_ot_kill=True in OT zones."""
        if self.ot_safe_mode and not confirm_ot_kill:
            raise ValueError("OT emergency stop requires explicit confirm_ot_kill=True")
        if not reason.strip():
            raise ValueError("Emergency stop requires an audit reason")
        self.phase = "EMERGENCY_STOP"
        return GuardTransition(
            phase="EMERGENCY_STOP",
            notify_user=True,
            notify_authorizer=True,
            input_locked=True,
            allow_hard_kill=True,
            reason=f"Authorizer emergency stop: {reason.strip()}",
            risk_score=100,
            action="AUTO_KILL",
        )
