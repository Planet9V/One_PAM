"""AI-assisted, real-wiring Access Onboarding Wizard & 6-Gate Live Path Verifier.

Every action in this module drives the real control-plane stores on ``AirlockState``:
``AssetStore``, ``VaultAccountStore``, ``PolicyStore``, ``WorkflowStore``,
``AccessGraphEngine``, ``NotificationService``, ``SessionGuardStateMachine``, and
``AuditChainService``. Nothing is simulated or bypassed.
"""

from __future__ import annotations

import asyncio
import json
import re
import uuid
from datetime import UTC, datetime
from typing import Any, Literal
from urllib.parse import urlparse

from pydantic import BaseModel, Field

from onepam.accounts.vault import AccountRecordIn
from onepam.ai.llm_client import LLMProviderConfig, UniversalLLMClient
from onepam.assets.store import AssetOut, AssetTreeNode
from onepam.auth.rbac import has_permission
from onepam.core.logging import get_logger
from onepam.core.state import AirlockState
from onepam.graph.sync import publish_graph_invalidation
from onepam.policies.models import (
    AssetAccessACL,
    AssetPermissionRule,
    ClipboardACL,
    CommandFilterACL,
    FileTransferACL,
    LoginACL,
)
from onepam.sentinel.session_guard import SessionGuardStateMachine, is_ot_zone
from onepam.workflows.models import WorkflowDefinition

_logger = get_logger(__name__)

ApprovalMode = Literal["auto", "single_approver", "dual_4eyes", "break_glass"]


class OnboardingGapItem(BaseModel):
    """Single security or operational gap detected for an asset on the graph."""

    check: str
    status: Literal["ok", "missing", "warning"]
    detail: str


class AccessOnboardingDraft(BaseModel):
    """Editable access provisioning configuration driving real stores and ACLs."""

    asset_id: str = Field(min_length=1, max_length=120)
    asset_name: str = Field(min_length=1, max_length=160)
    zone: str = Field(min_length=1, max_length=64)
    address: str = Field(default="10.20.4.15:22", max_length=200)
    protocols: list[str] = Field(default_factory=lambda: ["HTTPS OT", "SSH/SFTP"])
    criticality: int = Field(default=85, ge=0, le=100)
    subjects: list[str] = Field(default_factory=lambda: ["Operator"])
    actions: list[str] = Field(default_factory=lambda: ["connect", "download"])
    allow_vendor_guest_share: bool = True
    vault_username: str = Field(default="airlock-ops", min_length=1, max_length=64)
    create_vault_secret: str | None = Field(default=None, max_length=256)
    approval_mode: ApprovalMode = "dual_4eyes"
    approvers: list[str] = Field(default_factory=lambda: ["elena", "admin"])
    require_ticket: bool = True
    require_step_up_mfa: bool = True
    auto_rotate_after_close: bool = True
    ttl_minutes: int = Field(default=45, ge=5, le=1440)
    allow_cidrs: list[str] = Field(default_factory=lambda: ["10.0.0.0/8", "127.0.0.1/32"])
    utc_hour_start: int = Field(default=0, ge=0, le=23)
    utc_hour_end: int = Field(default=23, ge=0, le=23)
    ot_soft_exit: bool = True
    blocked_command_patterns: list[str] = Field(
        default_factory=lambda: ["breaker_trip", "rtac_reset", r"rm\s+-rf", r"DROP\s+TABLE"]
    )
    allow_copy: bool = True
    allow_paste: bool = False
    allow_upload: bool = True
    allow_download: bool = False
    read_only_sis: bool = False
    convert_standing_to_jit: bool = True
    blueprint_name: str | None = Field(default=None, max_length=100)


class AccessOnboardingRecommendIn(BaseModel):
    """Request payload for right-clicking a graph node to model safe access."""

    node_id: str = Field(min_length=1, max_length=120)
    asset_id: str | None = Field(default=None, max_length=120)
    persona: str = Field(default="controls_engineer", max_length=64)
    preset: str | None = Field(default=None, max_length=64)
    use_ai: bool = True


class AccessOnboardingRecommendOut(BaseModel):
    """Real posture analysis, recommended configuration, and available directory choices."""

    node_id: str
    asset_id: str
    asset_name: str
    zone: str
    gaps: list[OnboardingGapItem]
    draft: AccessOnboardingDraft
    ai_used: bool
    rationale: str
    presets: list[dict[str, str]]
    existing_vault_accounts: list[dict[str, object]]
    existing_workflows: list[dict[str, object]]
    available_approvers: list[str]


class ProvisionAccessPathOut(BaseModel):
    """Receipt detailing every real control-plane object created or updated."""

    provisioned: bool
    asset_id: str
    zone: str
    workflow_id: str
    created_policy_ids: dict[str, object]
    vault_account_id: str | None
    converted_standing_edges: int
    blueprint_id: str | None
    audit_event_ids: list[str]
    steps: list[dict[str, str]]


