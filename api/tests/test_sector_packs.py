"""Tests for single-tenant OT Sector Packs, NERC CIP/IEC 62443/AWIA bundles & Sentinel rules."""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from onepam.core.config import AirlockSettings, generate_master_key
from onepam.core.factory import create_app
from onepam.packs.loader import BUILTIN_PACK_IDS, build_sentinel_profile, load_sector_pack
from onepam.packs.schema import SectorPack
from onepam.sentinel.deobfuscator import evaluate_tier1a


def test_all_builtin_sector_packs_load_and_validate() -> None:
    """Verify all 4 built-in single-tenant JSON Sector Packs validate cleanly."""
    assert BUILTIN_PACK_IDS == (
        "default_ci",
        "electric_coop",
        "critical_manufacturing",
        "water_utility",
    )
    for pid in BUILTIN_PACK_IDS:
        pack = load_sector_pack(pid)
        assert pack.id == pid
        assert len(pack.assets) >= 4
        assert len(pack.safe_mode_zones) >= 1
        assert len(pack.compliance_controls) >= 3
        profile = build_sentinel_profile(pack)
        assert profile.pack_id == pid


def test_sector_pack_validator_rejects_missing_node_or_bad_regex(tmp_path: Path) -> None:
    """Verify schema validation catches orphan asset node_ids and invalid threat regexes."""
    bad_pack = {
        "id": "bad",
        "name": "Bad",
        "sector": "Test",
        "description": "Test",
        "nodes": [{"id": "n1", "name": "N1", "path": "x", "zone": "corp"}],
        "assets": [
            {
                "id": "a1",
                "node_id": "missing-node",
                "name": "A1",
                "address": "10.0.0.1:22",
                "zone": "ot-scada",
                "platform": "Linux",
            }
        ],
        "high_risk_zones": ["ot-scada"],
        "safe_mode_zones": ["ot-scada"],
        "approval_zone_prefixes": ["x"],
    }
    with pytest.raises(ValueError, match="missing node_id"):
        SectorPack.model_validate(bad_pack)

    bad_file = tmp_path / "custom.json"
    bad_pack["assets"][0]["node_id"] = "n1"
    bad_pack["extra_rules"] = [
        {
            "name": "broken_re",
            "pattern": "[unclosed",
            "base_score": 80,
            "mitre": "T0855",
            "reason": "broken",
        }
    ]
    bad_file.write_text(json.dumps(bad_pack), encoding="utf-8")
    with pytest.raises(ValueError, match="invalid regex"):
        load_sector_pack(pack_file=str(bad_file))


def test_sector_pack_extra_rules_and_compliance_bundles() -> None:
    """Verify Electric Co-op, Manufacturing, and Water rules + compliance bundle exports."""
    coop = load_sector_pack("electric_coop")
    coop_profile = build_sentinel_profile(coop)
    assessment, _, _ = evaluate_tier1a(
        "dnp3_ctrl --breaker-trip feeder-4",
        zone="ot-substation",
        extra_rules=coop_profile.extra_rules,
        extra_high_criticality_zones=coop_profile.high_criticality_zones,
        extra_ot_zones=coop_profile.safe_mode_zones,
    )
    assert assessment.recommended_action == "AUTO_KILL"
    assert "T0855: Unauthorized Command Message" in assessment.mitre_tactics

    # With OT Break-Glass safe-mode enabled, substation command downgrades AUTO_KILL -> STEP_UP
    safe_eval, _, _ = evaluate_tier1a(
        "dnp3_ctrl --breaker-trip feeder-4",
        zone="ot-substation",
        break_glass_safe_mode=True,
        extra_rules=coop_profile.extra_rules,
        extra_high_criticality_zones=coop_profile.high_criticality_zones,
        extra_ot_zones=coop_profile.safe_mode_zones,
    )
    assert safe_eval.recommended_action == "STEP_UP"

    water = load_sector_pack("water_utility")
    water_prof = build_sentinel_profile(water)
    chem_eval, _, _ = evaluate_tier1a(
        "modbus_write_coil naocl_setpoint=99",
        zone="ot-wtp",
        extra_rules=water_prof.extra_rules,
        extra_high_criticality_zones=water_prof.high_criticality_zones,
        extra_ot_zones=water_prof.safe_mode_zones,
    )
    assert chem_eval.risk_score >= 95

    settings = AirlockSettings(
        allowed_hosts=["testserver", "localhost"],
        master_key=generate_master_key(),
    )
    with TestClient(create_app(settings=settings)) as client:
        lst = client.get("/api/v1/packs")
        assert lst.status_code == 200
        assert lst.json()["active_pack_id"] == "default_ci"

        act = client.post("/api/v1/packs/activate", json={"pack_id": "electric_coop"})
        assert act.status_code == 200
        assert act.json()["id"] == "electric_coop"
        assert len(act.json()["protocol_gaps"]) >= 3

        # Sentinel HTTP evaluate must now block DNP3 trip via active pack extra_rules
        sent = client.post(
            "/api/v1/sentinel/evaluate",
            json={"command": "breaker_trip bay-3", "zone": "ot-substation"},
        )
        assert sent.status_code == 200
        assert sent.json()["risk_score"] >= 90

        # Compliance exports for NERC_CIP, IEC62443, and AWIA_EPA include control_coverage
        for fw in ("NERC_CIP", "IEC62443", "AWIA_EPA"):
            bundle = client.get(f"/api/v1/audits/export?framework={fw}")
            assert bundle.status_code == 200
            data = bundle.json()
            assert data["framework"] == fw
            assert data["chain_verified"] is True
            assert len(data["control_coverage"]) >= 1
