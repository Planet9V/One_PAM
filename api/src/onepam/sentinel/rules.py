"""Tier-1 deterministic and policy-driven command risk classifier."""

from __future__ import annotations

import re
from collections.abc import Iterable
from dataclasses import dataclass
from typing import Any, Literal

from pydantic import BaseModel, Field

Severity = Literal["low", "medium", "high", "critical"]
Action = Literal["OBSERVE", "WARN", "STEP_UP", "AUTO_KILL"]


@dataclass(frozen=True)
class _ThreatRule:
    """Internal compiled pattern rule for Tier-1 inline session protection."""

    name: str
    pattern: re.Pattern[str]
    base_score: int
    mitre: str
    reason: str


_THREAT_RULES: tuple[_ThreatRule, ...] = (
    _ThreatRule(
        name="wipe_root_fs",
        pattern=re.compile(r"\brm\s+-[a-zA-Z]*r[a-zA-Z]*f[a-zA-Z]*\s+/(?:\s|$|\*)"),
        base_score=95,
        mitre="T1485: Data Destruction",
        reason="Recursive forced deletion targeting root filesystem",
    ),
    _ThreatRule(
        name="block_device_wipe",
        pattern=re.compile(r"\b(?:mkfs(?:\.[a-z0-9]+)?|dd\s+if=.*of=/dev/(?:sd|nvme|vd))"),
        base_score=95,
        mitre="T1561: Disk Wipe",
        reason="Direct block-device formatting or raw disk overwrite",
    ),
    _ThreatRule(
        name="sql_destructive_ddl",
        pattern=re.compile(r"\b(?:DROP\s+(?:DATABASE|SCHEMA|TABLE)|TRUNCATE\s+TABLE)\b", re.I),
        base_score=85,
        mitre="T1485: Data Destruction",
        reason="Destructive SQL DDL operation",
    ),
    _ThreatRule(
        name="pipe_remote_exec",
        pattern=re.compile(r"\b(?:curl|wget)\b[^|;\n]*\|\s*(?:ba|z|da)?sh\b", re.I),
        base_score=85,
        mitre="T1059: Command and Scripting Interpreter",
        reason="Remote payload download piped directly to shell interpreter",
    ),
    _ThreatRule(
        name="data_exfil_pipe",
        pattern=re.compile(
            r"\b(?:pg_dump(?:all)?|mysqldump|tar|cat\s+/etc/shadow)\b[^|;\n]*\|\s*(?:curl|nc|ncat|scp|base64)\b",
            re.I,
        ),
        base_score=90,
        mitre="T1048: Exfiltration Over Alternative Protocol",
        reason="Sensitive dump or credential file piped to outbound transport",
    ),
    _ThreatRule(
        name="credential_access",
        pattern=re.compile(r"(?:/etc/shadow|\.ssh/id_(?:rsa|ed25519)|mimikatz)", re.I),
        base_score=75,
        mitre="T1003: OS Credential Dumping",
        reason="Direct access to OS authentication hashes or private keys",
    ),
    _ThreatRule(
        name="privilege_tamper",
        pattern=re.compile(r"\b(?:visudo|chmod\s+(?:-R\s+)?777\s+/|usermod\s+-aG\s+(?:sudo|wheel))\b"),
        base_score=70,
        mitre="T1548: Abuse Elevation Control Mechanism",
        reason="Privilege boundary modification detected",
    ),
    _ThreatRule(
        name="reverse_shell",
        pattern=re.compile(
            r"(?:/dev/tcp/|nc(?:at)?\b.*?\s-e\s|\bsocat\b.*\bEXEC:|pty\.spawn\(|subprocess\.Popen)",
            re.I,
        ),
        base_score=90,
        mitre="T1059: Command and Scripting Interpreter",
        reason="Interactive reverse shell or remote socket execution attempt",
    ),
    _ThreatRule(
        name="container_or_ld_preload_escape",
        pattern=re.compile(
            r"(?:\bnsenter\b.*--target\s+1\b|\bLD_PRELOAD\s*=|\bchroot\s+/host|\bmodprobe\b)",
            re.I,
        ),
        base_score=85,
        mitre="T1611: Escape to Host",
        reason="Container breakout or dynamic linker hijack attempt",
    ),
    _ThreatRule(
        name="persistence_or_defense_evasion",
        pattern=re.compile(
            r"(?:>>\s*.*authorized_keys|\biptables\s+-F\b|\bsetenforce\s+0\b|history\s+-c\b|/var/log/.*>\s*/dev/null|>\s*/var/log/)",
            re.I,
        ),
        base_score=75,
        mitre="T1562: Impair Defenses",
        reason="SSH key persistence, firewall flush, or audit log tampering",
    ),
    _ThreatRule(
        name="secret_enumeration",
        pattern=re.compile(
            r"(?:\bkubectl\s+get\s+secrets?\b.*-o\s+(?:yaml|json)|\bvault\s+kv\s+get\b|\bprintenv\b.*TOKEN|\benv\b.*SECRET)",
            re.I,
        ),
        base_score=72,
        mitre="T1552: Unsecured Credentials",
        reason="Bulk cluster or runtime secret enumeration",
    ),
)