class TestAccessPathIn(BaseModel):
    """Inputs for running the live 6-gate end-to-end access readiness check."""

    asset_id: str = Field(min_length=1, max_length=120)
    zone: str | None = Field(default=None, max_length=64)
    test_subject: str = Field(default="Operator", max_length=64)
    test_source_ip: str = Field(default="10.10.1.50", max_length=64)
    test_command: str = Field(default="breaker_trip", max_length=256)
    send_test_email: bool = False
    test_email_recipient: str | None = Field(default=None, max_length=254)


class TestGateResult(BaseModel):
    """Single real verification gate outcome."""

    gate_id: str
    title: str
    passed: bool
    status: Literal["pass", "warn", "fail"]
    detail: str
    evidence: dict[str, Any] = Field(default_factory=dict)


class TestAccessPathOut(BaseModel):
    """Complete 6-gate production readiness report with signed audit reference."""

    asset_id: str
    asset_name: str
    zone: str
    overall_ready: bool
    passed_count: int
    total_count: int
    gates: list[TestGateResult]
    audit_chain_verified: bool
    certificate_id: str
    tested_at: str


class OnboardingBlueprintOut(BaseModel):
    """Saved repeatable access-onboarding blueprint derived from a real configuration."""

    id: str
    name: str
    description: str
    sector_pack: str
    draft: AccessOnboardingDraft
    created_at: str


ONBOARDING_PRESETS: list[dict[str, str]] = [
    {
        "id": "electric_coop_cip",
        "label": "Electric Co-op Substation (NERC CIP-005 / 010)",
        "summary": (
            "4-eyes approval, ticket required, OT Soft-Exit Freeze, SFTP CDR, post-close rotation."
        ),
    },
    {
        "id": "manufacturing_iec62443",
        "label": "Manufacturing HMI / Safety SIS (IEC 62443)",
        "summary": (
            "Step-up MFA, paste disabled, blocked PLC wipe commands, optional SIS read-only lock."
        ),
    },
    {
        "id": "vendor_guest_airlock",
        "label": "External Vendor Time-Boxed Pass (Zero VPN)",
        "summary": (
            "Single-use /share pass, 1-approver or 4-eyes, download disabled, auto-rotate on exit."
        ),
    },
    {
        "id": "break_glass_emergency",
        "label": "2:00 AM Break-Glass Contingency",
        "summary": (
            "Fast emergency escalation with mandatory ticket post-audit and immediate rotation."
        ),
    },
]


def _slug_id(value: str) -> str:
    cleaned = re.sub(r"[^a-z0-9-]+", "-", value.lower()).strip("-")
    return cleaned[:48] or "asset"


def _blueprint_store(state: AirlockState) -> dict[str, OnboardingBlueprintOut]:
    store = getattr(state, "onboarding_blueprints", None)
    if store is None:
        store = {}
        state.onboarding_blueprints = store  # type: ignore[attr-defined]
    return store


def _resolve_asset_context(
    state: AirlockState, node_id: str, explicit_asset_id: str | None = None
) -> tuple[AssetOut | None, dict[str, Any]]:
    """Resolve matching ``AssetOut`` and graph node attributes from ``node_id``."""
    assets = state.asset_store.list_assets()
    candidates = [explicit_asset_id, node_id]
    for cand in candidates:
        if not cand:
            continue
        for asset in assets:
            if asset.id == cand or cand.endswith(asset.id):
                return asset, {}
    suffix = node_id.split(":", 1)[-1] if ":" in node_id else node_id
    for asset in assets:
        if suffix and (asset.id.endswith(suffix) or suffix in asset.id):
            return asset, {}

    raw_graph = state.graph_engine.to_react_flow()
    for node in raw_graph.get("nodes", []):
        if node.get("id") == node_id:
            data = node.get("data", {})
            if isinstance(data, dict):
                return None, data
    return None, {"label": node_id, "zone": "ot-scada", "risk": 85, "protocol": "HTTPS OT"}


