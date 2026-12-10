"""Virtual OT lab lifecycle orchestration, live simulator sync, and profile loading."""

from __future__ import annotations

import asyncio
import uuid
from datetime import UTC, datetime
from typing import Any

import httpx
from pydantic import BaseModel, Field

from onepam.accounts.vault import AccountRecordIn
from onepam.assets.store import AssetOut, AssetTreeNode
from onepam.core.logging import get_logger
from onepam.core.state import AirlockState
from onepam.graph.onboarding_wizard import AccessOnboardingDraft, provision_access_path
from onepam.graph.seed_packs import (
    apply_onboarding_seed_pack,
    count_seed_pack_installed_assets,
    is_seed_pack_installed,
    remove_onboarding_seed_pack,
    rewire_installed_seed_packs,
)
from onepam.graph.sync import publish_graph_invalidation
from onepam.labs.catalog import (
    BUILTIN_LAB_PROFILES,
    LAB_DEFINITIONS,
    LabConfigProfile,
    LabDefinition,
    LabParameterField,
    LabProfileLabEntry,
    LabScenarioPreset,
    get_lab_definition,
    validate_lab_endpoint_url,
    validate_lab_parameters,
)
from onepam.labs.store import LabEnvironmentStore, LabPamOverrides, LabRuntimeConfig

_logger = get_logger(__name__)
_COOP_ASSET_IDS: tuple[str, ...] = (
    "ast-lab-rtac",
    "ast-lab-hmi",
    "ast-lab-relay",
    "ast-lab-plc",
)


class LabEnvironmentOut(BaseModel):
    """Combined catalog metadata, live status, and saved settings for one virtual lab."""

    id: str
    name: str
    sector: str
    description: str
    upstream_projects: list[str] = Field(default_factory=list)
    protocols: list[str] = Field(default_factory=list)
    malcolm_parsers: list[str] = Field(default_factory=list)
    seed_pack_id: str | None = None
    primary_hmi_asset_id: str
    primary_plc_asset_id: str
    zone: str
    default_endpoint_url: str
    docker_service: str
    docker_compose_cmd: str
    parameter_schema: list[LabParameterField] = Field(default_factory=list)
    presets: list[LabScenarioPreset] = Field(default_factory=list)
    active: bool
    active_preset_id: str
    endpoint_url: str
    parameters: dict[str, Any] = Field(default_factory=dict)
    pam_overrides: LabPamOverrides
    last_sync_status: str
    installed_assets_count: int
    expected_assets_count: int
    updated_by: str
    updated_at: str


class LabLiveStatusOut(BaseModel):
    """Telemetry probe response from a live Docker simulator or virtual fallback."""

    lab_id: str
    endpoint_url: str
    reachable: bool
    mode: str
    telemetry: dict[str, Any] = Field(default_factory=dict)
    error: str = ""
    checked_at: str


class LabActionReceipt(BaseModel):
    """Receipt returned after activating, deactivating, tuning, or resetting a lab."""

    lab_id: str
    action: str
    active: bool
    active_preset_id: str
    sync_status: str
    assets_affected: list[str] = Field(default_factory=list)
    audit_event_id: str
    lab: LabEnvironmentOut
    telemetry: dict[str, Any] = Field(default_factory=dict)


class LabProfileLoadReceipt(BaseModel):
    """Receipt returned after loading a multi-lab configuration profile."""

    profile_id: str
    profile_name: str
    activated_labs: list[str] = Field(default_factory=list)
    deactivated_labs: list[str] = Field(default_factory=list)
    audit_event_id: str
    labs: list[LabEnvironmentOut] = Field(default_factory=list)


def _get_store(state: AirlockState) -> LabEnvironmentStore:
    if state.lab_store is None:
        state.lab_store = LabEnvironmentStore()
    return state.lab_store


