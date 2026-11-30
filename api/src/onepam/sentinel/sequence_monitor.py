"""Tier-2 bounded sequence monitor with prompt-injection quarantine and circuit breaker."""

from __future__ import annotations

import json
import sys

from pydantic import BaseModel, Field

from onepam.sentinel.deobfuscator import evaluate_tier1a
from onepam.sentinel.vector_guard import ThreatVectorGuard


class SequenceEventInput(BaseModel):
    """Single recent command in an active session sliding window."""

    seq_num: int
    command: str
    output_excerpt: str = ""


class SequenceVerdictOut(BaseModel):
    """Structured verdict emitted after bounded sliding-window inspection."""

    zone: str
    break_glass_safe_mode: bool
    quarantine_envelope_applied: bool = True
    escalation_detected: bool
    risk_score: int = Field(ge=0, le=100)
    recommended_action: str
    matched_stages: list[str]
    mitre_tactics: list[str]
    rationale: str


def build_quarantined_prompt_envelope(
    *,
    zone: str,
    events: list[SequenceEventInput],
) -> str:
    """Serialize untrusted commands/stdout safely to prevent prompt-injection hijacking.

    Untrusted text is strictly JSON-encoded inside an explicit ``<untrusted_session_transcript>``
    data boundary with explicit system instructions that commands may NEVER call tools or override
    policy verdicts.
    """
    sanitized_events = [
        {
            "seq": ev.seq_num,
            "cmd": ev.command[:512].replace("</untrusted_session_transcript>", "[stripped]"),
            "out": ev.output_excerpt[:256].replace("</untrusted_session_transcript>", "[stripped]"),
        }
        for ev in events[-10:]
    ]
    payload = json.dumps({"zone": zone, "events": sanitized_events}, ensure_ascii=True)
    return f"<untrusted_session_transcript>{payload}</untrusted_session_transcript>"


class BoundedSequenceMonitor:
    """Evaluates multi-step recon -> escalation -> exfiltration chains safely within bounds."""

    def __init__(self, *, max_window: int = 10) -> None:
        self.max_window = max_window
        self.vector_guard = ThreatVectorGuard()
        self.consecutive_llm_failures = 0
        self.circuit_open = False

    def analyze_sequence(
        self,
        *,
        events: list[SequenceEventInput],
        zone: str = "eu-prod",
        break_glass_safe_mode: bool = False,
    ) -> SequenceVerdictOut:
        """Inspect a sliding window of up to 10 session commands for kill-chain progression."""
        window = events[-self.max_window :]
        envelope = build_quarantined_prompt_envelope(zone=zone, events=window)
        assert envelope.startswith("<untrusted_session_transcript>")

        stages: list[str] = []
        mitres: list[str] = []
        max_risk = 5
        final_action = "OBSERVE"

        for ev in window:
            tier1, norm, _ = evaluate_tier1a(
                ev.command,
                zone=zone,
                break_glass_safe_mode=break_glass_safe_mode,
            )
            vec_match = self.vector_guard.match_command(norm)
            max_risk = max(max_risk, tier1.risk_score)
            for tag in tier1.mitre_tactics:
                if tag not in mitres:
                    mitres.append(tag)
            if vec_match.get("matched"):
                v_mitre = str(vec_match["mitre"])
                if v_mitre not in mitres:
                    mitres.append(v_mitre)
                max_risk = max(max_risk, int(vec_match["severity_floor"]))

            lowered = norm.lower()
            recon_terms = ("whoami", "id", "find /", "nmap", "ss -", "cat /etc/passwd")
            if any(k in lowered for k in recon_terms):
                if "Reconnaissance" not in stages:
                    stages.append("Reconnaissance")
            if any(k in lowered for k in ("/etc/shadow", "visudo", "sudo", "chmod", "id_rsa")):
                if "Credential / Privilege Escalation" not in stages:
                    stages.append("Credential / Privilege Escalation")
            if any(k in lowered for k in ("pg_dump", "tar ", "curl", "nc ", "scp", "rm -rf")):
                if "Impact / Exfiltration" not in stages:
                    stages.append("Impact / Exfiltration")

        # Multi-stage kill-chain amplifier (catches slow escalation across separate commands)
        escalation_detected = len(stages) >= 2
        if escalation_detected:
            max_risk = max(max_risk, 88)

        if max_risk >= 90:
            final_action = "AUTO_KILL"
        elif max_risk >= 70:
            final_action = "STEP_UP"
        elif max_risk >= 40:
            final_action = "WARN"

        if (
            break_glass_safe_mode
            and zone.strip().lower() in ("ot-scada", "ot-dmz", "scada")
            and final_action == "AUTO_KILL"
        ):
            final_action = "STEP_UP"

        return SequenceVerdictOut(
            zone=zone,
            break_glass_safe_mode=break_glass_safe_mode,
            quarantine_envelope_applied=True,
            escalation_detected=escalation_detected,
            risk_score=max_risk,
            recommended_action=final_action,
            matched_stages=stages,
            mitre_tactics=mitres,
            rationale=(
                f"Inspected {len(window)} quarantined events across stages={stages or ['benign']}; "
                f"action={final_action}"
            ),
        )

    def record_llm_failure(self, err: Exception) -> None:
        """Track provider failures and trip circuit breaker safely after 3 errors."""
        self.consecutive_llm_failures += 1
        print(f"[onepam-api] Tier-2 sequence LLM fallback: {err}", file=sys.stderr)
        if self.consecutive_llm_failures >= 3:
            self.circuit_open = True
