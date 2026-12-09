"""Optional pre-wired `/graph` lab & digital-twin onboarding seed packs.

Keeps built-in ``onepam.packs.loader.BUILTIN_PACK_IDS`` unchanged while providing
on-demand installation of rich virtual labs (such as the 100% Dockerized
GRFICSv3 Chemical Plant Purdue 3/2/1/0 + Malcolm Forensics zone) through the
real Airlock control-plane stores, policies, workflows, blueprints, and graph.
"""

from __future__ import annotations

import uuid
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


def list_onboarding_seed_packs(state: AirlockState) -> list[SeedPackSummaryOut]:
    """List optional one-click lab & cyber digital-twin seed packs for `/graph`."""
    installed = state.asset_store.get_asset("ast:grfics-openplc") is not None
    return [
        SeedPackSummaryOut(
            id=GRFICS_PACK_ID,
            name="GRFICSv3 Chemical Plant (Purdue 3/2/1/0 + Malcolm)",
            zone=GRFICS_ZONE,
            description=(
                "100% Dockerized Purdue Chemical Reactor digital twin (OpenPLC Modbus/TCP L7, "
                "Reactor/FUXA HMI Level 2, XFCE RDP EWS Level 3, and Malcolm OT Forensics "
                "Level 3.5) with 3 repeatable onboarding blueprints and guarded JIT access edges."
            ),
            asset_count=len(GRFICS_ASSET_IDS),
            blueprint_count=3,
            installed=installed,
        )
    ]


def _grfics_asset_specs() -> list[AssetOut]:
    """Build the 4 Purdue 3/2/1/0 assets for the GRFICSv3 Chemical Plant zone."""
    return [
        AssetOut(
            id="ast:grfics-openplc",
            node_id=GRFICS_NODE_ID,
            name="GRFICSv3 Reactor OpenPLC (Level 1)",
            address="grfics-chemical-plc:5020",
            zone=GRFICS_ZONE,
            gateway=GRFICS_GATEWAY_ID,
            protocols=["Modbus/TCP L7", "OT Wire Guard"],
            platform="OpenPLC Linux",
            criticality=100,
        ),
        AssetOut(
            id="ast:grfics-scada-hmi",
            node_id=GRFICS_NODE_ID,
            name="GRFICSv3 Reactor HMI (Level 2)",
            address="grfics-chemical-plc:8080",
            zone=GRFICS_ZONE,
            gateway=GRFICS_GATEWAY_ID,
            protocols=["HTTPS OT Proxy", "FUXA HMI"],
            platform="FUXA / React SCADA",
            criticality=95,
            http_url="http://grfics-chemical-plc:8080",
        ),
        AssetOut(
            id="ast:grfics-ews",
            node_id=GRFICS_NODE_ID,
            name="GRFICSv3 Chemical EWS (Level 3)",
            address="grfics-ews-rdp:3389",
            zone=GRFICS_ZONE,
            gateway=GRFICS_GATEWAY_ID,
            protocols=["RDP (guacd)", "SSH/SFTP"],
            platform="Linux XFCE EWS",
            criticality=90,
        ),
        AssetOut(
            id="ast:grfics-malcolm-soc",
            node_id=GRFICS_NODE_ID,
            name="Malcolm OT Forensics & Zeek (Level 3.5)",
            address="host.docker.internal:443",
            zone=GRFICS_DMZ_ZONE,
            gateway=GRFICS_GATEWAY_ID,
            protocols=["HTTPS OT Proxy", "OpenSearch/Arkime"],
            platform="Malcolm/Zeek",
            criticality=80,
            read_only=True,
            http_url="https://host.docker.internal:443",
        ),
    ]


def _grfics_onboarding_drafts(
    existing_bp_names: dict[str, str],
) -> list[tuple[str, AccessOnboardingDraft]]:
    """Build real onboarding drafts for the 3 operational GRFICSv3 plant tiers."""
    specs: list[tuple[str, dict[str, Any]]] = [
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
    ]
    drafts: list[tuple[str, AccessOnboardingDraft]] = []
    for bp_name, raw in specs:
        payload = {
            **raw,
            "blueprint_name": None if bp_name in existing_bp_names else bp_name,
        }
        drafts.append((bp_name, AccessOnboardingDraft(**payload)))
    return drafts