def _virtual_telemetry_preview(defn: LabDefinition, cfg: LabRuntimeConfig) -> dict[str, Any]:
    """Generate coherent telemetry preview from current saved parameters when offline."""
    p = cfg.parameters
    if defn.id == "energy_substation_ems":
        load_mw = float(p.get("feeder_load_mw", 42.5))
        solar_mw = float(p.get("der_solar_mw", 9.4))
        tap = int(p.get("tap_position", 0))
        b52a = bool(p.get("breaker_52a_closed", True))
        tripped = load_mw >= 88.0 or not b52a
        return {
            "plant": defn.name,
            "sector": defn.sector,
            "active_scenario": cfg.active_preset_id or "nominal_grid",
            "bus_voltage_kv": p.get("bus_voltage_kv", 138.0),
            "distribution_kv": 0.0
            if tripped
            else round(13.8 * (1 + tap * 0.00625) - (load_mw - solar_mw) / 260, 2),
            "frequency_hz": 59.95 if tripped else 60.0,
            "feeder_load_mw": load_mw,
            "der_solar_mw": solar_mw,
            "tap_position": tap,
            "breaker_52a_closed": b52a and not tripped,
            "goose_protection_enabled": bool(p.get("goose_protection_enabled", True)),
            "wan_latency_ms": int(p.get("wan_latency_ms", 24)),
            "alarm_state": "TRIP_GOOSE_LOCKOUT" if tripped else "NOMINAL",
        }
    if defn.id == "water_treatment_wtp":
        liters = float(p.get("tank_level_liters", 6400.0))
        cl2 = float(p.get("chlorine_dose_mg_l", 1.8))
        alarm = "OVERFLOW_TRIP" if liters >= 9500 else ("DOSING_ALARM" if cl2 > 3.8 else "NOMINAL")
        return {
            "plant": defn.name,
            "sector": defn.sector,
            "active_scenario": cfg.active_preset_id or "nominal_wtp",
            "tank_level_liters": liters,
            "tank_level_pct": round((liters / 10000.0) * 100.0, 1),
            "intake_valve_pct": int(p.get("intake_valve_pct", 55)),
            "chlorine_dose_mg_l": cl2,
            "turbidity_ntu": float(p.get("turbidity_ntu", 0.28)),
            "pump_p1_running": bool(p.get("pump_p1_running", True)),
            "pump_p2_running": bool(p.get("pump_p2_running", False)),
            "dosing_interlock_enabled": bool(p.get("dosing_interlock_enabled", True)),
            "alarm_state": alarm,
        }
    if defn.id == "transit_rail_depot":
        sw = bool(p.get("switch_101_reversed", False))
        estop = bool(p.get("emergency_stop", False))
        chargers = int(p.get("active_chargers", 4))
        limit_kw = int(p.get("depot_load_limit_kw", 480))
        raw_kw = chargers * 96.0
        alarm = (
            "EMERGENCY_ALL_STOP"
            if estop
            else (
                "SWITCH_CONFLICT_HOLD"
                if sw
                else ("DEPOT_CURTAILMENT" if raw_kw > limit_kw else "NOMINAL")
            )
        )
        return {
            "plant": defn.name,
            "sector": defn.sector,
            "active_scenario": cfg.active_preset_id or "nominal_commuter",
            "train1_speed_kmh": 0 if estop else int(p.get("train1_speed_kmh", 62)),
            "train2_speed_kmh": 0 if estop else int(p.get("train2_speed_kmh", 58)),
            "switch_101_reversed": sw,
            "atp_interlock_enabled": bool(p.get("atp_interlock_enabled", True)),
            "emergency_stop": estop,
            "active_chargers": chargers,
            "depot_load_limit_kw": limit_kw,
            "depot_load_kw": min(raw_kw, float(limit_kw)),
            "alarm_state": alarm,
        }
    if defn.id == "grfics_chemical_plant":
        fa = int(p.get("feed_a_valve_pct", 58))
        fb = int(p.get("feed_b_valve_pct", 44))
        purge = int(p.get("purge_valve_pct", 18))
        pressure = round(1950.0 + ((fa * 0.65 + fb * 0.55) - purge * 1.15) * 14.0, 1)
        return {
            "plant": defn.name,
            "sector": defn.sector,
            "active_scenario": cfg.active_preset_id or "nominal_reactor",
            "pressure_kpa": pressure,
            "feed_a_valve_pct": fa,
            "feed_b_valve_pct": fb,
            "purge_valve_pct": purge,
            "safety_interlock_enabled": bool(p.get("safety_interlock_enabled", True)),
            "alarm_state": "TRIP_OVERPRESSURE" if pressure >= 3100.0 else "NOMINAL",
        }
    return {
        "plant": defn.name,
        "sector": defn.sector,
        "active_scenario": cfg.active_preset_id or "nominal_coop",
        "setpoint_kv": p.get("setpoint_kv", 13.8),
        "mode": p.get("mode", "AUTO"),
        "breaker_52a": "CLOSED" if p.get("breaker_closed", True) else "OPEN",
        "alarm_state": "NOMINAL",
    }


