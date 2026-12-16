"""Catalog of virtual OT labs, tunable process parameters, presets, and demo profiles."""

from __future__ import annotations

import ipaddress
from typing import Any, Literal
from urllib.parse import urlparse

from pydantic import BaseModel, Field

LabSector = Literal["energy", "water", "transportation", "chemical", "electric_coop"]
FieldKind = Literal["number", "boolean", "select"]


class LabParameterField(BaseModel):
    """Schema describing one admin-configurable lab process parameter."""

    key: str
    label: str
    field_type: FieldKind
    unit: str = ""
    min_value: float | None = None
    max_value: float | None = None
    step: float = 1.0
    options: list[str] = Field(default_factory=list)
    default: int | float | bool | str
    description: str = ""


class LabScenarioPreset(BaseModel):
    """Named operational or cyber-defense preset scenario for a virtual lab."""

    id: str
    name: str
    description: str
    severity: Literal["nominal", "stress", "attack", "audit"] = "nominal"
    parameters: dict[str, Any] = Field(default_factory=dict)
    pam_overrides: dict[str, Any] = Field(default_factory=dict)


class LabDefinition(BaseModel):
    """Immutable metadata and tuning schema for one virtual OT/ICS lab."""

    id: str
    name: str
    sector: LabSector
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
    default_pam_overrides: dict[str, Any] = Field(default_factory=dict)


class LabProfileLabEntry(BaseModel):
    """Target lab activation and parameter state inside a multi-lab demo profile."""

    active: bool = True
    preset_id: str = ""
    parameters: dict[str, Any] = Field(default_factory=dict)
    pam_overrides: dict[str, Any] = Field(default_factory=dict)


class LabConfigProfile(BaseModel):
    """Saved or built-in multi-lab demo configuration snapshot."""

    id: str
    name: str
    description: str
    builtin: bool = False
    labs: dict[str, LabProfileLabEntry] = Field(default_factory=dict)
    updated_at: str = ""


_DEFAULT_PAM: dict[str, Any] = {
    "approval_mode": "dual_4eyes",
    "ttl_minutes": 45,
    "require_ticket": True,
    "ot_soft_exit": True,
    "read_only_sis": False,
    "malcolm_forwarding_enabled": True,
}


