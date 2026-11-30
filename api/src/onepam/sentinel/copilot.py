"""Read-only RAG Operator Copilot grounded in curated critical-infrastructure runbooks."""

from __future__ import annotations

from dataclasses import dataclass

from pydantic import BaseModel

from onepam.search.embedder import lexical_hash_embedding


@dataclass(frozen=True)
class RunbookDoc:
    """Approved read-only operational runbook snippet."""

    id: str
    title: str
    zone: str
    commands: tuple[str, ...]
    guidance: str


_RUNBOOKS: tuple[RunbookDoc, ...] = (
    RunbookDoc(
        id="rb-pg-locks",
        title="PostgreSQL 18 Lock Contention & Active Query Inspection",
        zone="eu-prod",
        commands=(
            "SELECT pid, state, wait_event_type, left(query, 80) "
            "FROM pg_stat_activity WHERE state != 'idle';",
            "SELECT * FROM pg_locks WHERE NOT granted;",
        ),
        guidance=(
            "Inspect blocking PIDs cleanly with read-only pg_stat_activity "
            "before any termination."
        ),
    ),
    RunbookDoc(
        id="rb-ot-scada",
        title="OT-SCADA PLC Telemetry Health & Break-Glass Verification",
        zone="ot-scada",
        commands=(
            "airlock-diag --zone ot-scada --check-plc-heartbeat",
            "journalctl -u modbus-proxy -n 50 --no-pager",
        ),
        guidance=(
            "Keep Break-Glass safe-mode enabled during substation recovery so "
            "STEP_UP freezes replace hard kills."
        ),
    ),
    RunbookDoc(
        id="rb-k8s-ingress",
        title="Kubernetes Ingress & Control-Plane Read-Only Diagnostics",
        zone="eu-prod",
        commands=(
            "kubectl get pods -n ingress-nginx -o wide",
            "kubectl describe ingress --all-namespaces",
        ),
        guidance="Verify pod health and events before requesting time-boxed write elevation.",
    ),
    RunbookDoc(
        id="rb-mfa-radius",
        title="RADIUS Challenge MFA & 6-Digit Phone TOTP Sync Check",
        zone="corp-idp",
        commands=(
            "ntpq -p",
            "timedatectl status",
        ),
        guidance=(
            "Ensure PAM node NTP clock skew stays within +/- 30s for "
            "Google/Microsoft Authenticator TOTP sync."
        ),
    ),
)


class CopilotAdviceOut(BaseModel):
    """Structured read-only guidance emitted by Operator Copilot."""

    question: str
    zone: str
    runbook_title: str
    diagnostic_commands: list[str]
    guidance: str


class OperatorCopilot:
    """Suggests safe read-only runbook diagnostics without revealing secrets."""

    def __init__(self, *, dimensions: int = 256) -> None:
        self.dimensions = dimensions
        self._indexed = [
            (
                rb,
                lexical_hash_embedding(
                    f"{rb.title} {rb.zone} {rb.guidance} {' '.join(rb.commands)}",
                    dimensions=dimensions,
                ),
            )
            for rb in _RUNBOOKS
        ]

    def advise(self, *, question: str, zone: str = "eu-prod") -> CopilotAdviceOut:
        """Retrieve the closest approved runbook and safe read-only diagnostic commands."""
        q_lower = question.lower()
        q_tokens = {tok for tok in q_lower.replace(",", " ").split() if len(tok) >= 3}
        q_vec = lexical_hash_embedding(f"{zone} {question}", dimensions=self.dimensions)
        best_rb = _RUNBOOKS[0]
        best_score = -1.0
        for rb, r_vec in self._indexed:
            haystack = f"{rb.title} {rb.guidance} {' '.join(rb.commands)}".lower()
            token_hits = sum(1 for tok in q_tokens if tok in haystack)
            sim = sum(a * b for a, b in zip(q_vec, r_vec, strict=True)) + 0.25 * token_hits
            if rb.zone == zone:
                sim += 0.15
            if sim > best_score:
                best_score = sim
                best_rb = rb

        return CopilotAdviceOut(
            question=question,
            zone=zone,
            runbook_title=best_rb.title,
            diagnostic_commands=list(best_rb.commands),
            guidance=best_rb.guidance,
        )

    def list_runbooks(self) -> list[dict[str, object]]:
        """Export indexed curated runbooks for client onboarding portability."""
        return [
            {
                "id": rb.id,
                "title": rb.title,
                "zone": rb.zone,
                "commands": list(rb.commands),
                "guidance": rb.guidance,
            }
            for rb, _ in self._indexed
        ]

    def replace_runbooks(self, items: list[dict[str, object]]) -> list[dict[str, object]]:
        """Replace curated runbook index from an imported client blueprint."""
        rebuilt: list[tuple[RunbookDoc, list[float]]] = []
        for raw in items:
            rb = RunbookDoc(
                id=str(raw.get("id", "rb-imported")),
                title=str(raw.get("title", "Imported Runbook")),
                zone=str(raw.get("zone", "eu-prod")),
                commands=tuple(str(c) for c in (raw.get("commands") or [])),
                guidance=str(raw.get("guidance", "")),
            )
            vec = lexical_hash_embedding(
                f"{rb.title} {rb.zone} {rb.guidance} {' '.join(rb.commands)}",
                dimensions=self.dimensions,
            )
            rebuilt.append((rb, vec))
        if rebuilt:
            self._indexed = rebuilt
        return self.list_runbooks()
