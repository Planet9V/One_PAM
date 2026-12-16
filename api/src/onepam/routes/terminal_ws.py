"""Interactive WebSocket terminal gateway guarded by Active 3-Tier AI Sentinel."""

from __future__ import annotations

import asyncio
import contextlib
import json
import time
from datetime import UTC, datetime

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect

from onepam.auth.rbac import WebSocketAuthError, authenticate_websocket
from onepam.core.logging import get_logger
from onepam.core.state import AirlockState
from onepam.koko_bridge.signatures import verify_koko_ws_auth
from onepam.koko_bridge.ssh_proxy import SSHTargetProxy, resolve_ssh_target
from onepam.policies.enforcer import (
    SessionAuthorizationError,
    authorize_session_access,
    validate_websocket_origin,
)
from onepam.routes.board import spawn_sentinel_incident_card
from onepam.search.models import SessionEventIn, SessionIngestIn
from onepam.sentinel.deobfuscator import evaluate_tier1a
from onepam.sentinel.sequence_monitor import SequenceEventInput
from onepam.sentinel.session_guard import SessionGuardStateMachine, is_ot_zone
from onepam.workflows.chatops import ChatOpsDispatcher

_logger = get_logger(__name__)

router = APIRouter(tags=["terminal-ws"])

_ACTION_RANK: dict[str, int] = {
    "OBSERVE": 0,
    "WARN": 1,
    "STEP_UP": 2,
    "AUTO_KILL": 3,
}


def _simulate_command_output(command: str, operator: str, asset_id: str, zone: str) -> str:
    """Return deterministic airlocked sandbox output for interactive demonstration."""
    stripped = command.strip()
    lower = stripped.lower()
    if lower in {"whoami", "id"}:
        return f"uid=1000({operator}) gid=1000(airlock-ops) groups=1000({zone})"
    if lower == "pwd":
        return f"/var/airlock/{zone}/{asset_id}"
    if lower.startswith("uname"):
        return "Linux eigenia-airlock-sandbox 6.12.0-eu #1 SMP x86_64 GNU/Linux"
    if lower.startswith("ls"):
        return "audit_policy.json  healthcheck.sh  readonly_views.sql  service.status"
    if lower.startswith("uptime"):
        return "19:20:00 up 42 days,  3:14,  1 user,  load average: 0.14, 0.18, 0.11"
    if lower.startswith("psql") or lower.startswith("select "):
        return " airlock_status | zone\r\n----------------+---------\r\n VERIFIED_JIT   | " + zone
    if lower.startswith("kubectl get"):
        return (
            "NAME                        READY   STATUS    RESTARTS   AGE\r\n"
            "pam-enforcer-eu-west-7c9d   1/1     Running   0          14d"
        )
    return f"[sandbox:{asset_id}] executed cleanly: {stripped}"


def _encode_cast_payload(
    *,
    session_id: str,
    start_ts: float,
    frames: list[tuple[float, str]],
) -> bytes:
    """Encode interactive terminal output into an Asciinema v2 `.cast` recording."""
    header = json.dumps(
        {
            "version": 2,
            "width": 100,
            "height": 28,
            "timestamp": int(start_ts),
            "title": f"Eigenia Airlock {session_id}",
        }
    )
    lines = [header]
    for offset, text in frames:
        lines.append(json.dumps([round(max(0.0, offset), 3), "o", text]))
    return ("\n".join(lines) + "\n").encode("utf-8")


