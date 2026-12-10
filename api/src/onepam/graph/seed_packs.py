"""Optional pre-wired `/graph` lab & digital-twin onboarding seed packs.

Provides data-driven, idempotent installation and clean deactivation of virtual
OT lab environments across Chemical (GRFICSv3), Energy (Substation EMS +
IEC 61850), Water (Municipal WTP + BACnet/OpenPLC), and Transportation (Metro
Rail + OCPP 2.0.1 EV Bus Depot) through the real Airlock control-plane stores,
policies, workflows, blueprints, and privilege graph.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from typing import Any

from pydantic import BaseModel

from onepam.accounts.vault import AccountRecordIn
from onepam.assets.store import AssetOut, AssetTreeNode
from onepam.core.state import AirlockState
from onepam.graph.onboarding_wizard import (
    AccessOnboardingDraft,
    list_onboarding_blueprints,
    provision_access_path,
)
from onepam.graph.sync import publish_graph_invalidation

GRFICS_PACK_ID = "grfics_chemical_plant"
GRFICS_NODE_ID = "node-ot-grfics"
GRFICS_ZONE = "ot-grfics-plant"
GRFICS_DMZ_ZONE = "ot-grfics-dmz"
GRFICS_GATEWAY_ID = "gw:grfics-airlock-dmz"
GRFICS_JIT_ID = "jit:grfics-chem-4eyes"
GRFICS_ASSET_IDS: tuple[str, ...] = (
    "ast:grfics-openplc",
    "ast:grfics-scada-hmi",
    "ast:grfics-ews",
    "ast:grfics-malcolm-soc",
)

ENERGY_PACK_ID = "energy_substation_ems"
WATER_PACK_ID = "water_treatment_wtp"
TRANSIT_PACK_ID = "transit_rail_depot"


@dataclass(frozen=True)
class _SeedPackSpec:
    """Declarative specification for one installable/removable virtual lab seed pack."""

    pack_id: str
    name: str
    description: str
    node_id: str
    node_name: str
    ltree_path: str
    zone: str
    dmz_zone: str
    gateway_id: str
    gateway_label: str
    gateway_protocol: str
    jit_id: str
    jit_label: str
    sentinel_asset_id: str
    assets: tuple[dict[str, Any], ...]
    blueprints: tuple[tuple[str, dict[str, Any]], ...]
    graph_edges: tuple[tuple[str, str, bool], ...]
    extra_vault_account: tuple[str, str, str]


_SEED_PACK_SPECS: dict[str, _SeedPackSpec] = {
    GRFICS_PACK_ID: _SeedPackSpec(
        pack_id=GRFICS_PACK_ID,
        name="GRFICSv3 Chemical Plant (Purdue 3/2/1/0 + Malcolm)",
        description=(
            "100% Dockerized Purdue Chemical Reactor digital twin (OpenPLC Modbus/TCP L7, "
            "Reactor/FUXA HMI Level 2, XFCE RDP EWS Level 3, and Malcolm OT Forensics "
            "Level 3.5) with 3 repeatable onboarding blueprints and guarded JIT access edges."
        ),
        node_id=GRFICS_NODE_ID,
        node_name="GRFICSv3 Chemical Plant",
        ltree_path="eigenia.ot_grfics_plant",
        zone=GRFICS_ZONE,
        dmz_zone=GRFICS_DMZ_ZONE,
        gateway_id=GRFICS_GATEWAY_ID,
        gateway_label="GRFICSv3 Purdue DMZ Airlock",
        gateway_protocol="RDP + HTTPS OT + Modbus L7",
        jit_id=GRFICS_JIT_ID,
        jit_label="GRFICSv3 4-Eyes Chemical JIT",
        sentinel_asset_id="ast:grfics-openplc",
        assets=(
            {
                "id": "ast:grfics-openplc",
                "name": "GRFICSv3 Reactor OpenPLC (Level 1)",
                "address": "grfics-chemical-plc:5020",
                "zone": GRFICS_ZONE,
                "gateway": GRFICS_GATEWAY_ID,
                "protocols": ["Modbus/TCP L7", "OT Wire Guard"],
                "platform": "OpenPLC Linux",
                "criticality": 100,
            },
            {
                "id": "ast:grfics-scada-hmi",
                "name": "GRFICSv3 Reactor HMI (Level 2)",
                "address": "grfics-chemical-plc:8080",
                "zone": GRFICS_ZONE,
                "gateway": GRFICS_GATEWAY_ID,
                "protocols": ["HTTPS OT Proxy", "FUXA HMI"],
                "platform": "FUXA / React SCADA",
                "criticality": 95,
                "http_url": "http://grfics-chemical-plc:8080",
            },
            {
                "id": "ast:grfics-ews",
                "name": "GRFICSv3 Chemical EWS (Level 3)",
                "address": "grfics-ews-rdp:3389",
                "zone": GRFICS_ZONE,
                "gateway": GRFICS_GATEWAY_ID,
                "protocols": ["RDP (guacd)", "SSH/SFTP"],
                "platform": "Linux XFCE EWS",
                "criticality": 90,
            },
            {
                "id": "ast:grfics-malcolm-soc",
                "name": "Malcolm OT Forensics & Zeek (Level 3.5)",
                "address": "host.docker.internal:443",
                "zone": GRFICS_DMZ_ZONE,
                "gateway": GRFICS_GATEWAY_ID,
                "protocols": ["HTTPS OT Proxy", "OpenSearch/Arkime"],
                "platform": "Malcolm/Zeek",
                "criticality": 80,
                "read_only": True,
                "http_url": "https://host.docker.internal:443",
            },
        ),
        blueprints=(
            (
                "GRFICSv3 Level-1 PLC (Read-Only + Soft-Exit)",
                {
                    "asset_id": "ast:grfics-openplc",
                    "asset_name": "GRFICSv3 Reactor OpenPLC (Level 1)",
                    "zone": GRFICS_ZONE,
                    "address": "grfics-chemical-plc:5020",
                    "protocols": ["Modbus/TCP L7", "OT Wire Guard"],
                    "criticality": 100,
                    "subjects": ["Operator", "Approver"],
                    "actions": ["connect"],
                    "allow_vendor_guest_share": False,
                    "vault_username": "grfics-plc-readonly",
                    "create_vault_secret": "GrficsPlc!ReadOnly2026",
                    "approval_mode": "dual_4eyes",
                    "approvers": ["elena", "admin"],
                    "require_ticket": True,
                    "require_step_up_mfa": True,
                    "auto_rotate_after_close": True,
                    "ttl_minutes": 30,
                    "allow_cidrs": ["10.0.0.0/8", "172.16.0.0/12", "127.0.0.1/32"],
                    "ot_soft_exit": True,
                    "blocked_command_patterns": [
                        "write_single_coil",
                        "write_multiple_registers",
                        "reactor_purge_override",
                        "emergency_relief_disable",
                    ],
                    "allow_copy": True,
                    "allow_paste": False,
                    "allow_upload": False,
                    "allow_download": False,
                    "read_only_sis": True,
                    "convert_standing_to_jit": True,
                },
            ),
            (
                "GRFICSv3 Level-2 Reactor HMI (Operator Pass)",
                {
                    "asset_id": "ast:grfics-scada-hmi",
                    "asset_name": "GRFICSv3 Reactor HMI (Level 2)",
                    "zone": GRFICS_ZONE,
                    "address": "grfics-chemical-plc:8080",
                    "protocols": ["HTTPS OT Proxy", "FUXA HMI"],
                    "criticality": 95,
                    "subjects": ["Operator", "Approver"],
                    "actions": ["connect"],
                    "allow_vendor_guest_share": True,
                    "vault_username": "grfics-hmi-ops",
                    "create_vault_secret": "GrficsHmi!Ops2026",
                    "approval_mode": "single_approver",
                    "approvers": ["elena", "admin"],
                    "require_ticket": True,
                    "require_step_up_mfa": True,
                    "auto_rotate_after_close": True,
                    "ttl_minutes": 60,
                    "allow_cidrs": ["10.0.0.0/8", "172.16.0.0/12", "127.0.0.1/32"],
                    "ot_soft_exit": True,
                    "blocked_command_patterns": ["emergency_relief_disable", "breaker_trip"],
                    "allow_copy": True,
                    "allow_paste": False,
                    "allow_upload": True,
                    "allow_download": False,
                    "read_only_sis": False,
                    "convert_standing_to_jit": True,
                },
            ),
            (
                "GRFICSv3 Level-3 EWS RDP (Vendor Time-Boxed)",
                {
                    "asset_id": "ast:grfics-ews",
                    "asset_name": "GRFICSv3 Chemical EWS (Level 3)",
                    "zone": GRFICS_ZONE,
                    "address": "grfics-ews-rdp:3389",
                    "protocols": ["RDP (guacd)", "SSH/SFTP"],
                    "criticality": 90,
                    "subjects": ["Operator", "Approver"],
                    "actions": ["connect", "upload"],
                    "allow_vendor_guest_share": True,
                    "vault_username": "grfics-ews-ops",
                    "create_vault_secret": "GrficsEws!Rdp2026",
                    "approval_mode": "dual_4eyes",
                    "approvers": ["elena", "admin"],
                    "require_ticket": True,
                    "require_step_up_mfa": True,
                    "auto_rotate_after_close": True,
                    "ttl_minutes": 45,
                    "allow_cidrs": ["10.0.0.0/8", "172.16.0.0/12", "127.0.0.1/32"],
                    "ot_soft_exit": True,
                    "blocked_command_patterns": [r"rm\s+-rf", "reactor_purge_override"],
                    "allow_copy": True,
                    "allow_paste": False,
                    "allow_upload": True,
                    "allow_download": False,
                    "read_only_sis": False,
                    "convert_standing_to_jit": True,
                },
            ),
        ),
        graph_edges=(
            ("ast:grfics-ews", "rdp-guacd+soft-exit", True),
            ("ast:grfics-scada-hmi", "https-ot-proxy", True),
            ("ast:grfics-openplc", "modbus-l7-readonly", True),
            ("ast:grfics-malcolm-soc", "https-forensics-ro", False),
        ),
        extra_vault_account=("ast:grfics-malcolm-soc", "malcolm-analyst", "Malcolm!Analyst2026"),
    ),
    ENERGY_PACK_ID: _SeedPackSpec(
        pack_id=ENERGY_PACK_ID,
        name="Energy Substation EMS (JSON-SCADA + IEC 61850 + DNP3)",
        description=(
            "Virtual 138/13.8 kV digital substation modeled after JSON-SCADA & IEC 61850 "
            "testbeds with TimescaleDB/Postgres historian, IEC 61850 GOOSE/MMS + DNP3 IED, "
            "and browser SVG single-line HMI behind Eigenia Airlock."
        ),
        node_id="node-ot-energy-ems",
        node_name="Energy Substation EMS",
        ltree_path="eigenia.ot_energy_ems",
        zone="ot-energy-ems",
        dmz_zone="ot-energy-dmz",
        gateway_id="gw:energy-airlock-dmz",
        gateway_label="Energy EMS DMZ Airlock",
        gateway_protocol="HTTPS OT + DNP3 + IEC 61850 L7",
        jit_id="jit:energy-ems-4eyes",
        jit_label="Energy Substation 4-Eyes JIT",
        sentinel_asset_id="ast:energy-substation-ied",
        assets=(
            {
                "id": "ast:energy-ems-hmi",
                "name": "Energy Substation EMS HMI (Level 2)",
                "address": "lab-energy-ems:8081",
                "zone": "ot-energy-ems",
                "gateway": "gw:energy-airlock-dmz",
                "protocols": ["HTTPS OT Proxy", "JSON-SCADA / SVG HMI"],
                "platform": "JSON-SCADA Web EMS",
                "criticality": 95,
                "http_url": "http://lab-energy-ems:8081",
            },
            {
                "id": "ast:energy-substation-ied",
                "name": "Substation Protection IED (IEC 61850 / DNP3)",
                "address": "lab-energy-ems:5021",
                "zone": "ot-energy-ems",
                "gateway": "gw:energy-airlock-dmz",
                "protocols": ["Modbus/TCP L7", "IEC 61850 MMS/GOOSE", "DNP3"],
                "platform": "Digital Substation IED",
                "criticality": 100,
            },
            {
                "id": "ast:energy-historian-tsdb",
                "name": "EMS TimescaleDB / Postgres Historian",
                "address": "lab-historian-pg:5432",
                "zone": "ot-energy-dmz",
                "gateway": "gw:energy-airlock-dmz",
                "protocols": ["PostgreSQL 18", "TimescaleDB Historian"],
                "platform": "PostgreSQL Historian",
                "criticality": 85,
                "read_only": True,
                "historian_engine": "postgres",
            },
            {
                "id": "ast:energy-ews-rdp",
                "name": "Substation Relay Engineering Jumpbox",
                "address": "lab-substation-rtac:2222",
                "zone": "ot-energy-ems",
                "gateway": "gw:energy-airlock-dmz",
                "protocols": ["SSH/SFTP", "RDP (guacd)"],
                "platform": "Linux RTAC EWS",
                "criticality": 90,
            },
        ),
        blueprints=(
            (
                "Energy Level-1 Protection IED (GOOSE Read-Only + Soft-Exit)",
                {
                    "asset_id": "ast:energy-substation-ied",
                    "asset_name": "Substation Protection IED (IEC 61850 / DNP3)",
                    "zone": "ot-energy-ems",
                    "address": "lab-energy-ems:5021",
                    "protocols": ["Modbus/TCP L7", "IEC 61850 MMS/GOOSE", "DNP3"],
                    "criticality": 100,
                    "subjects": ["Operator", "Approver"],
                    "actions": ["connect"],
                    "allow_vendor_guest_share": False,
                    "vault_username": "energy-ied-readonly",
                    "create_vault_secret": "EnergyIed!ReadOnly2026",
                    "approval_mode": "dual_4eyes",
                    "approvers": ["elena", "admin"],
                    "require_ticket": True,
                    "require_step_up_mfa": True,
                    "auto_rotate_after_close": True,
                    "ttl_minutes": 30,
                    "allow_cidrs": ["10.0.0.0/8", "172.16.0.0/12", "127.0.0.1/32"],
                    "ot_soft_exit": True,
                    "blocked_command_patterns": [
                        "goose_trip_bypass",
                        "breaker_trip",
                        "write_single_coil",
                    ],
                    "allow_copy": True,
                    "allow_paste": False,
                    "allow_upload": False,
                    "allow_download": False,
                    "read_only_sis": True,
                    "convert_standing_to_jit": True,
                },
            ),
            (
                "Energy Level-2 EMS Single-Line HMI (Dispatcher Pass)",
                {
                    "asset_id": "ast:energy-ems-hmi",
                    "asset_name": "Energy Substation EMS HMI (Level 2)",
                    "zone": "ot-energy-ems",
                    "address": "lab-energy-ems:8081",
                    "protocols": ["HTTPS OT Proxy", "JSON-SCADA / SVG HMI"],
                    "criticality": 95,
                    "subjects": ["Operator", "Approver"],
                    "actions": ["connect"],
                    "allow_vendor_guest_share": True,
                    "vault_username": "energy-ems-ops",
                    "create_vault_secret": "EnergyEms!Ops2026",
                    "approval_mode": "single_approver",
                    "approvers": ["elena", "admin"],
                    "require_ticket": True,
                    "require_step_up_mfa": True,
                    "auto_rotate_after_close": True,
                    "ttl_minutes": 60,
                    "allow_cidrs": ["10.0.0.0/8", "172.16.0.0/12", "127.0.0.1/32"],
                    "ot_soft_exit": True,
                    "blocked_command_patterns": ["goose_trip_bypass", "breaker_trip"],
                    "allow_copy": True,
                    "allow_paste": False,
                    "allow_upload": False,
                    "allow_download": False,
                    "read_only_sis": False,
                    "convert_standing_to_jit": True,
                },
            ),
            (
                "Energy Level-3 Substation RTAC Jumpbox (Relay Vendor JIT)",
                {
                    "asset_id": "ast:energy-ews-rdp",
                    "asset_name": "Substation Relay Engineering Jumpbox",
                    "zone": "ot-energy-ems",
                    "address": "lab-substation-rtac:2222",
                    "protocols": ["SSH/SFTP", "RDP (guacd)"],
                    "criticality": 90,
                    "subjects": ["Operator", "Approver"],
                    "actions": ["connect", "upload"],
                    "allow_vendor_guest_share": True,
                    "vault_username": "energy-rtac-eng",
                    "create_vault_secret": "EnergyRtac!Eng2026",
                    "approval_mode": "dual_4eyes",
                    "approvers": ["elena", "admin"],
                    "require_ticket": True,
                    "require_step_up_mfa": True,
                    "auto_rotate_after_close": True,
                    "ttl_minutes": 45,
                    "allow_cidrs": ["10.0.0.0/8", "172.16.0.0/12", "127.0.0.1/32"],
                    "ot_soft_exit": True,
                    "blocked_command_patterns": [r"rm\s+-rf", "goose_trip_bypass"],
                    "allow_copy": True,
                    "allow_paste": False,
                    "allow_upload": True,
                    "allow_download": False,
                    "read_only_sis": False,
                    "convert_standing_to_jit": True,
                },
            ),
        ),
        graph_edges=(
            ("ast:energy-ems-hmi", "https-ot-proxy", True),
            ("ast:energy-substation-ied", "iec61850-dnp3-l7", True),
            ("ast:energy-ews-rdp", "ssh-ews+soft-exit", True),
            ("ast:energy-historian-tsdb", "postgres-wire-ro", False),
        ),
        extra_vault_account=("ast:energy-historian-tsdb", "ems-historian-ro", "EnergyHist!Ro2026"),
    ),
    WATER_PACK_ID: _SeedPackSpec(
        pack_id=WATER_PACK_ID,
        name="Municipal Water Treatment Plant (MITRE Aloha + EPANET/WWTP)",
        description=(
            "10,000 L clearwell & chemical dosing digital twin combining MITRE Caldera OT "
            "Aloha flows, OpenPLC Modbus/TCP, BACnet/IP dosing monitor, and Scada-LTS/SVG "
            "Web HMI behind Eigenia Airlock."
        ),
        node_id="node-ot-water-wtp",
        node_name="Municipal Water Treatment Plant",
        ltree_path="eigenia.ot_water_wtp",
        zone="ot-water-wtp",
        dmz_zone="ot-water-dmz",
        gateway_id="gw:water-airlock-dmz",
        gateway_label="Water Utility DMZ Airlock",
        gateway_protocol="HTTPS OT + Modbus L7 + BACnet/IP",
        jit_id="jit:water-wtp-4eyes",
        jit_label="Water Treatment 4-Eyes JIT",
        sentinel_asset_id="ast:water-openplc-modbus",
        assets=(
            {
                "id": "ast:water-wtp-hmi",
                "name": "Water Treatment SCADA HMI (Level 2)",
                "address": "lab-water-wtp:8082",
                "zone": "ot-water-wtp",
                "gateway": "gw:water-airlock-dmz",
                "protocols": ["HTTPS OT Proxy", "MITRE Aloha / Scada-LTS HMI"],
                "platform": "Aloha / Scada-LTS Web HMI",
                "criticality": 95,
                "http_url": "http://lab-water-wtp:8082",
            },
            {
                "id": "ast:water-openplc-modbus",
                "name": "Clearwell Intake & Pump OpenPLC (Level 1)",
                "address": "lab-water-wtp:5022",
                "zone": "ot-water-wtp",
                "gateway": "gw:water-airlock-dmz",
                "protocols": ["Modbus/TCP L7", "OT Wire Guard"],
                "platform": "OpenPLC Water RTU",
                "criticality": 100,
            },
            {
                "id": "ast:water-bacnet-dosing",
                "name": "Chlorine Chemical Dosing Controller (BACnet)",
                "address": "lab-water-wtp:47808",
                "zone": "ot-water-wtp",
                "gateway": "gw:water-airlock-dmz",
                "protocols": ["BACnet/IP", "Chemical Dosing SIS"],
                "platform": "BACnet/IP SIS",
                "criticality": 100,
                "read_only": True,
            },
            {
                "id": "ast:water-ews-ssh",
                "name": "Water Plant Engineering Console (Level 3)",
                "address": "lab-substation-rtac:2222",
                "zone": "ot-water-wtp",
                "gateway": "gw:water-airlock-dmz",
                "protocols": ["SSH/SFTP", "OpenPLC IDE"],
                "platform": "Linux OT EWS",
                "criticality": 90,
            },
        ),
        blueprints=(
            (
                "Water Level-1 OpenPLC Pumps (Dosing Guard + Soft-Exit)",
                {
                    "asset_id": "ast:water-openplc-modbus",
                    "asset_name": "Clearwell Intake & Pump OpenPLC (Level 1)",
                    "zone": "ot-water-wtp",
                    "address": "lab-water-wtp:5022",
                    "protocols": ["Modbus/TCP L7", "OT Wire Guard"],
                    "criticality": 100,
                    "subjects": ["Operator", "Approver"],
                    "actions": ["connect"],
                    "allow_vendor_guest_share": False,
                    "vault_username": "water-plc-ops",
                    "create_vault_secret": "WaterPlc!Safe2026",
                    "approval_mode": "dual_4eyes",
                    "approvers": ["elena", "admin"],
                    "require_ticket": True,
                    "require_step_up_mfa": True,
                    "auto_rotate_after_close": True,
                    "ttl_minutes": 30,
                    "allow_cidrs": ["10.0.0.0/8", "172.16.0.0/12", "127.0.0.1/32"],
                    "ot_soft_exit": True,
                    "blocked_command_patterns": [
                        "chlorine_overdose",
                        "disable_dosing_interlock",
                        "write_single_coil",
                    ],
                    "allow_copy": True,
                    "allow_paste": False,
                    "allow_upload": False,
                    "allow_download": False,
                    "read_only_sis": True,
                    "convert_standing_to_jit": True,
                },
            ),
            (
                "Water Level-2 Treatment HMI (Operator Pass)",
                {
                    "asset_id": "ast:water-wtp-hmi",
                    "asset_name": "Water Treatment SCADA HMI (Level 2)",
                    "zone": "ot-water-wtp",
                    "address": "lab-water-wtp:8082",
                    "protocols": ["HTTPS OT Proxy", "MITRE Aloha / Scada-LTS HMI"],
                    "criticality": 95,
                    "subjects": ["Operator", "Approver"],
                    "actions": ["connect"],
                    "allow_vendor_guest_share": True,
                    "vault_username": "water-hmi-ops",
                    "create_vault_secret": "WaterHmi!Ops2026",
                    "approval_mode": "single_approver",
                    "approvers": ["elena", "admin"],
                    "require_ticket": True,
                    "require_step_up_mfa": True,
                    "auto_rotate_after_close": True,
                    "ttl_minutes": 60,
                    "allow_cidrs": ["10.0.0.0/8", "172.16.0.0/12", "127.0.0.1/32"],
                    "ot_soft_exit": True,
                    "blocked_command_patterns": ["chlorine_overdose", "disable_dosing_interlock"],
                    "allow_copy": True,
                    "allow_paste": False,
                    "allow_upload": False,
                    "allow_download": False,
                    "read_only_sis": False,
                    "convert_standing_to_jit": True,
                },
            ),
            (
                "Water Level-3 Engineering SSH (Vendor Time-Boxed)",
                {
                    "asset_id": "ast:water-ews-ssh",
                    "asset_name": "Water Plant Engineering Console (Level 3)",
                    "zone": "ot-water-wtp",
                    "address": "lab-substation-rtac:2222",
                    "protocols": ["SSH/SFTP", "OpenPLC IDE"],
                    "criticality": 90,
                    "subjects": ["Operator", "Approver"],
                    "actions": ["connect", "upload"],
                    "allow_vendor_guest_share": True,
                    "vault_username": "water-ews-eng",
                    "create_vault_secret": "WaterEws!Eng2026",
                    "approval_mode": "dual_4eyes",
                    "approvers": ["elena", "admin"],
                    "require_ticket": True,
                    "require_step_up_mfa": True,
                    "auto_rotate_after_close": True,
                    "ttl_minutes": 45,
                    "allow_cidrs": ["10.0.0.0/8", "172.16.0.0/12", "127.0.0.1/32"],
                    "ot_soft_exit": True,
                    "blocked_command_patterns": [r"rm\s+-rf", "disable_dosing_interlock"],
                    "allow_copy": True,
                    "allow_paste": False,
                    "allow_upload": True,
                    "allow_download": False,
                    "read_only_sis": False,
                    "convert_standing_to_jit": True,
                },
            ),
        ),
        graph_edges=(
            ("ast:water-wtp-hmi", "https-ot-proxy", True),
            ("ast:water-openplc-modbus", "modbus-l7-readonly", True),
            ("ast:water-bacnet-dosing", "bacnet-sis-ro", False),
            ("ast:water-ews-ssh", "ssh-ews+soft-exit", True),
        ),
        extra_vault_account=("ast:water-bacnet-dosing", "epa-audit-ro", "WaterEpa!Audit2026"),
    ),
    TRANSIT_PACK_ID: _SeedPackSpec(
        pack_id=TRANSIT_PACK_ID,
        name="Metro Rail & OCPP EV Depot (Metro_emulator + CitrineOS)",
        description=(
            "Dual-line Metro rail signaling & turnout interlocking digital twin paired "
            "with an OCPP 2.0.1 electric bus depot CSMS for zero-trust transit vendor access."
        ),
        node_id="node-ot-transit-rail",
        node_name="Metro Rail & OCPP EV Depot",
        ltree_path="eigenia.ot_transit_rail",
        zone="ot-transit-rail",
        dmz_zone="ot-transit-dmz",
        gateway_id="gw:transit-airlock-dmz",
        gateway_label="Transit Operations DMZ Airlock",
        gateway_protocol="HTTPS OT + OCPP 2.0.1 + Rail Modbus",
        jit_id="jit:transit-rail-4eyes",
        jit_label="Transit Signal & CSMS 4-Eyes JIT",
        sentinel_asset_id="ast:transit-rail-plc",
        assets=(
            {
                "id": "ast:transit-metro-hmi",
                "name": "Metro Track & Signal HMI (Level 2)",
                "address": "lab-transit-rail:8083",
                "zone": "ot-transit-rail",
                "gateway": "gw:transit-airlock-dmz",
                "protocols": ["HTTPS OT Proxy", "Metro SCADA HMI"],
                "platform": "Metro Emulator HMI",
                "criticality": 95,
                "http_url": "http://lab-transit-rail:8083",
            },
            {
                "id": "ast:transit-rail-plc",
                "name": "Rail Turnout SW-101 ATP PLC (Level 1)",
                "address": "lab-transit-rail:5023",
                "zone": "ot-transit-rail",
                "gateway": "gw:transit-airlock-dmz",
                "protocols": ["Modbus/TCP L7", "Rail Interlocking ATP"],
                "platform": "Rail Interlocking PLC",
                "criticality": 100,
            },
            {
                "id": "ast:transit-ocpp-csms",
                "name": "Bus Depot CitrineOS OCPP 2.0.1 CSMS",
                "address": "lab-transit-rail:8083",
                "zone": "ot-transit-dmz",
                "gateway": "gw:transit-airlock-dmz",
                "protocols": ["HTTPS OT Proxy", "OCPP 2.0.1 CSMS"],
                "platform": "CitrineOS OCPP 2.0.1",
                "criticality": 85,
                "http_url": "http://lab-transit-rail:8083/api/ocpp/status",
            },
            {
                "id": "ast:transit-ews-rdp",
                "name": "Transit Signal & CSMS EWS (Level 3)",
                "address": "lab-transit-ews:3389",
                "zone": "ot-transit-rail",
                "gateway": "gw:transit-airlock-dmz",
                "protocols": ["RDP (guacd)", "SSH/SFTP"],
                "platform": "Linux XFCE EWS",
                "criticality": 90,
            },
        ),
        blueprints=(
            (
                "Transit Level-1 Rail ATP PLC (Switch Lock + Soft-Exit)",
                {
                    "asset_id": "ast:transit-rail-plc",
                    "asset_name": "Rail Turnout SW-101 ATP PLC (Level 1)",
                    "zone": "ot-transit-rail",
                    "address": "lab-transit-rail:5023",
                    "protocols": ["Modbus/TCP L7", "Rail Interlocking ATP"],
                    "criticality": 100,
                    "subjects": ["Operator", "Approver"],
                    "actions": ["connect"],
                    "allow_vendor_guest_share": False,
                    "vault_username": "rail-atp-readonly",
                    "create_vault_secret": "RailAtp!Safe2026",
                    "approval_mode": "dual_4eyes",
                    "approvers": ["elena", "admin"],
                    "require_ticket": True,
                    "require_step_up_mfa": True,
                    "auto_rotate_after_close": True,
                    "ttl_minutes": 30,
                    "allow_cidrs": ["10.0.0.0/8", "172.16.0.0/12", "127.0.0.1/32"],
                    "ot_soft_exit": True,
                    "blocked_command_patterns": [
                        "switch_reverse_override",
                        "disable_atp_interlock",
                        "write_single_coil",
                    ],
                    "allow_copy": True,
                    "allow_paste": False,
                    "allow_upload": False,
                    "allow_download": False,
                    "read_only_sis": True,
                    "convert_standing_to_jit": True,
                },
            ),
            (
                "Transit Level-2 Metro Signaling HMI (Dispatcher Pass)",
                {
                    "asset_id": "ast:transit-metro-hmi",
                    "asset_name": "Metro Track & Signal HMI (Level 2)",
                    "zone": "ot-transit-rail",
                    "address": "lab-transit-rail:8083",
                    "protocols": ["HTTPS OT Proxy", "Metro SCADA HMI"],
                    "criticality": 95,
                    "subjects": ["Operator", "Approver"],
                    "actions": ["connect"],
                    "allow_vendor_guest_share": True,
                    "vault_username": "transit-hmi-ops",
                    "create_vault_secret": "TransitHmi!Ops2026",
                    "approval_mode": "single_approver",
                    "approvers": ["elena", "admin"],
                    "require_ticket": True,
                    "require_step_up_mfa": True,
                    "auto_rotate_after_close": True,
                    "ttl_minutes": 60,
                    "allow_cidrs": ["10.0.0.0/8", "172.16.0.0/12", "127.0.0.1/32"],
                    "ot_soft_exit": True,
                    "blocked_command_patterns": ["disable_atp_interlock", "emergency_stop_bypass"],
                    "allow_copy": True,
                    "allow_paste": False,
                    "allow_upload": False,
                    "allow_download": False,
                    "read_only_sis": False,
                    "convert_standing_to_jit": True,
                },
            ),
            (
                "Transit Level-3 Signal & Depot EWS (Vendor Time-Boxed)",
                {
                    "asset_id": "ast:transit-ews-rdp",
                    "asset_name": "Transit Signal & CSMS EWS (Level 3)",
                    "zone": "ot-transit-rail",
                    "address": "lab-transit-ews:3389",
                    "protocols": ["RDP (guacd)", "SSH/SFTP"],
                    "criticality": 90,
                    "subjects": ["Operator", "Approver"],
                    "actions": ["connect", "upload"],
                    "allow_vendor_guest_share": True,
                    "vault_username": "transit-ews-eng",
                    "create_vault_secret": "TransitEws!Rdp2026",
                    "approval_mode": "dual_4eyes",
                    "approvers": ["elena", "admin"],
                    "require_ticket": True,
                    "require_step_up_mfa": True,
                    "auto_rotate_after_close": True,
                    "ttl_minutes": 45,
                    "allow_cidrs": ["10.0.0.0/8", "172.16.0.0/12", "127.0.0.1/32"],
                    "ot_soft_exit": True,
                    "blocked_command_patterns": [r"rm\s+-rf", "disable_atp_interlock"],
                    "allow_copy": True,
                    "allow_paste": False,
                    "allow_upload": True,
                    "allow_download": False,
                    "read_only_sis": False,
                    "convert_standing_to_jit": True,
                },
            ),
        ),
        graph_edges=(
            ("ast:transit-metro-hmi", "https-ot-proxy", True),
            ("ast:transit-rail-plc", "modbus-atp-readonly", True),
            ("ast:transit-ocpp-csms", "https-ocpp-csms", True),
            ("ast:transit-ews-rdp", "rdp-guacd+soft-exit", True),
        ),
        extra_vault_account=("ast:transit-ocpp-csms", "ocpp-fleet-ops", "OcppDepot!Ops2026"),
    ),
}


class SeedPackSummaryOut(BaseModel):
    """Metadata describing an optional installable `/graph` evaluation seed pack."""

    id: str
    name: str
    zone: str
    description: str
    asset_count: int
    blueprint_count: int
    installed: bool


class SeedPackApplyOut(BaseModel):
    """Receipt returned after applying an optional `/graph` evaluation seed pack."""

    pack_id: str
    zone: str
    node_id: str
    assets_created: list[str]
    vault_accounts_created: list[str]
    workflow_id: str
    blueprint_ids: list[str]
    graph_nodes_added: int
    graph_edges_added: int
    audit_event_id: str
    already_installed: bool


class SeedPackRemoveOut(BaseModel):
    """Receipt returned after deactivating and cleaning up an evaluation seed pack."""

    pack_id: str
    zone: str
    node_id: str
    assets_removed: list[str]
    graph_nodes_removed: int
    audit_event_id: str
    was_installed: bool


def is_seed_pack_installed(state: AirlockState, pack_id: str) -> bool:
    """Return True when the sentinel asset for *pack_id* exists in ``AssetStore``."""
    spec = _SEED_PACK_SPECS.get(pack_id)
    if spec is None:
        return False
    return state.asset_store.get_asset(spec.sentinel_asset_id) is not None


def count_seed_pack_installed_assets(state: AirlockState, pack_id: str) -> int:
    """Count how many assets belonging to *pack_id* are currently provisioned."""
    spec = _SEED_PACK_SPECS.get(pack_id)
    if spec is None:
        return 0
    return sum(1 for item in spec.assets if state.asset_store.get_asset(item["id"]) is not None)


def list_onboarding_seed_packs(state: AirlockState) -> list[SeedPackSummaryOut]:
    """List optional one-click lab & cyber digital-twin seed packs for `/graph`."""
    return [
        SeedPackSummaryOut(
            id=spec.pack_id,
            name=spec.name,
            zone=spec.zone,
            description=spec.description,
            asset_count=len(spec.assets),
            blueprint_count=len(spec.blueprints),
            installed=is_seed_pack_installed(state, spec.pack_id),
        )
        for spec in _SEED_PACK_SPECS.values()
    ]


def _build_asset_models(spec: _SeedPackSpec) -> list[AssetOut]:
    return [
        AssetOut(
            node_id=spec.node_id,
            **item,
        )
        for item in spec.assets
    ]


def _build_onboarding_drafts(
    spec: _SeedPackSpec, existing_bp_names: dict[str, str]
) -> list[tuple[str, AccessOnboardingDraft]]:
    drafts: list[tuple[str, AccessOnboardingDraft]] = []
    for bp_name, raw in spec.blueprints:
        payload = {
            **raw,
            "blueprint_name": None if bp_name in existing_bp_names else bp_name,
        }
        drafts.append((bp_name, AccessOnboardingDraft(**payload)))
    return drafts


def _wire_pack_graph(state: AirlockState, spec: _SeedPackSpec) -> tuple[int, int]:
    engine = state.graph_engine
    existing_nodes = set(engine.node_ids())
    existing_edges = set(engine._graph.edges())

    if "usr:elena" not in existing_nodes:
        engine.add_entity(
            "usr:elena",
            "user",
            "Elena Vance (OT)",
            zone=spec.zone,
            risk=20,
            protocol="Passkey",
            auth_mode="FIDO2 + TOTP",
        )
    engine.add_entity(
        spec.jit_id,
        "jit",
        spec.jit_label,
        zone=spec.zone,
        risk=75,
        protocol="4-Eyes + Ticket",
        auth_mode="Auto-Rotate + Soft-Exit",
    )
    engine.add_entity(
        spec.gateway_id,
        "gateway",
        spec.gateway_label,
        zone=spec.dmz_zone,
        risk=85,
        protocol=spec.gateway_protocol,
        auth_mode="Single-Use Token",
    )
    for asset in _build_asset_models(spec):
        live_asset = state.asset_store.get_asset(asset.id) or asset
        engine.add_entity(
            live_asset.id,
            "asset",
            live_asset.name,
            zone=live_asset.zone,
            risk=live_asset.criticality,
            protocol=live_asset.protocols[0] if live_asset.protocols else "OT",
            auth_mode="Read-Only SIS Proxy" if live_asset.read_only else "OT Safe-Mode + Vault",
        )

    engine.add_edge(
        "usr:elena",
        spec.jit_id,
        "4-eyes+ticket",
        standing=False,
        requires_mfa=True,
        requires_approval=True,
    )
    engine.add_edge(
        spec.jit_id,
        spec.gateway_id,
        "single-use-token",
        standing=False,
        requires_mfa=True,
        requires_approval=True,
    )
    for target_id, rel, req_appr in spec.graph_edges:
        engine.add_edge(
            spec.gateway_id,
            target_id,
            rel,
            standing=False,
            requires_mfa=True,
            requires_approval=req_appr,
        )

    added_nodes = len(set(engine.node_ids()) - existing_nodes)
    added_edges = len(set(engine._graph.edges()) - existing_edges)
    return added_nodes, added_edges


def rewire_installed_seed_packs(state: AirlockState) -> None:
    """Re-apply Purdue DMZ choke-point edges for every currently installed seed pack."""
    for pack_id, spec in _SEED_PACK_SPECS.items():
        if is_seed_pack_installed(state, pack_id):
            _wire_pack_graph(state, spec)


async def apply_onboarding_seed_pack(
    state: AirlockState, pack_id: str, *, actor: str
) -> SeedPackApplyOut:
    """Install a pre-wired `/graph` lab seed pack through real Airlock stores and ACLs."""
    spec = _SEED_PACK_SPECS.get(pack_id)
    if spec is None:
        raise KeyError(f"Unknown seed pack '{pack_id}'")

    already_installed = is_seed_pack_installed(state, pack_id)

    await state.asset_store.upsert_node(
        AssetTreeNode(
            id=spec.node_id,
            name=spec.node_name,
            path=spec.ltree_path,
            zone=spec.zone,
        )
    )
    assets = _build_asset_models(spec)
    for asset in assets:
        await state.asset_store.create_asset(asset)

    existing_bps = {bp.name: bp.id for bp in list_onboarding_blueprints(state)}
    vault_ids: list[str] = []
    workflow_id = ""
    blueprint_ids: list[str] = []

    for bp_name, draft in _build_onboarding_drafts(spec, existing_bps):
        receipt = await provision_access_path(state, draft, actor=actor)
        if receipt.vault_account_id:
            vault_ids.append(receipt.vault_account_id)
        if receipt.workflow_id:
            workflow_id = receipt.workflow_id
        if receipt.blueprint_id:
            blueprint_ids.append(receipt.blueprint_id)
            existing_bps[bp_name] = receipt.blueprint_id
        elif bp_name in existing_bps:
            blueprint_ids.append(existing_bps[bp_name])

    extra_asset_id, extra_user, extra_secret = spec.extra_vault_account
    extra_acc = await state.vault_store.upsert_account(
        AccountRecordIn(
            asset_id=extra_asset_id,
            username=extra_user,
            secret=extra_secret,
            privileged=False,
            auto_rotate_after_use=False,
        )
    )
    vault_ids.append(extra_acc.id)

    nodes_added, edges_added = _wire_pack_graph(state, spec)
    rewire_installed_seed_packs(state)
    await publish_graph_invalidation(
        state.settings.redis_url,
        reason=f"seed_pack:{pack_id}",
    )

    audit_ev = await state.audit_service.record_event(
        event_category="onboarding_wizard",
        actor=actor,
        zone=spec.zone,
        action="SEED_PACK_APPLIED",
        target=pack_id,
        payload={
            "assets": [a.id for a in assets],
            "vault_accounts": vault_ids,
            "blueprints": blueprint_ids,
            "already_installed": already_installed,
            "seed_ref": f"seed-{uuid.uuid4().hex[:8]}",
        },
    )

    return SeedPackApplyOut(
        pack_id=pack_id,
        zone=spec.zone,
        node_id=spec.node_id,
        assets_created=[a.id for a in assets],
        vault_accounts_created=vault_ids,
        workflow_id=workflow_id,
        blueprint_ids=blueprint_ids,
        graph_nodes_added=nodes_added,
        graph_edges_added=edges_added,
        audit_event_id=audit_ev.id,
        already_installed=already_installed,
    )


async def remove_onboarding_seed_pack(
    state: AirlockState, pack_id: str, *, actor: str
) -> SeedPackRemoveOut:
    """Deactivate and cleanly remove an installed `/graph` virtual lab seed pack."""
    spec = _SEED_PACK_SPECS.get(pack_id)
    if spec is None:
        raise KeyError(f"Unknown seed pack '{pack_id}'")

    was_installed = is_seed_pack_installed(state, pack_id)
    removed_assets: list[str] = []
    for item in spec.assets:
        aid = str(item["id"])
        if await state.asset_store.delete_asset(aid):
            removed_assets.append(aid)
    await state.asset_store.delete_node(spec.node_id)

    graph_targets = [str(item["id"]) for item in spec.assets] + [spec.gateway_id, spec.jit_id]
    removed_nodes = state.graph_engine.remove_entities(graph_targets)
    state.graph_engine.materialize_from_stores(
        asset_store=state.asset_store,
        vault_store=state.vault_store,
        policy_store=state.policy_store,
        workflow_store=state.workflow_store,
    )
    rewire_installed_seed_packs(state)

    await publish_graph_invalidation(
        state.settings.redis_url,
        reason=f"seed_pack_removed:{pack_id}",
    )

    audit_ev = await state.audit_service.record_event(
        event_category="onboarding_wizard",
        actor=actor,
        zone=spec.zone,
        action="SEED_PACK_REMOVED",
        target=pack_id,
        payload={
            "assets_removed": removed_assets,
            "was_installed": was_installed,
        },
    )

    return SeedPackRemoveOut(
        pack_id=pack_id,
        zone=spec.zone,
        node_id=spec.node_id,
        assets_removed=removed_assets,
        graph_nodes_removed=removed_nodes,
        audit_event_id=audit_ev.id,
        was_installed=was_installed,
    )