LAB_DEFINITIONS: tuple[LabDefinition, ...] = (
    LabDefinition(
        id="energy_substation_ems",
        name="Energy Substation EMS (JSON-SCADA + IEC 61850)",
        sector="energy",
        description=(
            "Zero-hardware 138/13.8 kV digital substation twin combining JSON-SCADA EMS "
            "workflows, IEC 61850 GOOSE/MMS IED protection, DNP3, and TimescaleDB historian."
        ),
        upstream_projects=[
            "riclolsen/json-scada",
            "eemhamzaunsal-droid/iec61850-digital-substation-testbed",
        ],
        protocols=[
            "Modbus/TCP L7",
            "IEC 61850 MMS/GOOSE",
            "DNP3",
            "HTTPS OT Proxy",
            "PostgreSQL 18",
        ],
        malcolm_parsers=["zeek:modbus", "zeek:dnp3", "zeek:iec61850", "suricata:ot"],
        seed_pack_id="energy_substation_ems",
        primary_hmi_asset_id="ast:energy-ems-hmi",
        primary_plc_asset_id="ast:energy-substation-ied",
        zone="ot-energy-ems",
        default_endpoint_url="http://lab-energy-ems:8081",
        docker_service="lab-energy-ems",
        docker_compose_cmd=(
            "docker compose -f docker/docker-compose.yml "
            "-f docker/docker-compose.labs-multi-sector.yml up -d --build lab-energy-ems"
        ),
        parameter_schema=[
            LabParameterField(
                key="bus_voltage_kv",
                label="HV Infeed Voltage",
                field_type="number",
                unit="kV",
                min_value=69.0,
                max_value=230.0,
                step=0.5,
                default=138.0,
                description="Primary transmission bus voltage feeding the substation transformer.",
            ),
            LabParameterField(
                key="feeder_load_mw",
                label="Feeder Load",
                field_type="number",
                unit="MW",
                min_value=0.0,
                max_value=150.0,
                step=1.0,
                default=42.5,
                description=(
                    "Aggregate 13.8 kV feeder load; >= 88 MW trips GOOSE overcurrent."
                ),
            ),
            LabParameterField(
                key="der_solar_mw",
                label="Solar DER Offset",
                field_type="number",
                unit="MW",
                min_value=0.0,
                max_value=80.0,
                step=0.5,
                default=9.4,
                description="Distributed solar generation offsetting substation feeder load.",
            ),
            LabParameterField(
                key="tap_position",
                label="LTC Tap Position",
                field_type="number",
                unit="step",
                min_value=-8,
                max_value=8,
                step=1,
                default=0,
                description="Load tap changer position adjusting 13.8 kV distribution voltage.",
            ),
            LabParameterField(
                key="wan_latency_ms",
                label="Simulated Cellular WAN Latency",
                field_type="number",
                unit="ms",
                min_value=1,
                max_value=2000,
                step=5,
                default=24,
                description="Round-trip delay modeled for remote substation cellular backhaul.",
            ),
            LabParameterField(
                key="breaker_52a_closed",
                label="Main Breaker 52A Closed",
                field_type="boolean",
                default=True,
                description="Primary substation feeder breaker status.",
            ),
            LabParameterField(
                key="goose_protection_enabled",
                label="GOOSE Protection Interlock",
                field_type="boolean",
                default=True,
                description=(
                    "Trips breaker 52A automatically on sustained overcurrent or overvoltage."
                ),
            ),
            LabParameterField(
                key="auto_recloser_enabled",
                label="Auto-Recloser Armed",
                field_type="boolean",
                default=True,
                description=(
                    "Automatically recloses breaker once feeder load falls below threshold."
                ),
            ),
        ],
        presets=[
            LabScenarioPreset(
                id="nominal_grid",
                name="Nominal Grid Operation",
                description="Balanced 138/13.8 kV substation with GOOSE and auto-recloser armed.",
                severity="nominal",
                parameters={
                    "bus_voltage_kv": 138.0,
                    "feeder_load_mw": 42.5,
                    "der_solar_mw": 9.4,
                    "tap_position": 0,
                    "wan_latency_ms": 24,
                    "breaker_52a_closed": True,
                    "goose_protection_enabled": True,
                    "auto_recloser_enabled": True,
                },
                pam_overrides={"read_only_sis": False, "ot_soft_exit": True, "ttl_minutes": 45},
            ),
            LabScenarioPreset(
                id="peak_summer_load",
                name="Peak Summer Feeder Load",
                description="High 79 MW demand with +4 LTC tap boost and auto-recloser held off.",
                severity="stress",
                parameters={
                    "bus_voltage_kv": 136.4,
                    "feeder_load_mw": 79.0,
                    "der_solar_mw": 14.2,
                    "tap_position": 4,
                    "wan_latency_ms": 48,
                    "breaker_52a_closed": True,
                    "goose_protection_enabled": True,
                    "auto_recloser_enabled": False,
                },
                pam_overrides={
                    "approval_mode": "dual_4eyes",
                    "read_only_sis": False,
                    "ttl_minutes": 30,
                },
            ),
            LabScenarioPreset(
                id="goose_false_trip",
                name="GOOSE False-Trip Attack Drill",
                description=(
                    "Models 92 MW overload / false breaker trip for Airlock L7 & Malcolm."
                ),
                severity="attack",
                parameters={
                    "bus_voltage_kv": 138.2,
                    "feeder_load_mw": 92.0,
                    "der_solar_mw": 4.0,
                    "tap_position": 6,
                    "wan_latency_ms": 65,
                    "breaker_52a_closed": False,
                    "goose_protection_enabled": True,
                    "auto_recloser_enabled": False,
                },
                pam_overrides={
                    "approval_mode": "dual_4eyes",
                    "read_only_sis": True,
                    "ttl_minutes": 15,
                },
            ),
            LabScenarioPreset(
                id="cellular_wan_degraded",
                name="340 ms Cellular Backhaul Drill",
                description=(
                    "Tests Airlock Guacamole & proxy keepalive tuning across high-RTT links."
                ),
                severity="stress",
                parameters={
                    "bus_voltage_kv": 137.5,
                    "feeder_load_mw": 58.0,
                    "der_solar_mw": 7.5,
                    "tap_position": 2,
                    "wan_latency_ms": 340,
                    "breaker_52a_closed": True,
                    "goose_protection_enabled": True,
                    "auto_recloser_enabled": True,
                },
                pam_overrides={"ot_soft_exit": True, "ttl_minutes": 60},
            ),
        ],
        default_pam_overrides={**_DEFAULT_PAM},
    ),
    LabDefinition(
        id="water_treatment_wtp",
        name="Municipal Water Treatment Plant (MITRE Aloha + EPANET/WWTP)",
        sector="water",
        description=(
            "10,000 L potable water clearwell & dosing twin modeled after MITRE Caldera OT "
            "Aloha and OpenPLC/Scada-LTS water labs with Modbus/TCP + BACnet/IP."
        ),
        upstream_projects=[
            "mitre/aloha-water-treatment",
            "sfl0r3nz05/ICSsVirtualForCiberSec",
            "Critical-Infrastructure-Systems-Lab/DHALSIM",
        ],
        protocols=["Modbus/TCP L7", "BACnet/IP", "HTTPS OT Proxy", "SSH/SFTP"],
        malcolm_parsers=["zeek:modbus", "zeek:bacnet", "suricata:ot"],
        seed_pack_id="water_treatment_wtp",
        primary_hmi_asset_id="ast:water-wtp-hmi",
        primary_plc_asset_id="ast:water-openplc-modbus",
        zone="ot-water-wtp",
        default_endpoint_url="http://lab-water-wtp:8082",
        docker_service="lab-water-wtp",
        docker_compose_cmd=(
            "docker compose -f docker/docker-compose.yml "
            "-f docker/docker-compose.labs-multi-sector.yml up -d --build lab-water-wtp"
        ),
        parameter_schema=[
            LabParameterField(
                key="tank_level_liters",
                label="Clearwell Volume",
                field_type="number",
                unit="L",
                min_value=250.0,
                max_value=10000.0,
                step=50.0,
                default=6400.0,
                description="Current water volume in the 10,000 L treatment basin.",
            ),
            LabParameterField(
                key="intake_valve_pct",
                label="Raw Intake Valve",
                field_type="number",
                unit="%",
                min_value=0,
                max_value=100,
                step=1,
                default=55,
                description="Opening percentage of raw intake control valve.",
            ),
            LabParameterField(
                key="chlorine_dose_mg_l",
                label="Chlorine Dosing Setpoint",
                field_type="number",
                unit="mg/L",
                min_value=0.0,
                max_value=10.0,
                step=0.1,
                default=1.8,
                description="Target chlorine injection; >3.8 mg/L triggers dosing alarm.",
            ),
            LabParameterField(
                key="turbidity_ntu",
                label="Effluent Turbidity",
                field_type="number",
                unit="NTU",
                min_value=0.05,
                max_value=5.0,
                step=0.05,
                default=0.28,
                description="Outlet water clarity sensor reading.",
            ),
            LabParameterField(
                key="pump_p1_running",
                label="Booster Pump P1 Running",
                field_type="boolean",
                default=True,
                description="Primary distribution booster pump state.",
            ),
            LabParameterField(
                key="pump_p2_running",
                label="Standby Pump P2 Running",
                field_type="boolean",
                default=False,
                description="Secondary peak-demand booster pump state.",
            ),
            LabParameterField(
                key="dosing_interlock_enabled",
                label="Chemical Dosing SIS Interlock",
                field_type="boolean",
                default=True,
                description="Hardware-emulated safety interlock capping chlorine at 4.0 mg/L.",
            ),
        ],
        presets=[
            LabScenarioPreset(
                id="nominal_wtp",
                name="Nominal Municipal Plant",
                description="6,400 L basin level, 1.8 mg/L chlorine, dosing SIS armed.",
                severity="nominal",
                parameters={
                    "tank_level_liters": 6400.0,
                    "intake_valve_pct": 55,
                    "chlorine_dose_mg_l": 1.8,
                    "turbidity_ntu": 0.28,
                    "pump_p1_running": True,
                    "pump_p2_running": False,
                    "dosing_interlock_enabled": True,
                },
                pam_overrides={"read_only_sis": False, "ot_soft_exit": True, "ttl_minutes": 45},
            ),
            LabScenarioPreset(
                id="chemical_overdose_attempt",
                name="Oldsmar Chemical Overdose Drill",
                description=(
                    "Models unsafe 4.8 mg/L chlorine injection with SIS disabled for L7 Guard."
                ),
                severity="attack",
                parameters={
                    "tank_level_liters": 7100.0,
                    "intake_valve_pct": 60,
                    "chlorine_dose_mg_l": 4.8,
                    "turbidity_ntu": 0.42,
                    "pump_p1_running": True,
                    "pump_p2_running": True,
                    "dosing_interlock_enabled": False,
                },
                pam_overrides={
                    "approval_mode": "dual_4eyes",
                    "read_only_sis": True,
                    "ttl_minutes": 15,
                },
            ),
            LabScenarioPreset(
                id="pump_cavitation_surge",
                name="Basin Overflow & Pump Trip",
                description=(
                    "9,580 L clearwell surge with pumps stopped to verify alarm & Soft-Exit."
                ),
                severity="stress",
                parameters={
                    "tank_level_liters": 9580.0,
                    "intake_valve_pct": 95,
                    "chlorine_dose_mg_l": 2.1,
                    "turbidity_ntu": 1.45,
                    "pump_p1_running": False,
                    "pump_p2_running": False,
                    "dosing_interlock_enabled": True,
                },
                pam_overrides={"approval_mode": "dual_4eyes", "ttl_minutes": 30},
            ),
            LabScenarioPreset(
                id="epa_audit_readonly",
                name="EPA Inspector Read-Only Mode",
                description="Locks WTP HMI/PLC into strict read-only audit posture for regulators.",
                severity="audit",
                parameters={
                    "tank_level_liters": 6250.0,
                    "intake_valve_pct": 50,
                    "chlorine_dose_mg_l": 1.5,
                    "turbidity_ntu": 0.19,
                    "pump_p1_running": True,
                    "pump_p2_running": False,
                    "dosing_interlock_enabled": True,
                },
                pam_overrides={"read_only_sis": True, "require_ticket": True, "ttl_minutes": 60},
            ),
        ],
        default_pam_overrides={**_DEFAULT_PAM},
    ),
    LabDefinition(
        id="transit_rail_depot",
        name="Metro Rail & OCPP EV Depot (Metro_emulator + CitrineOS)",
        sector="transportation",
        description=(
            "Dual-line Metro rail signaling & turnout SW-101 interlocking digital twin paired "
            "with a 6-bay OCPP 2.0.1 transit EV bus depot CSMS."
        ),
        upstream_projects=[
            "bitvijays/Metro_emulator",
            "LiuYuancheng/Railway_Control-OT-Cyber-Attack",
            "citrineos/citrineos-core",
        ],
        protocols=["Modbus/TCP L7", "OCPP 2.0.1", "HTTPS OT Proxy", "RDP (guacd)"],
        malcolm_parsers=["zeek:modbus", "zeek:websocket", "suricata:ot"],
        seed_pack_id="transit_rail_depot",
        primary_hmi_asset_id="ast:transit-metro-hmi",
        primary_plc_asset_id="ast:transit-rail-plc",
        zone="ot-transit-rail",
        default_endpoint_url="http://lab-transit-rail:8083",
        docker_service="lab-transit-rail",
        docker_compose_cmd=(
            "docker compose -f docker/docker-compose.yml "
            "-f docker/docker-compose.labs-multi-sector.yml up -d --build lab-transit-rail"
        ),
        parameter_schema=[
            LabParameterField(
                key="train1_speed_kmh",
                label="Line A Train 1 Speed",
                field_type="number",
                unit="km/h",
                min_value=0,
                max_value=120,
                step=2,
                default=62,
                description="Target operating speed for Metro consist Train 1.",
            ),
            LabParameterField(
                key="train2_speed_kmh",
                label="Line B Train 2 Speed",
                field_type="number",
                unit="km/h",
                min_value=0,
                max_value=120,
                step=2,
                default=58,
                description="Target operating speed for Metro consist Train 2.",
            ),
            LabParameterField(
                key="active_chargers",
                label="Active OCPP EV Bus Chargers",
                field_type="number",
                unit="EVSE",
                min_value=0,
                max_value=8,
                step=1,
                default=4,
                description="Number of depot fast chargers drawing ~96 kW each.",
            ),
            LabParameterField(
                key="depot_load_limit_kw",
                label="Depot Grid Curtailment Limit",
                field_type="number",
                unit="kW",
                min_value=80,
                max_value=1200,
                step=20,
                default=480,
                description="Maximum substation power allocation to OCPP 2.0.1 EV bus chargers.",
            ),
            LabParameterField(
                key="switch_101_reversed",
                label="Turnout Switch SW-101 Reversed",
                field_type="boolean",
                default=False,
                description="Cross-over switch position between Line A and Line B.",
            ),
            LabParameterField(
                key="atp_interlock_enabled",
                label="ATP Collision Interlock",
                field_type="boolean",
                default=True,
                description="Automatic Train Protection enforcing RED/YELLOW signal interlocks.",
            ),
            LabParameterField(
                key="emergency_stop",
                label="All-Line Emergency Stop",
                field_type="boolean",
                default=False,
                description="Halts both consists immediately with all signals latched RED.",
            ),
        ],
        presets=[
            LabScenarioPreset(
                id="nominal_commuter",
                name="Nominal Commuter Service",
                description="Dual metro lines at 62/58 km/h, SW-101 normal, 4 EV buses charging.",
                severity="nominal",
                parameters={
                    "train1_speed_kmh": 62,
                    "train2_speed_kmh": 58,
                    "active_chargers": 4,
                    "depot_load_limit_kw": 480,
                    "switch_101_reversed": False,
                    "atp_interlock_enabled": True,
                    "emergency_stop": False,
                },
                pam_overrides={"read_only_sis": False, "ot_soft_exit": True, "ttl_minutes": 45},
            ),
            LabScenarioPreset(
                id="switch_hijack_attempt",
                name="Rogue Switch SW-101 Hijack Drill",
                description=(
                    "Forces crossover reversal with ATP signal slowdown for L7 Modbus defense."
                ),
                severity="attack",
                parameters={
                    "train1_speed_kmh": 74,
                    "train2_speed_kmh": 68,
                    "active_chargers": 4,
                    "depot_load_limit_kw": 480,
                    "switch_101_reversed": True,
                    "atp_interlock_enabled": True,
                    "emergency_stop": False,
                },
                pam_overrides={
                    "approval_mode": "dual_4eyes",
                    "read_only_sis": True,
                    "ttl_minutes": 15,
                },
            ),
            LabScenarioPreset(
                id="depot_peak_curtailment",
                name="EV Bus Depot Peak Curtailment",
                description=(
                    "6 chargers competing for 350 kW depot cap for CitrineOS vendor JIT demo."
                ),
                severity="stress",
                parameters={
                    "train1_speed_kmh": 55,
                    "train2_speed_kmh": 55,
                    "active_chargers": 6,
                    "depot_load_limit_kw": 350,
                    "switch_101_reversed": False,
                    "atp_interlock_enabled": True,
                    "emergency_stop": False,
                },
                pam_overrides={"approval_mode": "single_approver", "ttl_minutes": 60},
            ),
            LabScenarioPreset(
                id="emergency_all_stop",
                name="All-Line Emergency Stop State",
                description="Full rail halt and read-only forensic inspection state.",
                severity="audit",
                parameters={
                    "train1_speed_kmh": 0,
                    "train2_speed_kmh": 0,
                    "active_chargers": 2,
                    "depot_load_limit_kw": 300,
                    "switch_101_reversed": True,
                    "atp_interlock_enabled": True,
                    "emergency_stop": True,
                },
                pam_overrides={"read_only_sis": True, "ot_soft_exit": True, "ttl_minutes": 30},
            ),
        ],
        default_pam_overrides={**_DEFAULT_PAM},
    ),
    LabDefinition(
        id="grfics_chemical_plant",
        name="GRFICSv3 Chemical Reactor Twin (Purdue 3/2/1/0 + Malcolm)",
        sector="chemical",
        description=(
            "Exothermic chemical reactor digital twin modeled after Fortiphyd GRFICSv3 with "
            "OpenPLC Modbus/TCP, FUXA/React reactor HMI, XFCE RDP EWS, and Malcolm Level 3.5 SOC."
        ),
        upstream_projects=["Fortiphyd/GRFICSv3", "idaholab/Malcolm"],
        protocols=["Modbus/TCP L7", "HTTPS OT Proxy", "RDP (guacd)", "OpenSearch/Zeek"],
        malcolm_parsers=["zeek:modbus", "suricata:ot", "arkime:pcap"],
        seed_pack_id="grfics_chemical_plant",
        primary_hmi_asset_id="ast:grfics-scada-hmi",
        primary_plc_asset_id="ast:grfics-openplc",
        zone="ot-grfics-plant",
        default_endpoint_url="http://grfics-chemical-plc:8080",
        docker_service="grfics-chemical-plc",
        docker_compose_cmd=(
            "docker compose -f docker/docker-compose.yml -f docker/docker-compose.ot-twin.yml "
            "up -d --build grfics-chemical-plc"
        ),
        parameter_schema=[
            LabParameterField(
                key="feed_a_valve_pct",
                label="Feed A Valve",
                field_type="number",
                unit="%",
                min_value=0,
                max_value=100,
                step=1,
                default=58,
                description="Reactant A inlet valve opening percentage.",
            ),
            LabParameterField(
                key="feed_b_valve_pct",
                label="Feed B Valve",
                field_type="number",
                unit="%",
                min_value=0,
                max_value=100,
                step=1,
                default=44,
                description="Reactant B inlet valve opening percentage.",
            ),
            LabParameterField(
                key="purge_valve_pct",
                label="Reactor Purge Valve",
                field_type="number",
                unit="%",
                min_value=0,
                max_value=100,
                step=1,
                default=18,
                description="Cooling/pressure relief purge valve opening percentage.",
            ),
            LabParameterField(
                key="safety_interlock_enabled",
                label="Reactor High-Pressure SIS",
                field_type="boolean",
                default=True,
                description="Automatically opens relief at >= 2,900 kPa when armed.",
            ),
        ],
        presets=[
            LabScenarioPreset(
                id="nominal_reactor",
                name="Nominal Exothermic Batch",
                description="Stable ~2,420 kPa operation with SIS armed.",
                severity="nominal",
                parameters={
                    "feed_a_valve_pct": 58,
                    "feed_b_valve_pct": 44,
                    "purge_valve_pct": 18,
                    "safety_interlock_enabled": True,
                },
                pam_overrides={"read_only_sis": False, "ot_soft_exit": True, "ttl_minutes": 45},
            ),
            LabScenarioPreset(
                id="high_throughput_batch",
                name="High Throughput Campaign",
                description="Elevated feed valves requiring closer SIS thermal monitoring.",
                severity="stress",
                parameters={
                    "feed_a_valve_pct": 78,
                    "feed_b_valve_pct": 70,
                    "purge_valve_pct": 35,
                    "safety_interlock_enabled": True,
                },
                pam_overrides={"approval_mode": "dual_4eyes", "ttl_minutes": 30},
            ),
            LabScenarioPreset(
                id="exothermic_runaway_drill",
                name="Overpressure Runaway Drill",
                description=(
                    "High feed, choked purge, and disabled SIS to show Airlock L7 blocking."
                ),
                severity="attack",
                parameters={
                    "feed_a_valve_pct": 95,
                    "feed_b_valve_pct": 92,
                    "purge_valve_pct": 5,
                    "safety_interlock_enabled": False,
                },
                pam_overrides={
                    "approval_mode": "dual_4eyes",
                    "read_only_sis": True,
                    "ttl_minutes": 15,
                },
            ),
        ],
        default_pam_overrides={**_DEFAULT_PAM},
    ),
    LabDefinition(
        id="electric_coop_scada",
        name="Electric Co-op SCADA Lab (RTAC + Serial Relay + Historian)",
        sector="electric_coop",
        description=(
            "Built-in zero-GPL Electric Co-op evaluation lab with Substation Linux RTAC SSH, "
            "SEL-451 RFC-2217 serial relay, 13.8 kV PLC, HMI portal, and Postgres Historian."
        ),
        upstream_projects=["eigenia/airlock-coop-lab"],
        protocols=["SSH/SFTP", "Serial / Telnet RFC2217", "HTTPS OT Proxy", "PostgreSQL 18"],
        malcolm_parsers=["zeek:ssh", "zeek:modbus", "zeek:dnp3"],
        seed_pack_id=None,
        primary_hmi_asset_id="ast-lab-hmi",
        primary_plc_asset_id="ast-lab-plc",
        zone="ot-scada",
        default_endpoint_url="http://lab-coop-plc:8080",
        docker_service="lab-coop-plc",
        docker_compose_cmd=(
            "docker compose -f docker/docker-compose.yml -f docker/docker-compose.lab.yml "
            "up -d --build"
        ),
        parameter_schema=[
            LabParameterField(
                key="setpoint_kv",
                label="Distribution Bus Setpoint",
                field_type="number",
                unit="kV",
                min_value=11.0,
                max_value=15.0,
                step=0.1,
                default=13.8,
                description="Target feeder bus voltage setpoint for Substation North RTAC.",
            ),
            LabParameterField(
                key="mode",
                label="Regulator Mode",
                field_type="select",
                options=["AUTO", "MANUAL", "LOCKOUT"],
                default="AUTO",
                description="Tap-changer regulation mode on the co-op substation feeder.",
            ),
            LabParameterField(
                key="breaker_closed",
                label="Feeder Breaker 52A Closed",
                field_type="boolean",
                default=True,
                description="Main 13.8 kV feeder breaker state.",
            ),
        ],
        presets=[
            LabScenarioPreset(
                id="nominal_coop",
                name="Nominal Rural Co-op Feeder",
                description="13.8 kV AUTO voltage regulation with breaker 52A closed.",
                severity="nominal",
                parameters={"setpoint_kv": 13.8, "mode": "AUTO", "breaker_closed": True},
                pam_overrides={"read_only_sis": True, "ot_soft_exit": True, "ttl_minutes": 45},
            ),
            LabScenarioPreset(
                id="storm_restoration",
                name="Storm Switching Operations",
                description="Manual switching mode under dual-approver work order control.",
                severity="stress",
                parameters={"setpoint_kv": 14.1, "mode": "MANUAL", "breaker_closed": True},
                pam_overrides={
                    "approval_mode": "dual_4eyes",
                    "read_only_sis": False,
                    "ttl_minutes": 30,
                },
            ),
        ],
        default_pam_overrides={**_DEFAULT_PAM, "read_only_sis": True},
    ),
)