async def _sync_simulator_with_retry(
    endpoint_url: str, path: str, payload: dict[str, Any]
) -> tuple[bool, dict[str, Any] | None, str]:
    """Push config/scenario updates to a simulator HTTP endpoint with 3x retry."""
    url = f"{endpoint_url.rstrip('/')}{path}"
    last_err = ""
    for attempt in range(3):
        try:
            async with httpx.AsyncClient(timeout=0.5, trust_env=False) as client:
                resp = await client.post(url, json=payload)
                resp.raise_for_status()
                body = resp.json()
                return True, body if isinstance(body, dict) else {"raw": body}, ""
        except Exception as exc:  # noqa: BLE001
            last_err = str(exc)
            _logger.warning(
                f"[onepam-labs] Simulator POST {url} attempt {attempt + 1}/3 failed: {exc}"
            )
            if attempt < 2:
                await asyncio.sleep(0.05 * (attempt + 1))
    return False, None, last_err


async def _fetch_simulator_status_with_retry(
    endpoint_url: str,
) -> tuple[bool, dict[str, Any] | None, str]:
    """Fetch `/api/status` from a live simulator container with 3x retry."""
    url = f"{endpoint_url.rstrip('/')}/api/status"
    last_err = ""
    for attempt in range(3):
        try:
            async with httpx.AsyncClient(timeout=0.5, trust_env=False) as client:
                resp = await client.get(url)
                resp.raise_for_status()
                body = resp.json()
                return True, body if isinstance(body, dict) else {"raw": body}, ""
        except Exception as exc:  # noqa: BLE001
            last_err = str(exc)
            _logger.warning(
                f"[onepam-labs] Simulator GET {url} attempt {attempt + 1}/3 failed: {exc}"
            )
            if attempt < 2:
                await asyncio.sleep(0.05 * (attempt + 1))
    return False, None, last_err


def _count_installed_assets(state: AirlockState, defn: LabDefinition) -> int:
    if defn.seed_pack_id is not None:
        return count_seed_pack_installed_assets(state, defn.seed_pack_id)
    return sum(1 for aid in _COOP_ASSET_IDS if state.asset_store.get_asset(aid) is not None)


def _is_lab_active_in_store(
    state: AirlockState, defn: LabDefinition, cfg: LabRuntimeConfig
) -> bool:
    if cfg.active:
        return True
    if defn.seed_pack_id is not None:
        return is_seed_pack_installed(state, defn.seed_pack_id)
    return state.asset_store.get_asset("ast-lab-plc") is not None


async def _apply_asset_pam_overrides(
    state: AirlockState, defn: LabDefinition, cfg: LabRuntimeConfig
) -> list[str]:
    """Propagate lab endpoint URL and ``read_only_sis`` posture to live Airlock assets."""
    updated: list[str] = []
    for aid in (defn.primary_plc_asset_id, defn.primary_hmi_asset_id):
        asset = state.asset_store.get_asset(aid)
        if asset is None:
            continue
        updates: dict[str, Any] = {}
        if aid == defn.primary_plc_asset_id:
            updates["read_only"] = bool(cfg.pam_overrides.read_only_sis)
        if aid == defn.primary_hmi_asset_id:
            updates["read_only"] = bool(cfg.pam_overrides.read_only_sis)
            updates["http_url"] = cfg.endpoint_url
        if updates:
            await state.asset_store.create_asset(asset.model_copy(update=updates))
            updated.append(aid)
    if updated:
        state.graph_engine.materialize_from_stores(
            asset_store=state.asset_store,
            vault_store=state.vault_store,
            policy_store=state.policy_store,
            workflow_store=state.workflow_store,
        )
        rewire_installed_seed_packs(state)
        await publish_graph_invalidation(state.settings.redis_url, reason=f"lab_pam:{defn.id}")
    return updated


