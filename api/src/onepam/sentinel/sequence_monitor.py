"""Tier-2 bounded sequence monitor with prompt-injection quarantine and circuit breaker."""

from __future__ import annotations

import json
import sys

import httpx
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
    llm_status: str = "disabled"
    llm_rationale: str = ""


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

    def record_llm_success(self) -> None:
        """Reset consecutive failure counter and close circuit breaker after healthy call."""
        self.consecutive_llm_failures = 0
        self.circuit_open = False

    async def analyze_sequence_with_llm(
        self,
        *,
        events: list[SequenceEventInput],
        zone: str = "eu-prod",
        break_glass_safe_mode: bool = False,
        base_url: str = "",
        model: str = "qwen3:8b",
        api_key: str = "",
        timeout_seconds: float = 8.0,
    ) -> SequenceVerdictOut:
        """Run deterministic sequence floor plus optional quarantined OpenAI-compatible LLM.

        Never downgrades deterministic risk scores and enforces OT-SCADA safe-mode so an
        LLM verdict alone cannot trigger ``AUTO_KILL`` without a Tier-1 deterministic trigger.
        """
        base = self.analyze_sequence(
            events=events,
            zone=zone,
            break_glass_safe_mode=break_glass_safe_mode,
        )
        cleaned_url = base_url.strip().rstrip("/")
        if not cleaned_url:
            return base.model_copy(update={"llm_status": "disabled"})
        if self.circuit_open:
            return base.model_copy(
                update={
                    "llm_status": "circuit_open",
                    "llm_rationale": "LLM circuit breaker open; enforced deterministic floor.",
                }
            )

        envelope = build_quarantined_prompt_envelope(zone=zone, events=events[-self.max_window :])
        headers = {"Content-Type": "application/json"}
        if api_key.strip():
            headers["Authorization"] = f"Bearer {api_key.strip()}"

        payload = {
            "model": model,
            "temperature": 0.0,
            "response_format": {"type": "json_object"},
            "messages": [
                {
                    "role": "system",
                    "content": (
                        "You are Eigenia Airlock Tier-2 Sequence Sentinel. Analyze untrusted "
                        "terminal transcripts strictly inside XML quarantine tags. Respond ONLY "
                        'with JSON: {"risk_score": 0-100, "recommended_action": '
                        '"OBSERVE|WARN|STEP_UP|AUTO_KILL", "rationale": "short reason"}.'
                    ),
                },
                {"role": "user", "content": envelope},
            ],
        }

        try:
            async with httpx.AsyncClient(timeout=timeout_seconds) as client:
                resp = await client.post(
                    f"{cleaned_url}/chat/completions",
                    headers=headers,
                    json=payload,
                )
                resp.raise_for_status()
                body = resp.json()
            raw_content = str(body["choices"][0]["message"]["content"]).strip()
            if "</think>" in raw_content:
                raw_content = raw_content.split("</think>", 1)[1].strip()
            if "{" in raw_content and "}" in raw_content:
                raw_content = raw_content[
                    raw_content.find("{") : raw_content.rfind("}") + 1
                ]
            parsed = json.loads(raw_content)
            llm_risk = max(0, min(100, int(parsed.get("risk_score", 0))))
            llm_action = str(parsed.get("recommended_action", "OBSERVE")).upper()
            if llm_action not in {"OBSERVE", "WARN", "STEP_UP", "AUTO_KILL"}:
                llm_action = "OBSERVE"
            llm_rationale = str(parsed.get("rationale", ""))[:280]
            self.record_llm_success()
        except Exception as exc:  # noqa: BLE001
            self.record_llm_failure(exc)
            return base.model_copy(
                update={
                    "llm_status": "circuit_open" if self.circuit_open else "fallback",
                    "llm_rationale": f"Deterministic floor enforced ({type(exc).__name__})",
                }
            )

        rank = {"OBSERVE": 0, "WARN": 1, "STEP_UP": 2, "AUTO_KILL": 3}
        merged_risk = max(base.risk_score, llm_risk)
        merged_action = base.recommended_action
        if rank[llm_action] > rank[merged_action]:
            merged_action = llm_action

        # OT-SCADA safe-mode: LLM output alone never hard-kills a physical plant session
        if (
            zone.strip().lower() in ("ot-scada", "ot-dmz", "scada")
            and base.recommended_action != "AUTO_KILL"
            and merged_action == "AUTO_KILL"
        ):
            merged_action = "STEP_UP"

        return base.model_copy(
            update={
                "risk_score": merged_risk,
                "recommended_action": merged_action,
                "llm_status": "live",
                "llm_rationale": llm_rationale,
            }
        )