def _build_default_draft(
    *,
    node_id: str,
    asset: AssetOut | None,
    node_meta: dict[str, Any],
    preset: str | None,
    available_approvers: list[str],
    existing_vault: list[dict[str, object]],
) -> AccessOnboardingDraft:
    """Create a deterministic, safety-first baseline draft matching the target's zone."""
    asset_id = asset.id if asset else (node_id if ":" in node_id else f"ast:{_slug_id(node_id)}")
    asset_name = asset.name if asset else str(node_meta.get("label") or asset_id)
    zone = asset.zone if asset else str(node_meta.get("zone") or "ot-scada")
    address = asset.address if asset else "10.20.4.15:443"
    proto_raw = asset.protocols if asset else [str(node_meta.get("protocol") or "HTTPS OT")]
    protocols = [p for p in proto_raw if p] or ["SSH/SFTP"]
    criticality = asset.criticality if asset else int(node_meta.get("risk") or 85)
    ot = is_ot_zone(zone) or criticality >= 75

    preset_key = (preset or ("electric_coop_cip" if ot else "vendor_guest_airlock")).strip()
    approval_mode: ApprovalMode = "dual_4eyes" if ot else "single_approver"
    require_ticket = True
    require_step_up_mfa = True
    auto_rotate = True
    ttl_minutes = 45 if ot else 60
    allow_paste = False
    allow_download = False
    allow_vendor_share = True
    read_only_sis = bool(asset.read_only) if asset else ("sis" in zone.lower())
    blocked_cmds = [
        "breaker_trip",
        "rtac_reset",
        r"rm\s+-rf",
        r"DROP\s+TABLE",
        "modbus_write_coil",
    ]
    subjects = ["Operator"]

    if preset_key == "manufacturing_iec62443":
        approval_mode = "dual_4eyes"
        blocked_cmds = ["plc_halt", "ladder_clear", r"DROP\s+TABLE", r"rm\s+-rf"]
        ttl_minutes = 30
    elif preset_key == "vendor_guest_airlock":
        approval_mode = "dual_4eyes" if ot else "single_approver"
        subjects = ["Operator", "VendorGuest"]
        allow_vendor_share = True
        allow_download = False
        allow_paste = False
        ttl_minutes = 45
    elif preset_key == "break_glass_emergency":
        approval_mode = "break_glass"
        require_ticket = False
        ttl_minutes = 30
        auto_rotate = True

    vault_user = (
        str(existing_vault[0]["username"])
        if existing_vault
        else ("airlock-ops" if any("ssh" in p.lower() for p in protocols) else "hmi-svc")
    )
    approvers = available_approvers[:2] or ["elena", "admin"]

    return AccessOnboardingDraft(
        asset_id=asset_id,
        asset_name=asset_name,
        zone=zone,
        address=address,
        protocols=protocols,
        criticality=criticality,
        subjects=subjects,
        actions=["connect", "upload"] if not read_only_sis else ["connect"],
        allow_vendor_guest_share=allow_vendor_share,
        vault_username=vault_user,
        approval_mode=approval_mode,
        approvers=approvers,
        require_ticket=require_ticket,
        require_step_up_mfa=require_step_up_mfa,
        auto_rotate_after_close=auto_rotate,
        ttl_minutes=ttl_minutes,
        allow_cidrs=["10.0.0.0/8", "172.16.0.0/12", "127.0.0.1/32"],
        utc_hour_start=0,
        utc_hour_end=23,
        ot_soft_exit=ot,
        blocked_command_patterns=blocked_cmds,
        allow_copy=True,
        allow_paste=allow_paste,
        allow_upload=not read_only_sis,
        allow_download=allow_download,
        read_only_sis=read_only_sis,
        convert_standing_to_jit=True,
    )


async def _maybe_ai_enrich_recommendation(
    state: AirlockState, draft: AccessOnboardingDraft
) -> tuple[bool, str]:
    """Use configured Ollama/OpenRouter LLM for concise OT rationale with safe fallback."""
    ticket_mode = "required" if draft.require_ticket else "optional"
    mfa_mode = "on" if draft.require_step_up_mfa else "off"
    soft_mode = "enabled" if draft.ot_soft_exit else "disabled"
    fallback = (
        f"Modeled {draft.approval_mode} JIT access for '{draft.asset_name}' in zone '{draft.zone}' "
        f"(criticality {draft.criticality}/100): ticket={ticket_mode}, MFA step-up={mfa_mode}, "
        f"OT Soft-Exit={soft_mode}, and {len(draft.blocked_command_patterns)} command guardrails."
    )
    llm_url = (state.settings.llm_base_url or "").strip()
    llm_provider = (getattr(state.settings, "llm_provider", "ollama") or "ollama").strip()
    if not llm_url or llm_provider == "disabled":
        return False, fallback

    prompt = (
        "You are an OT Privileged Access architect. Respond with strict JSON containing keys "
        '"rationale" (max 2 concise sentences) and "extra_blocked_commands" '
        "(list of 0-2 strings).\n"
        f"Asset: {draft.asset_name} ({draft.asset_id}), zone={draft.zone}, "
        f"protocols={draft.protocols}, criticality={draft.criticality}, mode={draft.approval_mode}."
    )
    try:
        cfg = LLMProviderConfig(
            provider=llm_provider,
            base_url=llm_url,
            model=state.settings.llm_model,
            api_key=state.settings.llm_api_key,
            timeout_seconds=3.5,
        )
        client = UniversalLLMClient()
        res = await client.complete_json(
            config=cfg, system_prompt="OT PAM Architect", user_prompt=prompt
        )
        parsed = res.parsed_json or json.loads(res.content)
        rationale = str(parsed.get("rationale") or "").strip()
        extras = parsed.get("extra_blocked_commands") or []
        if isinstance(extras, list):
            for pat in extras[:2]:
                text = str(pat).strip()
                if text and text not in draft.blocked_command_patterns:
                    draft.blocked_command_patterns.append(text)
        if rationale:
            return True, rationale
    except Exception as exc:  # noqa: BLE001
        _logger.debug(f"[onboarding-wizard] AI rationale skipped (using deterministic): {exc}")
    return False, fallback