async def _activate_electric_coop_lab(
    state: AirlockState, endpoint_url: str, *, actor: str
) -> list[str]:
    """Ensure built-in Electric Co-op lab assets, vault creds, and guardrails exist."""
    await state.asset_store.upsert_node(
        AssetTreeNode(
            id="node-ot-scada",
            name="OT-SCADA Plants",
            path="eigenia.ot_scada",
            zone="ot-scada",
        )
    )
    specs = (
        AssetOut(
            id="ast-lab-rtac",
            node_id="node-ot-scada",
            name="Lab Substation North RTAC-3555 (Linux SSH)",
            address="lab-substation-rtac:2222",
            zone="ot-scada",
            gateway="airlock-native-gw",
            protocols=["SSH/SFTP"],
            platform="Alpine Linux RTAC Lab",
            criticality=92,
            read_only=False,
        ),
        AssetOut(
            id="ast-lab-hmi",
            node_id="node-ot-scada",
            name="Valley Electric Co-op Substation SVG HMI",
            address="lab-coop-plc:8080",
            zone="ot-l1-sis",
            gateway="airlock-https-proxy",
            protocols=["HTTPS OT Proxy"],
            platform="Substation SCADA Web HMI",
            criticality=96,
            read_only=True,
            http_url=endpoint_url.rstrip("/"),
        ),
        AssetOut(
            id="ast-lab-relay",
            node_id="node-ot-scada",
            name="Lab SEL-451 Protective Relay (RFC-2217)",
            address="lab-serial-relay:2217",
            zone="ot-l1-sis",
            gateway="airlock-serial-gw",
            protocols=["Serial / Telnet RFC2217"],
            platform="SEL-451 Lab Simulator",
            criticality=95,
            read_only=True,
            serial_host="lab-serial-relay",
            serial_port=2217,
        ),
        AssetOut(
            id="ast-lab-plc",
            node_id="node-ot-scada",
            name="Lab Feeder 13.8kV Modbus/DNP3 RTU",
            address="lab-coop-plc:5020",
            zone="ot-scada",
            gateway="airlock-ot-l7",
            protocols=["Modbus TCP", "DNP3", "OPC-UA", "IEC 61850"],
            platform="Virtual Co-op Grid PLC",
            criticality=98,
            read_only=True,
        ),
    )
    created: list[str] = []
    for item in specs:
        await state.asset_store.create_asset(item)
        created.append(item.id)
    await state.vault_store.upsert_account(
        AccountRecordIn(
            asset_id="ast-lab-rtac",
            username="airlock-ops",
            secret="DemoTarget!2026",
            privileged=True,
            auto_rotate_after_use=True,
        )
    )
    await provision_access_path(
        state,
        AccessOnboardingDraft(
            asset_id="ast-lab-plc",
            asset_name="Lab Feeder 13.8kV Modbus/DNP3 RTU",
            zone="ot-scada",
            address="lab-coop-plc:5020",
            protocols=["Modbus TCP", "DNP3", "OPC-UA", "IEC 61850"],
            criticality=98,
            subjects=["Operator", "Approver"],
            actions=["connect"],
            allow_vendor_guest_share=False,
            vault_username="coop-rtu-ops",
            create_vault_secret="CoopRtu!Safe2026",
            approval_mode="dual_4eyes",
            approvers=["elena", "admin"],
            require_ticket=True,
            require_step_up_mfa=True,
            auto_rotate_after_close=True,
            ttl_minutes=45,
            allow_cidrs=["10.0.0.0/8", "172.16.0.0/12", "127.0.0.1/32"],
            ot_soft_exit=True,
            blocked_command_patterns=["write_single_coil", "breaker_trip"],
            read_only_sis=True,
            convert_standing_to_jit=True,
        ),
        actor=actor,
    )
    state.graph_engine.materialize_from_stores(
        asset_store=state.asset_store,
        vault_store=state.vault_store,
        policy_store=state.policy_store,
        workflow_store=state.workflow_store,
    )
    rewire_installed_seed_packs(state)
    await publish_graph_invalidation(
        state.settings.redis_url, reason="lab_activate:electric_coop_scada"
    )
    return created


