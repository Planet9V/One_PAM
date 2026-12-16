"""Deterministic compiler and validator for visual ITIL OT access workflow graphs."""

from __future__ import annotations

from collections import deque
from typing import Any, Literal

from pydantic import BaseModel, Field

from onepam.workflows.models import WorkflowDefinition

AccessMode = Literal[
    "read_only",
    "guarded_l7",
    "interactive",
    "recorded_ssh",
    "supervised_rdp",
]

SentinelMode = Literal["observe", "soft_freeze", "block"]


class CompiledIntakeSpec(BaseModel):
    """Compiled intake / initiation policy."""

    node_id: str = ""
    channel: str = "operator"
    require_ticket: bool = False
    require_mfa: bool = True
    break_glass: bool = False


class ApprovalStageSpec(BaseModel):
    """Single compiled authorization stage in topological approval order."""

    stage_index: int = 0
    node_id: str = ""
    label: str = "Approval Gate"
    approval_groups: list[str] = Field(default_factory=list)
    quorum: int = Field(default=1, ge=1, le=5)
    escalation_minutes: int = Field(default=0, ge=0, le=1440)
    escalation_group: str = ""
    min_criticality: int | None = Field(default=None, ge=0, le=100)


class CompiledWindowSpec(BaseModel):
    """Compiled access duration and soft-freeze window policy."""

    node_id: str = ""
    default_ttl_minutes: int = Field(default=60, ge=5, le=1440)
    max_ttl_minutes: int = Field(default=240, ge=5, le=1440)
    allow_requester_choice: bool = True
    soft_freeze_on_anomaly: bool = True


class CompiledDeliverySpec(BaseModel):
    """Compiled pass/credential delivery channel specification."""

    node_id: str = ""
    channels: list[str] = Field(default_factory=lambda: ["portal_link"])
    require_pin: bool = True
    embed_pin_in_email: bool = False
    recipient_source: str = "vendor_email"
    sms_webhook_url: str = ""


class CompiledAssetTarget(BaseModel):
    """Target OT asset and protocol access scope bound to a workflow."""

    asset_id: str
    asset_name: str = ""
    zone: str = ""
    protocol: str = ""
    access_mode: AccessMode = "interactive"


class CompiledProvisioningSpec(BaseModel):
    """Compiled pre-access provisioning verification and guardrail policy."""

    node_id: str = ""
    run_6gate_precheck: bool = False
    fail_closed_on_gate_error: bool = False
    sentinel_mode: SentinelMode = "soft_freeze"
    require_live_monitor: bool = False


class NotificationRuleSpec(BaseModel):
    """Notification rule triggered on workflow lifecycle events."""

    node_id: str = ""
    channel: str = "ops_banner"
    target: str = ""
    events: list[str] = Field(default_factory=list)


class CompiledCloseoutSpec(BaseModel):
    """Compiled post-session close-out and compliance sealing policy."""

    node_id: str = ""
    terminate_on_expiry: bool = True
    rotate_credentials: bool = False
    auto_close_ticket: bool = False
    seal_merkle_audit: bool = True


class CompiledWorkflowSpec(BaseModel):
    """Complete deterministic execution specification compiled from a workflow graph."""

    workflow_id: str
    intake: CompiledIntakeSpec = Field(default_factory=CompiledIntakeSpec)
    approval_stages: list[ApprovalStageSpec] = Field(default_factory=list)
    window: CompiledWindowSpec = Field(default_factory=CompiledWindowSpec)
    delivery: CompiledDeliverySpec = Field(default_factory=CompiledDeliverySpec)
    targets: list[CompiledAssetTarget] = Field(default_factory=list)
    provisioning: CompiledProvisioningSpec = Field(default_factory=CompiledProvisioningSpec)
    notifications: list[NotificationRuleSpec] = Field(default_factory=list)
    on_deny_notification_nodes: list[str] = Field(default_factory=list)
    closeout: CompiledCloseoutSpec = Field(default_factory=CompiledCloseoutSpec)
    node_categories: dict[str, str] = Field(default_factory=dict)


class WorkflowValidationResult(BaseModel):
    """Validation report for a visual ITIL workflow graph."""

    valid: bool
    errors: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    compiled_spec: CompiledWorkflowSpec | None = None