def _collect_posture_gaps(
    state: AirlockState,
    *,
    node_id: str,
    asset: AssetOut | None,
    zone: str,
    vault_accounts: list[dict[str, object]],
    workflows: list[dict[str, object]],
) -> list[OnboardingGapItem]:
    """Compute real live readiness gaps across Asset, Vault, Graph, Policy, Workflow, and Email."""
    gaps: list[OnboardingGapItem] = []
    if asset is None:
        gaps.append(
            OnboardingGapItem(
                check="asset_registered",
                status="missing",
                detail="Graph node is not yet registered in AssetStore; Provision will create it.",
            )
        )
    else:
        gaps.append(
            OnboardingGapItem(
                check="asset_registered",
                status="ok",
                detail=(
                    f"Registered as {asset.id} ({', '.join(asset.protocols) or asset.platform})."
                ),
            )
        )

    gaps.append(
        OnboardingGapItem(
            check="vault_credential",
            status="ok" if vault_accounts else "missing",
            detail=(
                f"{len(vault_accounts)} envelope-encrypted vault credential(s) bound."
                if vault_accounts
                else "No vaulted account found; provide an initial secret in Step 2 or vault later."
            ),
        )
    )

    flow = state.graph_engine.to_react_flow()
    standing_in = [
        e
        for e in flow.get("edges", [])
        if e.get("target") == node_id and e.get("animated") is False
    ]
    gaps.append(
        OnboardingGapItem(
            check="standing_privilege",
            status="warning" if standing_in else "ok",
            detail=(
                f"{len(standing_in)} standing path(s) reach this target; recommend JIT conversion."
                if standing_in
                else "No raw standing privilege edges reaching target."
            ),
        )
    )

    has_access_acl = any(
        acl.enabled and (acl.zone == zone or acl.zone == "*")
        for acl in state.policy_store.access_acls.values()
    )
    gaps.append(
        OnboardingGapItem(
            check="access_policy",
            status="ok" if has_access_acl else "missing",
            detail=(
                f"Active AssetAccessACL covers zone '{zone}'."
                if has_access_acl
                else f"No dedicated AssetAccessACL rule found for zone '{zone}'."
            ),
        )
    )

    zone_wf = [w for w in workflows if w.get("zone") == zone]
    gaps.append(
        OnboardingGapItem(
            check="approval_workflow",
            status="ok" if zone_wf else "missing",
            detail=(
                f"Workflow '{zone_wf[0]['name']}' active for zone '{zone}'."
                if zone_wf
                else f"No zone-specific approval workflow for '{zone}' (Provision creates one)."
            ),
        )
    )

    email_provider = (
        getattr(state.notification_service, "provider", "disabled")
        if state.notification_service is not None
        else "disabled"
    )
    gaps.append(
        OnboardingGapItem(
            check="email_notifications",
            status="ok" if email_provider != "disabled" else "warning",
            detail=(
                f"Outbound Email Bus active ({email_provider})."
                if email_provider != "disabled"
                else ("Email Bus disabled; approvals notify in-app/ChatOps until SMTP/Resend set.")
            ),
        )
    )
    return gaps


async def recommend_access_onboarding(
    state: AirlockState, payload: AccessOnboardingRecommendIn
) -> AccessOnboardingRecommendOut:
    """Analyze live control-plane state for a graph node and propose an onboarding model."""
    asset, node_meta = _resolve_asset_context(state, payload.node_id, payload.asset_id)
    target_asset_id = (
        asset.id
        if asset
        else (
            payload.asset_id
            or (payload.node_id if ":" in payload.node_id else f"ast:{_slug_id(payload.node_id)}")
        )
    )
    target_zone = asset.zone if asset else str(node_meta.get("zone") or "ot-scada")

    all_accounts = await state.vault_store.list_accounts_async(asset_id=target_asset_id)
    vault_list: list[dict[str, object]] = [
        {"id": acc.id, "username": acc.username, "vault_backend": acc.vault_backend}
        for acc in all_accounts
    ]
    workflows = [
        {
            "id": wf.id,
            "name": wf.name,
            "zone": wf.zone,
            "ttl_minutes": wf.ttl_minutes,
            "require_dual_approval": wf.require_dual_approval,
        }
        for wf in state.workflow_store.list_workflows()
    ]
    all_users = await state.auth_store.list_users()
    approvers = [u.username for u in all_users if u.role in {"SystemAdmin", "Approver"}] or [
        "elena",
        "admin",
    ]

    draft = _build_default_draft(
        node_id=payload.node_id,
        asset=asset,
        node_meta=node_meta,
        preset=payload.preset,
        available_approvers=approvers,
        existing_vault=vault_list,
    )
    gaps = _collect_posture_gaps(
        state,
        node_id=payload.node_id,
        asset=asset,
        zone=target_zone,
        vault_accounts=vault_list,
        workflows=workflows,
    )
    ai_used, rationale = (
        await _maybe_ai_enrich_recommendation(state, draft)
        if payload.use_ai
        else (
            False,
            f"Deterministic OT blueprint modeled for '{draft.asset_name}' in '{draft.zone}'.",
        )
    )
    return AccessOnboardingRecommendOut(
        node_id=payload.node_id,
        asset_id=target_asset_id,
        asset_name=draft.asset_name,
        zone=draft.zone,
        gaps=gaps,
        draft=draft,
        ai_used=ai_used,
        rationale=rationale,
        presets=ONBOARDING_PRESETS,
        existing_vault_accounts=vault_list,
        existing_workflows=workflows,
        available_approvers=approvers,
    )