async def _deactivate_electric_coop_lab(state: AirlockState) -> list[str]:
    removed: list[str] = []
    for aid in _COOP_ASSET_IDS:
        if await state.asset_store.delete_asset(aid):
            removed.append(aid)
    state.graph_engine.remove_entities(_COOP_ASSET_IDS)
    state.graph_engine.materialize_from_stores(
        asset_store=state.asset_store,
        vault_store=state.vault_store,
        policy_store=state.policy_store,
        workflow_store=state.workflow_store,
    )
    rewire_installed_seed_packs(state)
    await publish_graph_invalidation(
        state.settings.redis_url, reason="lab_deactivate:electric_coop_scada"
    )
    return removed


def _to_env_out(
    state: AirlockState, defn: LabDefinition, cfg: LabRuntimeConfig
) -> LabEnvironmentOut:
    installed_cnt = _count_installed_assets(state, defn)
    return LabEnvironmentOut(
        id=defn.id,
        name=defn.name,
        sector=defn.sector,
        description=defn.description,
        upstream_projects=defn.upstream_projects,
        protocols=defn.protocols,
        malcolm_parsers=defn.malcolm_parsers,
        seed_pack_id=defn.seed_pack_id,
        primary_hmi_asset_id=defn.primary_hmi_asset_id,
        primary_plc_asset_id=defn.primary_plc_asset_id,
        zone=defn.zone,
        default_endpoint_url=defn.default_endpoint_url,
        docker_service=defn.docker_service,
        docker_compose_cmd=defn.docker_compose_cmd,
        parameter_schema=defn.parameter_schema,
        presets=defn.presets,
        active=_is_lab_active_in_store(state, defn, cfg),
        active_preset_id=cfg.active_preset_id,
        endpoint_url=cfg.endpoint_url,
        parameters=cfg.parameters,
        pam_overrides=cfg.pam_overrides,
        last_sync_status=cfg.last_sync_status,
        installed_assets_count=installed_cnt,
        expected_assets_count=4,
        updated_by=cfg.updated_by,
        updated_at=cfg.updated_at,
    )


def list_lab_environments(state: AirlockState) -> list[LabEnvironmentOut]:
    """List all 5 virtual OT labs enriched with live asset and saved tuning state."""
    store = _get_store(state)
    return [_to_env_out(state, defn, store.get_lab_config(defn.id)) for defn in LAB_DEFINITIONS]


async def activate_lab(
    state: AirlockState,
    lab_id: str,
    *,
    actor: str,
    preset_id: str | None = None,
) -> LabActionReceipt:
    """Activate a virtual lab, wire its Airlock assets/graph/blueprints, and sync config."""
    defn = get_lab_definition(lab_id)
    store = _get_store(state)
    cfg = store.get_lab_config(lab_id)

    params = dict(cfg.parameters)
    pam = cfg.pam_overrides.model_copy()
    chosen_preset = cfg.active_preset_id
    if preset_id:
        preset = next((p for p in defn.presets if p.id == preset_id), None)
        if preset is None:
            raise KeyError(f"Unknown preset '{preset_id}' for lab '{lab_id}'")
        params = {**params, **preset.parameters}
        pam = LabPamOverrides(**{**pam.model_dump(), **preset.pam_overrides})
        chosen_preset = preset.id

    assets_affected: list[str] = []
    if defn.seed_pack_id is not None:
        receipt = await apply_onboarding_seed_pack(state, defn.seed_pack_id, actor=actor)
        assets_affected = receipt.assets_created
    else:
        assets_affected = await _activate_electric_coop_lab(state, cfg.endpoint_url, actor=actor)

    synced, sim_body, _err = await _sync_simulator_with_retry(
        cfg.endpoint_url, "/api/config", params
    )
    sync_status = "live_synced" if synced else "sandbox_virtual"

    updated_cfg = await store.upsert_lab_config(
        cfg.model_copy(
            update={
                "active": True,
                "active_preset_id": chosen_preset,
                "parameters": params,
                "pam_overrides": pam,
                "last_sync_status": sync_status,
                "updated_by": actor,
            }
        )
    )
    await _apply_asset_pam_overrides(state, defn, updated_cfg)

    audit_ev = await state.audit_service.record_event(
        event_category="lab_control",
        actor=actor,
        zone=defn.zone,
        action="LAB_ACTIVATED",
        target=lab_id,
        payload={
            "preset_id": chosen_preset,
            "sync_status": sync_status,
            "assets_affected": assets_affected,
            "pam_overrides": pam.model_dump(),
        },
    )
    telemetry = sim_body or _virtual_telemetry_preview(defn, updated_cfg)
    return LabActionReceipt(
        lab_id=lab_id,
        action="activated",
        active=True,
        active_preset_id=chosen_preset,
        sync_status=sync_status,
        assets_affected=assets_affected,
        audit_event_id=audit_ev.id,
        lab=_to_env_out(state, defn, updated_cfg),
        telemetry=telemetry,
    )