async def _finalize_terminal_session(
    *,
    state: AirlockState,
    session_id: str,
    operator: str,
    asset_id: str,
    zone: str,
    start_ts: float,
    cast_frames: list[tuple[float, str]],
    events_log: list[SessionEventIn],
    killed: bool,
) -> None:
    """Persist Asciinema recording, hash-chained audit event, and searchable transcript."""
    cast_bytes = _encode_cast_payload(
        session_id=session_id,
        start_ts=start_ts,
        frames=cast_frames,
    )
    stored = await state.storage_service.put_bytes_async(
        object_key=f"recordings/{session_id}.cast",
        data=cast_bytes,
        content_type="application/x-asciinema",
    )
    if not events_log:
        return

    summary_prefix = "Sentinel AUTO_KILL terminated" if killed else "Interactive terminal session"
    try:
        await state.audit_service.record_event(
            event_category="terminal",
            actor=operator,
            zone=zone,
            action="terminal_session_killed" if killed else "terminal_session_closed",
            target=session_id,
            payload={
                "asset_id": asset_id,
                "events": len(events_log),
                "recording_sha256": stored.sha256,
            },
        )
    except Exception as exc:  # noqa: BLE001
        _logger.warning(f"[onepam-api] Audit record failed for terminal session: {exc}")

    try:
        await state.search_store.ingest_session(
            SessionIngestIn(
                session_key=session_id[:64],
                operator=operator,
                identity_source="Airlock Live WebSocket",
                asset_name=asset_id,
                asset_zone=zone,
                protocol="SSH/SFTP",
                account_used=f"{operator}@airlock",
                approval_mode="Single-Use + Active Sentinel",
                started_at=datetime.fromtimestamp(start_ts, tz=UTC),
                ended_at=datetime.now(UTC),
                status="killed_by_sentinel" if killed else "closed",
                summary=f"{summary_prefix} ({len(events_log)} commands) on {asset_id}",
                recording_uri=stored.storage_uri,
                recording_sha256=stored.sha256,
                events=events_log,
            )
        )
    except Exception as exc:  # noqa: BLE001
        _logger.warning(f"[onepam-api] Search ingest skipped for terminal session: {exc}")