async def provision_access_path(
    state: AirlockState, draft: AccessOnboardingDraft, *, actor: str
) -> ProvisionAccessPathOut:
    """Apply an onboarding draft into AssetStore, Vault, 6 Policy ACLs, Workflows, and Graph."""
    slug = _slug_id(draft.asset_id)
    steps: list[dict[str, str]] = []
    audit_ids: list[str] = []

    # 1. Ensure asset exists in AssetStore
    existing = state.asset_store.get_asset(draft.asset_id)
    if existing is None:
        node_id = f"node-wiz-{slug}"
        if state.asset_store.get_node(node_id) is None:
            safe_path = (
                f"eigenia.{re.sub(r'[^a-z0-9_]+', '_', draft.zone.lower()).strip('_') or 'ot'}"
            )
            if safe_path != "eigenia":
                with_node = AssetTreeNode(
                    id=node_id,
                    name=f"{draft.zone} Zone",
                    path=safe_path,
                    zone=draft.zone,
                )
                try:
                    await state.asset_store.upsert_node(with_node)
                except ValueError:
                    node_id = "node-root"
        created_asset = AssetOut(
            id=draft.asset_id,
            node_id=node_id if state.asset_store.get_node(node_id) else "node-root",
            name=draft.asset_name,
            address=draft.address,
            zone=draft.zone,
            gateway="airlock-native-gw",
            protocols=draft.protocols,
            platform="OT/SCADA Target",
            criticality=draft.criticality,
            read_only=draft.read_only_sis,
            http_url=f"http://{draft.address}" if "HTTPS" in " ".join(draft.protocols) else "",
        )
        await state.asset_store.create_asset(created_asset)
        steps.append(
            {"step": "asset", "detail": f"Registered asset '{draft.asset_id}' in '{draft.zone}'."}
        )
    else:
        steps.append(
            {
                "step": "asset",
                "detail": f"Verified existing asset '{existing.id}' in '{existing.zone}'.",
            }
        )

    # 2. Optional Vault account creation / secret storage
    vault_account_id: str | None = None
    if draft.create_vault_secret and draft.create_vault_secret.strip():
        acc = await state.vault_store.upsert_account(
            AccountRecordIn(
                asset_id=draft.asset_id,
                username=draft.vault_username,
                secret=draft.create_vault_secret.strip(),
                privileged=True,
                auto_rotate_after_use=draft.auto_rotate_after_close,
            )
        )
        vault_account_id = acc.id
        steps.append({"step": "vault", "detail": f"Encrypted vaulted credential '{acc.id}'."})

    # 3. Upsert all relevant Policy ACL engines cleanly
    actions = list(dict.fromkeys(draft.actions or ["connect"]))
    if draft.allow_vendor_guest_share and "share" not in actions:
        actions.append("share")
    perm_ids: list[str] = []
    for subj in dict.fromkeys(draft.subjects or ["Operator"]):
        pid = f"wiz-perm-{slug}-{_slug_id(subj)}"
        await state.policy_store.upsert_asset_permission(
            AssetPermissionRule(
                id=pid,
                subject=subj,
                ltree_prefix="eigenia",
                asset_id=draft.asset_id,
                actions=actions,
                enabled=True,
            )
        )
        perm_ids.append(pid)

    access_id = f"wiz-access-{slug}"
    await state.policy_store.upsert_access_acl(
        AssetAccessACL(
            id=access_id,
            name=f"{draft.asset_name} Access Control",
            zone=draft.zone,
            require_ticket=draft.require_ticket,
            require_step_up_mfa=draft.require_step_up_mfa,
            require_dual_approval=(draft.approval_mode == "dual_4eyes"),
            auto_rotate_after_close=draft.auto_rotate_after_close,
            enabled=True,
        )
    )

    login_id = f"wiz-login-{slug}"
    await state.policy_store.upsert_login_acl(
        LoginACL(
            id=login_id,
            name=f"{draft.asset_name} CIDR & Window",
            zone=draft.zone,
            allow_cidrs=draft.allow_cidrs or ["0.0.0.0/0"],
            utc_hour_start=draft.utc_hour_start,
            utc_hour_end=draft.utc_hour_end,
            enabled=True,
        )
    )

    cmd_ids: list[str] = []
    for idx, pattern in enumerate(draft.blocked_command_patterns):
        clean_pat = pattern.strip()
        if not clean_pat:
            continue
        cid = f"wiz-cmd-{slug}-{idx + 1}"
        await state.policy_store.upsert_command_acl(
            CommandFilterACL(
                id=cid,
                name=f"{draft.asset_name} Guard #{idx + 1}",
                zone=draft.zone,
                pattern=clean_pat,
                decision="deny",
                priority=10 + idx,
                enabled=True,
            )
        )
        cmd_ids.append(cid)

    clip_id = f"wiz-clip-{slug}"
    await state.policy_store.upsert_clipboard_acl(
        ClipboardACL(
            id=clip_id,
            name=f"{draft.asset_name} Clipboard",
            zone=draft.zone,
            allow_copy=draft.allow_copy,
            allow_paste=draft.allow_paste,
            enabled=True,
        )
    )

    file_id = f"wiz-file-{slug}"
    await state.policy_store.upsert_file_acl(
        FileTransferACL(
            id=file_id,
            name=f"{draft.asset_name} SFTP Transfer",
            zone=draft.zone,
            allow_upload=draft.allow_upload and not draft.read_only_sis,
            allow_download=draft.allow_download,
            enabled=True,
        )
    )
    steps.append(
        {
            "step": "policies",
            "detail": (
                f"Provisioned {len(perm_ids)} permission rule(s) + Access, Login, "
                f"Clipboard, File & {len(cmd_ids)} Command ACLs."
            ),
        }
    )

    # 4. Upsert 4-stage Visual WorkflowDefinition
    workflow_id = f"wf-wiz-{slug}"
    wf_nodes = [
        {
            "id": "stage-1-intake",
            "data": {
                "label": "1. Work Order & Ticket Check",
                "require_ticket": draft.require_ticket,
            },
        },
        {
            "id": "stage-2-policy",
            "data": {"label": "2. 6-Engine Policy & CIDR Gate", "zone": draft.zone},
        },
        {
            "id": "stage-3-approve",
            "data": {"label": f"3. Approval ({draft.approval_mode})", "approvers": draft.approvers},
        },
        {
            "id": "stage-4-execute",
            "data": {"label": "4. Brokered Session + Soft-Exit + Rotate", "ttl": draft.ttl_minutes},
        },
    ]
    wf_edges = [
        {"id": "e1-2", "source": "stage-1-intake", "target": "stage-2-policy"},
        {"id": "e2-3", "source": "stage-2-policy", "target": "stage-3-approve"},
        {"id": "e3-4", "source": "stage-3-approve", "target": "stage-4-execute"},
    ]
    await state.workflow_store.upsert_workflow(
        WorkflowDefinition(
            id=workflow_id,
            name=f"{draft.asset_name} Onboarding Flow",
            zone=draft.zone,
            ttl_minutes=draft.ttl_minutes,
            require_dual_approval=(draft.approval_mode == "dual_4eyes"),
            require_ticket=draft.require_ticket,
            require_mfa_step_up=draft.require_step_up_mfa,
            break_glass_auto_rotate=(
                draft.approval_mode == "break_glass" or draft.auto_rotate_after_close
            ),
            nodes=wf_nodes,
            edges=wf_edges,
        )
    )
    steps.append(
        {
            "step": "workflow",
            "detail": f"Saved 4-stage workflow '{workflow_id}' ({draft.approval_mode}).",
        }
    )

    # 5. Materialize graph + convert standing edges entering asset to JIT
    state.graph_engine.materialize_from_stores(
        asset_store=state.asset_store,
        vault_store=state.vault_store,
        policy_store=state.policy_store,
        workflow_store=state.workflow_store,
    )
    converted = 0
    if draft.convert_standing_to_jit:
        flow = state.graph_engine.to_react_flow()
        for edge in flow.get("edges", []):
            if edge.get("target") == draft.asset_id and edge.get("animated") is False:
                if state.graph_engine.convert_edge_to_jit(str(edge["source"]), draft.asset_id):
                    converted += 1
    await publish_graph_invalidation(
        state.settings.redis_url, reason=f"onboarding_provision:{draft.asset_id}"
    )
    steps.append(
        {
            "step": "graph",
            "detail": (
                f"Materialized privilege graph and converted {converted} standing edge(s) to JIT."
            ),
        }
    )

    # 6. Optional repeatable blueprint capture
    blueprint_id: str | None = None
    if draft.blueprint_name and draft.blueprint_name.strip():
        blueprint_id = f"bp-{_slug_id(draft.blueprint_name)}-{uuid.uuid4().hex[:6]}"
        pack_id = state.active_pack.id if state.active_pack else "default_ci"
        _blueprint_store(state)[blueprint_id] = OnboardingBlueprintOut(
            id=blueprint_id,
            name=draft.blueprint_name.strip(),
            description=f"{draft.approval_mode} · {', '.join(draft.protocols)} · zone {draft.zone}",
            sector_pack=pack_id,
            draft=draft,
            created_at=datetime.now(UTC).isoformat(),
        )
        steps.append(
            {
                "step": "blueprint",
                "detail": f"Saved repeatable blueprint '{draft.blueprint_name.strip()}'.",
            }
        )

    # 7. Seal in cryptographic audit chain
    audit_ev = await state.audit_service.record_event(
        event_category="onboarding_wizard",
        actor=actor,
        zone=draft.zone,
        action="ACCESS_PATH_PROVISIONED",
        target=draft.asset_id,
        payload={
            "workflow_id": workflow_id,
            "approval_mode": draft.approval_mode,
            "policies": {
                "permissions": perm_ids,
                "access": access_id,
                "login": login_id,
                "commands": cmd_ids,
            },
            "converted_standing_edges": converted,
            "blueprint_id": blueprint_id,
        },
    )
    audit_ids.append(audit_ev.id)

    return ProvisionAccessPathOut(
        provisioned=True,
        asset_id=draft.asset_id,
        zone=draft.zone,
        workflow_id=workflow_id,
        created_policy_ids={
            "permissions": perm_ids,
            "access": access_id,
            "login": login_id,
            "clipboard": clip_id,
            "file": file_id,
            "commands": cmd_ids,
        },
        vault_account_id=vault_account_id,
        converted_standing_edges=converted,
        blueprint_id=blueprint_id,
        audit_event_ids=audit_ids,
        steps=steps,
    )