async def deactivate_lab(
    state: AirlockState,
    lab_id: str,
    *,
    actor: str,
) -> LabActionReceipt:
    """Deactivate a virtual lab and cleanly remove its Airlock assets and graph edges."""
    defn = get_lab_definition(lab_id)
    store = _get_store(state)
    cfg = store.get_lab_config(lab_id)

    assets_removed: list[str] = []
    if defn.seed_pack_id is not None:
        rm_receipt = await remove_onboarding_seed_pack(state, defn.seed_pack_id, actor=actor)
        assets_removed = rm_receipt.assets_removed
    else:
        assets_removed = await _deactivate_electric_coop_lab(state)

    updated_cfg = await store.upsert_lab_config(
        cfg.model_copy(
            update={
                "active": False,
                "last_sync_status": "deactivated",
                "updated_by": actor,
            }
        )
    )

    audit_ev = await state.audit_service.record_event(
        event_category="lab_control",
        actor=actor,
        zone=defn.zone,
        action="LAB_DEACTIVATED",
        target=lab_id,
        payload={"assets_removed": assets_removed},
    )
    return LabActionReceipt(
        lab_id=lab_id,
        action="deactivated",
        active=False,
        active_preset_id=updated_cfg.active_preset_id,
        sync_status="deactivated",
        assets_affected=assets_removed,
        audit_event_id=audit_ev.id,
        lab=_to_env_out(state, defn, updated_cfg),
        telemetry={},
    )


async def update_lab_config(
    state: AirlockState,
    lab_id: str,
    *,
    actor: str,
    parameters: dict[str, Any] | None = None,
    pam_overrides: dict[str, Any] | None = None,
    endpoint_url: str | None = None,
) -> LabActionReceipt:
    """Validate and apply tuned process values, PAM overrides, or endpoint URL to a lab."""
    defn = get_lab_definition(lab_id)
    store = _get_store(state)
    cfg = store.get_lab_config(lab_id)

    merged_params = dict(cfg.parameters)
    if parameters:
        merged_params.update(validate_lab_parameters(defn, parameters))

    merged_pam = cfg.pam_overrides
    if pam_overrides:
        merged_pam = LabPamOverrides(**{**cfg.pam_overrides.model_dump(), **pam_overrides})

    next_endpoint = cfg.endpoint_url
    if endpoint_url is not None:
        next_endpoint = validate_lab_endpoint_url(endpoint_url)

    is_active = _is_lab_active_in_store(state, defn, cfg)
    sim_body: dict[str, Any] | None = None
    sync_status = cfg.last_sync_status
    if is_active:
        synced, sim_body, _err = await _sync_simulator_with_retry(
            next_endpoint, "/api/config", merged_params
        )
        sync_status = "live_synced" if synced else "sandbox_virtual"

    updated_cfg = await store.upsert_lab_config(
        cfg.model_copy(
            update={
                "active": is_active,
                "endpoint_url": next_endpoint,
                "parameters": merged_params,
                "pam_overrides": merged_pam,
                "last_sync_status": sync_status,
                "updated_by": actor,
            }
        )
    )
    assets_updated = await _apply_asset_pam_overrides(state, defn, updated_cfg) if is_active else []

    audit_ev = await state.audit_service.record_event(
        event_category="lab_control",
        actor=actor,
        zone=defn.zone,
        action="LAB_CONFIG_UPDATED",
        target=lab_id,
        payload={
            "parameters": merged_params,
            "pam_overrides": merged_pam.model_dump(),
            "endpoint_url": next_endpoint,
            "sync_status": sync_status,
        },
    )
    return LabActionReceipt(
        lab_id=lab_id,
        action="configured",
        active=is_active,
        active_preset_id=updated_cfg.active_preset_id,
        sync_status=sync_status,
        assets_affected=assets_updated,
        audit_event_id=audit_ev.id,
        lab=_to_env_out(state, defn, updated_cfg),
        telemetry=sim_body or _virtual_telemetry_preview(defn, updated_cfg),
    )