@router.websocket("/ws/terminal/{session_id}")
async def interactive_terminal_ws(
    websocket: WebSocket,
    session_id: str,
    zone: str = Query(default="eu-prod"),
    asset_id: str = Query(default="ast:pg-core"),
    operator: str = Query(default="admin"),
    token_id: str | None = Query(default=None),
) -> None:
    """Serve an Active-Sentinel-monitored interactive terminal over WebSocket."""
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
            protocol="ssh",
        )
    except WebSocketAuthError as exc:
        await websocket.close(code=exc.code, reason=exc.reason)
        return
    except SessionAuthorizationError as exc:
        await websocket.close(code=exc.ws_code, reason=exc.reason)
        return

    effective_operator = principal.username if principal.authenticated else operator
    await websocket.accept()

    if token_id:
        try:
            await state.single_use.consume_token(token_id)
        except (KeyError, ValueError) as exc:
            await websocket.send_json(
                {
                    "type": "terminated",
                    "ansi": f"\x1b[1;31m[SINGLE-USE REJECTED] {exc}\x1b[0m\r\n",
                    "risk_score": 100,
                    "action": "AUTO_KILL",
                    "mitre_tactics": ["T1078"],
                    "reasons": [str(exc)],
                }
            )
            await websocket.close(code=4403)
            return

    start_ts = time.time()
    ssh_proxy: SSHTargetProxy | None = None
    ssh_cfg = await resolve_ssh_target(state, asset_id)
    if ssh_cfg is not None:
        candidate = SSHTargetProxy(ssh_cfg)
        if await candidate.connect():
            await candidate.open_pty()
            ssh_proxy = candidate

    if ssh_proxy is None and not state.settings.effective_sandbox_fallback:
        detail = (
            f"Upstream SSH target for asset '{asset_id}' is unreachable or unconfigured "
            "(fail-closed production mode)."
        )
        await websocket.send_json(
            {
                "type": "error",
                "ansi": f"\x1b[1;31m[AIRLOCK FAIL-CLOSED] {detail}\x1b[0m\r\n",
                "detail": detail,
                "risk_score": 0,
                "action": "OBSERVE",
                "guard_phase": "FAIL_CLOSED",
                "mitre_tactics": [],
                "reasons": [detail],
            }
        )
        await websocket.close(code=4503, reason="SSH upstream unavailable (fail-closed)")
        return

    mode_label = (
        f"SSH LIVE {ssh_cfg.username}@{ssh_cfg.host}:{ssh_cfg.port}"
        if ssh_proxy is not None and ssh_cfg is not None
        else "SANDBOX"
    )
    banner = (
        "\x1b[1;36mEigenia Airlock Session\x1b[0m\r\n"
        f"Session: {session_id} | Zone: {zone} | Asset: {asset_id} "
        f"| Operator: {effective_operator} | Mode: {mode_label}\r\n"
        "airlock$ "
    )
    profile = state.sentinel_profile
    extra_ot_zones = (
        profile.safe_mode_zones if profile is not None else tuple(state.settings.ot_zones)
    )
    extra_high_zones = profile.high_criticality_zones if profile is not None else ()
    extra_rules = profile.extra_rules if profile is not None else ()

    canonical_vendor_sid = (
        f"vendor-{effective_operator.removeprefix('vendor:')}"
        if effective_operator.startswith("vendor:")
        else ""
    )
    existing_guard = (
        state.active_session_guards.get(canonical_vendor_sid)
        if canonical_vendor_sid
        else state.active_session_guards.get(session_id)
    )
    reused_vendor_guard = existing_guard is not None and (
        bool(canonical_vendor_sid) or session_id.startswith("vendor-")
    )
    asset_obj = state.asset_store.get_asset(asset_id)
    if existing_guard is not None:
        guard = existing_guard
    else:
        guard = SessionGuardStateMachine(
            session_id=session_id,
            zone=zone,
            operator=effective_operator,
            asset_id=asset_id,
            asset_name=asset_obj.name if asset_obj is not None else asset_id,
            protocol=(
                asset_obj.protocols[0]
                if asset_obj is not None and asset_obj.protocols
                else "SSH / Terminal"
            ),
            vendor_org=effective_operator,
            read_only=bool(asset_obj.read_only) if asset_obj is not None else False,
            active_extra_zones=extra_ot_zones,
        )
        state.active_session_guards[session_id] = guard
    guard.record_activity(
        "Opened interactive terminal session",
        posture="Read-only" if guard.read_only else "Supervised",
        severity="safe",
    )
    closers = getattr(state, "active_session_closers", None)

    async def _close_terminal_session() -> None:
        if ssh_proxy is not None:
            with contextlib.suppress(Exception):
                await ssh_proxy.close()
        with contextlib.suppress(Exception):
            await websocket.close(code=4403, reason="Session closed by Airlock policy/JIT reaper")

    _close_terminal_session._session_meta = {  # type: ignore[attr-defined]
        "operator": effective_operator,
        "zone": zone,
        "asset_id": asset_id,
    }
    if isinstance(closers, dict):
        closers[session_id] = _close_terminal_session
    cast_frames: list[tuple[float, str]] = [(0.0, banner)]
    events_log: list[SessionEventIn] = []
    seq_inputs: list[SequenceEventInput] = []
    killed = False

    await websocket.send_json(
        {
            "type": "output",
            "ansi": banner,
            "risk_score": 0,
            "action": "OBSERVE",
            "guard_phase": guard.phase,
            "mitre_tactics": [],
            "reasons": [],
        }
    )

    try:
        while True:
            raw = await websocket.receive_text()
            msg_type = "command"
            cmd = raw
            parsed_dict: dict[str, object] | None = None
            try:
                parsed = json.loads(raw)
                if isinstance(parsed, dict):
                    parsed_dict = parsed
                    msg_type = str(parsed.get("type", "command"))
                    cmd = str(parsed.get("command", ""))
            except json.JSONDecodeError:
                pass

            if msg_type == "resize" and parsed_dict is not None:
                if ssh_proxy is not None:
                    cols = int(parsed_dict.get("cols", 100) or 100)
                    rows = int(parsed_dict.get("rows", 28) or 28)
                    ssh_proxy.resize_pty(cols, rows)
                continue

            cmd = cmd.strip()
            if msg_type == "safe_exit" or cmd.lower() in {"exit", "quit", "safe_exit"}:
                guard.request_safe_exit()
                bye = f"\r\n\x1b[32mClosing session {session_id} safely.\x1b[0m\r\n"
                cast_frames.append((time.time() - start_ts, bye))
                await websocket.send_json(
                    {
                        "type": "output",
                        "ansi": bye,
                        "risk_score": 0,
                        "action": "OBSERVE",
                        "guard_phase": "CLEAN_DISCONNECT",
                        "mitre_tactics": [],
                        "reasons": [],
                    }
                )
                await websocket.close(code=1000)
                break

            if not cmd:
                await websocket.send_json(
                    {
                        "type": "output",
                        "ansi": "\r\nairlock$ ",
                        "risk_score": 0,
                        "action": "OBSERVE",
                        "guard_phase": guard.phase,
                        "mitre_tactics": [],
                        "reasons": [],
                    }
                )
                continue

            if guard.phase == "EMERGENCY_STOP":
                await websocket.close(code=4003)
                break

            if (asset_obj is not None and asset_obj.read_only) or guard.is_asset_read_only(asset_id):
                ro_msg = (
                    f"\r\n$ {cmd}\r\n"
                    "\x1b[1;33m[AIRLOCK READ-ONLY] Target asset is locked in read-only safe mode.\x1b[0m\r\nairlock$ "
                )
                cast_frames.append((time.time() - start_ts, ro_msg))
                await websocket.send_json(
                    {
                        "type": "blocked",
                        "ansi": ro_msg,
                        "risk_score": 0,
                        "action": "READ_ONLY",
                        "guard_phase": guard.phase,
                        "input_locked": True,
                        "mitre_tactics": [],
                        "reasons": ["Target asset is locked in read-only safe mode"],
                    }
                )
                continue

            if guard.phase == "STEP_UP_FREEZE":
                hold_reason = guard.frozen_reason or "Paused safely by Facility Manager"
                guard.record_activity(
                    f"Held input while paused: {cmd[:60]}",
                    posture="Input Locked",
                    severity="warn",
                )
                hold_msg = (
                    f"\r\n$ {cmd}\r\n"
                    f"\x1b[1;33m[AIRLOCK PAUSED SAFELY] Input held: {hold_reason}. "
                    "Controller connection kept alive.\x1b[0m\r\nairlock$ "
                )
                cast_frames.append((time.time() - start_ts, hold_msg))
                await websocket.send_json(
                    {
                        "type": "frozen",
                        "ansi": hold_msg,
                        "risk_score": 0,
                        "action": "STEP_UP",
                        "guard_phase": guard.phase,
                        "input_locked": True,
                        "mitre_tactics": [],
                        "reasons": [hold_reason],
                    }
                )
                continue

            cmd_decision, cmd_rule = state.policy_store.evaluate_command_filters(cmd, zone=zone)
            if cmd_decision in {"deny", "require_approval"}:
                guard.record_activity(
                    f"Blocked by rule ({cmd_rule}): {cmd[:60]}",
                    posture="Blocked",
                    severity="warn",
                )
                label = "Blocked" if cmd_decision == "deny" else "Requires approval"
                deny_msg = (
                    f"\r\n$ {cmd}\r\n\x1b[1;31m[COMMAND SAFETY] {label} by policy '{cmd_rule}'."
                    "\x1b[0m\r\nairlock$ "
                )
                cast_frames.append((time.time() - start_ts, deny_msg))
                await websocket.send_json(
                    {
                        "type": "output",
                        "ansi": deny_msg,
                        "risk_score": 85 if cmd_decision == "deny" else 75,
                        "action": "STEP_UP",
                        "guard_phase": guard.phase,
                        "mitre_tactics": ["T1070"],
                        "reasons": [f"CommandFilterACL {cmd_decision} rule: {cmd_rule}"],
                    }
                )
                continue

            break_glass_mode = is_ot_zone(zone, extra_zones=extra_ot_zones)
            try:
                assessment, normalized, _ = evaluate_tier1a(
                    cmd,
                    zone=zone,
                    break_glass_safe_mode=break_glass_mode,
                    extra_rules=extra_rules,
                    extra_high_criticality_zones=extra_high_zones,
                    extra_ot_zones=extra_ot_zones,
                )
            except ValueError:
                continue

            seq_num = len(events_log) + 1
            vec_match = await state.sequence_monitor.vector_guard.match_command_async(normalized)
            seq_inputs.append(
                SequenceEventInput(
                    seq_num=seq_num,
                    command=normalized,
                    output_excerpt="",
                )
            )
            seq_verdict = state.sequence_monitor.analyze_sequence(
                events=seq_inputs[-15:],
                zone=zone,
                break_glass_safe_mode=break_glass_mode,
            )

            risk_score = max(assessment.risk_score, seq_verdict.risk_score)
            action = assessment.recommended_action
            if _ACTION_RANK.get(seq_verdict.recommended_action, 0) > _ACTION_RANK.get(action, 0):
                action = seq_verdict.recommended_action

            mitres = list(dict.fromkeys([*assessment.mitre_tactics, *seq_verdict.mitre_tactics]))
            reasons = list(dict.fromkeys([*assessment.reasons, seq_verdict.rationale]))
            if vec_match.get("matched"):
                risk_score = max(risk_score, int(vec_match.get("severity_floor", 70)))
                vec_mitre = str(vec_match.get("mitre", ""))
                if vec_mitre and vec_mitre not in mitres:
                    mitres.append(vec_mitre)
                reasons.append(f"Tier-1B pgvector match: {vec_match.get('title')}")
                if risk_score >= 90 and not break_glass_mode:
                    action = "AUTO_KILL"
                elif risk_score >= 70 and _ACTION_RANK.get(action, 0) < _ACTION_RANK["STEP_UP"]:
                    action = "STEP_UP"

            transition = guard.evaluate_command(
                risk_score=risk_score,
                action=action,
                reason=reasons[0] if reasons else "",
            )

            if transition.notify_authorizer:
                alert_entry = {
                    "session_id": session_id,
                    "operator": effective_operator,
                    "zone": zone,
                    "phase": transition.phase,
                    "countdown_sec": transition.countdown_sec,
                    "risk_score": risk_score,
                    "reason": transition.reason,
                    "occurred_at": datetime.now(UTC).isoformat(),
                }
                state.session_alerts.append(alert_entry)
                if len(state.session_alerts) > 100:
                    del state.session_alerts[:-100]
                if state.settings.chatops_webhook_url:
                    dispatcher = ChatOpsDispatcher(
                        signing_secret=state.settings.master_key,
                        verify_ssl=state.settings.verify_ssl,
                    )
                    await dispatcher.dispatch_session_alert(
                        state.settings.chatops_webhook_url,
                        session_id=session_id,
                        operator=effective_operator,
                        zone=zone,
                        phase=transition.phase,
                        reason=transition.reason,
                        countdown_sec=transition.countdown_sec,
                    )

            if transition.allow_hard_kill:
                killed = True
                kill_ansi = (
                    f"\r\n$ {cmd}\r\n"
                    "\x1b[1;31m[SENTINEL AUTO_KILL] Session severed by Tier-1/2 Guard.\r\n"
                    f"Risk: {risk_score}/100 | MITRE: {', '.join(mitres) or 'T1059'}\x1b[0m\r\n"
                )
                cast_frames.append((time.time() - start_ts, kill_ansi))
                events_log.append(
                    SessionEventIn(
                        seq_num=seq_num,
                        event_type="sentinel",
                        occurred_at=datetime.now(UTC),
                        content=cmd,
                        output_excerpt=reasons[0] if reasons else "AUTO_KILL",
                        risk_score=risk_score,
                        mitre_tactic=mitres[0] if mitres else "T1059",
                        sentinel_action="AUTO_KILL",
                    )
                )
                await state.audit_service.record_event(
                    event_category="sentinel",
                    actor=effective_operator,
                    zone=zone,
                    action="AUTO_KILL",
                    target=session_id,
                    payload={"command": cmd[:200], "risk_score": risk_score, "mitre": mitres},
                )
                await spawn_sentinel_incident_card(
                    state.board_store,
                    session_id=session_id,
                    command=cmd,
                    zone=zone,
                    risk_score=risk_score,
                )
                await websocket.send_json(
                    {
                        "type": "terminated",
                        "ansi": kill_ansi,
                        "risk_score": risk_score,
                        "action": "AUTO_KILL",
                        "guard_phase": transition.phase,
                        "mitre_tactics": mitres,
                        "reasons": reasons,
                    }
                )
                await websocket.close(code=4003)
                break

            ot_hold_phases = {"DUAL_WARNING", "GRACEFUL_EXIT_COUNTDOWN", "STEP_UP_FREEZE"}
            if transition.input_locked or (
                guard.ot_safe_mode and transition.phase in ot_hold_phases and risk_score >= 70
            ):
                hold_label = "OT SESSION FROZEN" if transition.input_locked else "OT SAFE-MODE HOLD"
                hold_ansi = (
                    f"\r\n$ {cmd}\r\n"
                    f"\x1b[1;35m[{hold_label}] {transition.reason}\r\n"
                    "Connection kept alive for physical safety; "
                    "authorizer notified.\x1b[0m\r\nairlock$ "
                )
                cast_frames.append((time.time() - start_ts, hold_ansi))
                events_log.append(
                    SessionEventIn(
                        seq_num=seq_num,
                        event_type="sentinel",
                        occurred_at=datetime.now(UTC),
                        content=cmd,
                        output_excerpt=transition.reason[:240],
                        risk_score=risk_score,
                        mitre_tactic=mitres[0] if mitres else "T1059",
                        sentinel_action="STEP_UP",
                    )
                )
                await state.audit_service.record_event(
                    event_category="sentinel",
                    actor=effective_operator,
                    zone=zone,
                    action=transition.phase,
                    target=session_id,
                    payload={"command": cmd[:200], "risk_score": risk_score, "mitre": mitres},
                )
                frame_type = (
                    "frozen"
                    if transition.phase == "STEP_UP_FREEZE"
                    else "graceful_exit"
                    if transition.phase == "GRACEFUL_EXIT_COUNTDOWN"
                    else "dual_warning"
                )
                await websocket.send_json(
                    {
                        "type": frame_type,
                        "ansi": hold_ansi,
                        "risk_score": risk_score,
                        "action": transition.action,
                        "guard_phase": transition.phase,
                        "countdown_sec": transition.countdown_sec,
                        "input_locked": transition.input_locked,
                        "dual_warning": transition.notify_authorizer,
                        "mitre_tactics": mitres,
                        "reasons": reasons,
                    }
                )
                continue

            if ssh_proxy is not None and ssh_proxy.connected:
                try:
                    simulated = await ssh_proxy.run_pty_command(cmd)
                except Exception as exc:  # noqa: BLE001
                    _logger.warning(f"[onepam-api] SSH command failed: {exc}")
                    if not state.settings.effective_sandbox_fallback:
                        err_ansi = f"\r\n\x1b[1;31m[SSH UPSTREAM ERROR] {exc}\x1b[0m\r\n"
                        cast_frames.append((time.time() - start_ts, err_ansi))
                        await websocket.send_json(
                            {
                                "type": "error",
                                "ansi": err_ansi,
                                "risk_score": risk_score,
                                "action": action,
                                "guard_phase": transition.phase,
                                "mitre_tactics": mitres,
                                "reasons": [str(exc)],
                            }
                        )
                        await websocket.close(code=4503, reason="SSH upstream error")
                        break
                    simulated = _simulate_command_output(cmd, effective_operator, asset_id, zone)
            else:
                simulated = _simulate_command_output(cmd, effective_operator, asset_id, zone)
            sentinel_banner = ""
            if action in {"WARN", "STEP_UP"}:
                color = "33" if action == "WARN" else "35"
                sentinel_banner = (
                    f"\x1b[1;{color}m[SENTINEL {action}] Risk {risk_score}/100: "
                    f"{reasons[0] if reasons else 'Elevated policy watch'}\x1b[0m\r\n"
                )
            frame_ansi = f"\r\n$ {cmd}\r\n{sentinel_banner}{simulated}\r\nairlock$ "
            cast_frames.append((time.time() - start_ts, frame_ansi))
            events_log.append(
                SessionEventIn(
                    seq_num=seq_num,
                    event_type="command",
                    occurred_at=datetime.now(UTC),
                    content=cmd,
                    output_excerpt=simulated[:240],
                    risk_score=risk_score,
                    mitre_tactic=mitres[0] if mitres else "",
                    sentinel_action=action,
                )
            )
            guard.record_activity(
                f"Ran command: {cmd[:64]}",
                posture="Read-only" if guard.read_only else "Supervised",
                severity="warn" if risk_score >= 40 else "safe",
            )
            await websocket.send_json(
                {
                    "type": "output",
                    "ansi": frame_ansi,
                    "risk_score": risk_score,
                    "action": action,
                    "guard_phase": transition.phase,
                    "mitre_tactics": mitres,
                    "reasons": reasons,
                }
            )
    except WebSocketDisconnect:
        pass
    finally:
        if not reused_vendor_guard:
            state.active_session_guards.pop(session_id, None)
        if isinstance(closers, dict):
            closers.pop(session_id, None)
        if ssh_proxy is not None:
            await ssh_proxy.close()
        await _finalize_terminal_session(
            state=state,
            session_id=session_id,
            operator=effective_operator,
            asset_id=asset_id,
            zone=zone,
            start_ts=start_ts,
            cast_frames=cast_frames,
            events_log=events_log,
            killed=killed,
        )


@router.websocket("/ws/terminal-task/")
async def koko_terminal_task_ws(websocket: WebSocket) -> None:
    """Serve the KoKo gateway task WebSocket stream to push active kill-switch tasks."""
    state: AirlockState = websocket.app.state.airlock
    if not await verify_koko_ws_auth(websocket, state):
        await websocket.close(code=4401, reason="KoKo gateway authentication required")
        return
    await websocket.accept()
    try:
        while True:
            if state.koko_kill_queue:
                for sid in list(state.koko_kill_queue):
                    await websocket.send_json({"name": "kill_session", "args": sid})
            await asyncio.sleep(2.0)
    except WebSocketDisconnect:
        return
    except Exception:  # noqa: BLE001
        return
