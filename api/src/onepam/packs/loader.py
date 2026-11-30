"""Zero-dependency loader for built-in and custom JSON OT Sector Packs."""

from __future__ import annotations

import json
from pathlib import Path

from onepam.packs.schema import SectorPack, SentinelPolicyProfile

_PACKS_DIR = Path(__file__).resolve().parent
BUILTIN_PACK_IDS: tuple[str, ...] = (
    "default_ci",
    "electric_coop",
    "critical_manufacturing",
    "water_utility",
)


def load_sector_pack(pack_id: str = "default_ci", *, pack_file: str = "") -> SectorPack:
    """Load and validate a Sector Pack from an explicit JSON file or built-in pack ID."""
    custom_path = pack_file.strip()
    if custom_path:
        raw = Path(custom_path).read_text(encoding="utf-8")
        return SectorPack.model_validate(json.loads(raw))

    clean_id = pack_id.strip() or "default_ci"
    target = _PACKS_DIR / f"{clean_id}.json"
    if not target.is_file():
        raise ValueError(
            f"Unknown sector pack '{clean_id}'. Built-in options: {', '.join(BUILTIN_PACK_IDS)}"
        )
    return SectorPack.model_validate(json.loads(target.read_text(encoding="utf-8")))


def list_builtin_packs() -> list[dict[str, object]]:
    """Return lightweight summary metadata for every bundled Sector Pack."""
    summaries: list[dict[str, object]] = []
    for pid in BUILTIN_PACK_IDS:
        pack = load_sector_pack(pid)
        summaries.append(
            {
                "id": pack.id,
                "name": pack.name,
                "sector": pack.sector,
                "description": pack.description,
                "asset_count": len(pack.assets),
                "safe_mode_zones": pack.safe_mode_zones,
                "extra_rules_count": len(pack.extra_rules),
                "compliance_frameworks": sorted(
                    {ctrl.framework for ctrl in pack.compliance_controls}
                ),
            }
        )
    return summaries


def build_sentinel_profile(pack: SectorPack) -> SentinelPolicyProfile:
    """Build an immutable Sentinel policy profile from a validated SectorPack."""
    return SentinelPolicyProfile(
        pack_id=pack.id,
        high_criticality_zones=tuple(pack.high_risk_zones),
        safe_mode_zones=tuple(pack.safe_mode_zones),
        approval_zone_prefixes=tuple(pack.approval_zone_prefixes),
        extra_rules=tuple(pack.extra_rules),
    )