def _topological_order(
    nodes: list[dict[str, Any]],
    edges: list[dict[str, Any]],
) -> tuple[list[dict[str, Any]], bool]:
    """Return nodes in topological order and whether a cycle was detected."""
    by_id: dict[str, dict[str, Any]] = {}
    in_degree: dict[str, int] = {}
    adj: dict[str, list[str]] = {}
    order_hint: dict[str, tuple[float, float, int]] = {}

    for idx, node in enumerate(nodes):
        nid = str(node.get("id") or "")
        if not nid:
            continue
        by_id[nid] = node
        in_degree[nid] = 0
        adj[nid] = []
        pos = node.get("position") or {}
        x = float(pos.get("x", idx * 100)) if isinstance(pos, dict) else float(idx * 100)
        y = float(pos.get("y", 0)) if isinstance(pos, dict) else 0.0
        order_hint[nid] = (x, y, idx)

    for edge in edges:
        src = str(edge.get("source") or "")
        tgt = str(edge.get("target") or "")
        if src in by_id and tgt in by_id:
            adj[src].append(tgt)
            in_degree[tgt] += 1

    ready = sorted(
        [nid for nid, deg in in_degree.items() if deg == 0],
        key=lambda n: order_hint[n],
    )
    queue: deque[str] = deque(ready)
    ordered_ids: list[str] = []

    while queue:
        cur = queue.popleft()
        ordered_ids.append(cur)
        newly_ready: list[str] = []
        for nxt in adj[cur]:
            in_degree[nxt] -= 1
            if in_degree[nxt] == 0:
                newly_ready.append(nxt)
        if newly_ready:
            for item in sorted(newly_ready, key=lambda n: order_hint[n]):
                queue.append(item)

    has_cycle = len(ordered_ids) < len(by_id)
    if has_cycle:
        remaining = sorted(
            [nid for nid in by_id if nid not in set(ordered_ids)],
            key=lambda n: order_hint[n],
        )
        ordered_ids.extend(remaining)

    return [by_id[nid] for nid in ordered_ids], has_cycle


def _normalize_access_mode(raw: str | None) -> AccessMode:
    val = (raw or "").strip().lower()
    if val in {"read_only", "guarded_l7", "interactive", "recorded_ssh", "supervised_rdp"}:
        return val  # type: ignore[return-value]
    return "interactive"


def _normalize_sentinel_mode(raw: str | None) -> SentinelMode:
    val = (raw or "").strip().lower()
    if val in {"observe", "soft_freeze", "block"}:
        return val  # type: ignore[return-value]
    return "soft_freeze"


def _as_str_list(raw: Any) -> list[str]:
    if not raw:
        return []
    if isinstance(raw, str):
        return [s.strip() for s in raw.split(",") if s.strip()]
    if isinstance(raw, list):
        return [str(s).strip() for s in raw if str(s).strip()]
    return []


