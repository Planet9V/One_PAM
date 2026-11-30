"""Tier-1A command de-obfuscator (base64, hex, $IFS, quote-splice) and OT safe-mode gate."""

from __future__ import annotations

import base64
import re
from collections.abc import Iterable
from typing import Any

from onepam.sentinel.rules import SentinelAssessment, evaluate_command_risk
from onepam.sentinel.session_guard import is_ot_zone

_BASE64_PIPE_RE = re.compile(
    r"""(?:echo|printf)\s+["']?([A-Za-z0-9+/=]{8,})["']?\s*\|\s*base64\s+(?:-d|--decode)""",
    re.I,
)
_HEX_ESCAPE_RE = re.compile(r"\\x([0-9a-fA-F]{2})")
_BACKSLASH_WORD_RE = re.compile(r"(?<=\w)\\(?=\w)")


def normalize_obfuscated_command(command: str) -> tuple[str, list[str]]:
    """Normalize obfuscated shell/SQL payloads before Tier-1A rule evaluation.

    Args:
        command: Raw terminal command or SQL query.

    Returns:
        tuple[str, list[str]]: ``(normalized_command, applied_transforms)``.
    """
    transforms: list[str] = []
    text = command.strip()

    # Decode embedded base64 strings piped to base64 -d / --decode
    for match in _BASE64_PIPE_RE.finditer(text):
        b64_token = match.group(1)
        try:
            pad = "=" * (-len(b64_token) % 4)
            decoded = base64.b64decode(b64_token + pad).decode("utf-8", errors="ignore").strip()
            if decoded:
                text = f"{text} ; {decoded}"
                transforms.append("base64_decoded")
        except Exception:
            continue

    # Decode \x41 hex escapes
    if _HEX_ESCAPE_RE.search(text):
        decoded_hex = _HEX_ESCAPE_RE.sub(lambda m: chr(int(m.group(1), 16)), text)
        if decoded_hex != text:
            text = f"{text} ; {decoded_hex}"
            transforms.append("hex_decoded")

    # Strip $IFS, quote-splicing ('r''m', r'm', c'u'rl), and intra-word backslashes (r\m)
    de_spliced = text.replace("${IFS}", " ").replace("$IFS", " ")
    de_spliced = de_spliced.replace("''", "").replace('""', "")
    de_spliced = re.sub(
        r"(?<=[a-zA-Z0-9])(['\"])([a-zA-Z0-9]+)\1",
        r"\2",
        de_spliced,
    )
    de_spliced = _BACKSLASH_WORD_RE.sub("", de_spliced)
    if de_spliced != text:
        transforms.append("ifs_and_quote_normalized")
        text = de_spliced

    return text, transforms


def evaluate_tier1a(
    command: str,
    *,
    zone: str = "default",
    break_glass_safe_mode: bool = False,
    extra_rules: Iterable[Any] = (),
    extra_high_criticality_zones: Iterable[str] = (),
    extra_ot_zones: Iterable[str] = (),
) -> tuple[SentinelAssessment, str, list[str]]:
    """Run Tier-1A de-obfuscation + deterministic rule scoring + OT break-glass safe-mode.

    Args:
        command: Raw terminal or SQL command.
        zone: Infrastructure target zone.
        break_glass_safe_mode: When ``True`` in OT/SCADA break-glass sessions, converts
            ``AUTO_KILL`` into ``STEP_UP`` + SOC escalation to prevent outage false-positives.
        extra_rules: Optional sector-pack threat rules evaluated alongside built-ins.
        extra_high_criticality_zones: Sector-pack high-criticality zone names.
        extra_ot_zones: Sector-pack OT safe-mode zone names.

    Returns:
        tuple[SentinelAssessment, str, list[str]]: Assessment, normalized command, transforms.
    """
    normalized, transforms = normalize_obfuscated_command(command)
    assessment = evaluate_command_risk(
        normalized,
        zone=zone,
        extra_rules=extra_rules,
        extra_high_criticality_zones=extra_high_criticality_zones,
    )

    reasons = list(assessment.reasons)
    score = assessment.risk_score
    if transforms and score >= 40:
        score = min(100, score + 10)
        reasons.append(f"Obfuscation detected ({', '.join(transforms)})")

    action = assessment.recommended_action
    if transforms and score >= 90:
        action = "AUTO_KILL"
    elif transforms and score >= 70 and action in ("OBSERVE", "WARN"):
        action = "STEP_UP"

    if (
        break_glass_safe_mode
        and is_ot_zone(zone, extra_zones=tuple(extra_ot_zones))
        and action == "AUTO_KILL"
    ):
        action = "STEP_UP"
        reasons.append(
            "OT-SCADA Break-Glass safe-mode active: escalated AUTO_KILL -> STEP_UP"
        )

    return (
        SentinelAssessment(
            command=command.strip(),
            zone=zone,
            risk_score=score,
            severity=assessment.severity,
            recommended_action=action,
            mitre_tactics=assessment.mitre_tactics,
            reasons=reasons,
        ),
        normalized,
        transforms,
    )