async def apply_lab_preset(
    state: AirlockState,
    lab_id: str,
    preset_id: str,
    *,
    actor: str,
) -> LabActionReceipt:
    """Apply a curated scenario preset (and ensure lab activation if not active)."""
    defn = get_lab_definition(lab_id)
    preset = next((p for p in defn.presets if p.id == preset_id), None)
    if preset is None:
        raise KeyError(f"Unknown preset '{preset_id}' for lab '{lab_id}'")

    store = _get_store(state)
    cfg = store.get_lab_config(lab_id)
    was_active = _is_lab_active_in_store(state, defn, cfg)
    if not was_active:
        return await activate_lab(state, lab_id, actor=actor, preset_id=preset_id)

    merged_params = {**cfg.parameters, **preset.parameters}
    merged_pam = LabPamOverrides(**{**cfg.pam_overrides.model_dump(), **preset.pam_overrides})

    synced, sim_body, _err = await _sync_simulator_with_retry(
        cfg.endpoint_url, "/api/scenario", {"scenario": preset_id}
    )
    sync_status = "live_synced" if synced else "sandbox_virtual"

    updated_cfg = await store.upsert_lab_config(
        cfg.model_copy(
            update={
                "active": True,
                "active_preset_id": preset_id,
                "parameters": merged_params,
                "pam_overrides": merged_pam,
                "last_sync_status": sync_status,
                "updated_by": actor,
            }
        )
    )
    assets_updated = await _apply_asset_pam_overrides(state, defn, updated_cfg)

    audit_ev = await state.audit_service.record_event(
        event_category="lab_control",
        actor=actor,
        zone=defn.zone,
        action="LAB_SCENARIO_LOADED",
        target=lab_id,
        payload={"preset_id": preset_id, "sync_status": sync_status},
    )
    return LabActionReceipt(
        lab_id=lab_id,
        action="preset_loaded",
        active=True,
        active_preset_id=preset_id,
        sync_status=sync_status,
        assets_affected=assets_updated,
        audit_event_id=audit_ev.id,
        lab=_to_env_out(state, defn, updated_cfg),
        telemetry=sim_body or _virtual_telemetry_preview(defn, updated_cfg),
    )


async def probe_lab_status(state: AirlockState, lab_id: str) -> LabLiveStatusOut:
    """Probe live simulator telemetry with virtual fallback when offline."""
    defn = get_lab_definition(lab_id)
    store = _get_store(state)
    cfg = store.get_lab_config(lab_id)
    ok, body, err = await _fetch_simulator_status_with_retry(cfg.endpoint_url)
    return LabLiveStatusOut(
        lab_id=lab_id,
        endpoint_url=cfg.endpoint_url,
        reachable=ok,
        mode="live_container" if ok else "sandbox_virtual",
        telemetry=body or _virtual_telemetry_preview(defn, cfg),
        error=err if not ok else "",
        checked_at=datetime.now(UTC).isoformat(),
    )


def list_lab_profiles(state: AirlockState) -> list[LabConfigProfile]:
    """List built-in and user-saved multi-lab configuration profiles."""
    store = _get_store(state)
    return [*BUILTIN_LAB_PROFILES, *store.list_saved_profiles()]