async def _probe_tcp_port(host: str, port: int, timeout: float = 1.5) -> tuple[bool, str]:
    """Perform a non-destructive TCP handshake probe against target host:port."""
    try:
        _, writer = await asyncio.wait_for(asyncio.open_connection(host, port), timeout=timeout)
        writer.close()
        await asyncio.wait_for(writer.wait_closed(), timeout=0.5)
        return True, f"TCP handshake succeeded to {host}:{port}"
    except Exception as exc:  # noqa: BLE001
        return False, f"{type(exc).__name__}: {exc}"


def _parse_host_port(asset: AssetOut | None) -> tuple[str, int]:
    """Extract target host and port from asset HTTP URL or address field."""
    if asset is None:
        return "", 0
    if asset.http_url:
        parsed = urlparse(asset.http_url)
        if parsed.hostname:
            return parsed.hostname, parsed.port or (443 if parsed.scheme == "https" else 80)
    raw = (asset.address or "").strip()
    if ":" in raw:
        host, port_s = raw.rsplit(":", 1)
        if port_s.isdigit():
            return host.strip("[]"), int(port_s)
    return raw, 22


async def test_access_path(
    state: AirlockState, payload: TestAccessPathIn, *, actor: str
) -> TestAccessPathOut:
    """Run 6 real non-destructive end-to-end production readiness checks for an asset."""
    asset = state.asset_store.get_asset(payload.asset_id)
    zone = payload.zone or (asset.zone if asset else "ot-scada")
    asset_name = asset.name if asset else payload.asset_id
    gates: list[TestGateResult] = []

    # Gate 1: Real Policy + RBAC enforcement
    caps = state.policy_store.session_capabilities(zone=zone, role=payload.test_subject)
    ip_ok, ip_reason = state.policy_store.evaluate_login_ip(payload.test_source_ip)
    subj_allowed = has_permission(payload.test_subject, "sessions:connect")
    ro_blocked = not has_permission("ReadOnly", "sessions:connect")
    gate1_ok = subj_allowed and ro_blocked and ip_ok
    gates.append(
        TestGateResult(
            gate_id="policy_rbac",
            title="1. Policy & RBAC Isolation",
            passed=gate1_ok,
            status="pass" if gate1_ok else "fail",
            detail=(
                f"{payload.test_subject} permitted; ReadOnly denied; "
                f"IP {payload.test_source_ip} ({ip_reason})."
                if gate1_ok
                else (
                    f"Policy check mismatch (subj={subj_allowed}, "
                    f"ro_blocked={ro_blocked}, ip={ip_reason})."
                )
            ),
            evidence={"capabilities": caps, "ip_allowed": ip_ok, "ip_reason": ip_reason},
        )
    )

    # Gate 2: Workflow, Approvers & Optional Live Email Test
    zone_workflows = [w for w in state.workflow_store.list_workflows() if w.zone == zone]
    matched_wf = (
        zone_workflows[0]
        if zone_workflows
        else (state.workflow_store.list_workflows() or [None])[0]
    )
    gate2_users = await state.auth_store.list_users()
    approvers = [u.username for u in gate2_users if u.role in {"SystemAdmin", "Approver"}]
    email_status = "not_requested"
    if payload.send_test_email and payload.test_email_recipient and state.notification_service:
        res = await state.notification_service.send_email(
            to_email=payload.test_email_recipient,
            subject=f"[Eigenia Airlock] Access Path Test — {asset_name}",
            body_text=(
                f"Automated 6-Gate Access Path test executed by {actor} for asset "
                f"{asset_name} ({payload.asset_id}) in zone {zone}."
            ),
        )
        email_status = res.status
    gate2_ok = matched_wf is not None and len(approvers) > 0
    gates.append(
        TestGateResult(
            gate_id="workflow_email",
            title="2. 4-Stage Workflow & Email Bus",
            passed=gate2_ok,
            status="pass" if gate2_ok else "fail",
            detail=(
                f"Matched workflow '{matched_wf.id}' ({len(approvers)} approvers); "
                f"test email={email_status}."
                if matched_wf
                else "No matching approval workflow registered."
            ),
            evidence={
                "workflow_id": matched_wf.id if matched_wf else None,
                "approvers": approvers,
                "email": email_status,
            },
        )
    )

    # Gate 3: Vault Envelope Decrypt Check (never leaves server)
    accounts = await state.vault_store.list_accounts_async(asset_id=payload.asset_id)
    vault_decrypted = False
    vault_backend = "none"
    if accounts:
        vault_backend = accounts[0].vault_backend
        try:
            secret_val = await state.vault_store.reveal_secret(accounts[0].id)
            vault_decrypted = bool(secret_val)
        except Exception:  # noqa: BLE001
            vault_decrypted = False
    gate3_ok = bool(accounts and vault_decrypted)
    gates.append(
        TestGateResult(
            gate_id="vault_integrity",
            title="3. Vault Envelope & Host Pin",
            passed=gate3_ok,
            status="pass" if gate3_ok else "warn",
            detail=(
                f"Server-side decrypt succeeded for '{accounts[0].id}' ({vault_backend}); "
                "plaintext withheld."
                if gate3_ok
                else (
                    "No vaulted secret bound yet; target auth requires vault credential "
                    "before go-live."
                )
            ),
            evidence={
                "account_count": len(accounts),
                "backend": vault_backend,
                "ssh_host_pinned": bool(asset and asset.ssh_host_key_fingerprint),
            },
        )
    )

    # Gate 4: Live Network / Edge Reachability Probe
    host, port = _parse_host_port(asset)
    edge_online = bool(
        state.edge_store and any(n.status == "online" for n in state.edge_store.list_nodes())
    )
    if host and port > 0:
        tcp_ok, tcp_msg = await _probe_tcp_port(host, port)
    else:
        tcp_ok, tcp_msg = False, "Asset has no TCP endpoint configured."
    gate4_pass = tcp_ok or edge_online
    gates.append(
        TestGateResult(
            gate_id="target_reachability",
            title="4. Target / Edge Reachability",
            passed=gate4_pass,
            status="pass" if gate4_pass else "warn",
            detail=tcp_msg
            if tcp_ok
            else f"{tcp_msg} (enable lab/edge tunnel for live socket proof).",
            evidence={"host": host, "port": port, "tcp_ok": tcp_ok, "edge_online": edge_online},
        )
    )

    # Gate 5: Command Filter + OT Soft-Exit Guardrail Drill
    decision, matched_rule = state.policy_store.evaluate_command_filters(
        payload.test_command, zone=zone
    )
    guard = SessionGuardStateMachine(
        session_id=f"test-{uuid.uuid4().hex[:8]}",
        zone=zone,
        operator=actor,
    )
    transition = guard.evaluate_command(
        risk_score=95,
        action="AUTO_KILL" if is_ot_zone(zone) else "WARN",
        reason=f"6-gate safety test: {payload.test_command}",
    )
    sentinel_safe = (decision in {"deny", "require_approval"}) and (
        transition.allow_hard_kill is False
    )
    gates.append(
        TestGateResult(
            gate_id="sentinel_soft_exit",
            title="5. AI Sentinel & OT Soft-Exit Freeze",
            passed=sentinel_safe,
            status="pass" if sentinel_safe else "fail",
            detail=(
                f"Command '{payload.test_command}' matched filter='{decision}'; "
                f"Soft-Exit entered '{transition.phase}' "
                f"(allow_hard_kill={transition.allow_hard_kill})."
            ),
            evidence={
                "filter_decision": decision,
                "matched_rule": matched_rule,
                "guard_state": transition.phase,
                "allow_hard_kill": transition.allow_hard_kill,
            },
        )
    )

    # Gate 6: Immutable Hash-Chained Audit Proof
    cert_id = f"AIRLOCK-READY-{uuid.uuid4().hex[:10].upper()}"
    await state.audit_service.record_event(
        event_category="onboarding_wizard",
        actor=actor,
        zone=zone,
        action="ACCESS_PATH_TESTED",
        target=payload.asset_id,
        payload={
            "certificate_id": cert_id,
            "hard_failures": sum(1 for g in gates if g.status == "fail"),
            "warnings": sum(1 for g in gates if g.status == "warn"),
        },
    )
    chain = state.audit_service.verify_chain()
    chain_ok = bool(chain.get("valid"))
    gates.append(
        TestGateResult(
            gate_id="audit_ledger",
            title="6. Tamper-Evident Audit Proof",
            passed=chain_ok,
            status="pass" if chain_ok else "fail",
            detail=(
                f"Ledger verified ({chain.get('total_events', 0)} events, 0 breaks); "
                f"cert {cert_id}."
                if chain_ok
                else f"Audit chain integrity failure: {chain}"
            ),
            evidence={"certificate_id": cert_id, "chain": chain},
        )
    )

    hard_fails = [g for g in gates if g.status == "fail"]
    passed_count = sum(1 for g in gates if g.passed)
    return TestAccessPathOut(
        asset_id=payload.asset_id,
        asset_name=asset_name,
        zone=zone,
        overall_ready=len(hard_fails) == 0,
        passed_count=passed_count,
        total_count=len(gates),
        gates=gates,
        audit_chain_verified=chain_ok,
        certificate_id=cert_id,
        tested_at=datetime.now(UTC).isoformat(),
    )


def list_onboarding_blueprints(state: AirlockState) -> list[OnboardingBlueprintOut]:
    """List saved repeatable onboarding blueprints."""
    return list(_blueprint_store(state).values())


def delete_onboarding_blueprint(state: AirlockState, blueprint_id: str) -> bool:
    """Delete a saved onboarding blueprint by identifier."""
    return _blueprint_store(state).pop(blueprint_id, None) is not None