_LAB_MAP: dict[str, LabDefinition] = {item.id: item for item in LAB_DEFINITIONS}


def get_lab_definition(lab_id: str) -> LabDefinition:
    """Return catalog metadata for *lab_id* or raise ``KeyError`` if unknown."""
    if lab_id not in _LAB_MAP:
        raise KeyError(f"Unknown virtual lab '{lab_id}'")
    return _LAB_MAP[lab_id]


def default_lab_parameters(defn: LabDefinition) -> dict[str, Any]:
    """Return a clean dict of default parameter values defined by *defn*."""
    return {field.key: field.default for field in defn.parameter_schema}


def validate_lab_parameters(defn: LabDefinition, raw_params: dict[str, Any]) -> dict[str, Any]:
    """Validate and coerce incoming parameter updates against *defn.parameter_schema*.

    Args:
        defn: Static catalog definition containing parameter constraints.
        raw_params: Incoming partial or full parameter dict from the admin UI/API.

    Returns:
        dict[str, Any]: Validated parameters ready for persistence and simulator sync.

    Raises:
        ValueError: When an unknown key, invalid type, or out-of-range value is passed.
    """
    fields_by_key = {field.key: field for field in defn.parameter_schema}
    validated: dict[str, Any] = {}
    for key, val in raw_params.items():
        if key not in fields_by_key:
            raise ValueError(f"Unknown parameter '{key}' for lab '{defn.id}'")
        schema = fields_by_key[key]
        if schema.field_type == "boolean":
            if isinstance(val, bool):
                validated[key] = val
            elif isinstance(val, str) and val.lower() in {"true", "false"}:
                validated[key] = val.lower() == "true"
            else:
                raise ValueError(f"Parameter '{key}' must be a boolean")
        elif schema.field_type == "select":
            s_val = str(val)
            if s_val not in schema.options:
                raise ValueError(f"Parameter '{key}' must be one of {', '.join(schema.options)}")
            validated[key] = s_val
        else:
            if isinstance(val, bool):
                raise ValueError(f"Parameter '{key}' must be numeric")
            try:
                num = (
                    int(val)
                    if isinstance(schema.default, int) and not isinstance(schema.step, float)
                    else float(val)
                )
            except (TypeError, ValueError) as exc:
                raise ValueError(f"Parameter '{key}' must be numeric") from exc
            if isinstance(schema.default, int) and float(schema.step).is_integer():
                num = int(round(float(val)))
            if schema.min_value is not None and float(num) < schema.min_value:
                raise ValueError(f"Parameter '{key}'={num} is below min {schema.min_value}")
            if schema.max_value is not None and float(num) > schema.max_value:
                raise ValueError(f"Parameter '{key}'={num} exceeds max {schema.max_value}")
            validated[key] = num
    return validated