def _wire_grfics_purdue_graph(state: AirlockState) -> tuple[int, int]:
    """Wire guarded Purdue 3.5 DMZ -> Level 3/2/1/SOC nodes and JIT edges into AccessGraphEngine."""
    engine = state.graph_engine
    existing_nodes = set(engine._graph.nodes())
    existing_edges = set(engine._graph.edges())

    if "usr:elena" not in existing_nodes:
        engine.add_entity(
            "usr:elena",
            "user",
            "Elena Vance (OT)",
            zone=GRFICS_ZONE,
            risk=20,
            protocol="Passkey",
            auth_mode="FIDO2 + TOTP",
        )
    engine.add_entity(
        GRFICS_JIT_ID,
        "jit",
        "GRFICSv3 4-Eyes Chemical JIT",
        zone=GRFICS_ZONE,
        risk=75,
        protocol="4-Eyes + Ticket",
        auth_mode="Auto-Rotate + Soft-Exit",
    )
    engine.add_entity(
        GRFICS_GATEWAY_ID,
        "gateway",
        "GRFICSv3 Purdue DMZ Airlock",
        zone=GRFICS_DMZ_ZONE,
        risk=85,
        protocol="RDP + HTTPS OT + Modbus L7",
        auth_mode="Single-Use Token",
    )
    for asset in _grfics_asset_specs():
        engine.add_entity(
            asset.id,
            "asset",
            asset.name,
            zone=asset.zone,
            risk=asset.criticality,
            protocol=asset.protocols[0] if asset.protocols else "OT",
            auth_mode="OT Safe-Mode + Vault" if not asset.read_only else "Read-Only SOC Proxy",
        )

    edge_specs: list[tuple[str, str, str, bool]] = [
        ("usr:elena", GRFICS_JIT_ID, "4-eyes+ticket", True),
        (GRFICS_JIT_ID, GRFICS_GATEWAY_ID, "single-use-token", True),
        (GRFICS_GATEWAY_ID, "ast:grfics-ews", "rdp-guacd+soft-exit", True),
        (GRFICS_GATEWAY_ID, "ast:grfics-scada-hmi", "https-ot-proxy", True),
        (GRFICS_GATEWAY_ID, "ast:grfics-openplc", "modbus-l7-readonly", True),
        (GRFICS_GATEWAY_ID, "ast:grfics-malcolm-soc", "https-forensics-ro", False),
    ]
    for src, tgt, rel, req_appr in edge_specs:
        engine.add_edge(
            src,
            tgt,
            rel,
            standing=False,
            requires_mfa=True,
            requires_approval=req_appr,
        )

    added_nodes = len(set(engine._graph.nodes()) - existing_nodes)
    added_edges = len(set(engine._graph.edges()) - existing_edges)
    return added_nodes, added_edges


async def apply_onboarding_seed_pack(
    state: AirlockState, pack_id: str, *, actor: str
) -> SeedPackApplyOut:
    """Install a pre-wired `/graph` lab seed pack through real Airlock stores and ACLs."""
    if pack_id != GRFICS_PACK_ID:
        raise KeyError(f"Unknown seed pack '{pack_id}'")

    already_installed = state.asset_store.get_asset("ast:grfics-openplc") is not None

    # 1. Ensure organizational ltree node and all 4 Purdue assets exist
    await state.asset_store.upsert_node(
        AssetTreeNode(
            id=GRFICS_NODE_ID,
            name="GRFICSv3 Chemical Plant",
            path="eigenia.ot_grfics_plant",
            zone=GRFICS_ZONE,
        )
    )
    assets = _grfics_asset_specs()
    for asset in assets:
        await state.asset_store.create_asset(asset)

    # 2. Provision real policies, Vault accounts, 4-stage workflows, and repeatable blueprints
    existing_bps = {bp.name: bp.id for bp in list_onboarding_blueprints(state)}
    vault_ids: list[str] = []
    workflow_id = ""
    blueprint_ids: list[str] = []

    for bp_name, draft in _grfics_onboarding_drafts(existing_bps):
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

    # 3. Ensure Malcolm SOC read-only Vault account exists cleanly
    malcolm_acc = await state.vault_store.upsert_account(
        AccountRecordIn(
            asset_id="ast:grfics-malcolm-soc",
            username="malcolm-analyst",
            secret="Malcolm!Analyst2026",
            privileged=False,
            auto_rotate_after_use=False,
        )
    )
    vault_ids.append(malcolm_acc.id)

    # 4. Wire Purdue 3.5 DMZ choke-point graph topology (re-applied after store materialization)
    nodes_added, edges_added = _wire_grfics_purdue_graph(state)
    await publish_graph_invalidation(
        state.settings.redis_url,
        reason=f"seed_pack:{pack_id}",
    )

    # 5. Record immutable hash-chained audit proof
    audit_ev = await state.audit_service.record_event(
        event_category="onboarding_wizard",
        actor=actor,
        zone=GRFICS_ZONE,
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
        zone=GRFICS_ZONE,
        node_id=GRFICS_NODE_ID,
        assets_created=[a.id for a in assets],
        vault_accounts_created=vault_ids,
        workflow_id=workflow_id,
        blueprint_ids=blueprint_ids,
        graph_nodes_added=nodes_added,
        graph_edges_added=edges_added,
        audit_event_id=audit_ev.id,
        already_installed=already_installed,
    )