async def save_lab_profile(
    state: AirlockState,
    *,
    name: str,
    description: str = "",
    profile_id: str | None = None,
    labs: dict[str, LabProfileLabEntry] | None = None,
    actor: str,
) -> LabConfigProfile:
    """Save the current (or provided) multi-lab configuration as a reusable profile."""
    store = _get_store(state)
    clean_id = (profile_id or "").strip() or f"custom-{uuid.uuid4().hex[:8]}"
    if any(p.id == clean_id for p in BUILTIN_LAB_PROFILES):
        raise ValueError(f"Cannot overwrite built-in profile '{clean_id}'")

    captured_labs: dict[str, LabProfileLabEntry] = {}
    if labs:
        for lid, entry in labs.items():
            defn = get_lab_definition(lid)
            validate_lab_parameters(defn, entry.parameters)
            captured_labs[lid] = entry
    else:
        for defn in LAB_DEFINITIONS:
            cfg = store.get_lab_config(defn.id)
            captured_labs[defn.id] = LabProfileLabEntry(
                active=_is_lab_active_in_store(state, defn, cfg),
                preset_id=cfg.active_preset_id,
                parameters=dict(cfg.parameters),
                pam_overrides=cfg.pam_overrides.model_dump(),
            )

    profile = await store.save_profile(
        LabConfigProfile(
            id=clean_id,
            name=name.strip(),
            description=description.strip() or f"Custom demo profile saved by {actor}",
            builtin=False,
            labs=captured_labs,
        )
    )
    await state.audit_service.record_event(
        event_category="lab_control",
        actor=actor,
        zone="ot-scada",
        action="LAB_PROFILE_SAVED",
        target=profile.id,
        payload={"name": profile.name, "labs_count": len(profile.labs)},
    )
    return profile


async def load_lab_profile(
    state: AirlockState,
    profile_id: str,
    *,
    actor: str,
) -> LabProfileLoadReceipt:
    """Activate/deactivate and configure all 5 labs according to a named profile."""
    store = _get_store(state)
    profile = next((p for p in BUILTIN_LAB_PROFILES if p.id == profile_id), None)
    if profile is None:
        profile = store.get_saved_profile(profile_id)
    if profile is None:
        raise KeyError(f"Unknown lab configuration profile '{profile_id}'")

    activated: list[str] = []
    deactivated: list[str] = []

    for defn in LAB_DEFINITIONS:
        entry = profile.labs.get(defn.id)
        if entry is not None and entry.active:
            preset_to_use = entry.preset_id or (defn.presets[0].id if defn.presets else None)
            await activate_lab(state, defn.id, actor=actor, preset_id=preset_to_use)
            if entry.parameters or entry.pam_overrides:
                await update_lab_config(
                    state,
                    defn.id,
                    actor=actor,
                    parameters=entry.parameters or None,
                    pam_overrides=entry.pam_overrides or None,
                )
            activated.append(defn.id)
        else:
            await deactivate_lab(state, defn.id, actor=actor)
            deactivated.append(defn.id)

    audit_ev = await state.audit_service.record_event(
        event_category="lab_control",
        actor=actor,
        zone="ot-scada",
        action="LAB_PROFILE_LOADED",
        target=profile.id,
        payload={"activated": activated, "deactivated": deactivated},
    )
    return LabProfileLoadReceipt(
        profile_id=profile.id,
        profile_name=profile.name,
        activated_labs=activated,
        deactivated_labs=deactivated,
        audit_event_id=audit_ev.id,
        labs=list_lab_environments(state),
    )


async def delete_lab_profile(
    state: AirlockState,
    profile_id: str,
    *,
    actor: str,
) -> bool:
    """Delete a custom saved multi-lab configuration profile (rejecting built-ins)."""
    if any(p.id == profile_id for p in BUILTIN_LAB_PROFILES):
        raise ValueError(f"Built-in profile '{profile_id}' cannot be deleted")
    store = _get_store(state)
    deleted = await store.delete_profile(profile_id)
    if deleted:
        await state.audit_service.record_event(
            event_category="lab_control",
            actor=actor,
            zone="ot-scada",
            action="LAB_PROFILE_DELETED",
            target=profile_id,
            payload={},
        )
    return deleted