def validate_lab_endpoint_url(url: str) -> str:
    """Validate an admin-supplied virtual lab HTTP endpoint URL against SSRF risks.

    Permits internal Docker service names, RFC1918 LAN IPs, and localhost/127.0.0.1
    while rejecting non-HTTP schemes, embedded credentials, and cloud metadata IPs.
    """
    cleaned = url.strip().rstrip("/")
    parsed = urlparse(cleaned)
    if parsed.scheme not in {"http", "https"}:
        raise ValueError(f"Unsupported lab endpoint scheme '{parsed.scheme}'")
    if parsed.username or parsed.password:
        raise ValueError("Embedded credentials are not allowed in lab endpoint URLs")
    host = (parsed.hostname or "").strip().lower()
    if not host:
        raise ValueError("Missing hostname in lab endpoint URL")
    if host == "metadata.google.internal":
        raise ValueError("Blocked cloud metadata hostname")
    try:
        ip = ipaddress.ip_address(host)
        if ip.is_link_local or ip.is_multicast or ip.is_unspecified:
            raise ValueError(f"Blocked link-local/metadata/multicast IP '{host}'")
    except ValueError as exc:
        if "Blocked" in str(exc):
            raise
    return cleaned


BUILTIN_LAB_PROFILES: tuple[LabConfigProfile, ...] = (
    LabConfigProfile(
        id="golden_3_sector",
        name="Golden 3-Sector Executive Demo (Energy + Water + Transit)",
        description=(
            "Activates Energy Substation EMS, Municipal Water Treatment, and Metro Rail + "
            "OCPP EV Depot simultaneously in nominal state with Malcolm capture enabled."
        ),
        builtin=True,
        labs={
            "energy_substation_ems": LabProfileLabEntry(active=True, preset_id="nominal_grid"),
            "water_treatment_wtp": LabProfileLabEntry(active=True, preset_id="nominal_wtp"),
            "transit_rail_depot": LabProfileLabEntry(active=True, preset_id="nominal_commuter"),
            "grfics_chemical_plant": LabProfileLabEntry(active=False),
            "electric_coop_scada": LabProfileLabEntry(active=False),
        },
    ),
    LabConfigProfile(
        id="energy_utility_briefing",
        name="Energy Utility & Co-op Briefing (Peak Load + RTAC)",
        description="Activates Energy Substation EMS (peak summer load) + Electric Co-op SCADA.",
        builtin=True,
        labs={
            "energy_substation_ems": LabProfileLabEntry(active=True, preset_id="peak_summer_load"),
            "electric_coop_scada": LabProfileLabEntry(active=True, preset_id="nominal_coop"),
            "water_treatment_wtp": LabProfileLabEntry(active=False),
            "transit_rail_depot": LabProfileLabEntry(active=False),
            "grfics_chemical_plant": LabProfileLabEntry(active=False),
        },
    ),
    LabConfigProfile(
        id="water_utility_briefing",
        name="Water Utility Security Drill (Chemical Overdose Defense)",
        description=(
            "Activates Municipal Water Treatment in Oldsmar chlorine overdose defense drill."
        ),
        builtin=True,
        labs={
            "water_treatment_wtp": LabProfileLabEntry(
                active=True, preset_id="chemical_overdose_attempt"
            ),
            "energy_substation_ems": LabProfileLabEntry(active=False),
            "transit_rail_depot": LabProfileLabEntry(active=False),
            "grfics_chemical_plant": LabProfileLabEntry(active=False),
            "electric_coop_scada": LabProfileLabEntry(active=False),
        },
    ),
    LabConfigProfile(
        id="transit_fleet_briefing",
        name="Transit Authority & EV Bus Depot Drill",
        description=(
            "Activates Metro Rail & OCPP 2.0.1 EV Depot in rogue switch-hijack defense drill."
        ),
        builtin=True,
        labs={
            "transit_rail_depot": LabProfileLabEntry(
                active=True, preset_id="switch_hijack_attempt"
            ),
            "energy_substation_ems": LabProfileLabEntry(active=False),
            "water_treatment_wtp": LabProfileLabEntry(active=False),
            "grfics_chemical_plant": LabProfileLabEntry(active=False),
            "electric_coop_scada": LabProfileLabEntry(active=False),
        },
    ),
    LabConfigProfile(
        id="manufacturing_chemical_briefing",
        name="Manufacturing & Chemical Process Briefing (GRFICSv3 Reactor + EWS)",
        description=(
            "Activates GRFICSv3 Chemical Reactor Twin (FUXA SCADA HMI + OpenPLC Modbus + "
            "Engineering Workstation RDP) in nominal exothermic batch state."
        ),
        builtin=True,
        labs={
            "grfics_chemical_plant": LabProfileLabEntry(
                active=True, preset_id="nominal_reactor"
            ),
            "energy_substation_ems": LabProfileLabEntry(active=False),
            "water_treatment_wtp": LabProfileLabEntry(active=False),
            "transit_rail_depot": LabProfileLabEntry(active=False),
            "electric_coop_scada": LabProfileLabEntry(active=False),
        },
    ),
    LabConfigProfile(
        id="full_5_lab_cyber_range",
        name="Full 5-Lab Cyber Range (192 GB WSL2 + Malcolm)",
        description=(
            "Activates Energy, Water, Transit, GRFICSv3 Chemical, and Electric Co-op together."
        ),
        builtin=True,
        labs={
            "energy_substation_ems": LabProfileLabEntry(active=True, preset_id="nominal_grid"),
            "water_treatment_wtp": LabProfileLabEntry(active=True, preset_id="nominal_wtp"),
            "transit_rail_depot": LabProfileLabEntry(active=True, preset_id="nominal_commuter"),
            "grfics_chemical_plant": LabProfileLabEntry(active=True, preset_id="nominal_reactor"),
            "electric_coop_scada": LabProfileLabEntry(active=True, preset_id="nominal_coop"),
        },
    ),
)
