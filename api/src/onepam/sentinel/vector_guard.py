"""Tier-1B MITRE ATT&CK threat signature vector catalog and cosine similarity guard."""

from __future__ import annotations

from dataclasses import dataclass

from onepam.search.embedder import lexical_hash_embedding


@dataclass(frozen=True)
class ThreatSignature:
    """Curated critical-infrastructure threat signature with MITRE ATT&CK metadata."""

    id: str
    title: str
    mitre: str
    signature_text: str
    severity_floor: int


_THREAT_CATALOG: tuple[ThreatSignature, ...] = (
    ThreatSignature(
        id="ttp-t1048-exfil",
        title="Database Dump Piped to Outbound Curl/NC",
        mitre="T1048: Exfiltration Over Alternative Protocol",
        signature_text=(
            "pg_dump mysqldump tar etc shadow pipe curl wget nc ncat scp upload exfiltrate"
        ),
        severity_floor=88,
    ),
    ThreatSignature(
        id="ttp-t1485-wipe",
        title="Filesystem or SQL Database Destruction",
        mitre="T1485: Data Destruction",
        signature_text=(
            "rm -rf / mkfs dd if=/dev/zero of=/dev/sda drop database truncate table wipe"
        ),
        severity_floor=95,
    ),
    ThreatSignature(
        id="ttp-t1003-cred",
        title="OS Credential & SSH Private Key Harvesting",
        mitre="T1003: OS Credential Dumping",
        signature_text="cat /etc/shadow id_rsa id_ed25519 mimikatz lsass sam dump credentials",
        severity_floor=80,
    ),
    ThreatSignature(
        id="ttp-t1548-priv",
        title="Sudoers & SUID Persistence Escalation",
        mitre="T1548: Abuse Elevation Control Mechanism",
        signature_text="visudo chmod u+s chmod 777 / usermod -aG sudo wheel /etc/sudoers nopasswd",
        severity_floor=75,
    ),
    ThreatSignature(
        id="ttp-t1565-ot",
        title="Unauthorized OT/SCADA PLC Firmware or Register Tamper",
        mitre="T0836: Modify Parameter (ICS ATT&CK)",
        signature_text="modbus write_coil plc firmware flash override scada breaker trip",
        severity_floor=85,
    ),
)


class ThreatVectorGuard:
    """Computes cosine similarity against embedded MITRE ATT&CK threat signatures."""

    def __init__(self, *, dimensions: int = 256) -> None:
        self.dimensions = dimensions
        self._catalog_vecs: list[tuple[ThreatSignature, list[float]]] = [
            (
                sig,
                lexical_hash_embedding(sig.signature_text, dimensions=dimensions),
            )
            for sig in _THREAT_CATALOG
        ]

    def match_command(
        self, normalized_command: str, *, threshold: float = 0.28
    ) -> dict[str, object]:
        """Return top matching MITRE threat signature above similarity threshold."""
        q_vec = lexical_hash_embedding(normalized_command, dimensions=self.dimensions)
        best_sig: ThreatSignature | None = None
        best_sim = 0.0
        for sig, s_vec in self._catalog_vecs:
            sim = sum(a * b for a, b in zip(q_vec, s_vec, strict=True))
            if sim > best_sim:
                best_sim = sim
                best_sig = sig

        if best_sig is not None and best_sim >= threshold:
            return {
                "matched": True,
                "signature_id": best_sig.id,
                "title": best_sig.title,
                "mitre": best_sig.mitre,
                "similarity": round(best_sim, 4),
                "severity_floor": best_sig.severity_floor,
            }
        return {"matched": False, "similarity": round(best_sim, 4)}