def compile_workflow_graph(workflow: WorkflowDefinition) -> CompiledWorkflowSpec:
    """Compile an ITIL (or legacy) visual workflow graph into a deterministic spec."""
    ordered_nodes, _ = _topological_order(workflow.nodes, workflow.edges)
    itil_nodes = [
        n
        for n in ordered_nodes
        if n.get("type") == "itilNode" or isinstance((n.get("data") or {}).get("category"), str)
    ]

    # Build predecessor map for criticality condition attachment & deny edge tracking
    on_deny_nodes: list[str] = []
    incoming_by_target: dict[str, list[str]] = {}
    for edge in workflow.edges:
        src = str(edge.get("source") or "")
        tgt = str(edge.get("target") or "")
        if not src or not tgt:
            continue
        incoming_by_target.setdefault(tgt, []).append(src)
        handle = str(edge.get("sourceHandle") or "").strip().lower()
        edge_label = str(edge.get("label") or "").strip().lower()
        if handle in {"deny", "on_deny", "reject"} or "deny" in edge_label:
            if tgt not in on_deny_nodes:
                on_deny_nodes.append(tgt)

    node_categories: dict[str, str] = {}

    # Legacy workflow fallback when no itilNode blocks are present
    if not itil_nodes:
        quorum = 2 if workflow.require_dual_approval else 1
        return CompiledWorkflowSpec(
            workflow_id=workflow.id,
            intake=CompiledIntakeSpec(
                require_ticket=bool(workflow.require_ticket),
                require_mfa=bool(workflow.require_mfa_step_up),
                break_glass=False,
            ),
            approval_stages=[
                ApprovalStageSpec(
                    stage_index=0,
                    label="4-Eyes Dual Approvers" if quorum >= 2 else "Supervisor Approval",
                    approval_groups=[],
                    quorum=quorum,
                )
            ],
            window=CompiledWindowSpec(
                default_ttl_minutes=workflow.ttl_minutes,
                max_ttl_minutes=max(workflow.ttl_minutes, 240),
                allow_requester_choice=True,
                soft_freeze_on_anomaly=True,
            ),
            delivery=CompiledDeliverySpec(
                channels=["portal_link", "email"],
                require_pin=True,
                embed_pin_in_email=False,
            ),
            targets=[],
            provisioning=CompiledProvisioningSpec(
                run_6gate_precheck=False,
                fail_closed_on_gate_error=False,
                sentinel_mode="soft_freeze",
            ),
            notifications=(
                [
                    NotificationRuleSpec(
                        channel="slack_teams",
                        target=workflow.chatops_channel,
                        events=["requested", "approved", "denied"],
                    )
                ]
                if workflow.chatops_channel
                else []
            ),
            on_deny_notification_nodes=on_deny_nodes,
            closeout=CompiledCloseoutSpec(
                terminate_on_expiry=True,
                rotate_credentials=bool(workflow.break_glass_auto_rotate),
                auto_close_ticket=False,
                seal_merkle_audit=True,
            ),
            node_categories={
                str(n.get("id") or ""): str(
                    (n.get("data") or {}).get("kind")
                    or (n.get("data") or {}).get("stage")
                    or "legacy"
                )
                for n in ordered_nodes
                if n.get("id")
            },
        )

    intake = CompiledIntakeSpec(
        require_ticket=bool(workflow.require_ticket),
        require_mfa=bool(workflow.require_mfa_step_up),
    )
    window = CompiledWindowSpec(
        default_ttl_minutes=workflow.ttl_minutes,
        max_ttl_minutes=max(workflow.ttl_minutes, 240),
    )
    delivery = CompiledDeliverySpec(channels=["portal_link"], require_pin=True)
    provisioning = CompiledProvisioningSpec()
    closeout = CompiledCloseoutSpec(rotate_credentials=bool(workflow.break_glass_auto_rotate))
    approval_stages: list[ApprovalStageSpec] = []
    targets: list[CompiledAssetTarget] = []
    seen_targets: set[str] = set()
    notifications: list[NotificationRuleSpec] = []
    criticality_by_node: dict[str, int] = {}

    for node in itil_nodes:
        nid = str(node.get("id") or "")
        data = node.get("data") if isinstance(node.get("data"), dict) else {}
        cat = str(data.get("category") or "").strip().lower()
        btype = str(data.get("blockType") or "").strip().lower()
        label = str(data.get("label") or btype or cat or nid)
        cfg = data.get("config") if isinstance(data.get("config"), dict) else {}
        if nid:
            node_categories[nid] = cat or "other"

        if cat == "initiation":
            is_bg = bool(cfg.get("break_glass")) or btype == "intake_break_glass"
            intake = CompiledIntakeSpec(
                node_id=nid,
                channel=str(cfg.get("channel") or btype.replace("intake_", "") or "operator"),
                require_ticket=bool(
                    cfg.get("require_ticket", btype == "intake_work_order")
                ),
                require_mfa=bool(cfg.get("require_mfa", True)),
                break_glass=is_bg,
            )
            if is_bg:
                closeout.rotate_credentials = True

        elif cat == "approval":
            if btype == "condition_criticality":
                min_crit = int(cfg.get("min_criticality", 80))
                criticality_by_node[nid] = max(0, min(100, min_crit))
                continue

            if btype == "approval_escalation" and approval_stages:
                prev = approval_stages[-1]
                prev.escalation_minutes = max(
                    prev.escalation_minutes, int(cfg.get("escalation_minutes", 15))
                )
                esc_grp = str(cfg.get("escalation_group") or "").strip()
                if esc_grp:
                    prev.escalation_group = esc_grp
                continue

            inherited_crit: int | None = None
            if cfg.get("min_criticality") is not None:
                inherited_crit = int(cfg["min_criticality"])
            else:
                for pred_id in incoming_by_target.get(nid, []):
                    if pred_id in criticality_by_node:
                        inherited_crit = criticality_by_node[pred_id]
                        break

            default_quorum = 2 if btype == "approval_4eyes" else 1
            quorum = max(1, min(5, int(cfg.get("quorum", default_quorum))))
            approval_stages.append(
                ApprovalStageSpec(
                    stage_index=len(approval_stages),
                    node_id=nid,
                    label=label,
                    approval_groups=_as_str_list(cfg.get("approval_groups")),
                    quorum=quorum,
                    escalation_minutes=max(0, int(cfg.get("escalation_minutes", 0))),
                    escalation_group=str(cfg.get("escalation_group") or "").strip(),
                    min_criticality=inherited_crit,
                )
            )

        elif cat == "window":
            default_ttl = max(5, min(1440, int(cfg.get("default_ttl_minutes", window.default_ttl_minutes))))
            max_ttl = max(default_ttl, min(1440, int(cfg.get("max_ttl_minutes", max(default_ttl, 240)))))
            window = CompiledWindowSpec(
                node_id=nid,
                default_ttl_minutes=default_ttl,
                max_ttl_minutes=max_ttl,
                allow_requester_choice=bool(
                    cfg.get("allow_requester_choice", btype == "window_selectable_ttl")
                ),
                soft_freeze_on_anomaly=bool(cfg.get("soft_freeze_on_anomaly", True)),
            )

        elif cat == "delivery":
            channels = _as_str_list(cfg.get("channels"))
            if not channels:
                ch_map = {
                    "delivery_email_pin": ["email", "portal_link"],
                    "delivery_sms_code": ["sms", "portal_link"],
                    "delivery_portal_link": ["portal_link"],
                    "delivery_ephemeral_token": ["ephemeral_token", "portal_link"],
                    "delivery_chatops": ["chatops", "portal_link"],
                }
                channels = ch_map.get(btype, ["portal_link"])
            merged_channels = list(dict.fromkeys([*delivery.channels, *channels]))
            delivery = CompiledDeliverySpec(
                node_id=nid,
                channels=merged_channels,
                require_pin=bool(cfg.get("require_pin", True)),
                embed_pin_in_email=bool(cfg.get("embed_pin_in_email", False)),
                recipient_source=str(cfg.get("recipient_source") or "vendor_email"),
                sms_webhook_url=str(cfg.get("sms_webhook_url") or delivery.sms_webhook_url).strip(),
            )

        elif cat == "target":
            raw_targets = cfg.get("targets") if isinstance(cfg.get("targets"), list) else []
            for t_item in raw_targets:
                if not isinstance(t_item, dict):
                    continue
                aid = str(t_item.get("asset_id") or "").strip()
                if not aid or aid in seen_targets:
                    continue
                seen_targets.add(aid)
                targets.append(
                    CompiledAssetTarget(
                        asset_id=aid,
                        asset_name=str(t_item.get("asset_name") or aid),
                        zone=str(t_item.get("zone") or workflow.zone),
                        protocol=str(t_item.get("protocol") or ""),
                        access_mode=_normalize_access_mode(t_item.get("access_mode")),
                    )
                )

        elif cat == "provisioning":
            provisioning = CompiledProvisioningSpec(
                node_id=nid or provisioning.node_id,
                run_6gate_precheck=provisioning.run_6gate_precheck
                or bool(cfg.get("run_6gate_precheck", btype == "prov_6gate_check")),
                fail_closed_on_gate_error=provisioning.fail_closed_on_gate_error
                or bool(cfg.get("fail_closed_on_gate_error", False)),
                sentinel_mode=_normalize_sentinel_mode(
                    cfg.get("sentinel_mode") or provisioning.sentinel_mode
                ),
                require_live_monitor=provisioning.require_live_monitor
                or bool(cfg.get("require_live_monitor", btype == "prov_live_watch")),
            )

        elif cat == "notification":
            ch_default = {
                "notify_email": "email",
                "notify_chatops": "slack_teams",
                "notify_ops_alert": "ops_banner",
                "notify_siem_malcolm": "siem_syslog",
            }.get(btype, "ops_banner")
            notifications.append(
                NotificationRuleSpec(
                    node_id=nid,
                    channel=str(cfg.get("channel") or ch_default),
                    target=str(cfg.get("target") or workflow.chatops_channel),
                    events=_as_str_list(cfg.get("events")) or ["requested", "approved", "denied"],
                )
            )

        elif cat == "closeout":
            closeout = CompiledCloseoutSpec(
                node_id=nid or closeout.node_id,
                terminate_on_expiry=closeout.terminate_on_expiry
                or bool(cfg.get("terminate_on_expiry", True)),
                rotate_credentials=closeout.rotate_credentials
                or bool(cfg.get("rotate_credentials", btype == "closeout_rotate_creds")),
                auto_close_ticket=closeout.auto_close_ticket
                or bool(cfg.get("auto_close_ticket", btype == "closeout_close_ticket")),
                seal_merkle_audit=closeout.seal_merkle_audit
                or bool(cfg.get("seal_merkle_audit", True)),
            )

    if not approval_stages:
        approval_stages.append(
            ApprovalStageSpec(
                stage_index=0,
                label="4-Eyes Dual Approvers" if workflow.require_dual_approval else "Supervisor Approval",
                approval_groups=[],
                quorum=2 if workflow.require_dual_approval else 1,
            )
        )

    if intake.break_glass:
        closeout.rotate_credentials = True

    return CompiledWorkflowSpec(
        workflow_id=workflow.id,
        intake=intake,
        approval_stages=approval_stages,
        window=window,
        delivery=delivery,
        targets=targets,
        provisioning=provisioning,
        notifications=notifications,
        on_deny_notification_nodes=on_deny_nodes,
        closeout=closeout,
        node_categories=node_categories,
    )