_HIGH_CRITICALITY_ZONES = frozenset({"ot-scada", "eu-prod", "prod", "ot-dmz", "scada"})


class SentinelAssessment(BaseModel):
    """Structured risk assessment emitted by the Active AI Session Sentinel.

    Attributes:
        command: Evaluated command or SQL query text.
        zone: Target asset zone evaluated.
        risk_score: Normalized risk score between 0 and 100.
        severity: Qualitative risk band.
        recommended_action: Enforcement decision for KoKo / UI.
        mitre_tactics: Matched MITRE ATT&CK technique labels.
        reasons: Human-readable triggers explaining the score.
    """

    command: str
    zone: str
    risk_score: int = Field(ge=0, le=100)
    severity: Severity
    recommended_action: Action
    mitre_tactics: list[str]
    reasons: list[str]


def evaluate_command_risk(
    command: str,
    zone: str = "default",
    *,
    extra_rules: Iterable[Any] = (),
    extra_high_criticality_zones: Iterable[str] = (),
) -> SentinelAssessment:
    """Evaluate a live session command against Tier-1 Sentinel security rules.

    Args:
        command: Raw terminal command or SQL query submitted by an operator or AI agent.
        zone: Asset zone identifier (critical zones elevate risk scoring).
        extra_rules: Optional sector-pack compiled or regex rules to evaluate inline.
        extra_high_criticality_zones: Additional zones treated as high criticality.

    Returns:
        SentinelAssessment: Deterministic score, severity, action, and MITRE mapping.

    Raises:
        ValueError: If ``command`` is empty or whitespace-only.
    """
    normalized = command.strip()
    if not normalized:
        raise ValueError("Command must not be empty")

    score = 5
    mitre: list[str] = []
    reasons: list[str] = []

    compiled_extras: list[_ThreatRule] = []
    for er in extra_rules:
        pat = er.pattern
        compiled_pat = pat if isinstance(pat, re.Pattern) else re.compile(str(pat), re.I)
        compiled_extras.append(
            _ThreatRule(
                name=str(er.name),
                pattern=compiled_pat,
                base_score=int(er.base_score),
                mitre=str(er.mitre),
                reason=str(er.reason),
            )
        )

    for rule in (*_THREAT_RULES, *compiled_extras):
        if rule.pattern.search(normalized):
            score = max(score, rule.base_score)
            if len(mitre) > 0:
                score = min(100, score + 10)
            mitre.append(rule.mitre)
            reasons.append(rule.reason)

    crit_zones = _HIGH_CRITICALITY_ZONES | {z.strip().lower() for z in extra_high_criticality_zones}
    if zone.strip().lower() in crit_zones and score >= 50:
        score = min(100, score + 10)
        reasons.append(f"Elevated criticality multiplier for zone '{zone}'")

    if score >= 90:
        severity: Severity = "critical"
        action: Action = "AUTO_KILL"
    elif score >= 70:
        severity = "high"
        action = "STEP_UP"
    elif score >= 40:
        severity = "medium"
        action = "WARN"
    else:
        severity = "low"
        action = "OBSERVE"

    if not reasons:
        reasons.append("No Tier-1 threat signatures matched")

    return SentinelAssessment(
        command=normalized,
        zone=zone,
        risk_score=score,
        severity=severity,
        recommended_action=action,
        mitre_tactics=mitre,
        reasons=reasons,
    )