def sync_workflow_legacy_fields(workflow: WorkflowDefinition) -> WorkflowDefinition:
    """Keep top-level legacy WorkflowDefinition fields aligned with the compiled ITIL graph."""
    spec = compile_workflow_graph(workflow)
    total_approvers = sum(s.quorum for s in spec.approval_stages)
    chatops_target = next(
        (n.target for n in spec.notifications if n.channel == "slack_teams" and n.target),
        workflow.chatops_channel,
    )
    return workflow.model_copy(
        update={
            "ttl_minutes": spec.window.default_ttl_minutes,
            "require_dual_approval": total_approvers >= 2,
            "require_ticket": spec.intake.require_ticket,
            "require_mfa_step_up": spec.intake.require_mfa,
            "break_glass_auto_rotate": spec.closeout.rotate_credentials,
            "chatops_channel": chatops_target,
        }
    )


def validate_workflow_graph(workflow: WorkflowDefinition) -> WorkflowValidationResult:
    """Validate an ITIL workflow graph for cycles, disconnected nodes, and configuration issues."""
    errors: list[str] = []
    warnings: list[str] = []

    _, has_cycle = _topological_order(workflow.nodes, workflow.edges)
    if has_cycle:
        errors.append("Workflow graph contains a cycle; ITIL access flows must be acyclic.")

    node_ids = [str(n.get("id") or "") for n in workflow.nodes if n.get("id")]
    if len(node_ids) > 1:
        connected: set[str] = set()
        for edge in workflow.edges:
            src = str(edge.get("source") or "")
            tgt = str(edge.get("target") or "")
            if src:
                connected.add(src)
            if tgt:
                connected.add(tgt)
        for nid in node_ids:
            if nid not in connected:
                warnings.append(f"Node '{nid}' is disconnected from the flow.")

    compiled = compile_workflow_graph(workflow)
    if not compiled.targets and any(n.get("type") == "itilNode" for n in workflow.nodes):
        warnings.append(
            "No Target Assets card is pinned on the canvas; requests will use the caller-selected asset."
        )

    return WorkflowValidationResult(
        valid=len(errors) == 0,
        errors=errors,
        warnings=warnings,
        compiled_spec=compiled,
    )
