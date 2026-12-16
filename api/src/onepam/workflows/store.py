"""PostgreSQL 18 store for Visual Approval Workflows and JIT grant lifecycles."""

from __future__ import annotations

import contextlib
import json
import time
import uuid
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime
from typing import Any

import asyncpg

from onepam.core.errors import ControlPlaneStorageError
from onepam.core.logging import get_logger
from onepam.sentinel.session_guard import is_ot_zone
from onepam.workflows.compiler import (
    compile_workflow_graph,
    sync_workflow_legacy_fields,
)
from onepam.workflows.models import JITDecisionIn, JITRequestIn, JITRequestOut, WorkflowDefinition

_logger = get_logger(__name__)

WORKFLOW_SCHEMA_STATEMENTS: tuple[str, ...] = (
    """
    CREATE TABLE IF NOT EXISTS pam_workflows (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        zone TEXT NOT NULL,
        ttl_minutes INT NOT NULL,
        require_dual_approval BOOLEAN NOT NULL DEFAULT FALSE,
        break_glass_auto_rotate BOOLEAN NOT NULL DEFAULT FALSE,
        chatops_channel TEXT NOT NULL,
        graph_json JSONB NOT NULL DEFAULT '{}'::jsonb
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS pam_jit_requests (
        id UUID PRIMARY KEY,
        requester TEXT NOT NULL,
        asset_id TEXT NOT NULL,
        zone TEXT NOT NULL,
        workflow_id TEXT NOT NULL,
        ticket_ref TEXT NOT NULL,
        reason TEXT NOT NULL,
        status TEXT NOT NULL,
        approvals_required INT NOT NULL,
        approvers JSONB NOT NULL DEFAULT '[]'::jsonb,
        break_glass_auto_rotate BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        expires_at BIGINT,
        vendor_email TEXT NOT NULL DEFAULT '',
        ttl_minutes INT,
        issued_share_id TEXT NOT NULL DEFAULT '',
        issued_verification_code TEXT NOT NULL DEFAULT ''
    );
    """,
    """
    ALTER TABLE pam_jit_requests
        ADD COLUMN IF NOT EXISTS vendor_email TEXT NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS vendor_phone TEXT NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS ttl_minutes INT,
        ADD COLUMN IF NOT EXISTS issued_share_id TEXT NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS issued_verification_code TEXT NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS target_assets JSONB NOT NULL DEFAULT '[]'::jsonb,
        ADD COLUMN IF NOT EXISTS current_stage_index INT NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS stage_approvals JSONB NOT NULL DEFAULT '[]'::jsonb,
        ADD COLUMN IF NOT EXISTS provisioning_status TEXT NOT NULL DEFAULT 'not_started',
        ADD COLUMN IF NOT EXISTS provisioning_report JSONB,
        ADD COLUMN IF NOT EXISTS delivery_receipts JSONB NOT NULL DEFAULT '[]'::jsonb,
        ADD COLUMN IF NOT EXISTS closeout_report JSONB,
        ADD COLUMN IF NOT EXISTS step_events JSONB NOT NULL DEFAULT '[]'::jsonb,
        ADD COLUMN IF NOT EXISTS escalated_at TIMESTAMPTZ;
    """,
)


_JIT_SELECT_COLS = """
    id, requester, asset_id, zone, workflow_id, ticket_ref, reason,
    status, approvals_required, approvers, break_glass_auto_rotate,
    created_at, expires_at, vendor_email, vendor_phone, ttl_minutes,
    issued_share_id, issued_verification_code, target_assets,
    current_stage_index, stage_approvals, provisioning_status,
    provisioning_report, delivery_receipts, closeout_report,
    step_events, escalated_at
"""


def _parse_json_field(row: Any, key: str, default: Any) -> Any:
    if key not in row or row[key] is None:
        return default
    raw = row[key]
    if isinstance(raw, str):
        try:
            return json.loads(raw)
        except ValueError:
            return default
    return raw


def _row_to_jit_request(row: Any) -> JITRequestOut:
    """Hydrate a ``JITRequestOut`` safely from an asyncpg ``Record`` or test dict."""
    raw_approvers = row["approvers"]
    approvers = (
        json.loads(raw_approvers)
        if isinstance(raw_approvers, str)
        else list(raw_approvers or [])
    )
    created_at = row["created_at"]
    created_iso = created_at.isoformat() if hasattr(created_at, "isoformat") else str(created_at)
    vendor_email = (
        str(row["vendor_email"])
        if "vendor_email" in row and row["vendor_email"] is not None
        else ""
    )
    vendor_phone = (
        str(row["vendor_phone"])
        if "vendor_phone" in row and row["vendor_phone"] is not None
        else ""
    )
    ttl_raw = row["ttl_minutes"] if "ttl_minutes" in row else None
    ttl_minutes = int(ttl_raw) if ttl_raw is not None else None
    issued_share_id = (
        str(row["issued_share_id"])
        if "issued_share_id" in row and row["issued_share_id"] is not None
        else ""
    )
    issued_verification_code = (
        str(row["issued_verification_code"])
        if "issued_verification_code" in row and row["issued_verification_code"] is not None
        else ""
    )
    prov_status = (
        str(row["provisioning_status"])
        if "provisioning_status" in row and row["provisioning_status"]
        else "not_started"
    )
    if prov_status not in {"not_started", "passed", "blocked"}:
        prov_status = "not_started"
    esc_raw = row["escalated_at"] if "escalated_at" in row else None
    esc_iso = (
        esc_raw.isoformat()
        if hasattr(esc_raw, "isoformat")
        else (str(esc_raw) if esc_raw else None)
    )
    return JITRequestOut(
        id=str(row["id"]),
        requester=row["requester"],
        asset_id=row["asset_id"],
        zone=row["zone"],
        workflow_id=row["workflow_id"],
        ticket_ref=row["ticket_ref"],
        reason=row["reason"],
        status=row["status"],
        approvals_required=row["approvals_required"],
        approvers=approvers,
        break_glass_auto_rotate=row["break_glass_auto_rotate"],
        created_at=created_iso,
        expires_at=row["expires_at"],
        vendor_email=vendor_email,
        vendor_phone=vendor_phone,
        ttl_minutes=ttl_minutes,
        issued_share_id=issued_share_id,
        issued_verification_code=issued_verification_code,
        target_assets=list(_parse_json_field(row, "target_assets", [])),
        current_stage_index=int(row["current_stage_index"])
        if "current_stage_index" in row and row["current_stage_index"] is not None
        else 0,
        stage_approvals=list(_parse_json_field(row, "stage_approvals", [])),
        provisioning_status=prov_status,  # type: ignore[arg-type]
        provisioning_report=_parse_json_field(row, "provisioning_report", None),
        delivery_receipts=list(_parse_json_field(row, "delivery_receipts", [])),
        closeout_report=_parse_json_field(row, "closeout_report", None),
        step_events=list(_parse_json_field(row, "step_events", [])),
        escalated_at=esc_iso,
    )


def _default_workflows() -> list[WorkflowDefinition]:
    return [
        WorkflowDefinition(
            id="wf-ot-4eyes",
            name="OT-SCADA 4-Eyes + Break-Glass Auto-Rotate",
            zone="ot-scada",
            ttl_minutes=30,
            require_dual_approval=True,
            break_glass_auto_rotate=True,
            chatops_channel="#ot-security-soc",
            nodes=[
                {
                    "id": "n1",
                    "type": "airlockWorkflow",
                    "position": {"x": 40, "y": 80},
                    "data": {"label": "JIT Request + Ticket", "stage": "trigger"},
                },
                {
                    "id": "n2",
                    "type": "airlockWorkflow",
                    "position": {"x": 300, "y": 80},
                    "data": {"label": "4-Eyes Dual Approvers", "stage": "approval"},
                },
                {
                    "id": "n3",
                    "type": "airlockWorkflow",
                    "position": {"x": 560, "y": 80},
                    "data": {"label": "6-Digit TOTP Step-Up", "stage": "mfa"},
                },
                {
                    "id": "n4",
                    "type": "airlockWorkflow",
                    "position": {"x": 820, "y": 80},
                    "data": {"label": "Soft Exit Countdown & Rotate Secret", "stage": "enforce"},
                },
            ],
            edges=[
                {"id": "e1-2", "source": "n1", "target": "n2", "label": "Slack 1-Click"},
                {"id": "e2-3", "source": "n2", "target": "n3", "label": "2/2 Approved"},
                {"id": "e3-4", "source": "n3", "target": "n4", "label": "30m TTL"},
            ],
        ),
        WorkflowDefinition(
            id="wf-prod-jit-2h",
            name="EU-Prod DB JIT 2h + Sentinel Guard",
            zone="eu-prod",
            ttl_minutes=120,
            require_dual_approval=False,
            break_glass_auto_rotate=False,
            chatops_channel="#eu-prod-approvals",
            nodes=[
                {
                    "id": "n1",
                    "type": "airlockWorkflow",
                    "position": {"x": 40, "y": 80},
                    "data": {"label": "SRE Request + OIDC", "stage": "trigger"},
                },
                {
                    "id": "n2",
                    "type": "airlockWorkflow",
                    "position": {"x": 320, "y": 80},
                    "data": {"label": "Team Lead 1-Click", "stage": "approval"},
                },
                {
                    "id": "n3",
                    "type": "airlockWorkflow",
                    "position": {"x": 600, "y": 80},
                    "data": {"label": "Dynamic PG Role + Sentinel", "stage": "enforce"},
                },
            ],
            edges=[
                {"id": "e1-2", "source": "n1", "target": "n2", "label": "Teams Card"},
                {"id": "e2-3", "source": "n2", "target": "n3", "label": "120m TTL"},
            ],
        ),
        WorkflowDefinition(
            id="wf-global-vendor-4eyes",
            name="All-Sites Vendor 4-Eyes Approval",
            zone="*",
            ttl_minutes=45,
            require_dual_approval=True,
            break_glass_auto_rotate=True,
            chatops_channel="#ot-security-soc",
            nodes=[
                {
                    "id": "n1",
                    "type": "airlockWorkflow",
                    "position": {"x": 40, "y": 80},
                    "data": {"label": "Vendor Request + Work Order", "stage": "trigger"},
                },
                {
                    "id": "n2",
                    "type": "airlockWorkflow",
                    "position": {"x": 300, "y": 80},
                    "data": {"label": "4-Eyes Dual Approvers", "stage": "approval"},
                },
                {
                    "id": "n3",
                    "type": "airlockWorkflow",
                    "position": {"x": 560, "y": 80},
                    "data": {"label": "6-Digit PIN Vendor Portal", "stage": "mfa"},
                },
                {
                    "id": "n4",
                    "type": "airlockWorkflow",
                    "position": {"x": 820, "y": 80},
                    "data": {"label": "Auto-Mint Pass & Soft Exit", "stage": "enforce"},
                },
            ],
            edges=[
                {"id": "e1-2", "source": "n1", "target": "n2", "label": "2 Approvers"},
                {"id": "e2-3", "source": "n2", "target": "n3", "label": "2/2 Approved"},
                {"id": "e3-4", "source": "n3", "target": "n4", "label": "45m TTL"},
            ],
        ),
    ]


class WorkflowStore:
    """Manages Visual Approval Workflow graphs and live JIT elevation requests."""

    def __init__(self, *, strict_persistent: bool = False) -> None:
        self.strict_persistent = strict_persistent
        self._pool: asyncpg.Pool | None = None
        self._workflows: dict[str, WorkflowDefinition] = {
            w.id: w for w in _default_workflows()
        }
        self._requests: dict[str, JITRequestOut] = {}
        self._warned_requests: set[str] = set()
        self._reaped_revoked_requests: set[str] = set()

    def attach_pool(self, pool: asyncpg.Pool | None) -> None:
        """Attach shared PostgreSQL pool."""
        self._pool = pool

    async def ensure_schema_and_seed(self) -> None:
        """Create workflow tables, seed defaults if empty, and hydrate PG18 state."""
        if self._pool is None:
            return
        async with self._pool.acquire() as conn:
            for stmt in WORKFLOW_SCHEMA_STATEMENTS:
                await conn.execute(stmt)
            for wf in self._workflows.values():
                await conn.execute(
                    """
                    INSERT INTO pam_workflows (
                        id, name, zone, ttl_minutes, require_dual_approval,
                        break_glass_auto_rotate, chatops_channel, graph_json
                    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
                    ON CONFLICT (id) DO NOTHING
                    """,
                    wf.id,
                    wf.name,
                    wf.zone,
                    wf.ttl_minutes,
                    wf.require_dual_approval,
                    wf.break_glass_auto_rotate,
                    wf.chatops_channel,
                    json.dumps(
                        {
                            "nodes": wf.nodes,
                            "edges": wf.edges,
                            "require_ticket": wf.require_ticket,
                            "require_mfa_step_up": wf.require_mfa_step_up,
                        }
                    ),
                )
            wf_rows = await conn.fetch(
                """
                SELECT id, name, zone, ttl_minutes, require_dual_approval,
                       break_glass_auto_rotate, chatops_channel, graph_json
                FROM pam_workflows
                ORDER BY id ASC
                """
            )
            for row in wf_rows:
                raw_graph = row["graph_json"]
                graph = (
                    json.loads(raw_graph) if isinstance(raw_graph, str) else dict(raw_graph or {})
                )
                self._workflows[row["id"]] = WorkflowDefinition(
                    id=row["id"],
                    name=row["name"],
                    zone=row["zone"],
                    ttl_minutes=row["ttl_minutes"],
                    require_dual_approval=row["require_dual_approval"],
                    require_ticket=bool(graph.get("require_ticket", False)),
                    require_mfa_step_up=bool(graph.get("require_mfa_step_up", True)),
                    break_glass_auto_rotate=row["break_glass_auto_rotate"],
                    chatops_channel=row["chatops_channel"],
                    nodes=list(graph.get("nodes", [])),
                    edges=list(graph.get("edges", [])),
                )
            req_rows = await conn.fetch(
                """
                SELECT id, requester, asset_id, zone, workflow_id, ticket_ref, reason,
                       status, approvals_required, approvers, break_glass_auto_rotate,
                       created_at, expires_at, vendor_email, vendor_phone, ttl_minutes,
                       issued_share_id, issued_verification_code, target_assets,
                       current_stage_index, stage_approvals, provisioning_status,
                       provisioning_report, delivery_receipts, closeout_report,
                       step_events, escalated_at
                FROM pam_jit_requests
                ORDER BY created_at ASC
                """
            )
            for row in req_rows:
                req = _row_to_jit_request(row)
                self._requests[req.id] = req

    def list_workflows(self) -> list[WorkflowDefinition]:
        """Return all configured visual approval workflows."""
        return list(self._workflows.values())

    async def upsert_workflow(self, wf: WorkflowDefinition) -> WorkflowDefinition:
        """Save an updated visual workflow DAG from React Flow."""
        wf = sync_workflow_legacy_fields(wf)
        compiled = compile_workflow_graph(wf)
        self._workflows[wf.id] = wf
        if self._pool is not None:
            async with self._pool.acquire() as conn:
                await conn.execute(
                    """
                    INSERT INTO pam_workflows (
                        id, name, zone, ttl_minutes, require_dual_approval,
                        break_glass_auto_rotate, chatops_channel, graph_json
                    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
                    ON CONFLICT (id) DO UPDATE SET
                        name = EXCLUDED.name,
                        zone = EXCLUDED.zone,
                        ttl_minutes = EXCLUDED.ttl_minutes,
                        require_dual_approval = EXCLUDED.require_dual_approval,
                        break_glass_auto_rotate = EXCLUDED.break_glass_auto_rotate,
                        chatops_channel = EXCLUDED.chatops_channel,
                        graph_json = EXCLUDED.graph_json
                    """,
                    wf.id,
                    wf.name,
                    wf.zone,
                    wf.ttl_minutes,
                    wf.require_dual_approval,
                    wf.break_glass_auto_rotate,
                    wf.chatops_channel,
                    json.dumps(
                        {
                            "nodes": wf.nodes,
                            "edges": wf.edges,
                            "require_ticket": wf.require_ticket,
                            "require_mfa_step_up": wf.require_mfa_step_up,
                            "compiled_spec": compiled.model_dump(mode="json"),
                        }
                    ),
                )
        return wf

    def submit_request(
        self,
        payload: JITRequestIn,
        *,
        asset_criticality: int | None = None,
    ) -> JITRequestOut:
        """Create a new JIT elevation request tied to a visual workflow."""
        wf = self._workflows.get(payload.workflow_id)
        if wf is None:
            raise KeyError(f"Workflow '{payload.workflow_id}' not found")
        if wf.zone != "*" and payload.zone != wf.zone:
            raise ValueError(
                f"Workflow '{wf.id}' applies to zone '{wf.zone}', got '{payload.zone}'"
            )

        compiled = compile_workflow_graph(wf)
        now_iso = datetime.now(UTC).isoformat()

        active_stages: list[dict[str, Any]] = []
        skipped_stages: list[dict[str, Any]] = []
        eff_crit = asset_criticality if asset_criticality is not None else 80
        for st in compiled.approval_stages:
            if st.min_criticality is not None and eff_crit < st.min_criticality:
                skipped_stages.append(
                    {
                        "node_id": st.node_id,
                        "category": "approval",
                        "status": "skipped",
                        "summary": (
                            f"Skipped '{st.label}' (asset criticality {eff_crit} < {st.min_criticality})"
                        ),
                        "actor": "system",
                        "timestamp": now_iso,
                    }
                )
                continue
            active_stages.append(
                {
                    "stage_index": len(active_stages),
                    "node_id": st.node_id,
                    "label": st.label,
                    "approval_groups": list(st.approval_groups),
                    "quorum": st.quorum,
                    "escalation_minutes": st.escalation_minutes,
                    "escalation_group": st.escalation_group,
                    "min_criticality": st.min_criticality,
                    "approvers": [],
                    "escalated": False,
                    "started_at": now_iso,
                    "completed_at": None,
                }
            )
        if not active_stages:
            active_stages.append(
                {
                    "stage_index": 0,
                    "node_id": compiled.approval_stages[0].node_id if compiled.approval_stages else "",
                    "label": "Supervisor Approval",
                    "approval_groups": [],
                    "quorum": 2 if wf.require_dual_approval else 1,
                    "escalation_minutes": 0,
                    "escalation_group": "",
                    "min_criticality": None,
                    "approvers": [],
                    "escalated": False,
                    "started_at": now_iso,
                    "completed_at": None,
                }
            )

        target_assets: list[dict[str, Any]] = []
        if compiled.targets:
            for tgt in compiled.targets:
                target_assets.append(
                    {
                        "asset_id": tgt.asset_id,
                        "asset_name": tgt.asset_name or tgt.asset_id,
                        "zone": tgt.zone or payload.zone,
                        "protocol": tgt.protocol,
                        "access_mode": tgt.access_mode,
                    }
                )
        elif payload.asset_ids:
            for aid in payload.asset_ids:
                if aid.strip():
                    target_assets.append(
                        {
                            "asset_id": aid.strip(),
                            "asset_name": aid.strip(),
                            "zone": payload.zone,
                            "protocol": "",
                            "access_mode": "interactive",
                        }
                    )
        if not target_assets:
            target_assets.append(
                {
                    "asset_id": payload.asset_id,
                    "asset_name": payload.asset_id,
                    "zone": payload.zone,
                    "protocol": "",
                    "access_mode": "interactive",
                }
            )

        req_ttl = payload.ttl_minutes
        if req_ttl is None:
            resolved_ttl = compiled.window.default_ttl_minutes
        elif not compiled.window.allow_requester_choice:
            resolved_ttl = compiled.window.default_ttl_minutes
        else:
            resolved_ttl = max(5, min(req_ttl, compiled.window.max_ttl_minutes))

        total_approvals_required = sum(int(s["quorum"]) for s in active_stages)
        step_events: list[dict[str, Any]] = [
            {
                "node_id": compiled.intake.node_id,
                "category": "initiation",
                "status": "completed",
                "summary": (
                    f"Request submitted by {payload.requester}"
                    + (f" (ticket {payload.ticket_ref})" if payload.ticket_ref else "")
                ),
                "actor": payload.requester,
                "timestamp": now_iso,
            },
            *skipped_stages,
        ]

        req = JITRequestOut(
            id=str(uuid.uuid4()),
            requester=payload.requester,
            asset_id=target_assets[0]["asset_id"] if compiled.targets else payload.asset_id,
            zone=payload.zone,
            workflow_id=wf.id,
            ticket_ref=payload.ticket_ref,
            reason=payload.reason,
            status="pending",
            approvals_required=total_approvals_required,
            approvers=[],
            break_glass_auto_rotate=compiled.closeout.rotate_credentials or wf.break_glass_auto_rotate,
            created_at=now_iso,
            expires_at=None,
            vendor_email=payload.vendor_email.strip(),
            vendor_phone=payload.vendor_phone.strip(),
            ttl_minutes=resolved_ttl,
            target_assets=target_assets,
            current_stage_index=0,
            stage_approvals=active_stages,
            provisioning_status="not_started",
            step_events=step_events,
        )
        self._requests[req.id] = req
        return req

    def decide_request(
        self,
        req_id: str,
        payload: JITDecisionIn,
        *,
        now_ts: int | None = None,
        approver_groups: list[str] | None = None,
    ) -> JITRequestOut:
        """Approve (handling multi-stage approval groups & 4-eyes), deny, or revoke a JIT request."""
        if not payload.approver:
            raise ValueError("approver is required")
        req = self._requests.get(req_id)
        if req is None:
            raise KeyError(f"JIT request '{req_id}' not found")
        wf = self._workflows.get(req.workflow_id)
        ttl_minutes = req.ttl_minutes or (wf.ttl_minutes if wf is not None else 60)
        ts = now_ts if now_ts is not None else int(time.time())
        now_iso = datetime.fromtimestamp(ts, tz=UTC).isoformat()
        events = list(req.step_events)

        if payload.decision == "deny":
            if req.status != "pending":
                raise ValueError(f"Cannot deny request in status '{req.status}'")
            active_node_id = ""
            if req.stage_approvals and 0 <= req.current_stage_index < len(req.stage_approvals):
                active_node_id = str(req.stage_approvals[req.current_stage_index].get("node_id") or "")
            events.append(
                {
                    "node_id": active_node_id,
                    "category": "approval",
                    "status": "denied",
                    "summary": f"Denied by {payload.approver}"
                    + (f": {payload.comment}" if payload.comment else ""),
                    "actor": payload.approver,
                    "timestamp": now_iso,
                }
            )
            updated = req.model_copy(update={"status": "denied", "step_events": events})
        elif payload.decision == "revoke":
            if req.status not in {"approved", "pending"}:
                raise ValueError(f"Cannot revoke request in status '{req.status}'")
            events.append(
                {
                    "node_id": "",
                    "category": "closeout",
                    "status": "completed",
                    "summary": f"Revoked by {payload.approver}",
                    "actor": payload.approver,
                    "timestamp": now_iso,
                }
            )
            updated = req.model_copy(
                update={"status": "revoked", "expires_at": ts, "step_events": events}
            )
        else:
            if req.status != "pending":
                raise ValueError(f"Cannot approve request in status '{req.status}'")
            if payload.approver == req.requester:
                raise ValueError("Requester cannot approve their own JIT request")
            if payload.approver in req.approvers:
                raise ValueError("Same approver cannot satisfy dual-control twice")

            stages = [dict(s) for s in req.stage_approvals]
            if stages:
                idx = min(max(0, req.current_stage_index), len(stages) - 1)
                stage = stages[idx]
                required_groups = [str(g).strip() for g in (stage.get("approval_groups") or []) if str(g).strip()]
                esc_group = str(stage.get("escalation_group") or "").strip()
                is_escalated = bool(stage.get("escalated"))
                allowed_groups = set(required_groups)
                if is_escalated and esc_group:
                    allowed_groups.add(esc_group)

                if allowed_groups and approver_groups is not None:
                    caller_set = {g.strip() for g in approver_groups if g.strip()}
                    if "*" not in caller_set and not (caller_set & allowed_groups):
                        raise PermissionError(
                            f"Stage '{stage.get('label', idx + 1)}' requires approval group "
                            f"{sorted(allowed_groups)}, caller has {sorted(caller_set)}"
                        )

                stage_approvers = [*list(stage.get("approvers") or []), payload.approver]
                stage["approvers"] = stage_approvers
                quorum = max(1, int(stage.get("quorum") or 1))
                new_approvers = [*req.approvers, payload.approver]

                events.append(
                    {
                        "node_id": str(stage.get("node_id") or ""),
                        "category": "approval",
                        "status": "completed" if len(stage_approvers) >= quorum else "active",
                        "summary": (
                            f"{stage.get('label', f'Stage {idx + 1}')}: approved by {payload.approver} "
                            f"({len(stage_approvers)}/{quorum})"
                        ),
                        "actor": payload.approver,
                        "timestamp": now_iso,
                    }
                )

                next_idx = idx
                all_done = False
                if len(stage_approvers) >= quorum:
                    stage["completed_at"] = now_iso
                    if idx + 1 < len(stages):
                        next_idx = idx + 1
                        stages[next_idx]["started_at"] = now_iso
                    else:
                        all_done = True

                updated = req.model_copy(
                    update={
                        "approvers": new_approvers,
                        "stage_approvals": stages,
                        "current_stage_index": next_idx,
                        "status": "approved" if all_done else "pending",
                        "expires_at": ts + ttl_minutes * 60 if all_done else None,
                        "step_events": events,
                    }
                )
            else:
                new_approvers = [*req.approvers, payload.approver]
                if len(new_approvers) >= req.approvals_required:
                    updated = req.model_copy(
                        update={
                            "approvers": new_approvers,
                            "status": "approved",
                            "expires_at": ts + ttl_minutes * 60,
                            "step_events": events,
                        }
                    )
                else:
                    updated = req.model_copy(
                        update={"approvers": new_approvers, "status": "pending", "step_events": events}
                    )

        self._requests[req_id] = updated
        return updated

    async def escalate_overdue_requests(
        self,
        *,
        now_ts: float | None = None,
    ) -> list[JITRequestOut]:
        """Escalate pending approval stages whose escalation_minutes timer has elapsed."""
        ts = now_ts if now_ts is not None else time.time()
        now_iso = datetime.fromtimestamp(ts, tz=UTC).isoformat()
        escalated_list: list[JITRequestOut] = []

        for req_id, req in list(self._requests.items()):
            if req.status != "pending" or not req.stage_approvals:
                continue
            idx = min(max(0, req.current_stage_index), len(req.stage_approvals) - 1)
            stages = [dict(s) for s in req.stage_approvals]
            stage = stages[idx]
            esc_minutes = int(stage.get("escalation_minutes") or 0)
            if esc_minutes <= 0 or stage.get("escalated"):
                continue
            started_raw = str(stage.get("started_at") or req.created_at)
            try:
                started_ts = datetime.fromisoformat(started_raw).timestamp()
            except ValueError:
                continue
            if ts - started_ts < esc_minutes * 60:
                continue

            stage["escalated"] = True
            stage["escalated_at"] = now_iso
            esc_group = str(stage.get("escalation_group") or "SystemAdmin")
            events = [
                *req.step_events,
                {
                    "node_id": str(stage.get("node_id") or ""),
                    "category": "approval",
                    "status": "escalated",
                    "summary": (
                        f"Stage '{stage.get('label', idx + 1)}' escalated after {esc_minutes}m "
                        f"to {esc_group}"
                    ),
                    "actor": "system",
                    "timestamp": now_iso,
                },
            ]
            updated = req.model_copy(
                update={
                    "stage_approvals": stages,
                    "escalated_at": now_iso,
                    "step_events": events,
                }
            )
            self._requests[req_id] = updated
            await self.persist_request(updated)
            escalated_list.append(updated)

        return escalated_list

    def expire_stale_requests(self, *, now_ts: int | None = None) -> list[str]:
        """Mark expired approved JIT grants and return expired request IDs."""
        ts = now_ts if now_ts is not None else int(time.time())
        expired_ids: list[str] = []
        for req_id, req in list(self._requests.items()):
            if req.status == "approved" and req.expires_at is not None and req.expires_at <= ts:
                self._requests[req_id] = req.model_copy(update={"status": "expired"})
                expired_ids.append(req_id)
        return expired_ids

    def list_requests(self) -> list[JITRequestOut]:
        """List JIT requests most-recent first."""
        return list(reversed(list(self._requests.values())))

    async def persist_request(self, req: JITRequestOut) -> None:
        """Persist or update a single JIT elevation request in PostgreSQL."""
        if self._pool is None:
            return
        async with self._pool.acquire() as conn:
            await conn.execute(
                """
                INSERT INTO pam_jit_requests (
                    id, requester, asset_id, zone, workflow_id, ticket_ref, reason,
                    status, approvals_required, approvers, break_glass_auto_rotate,
                    created_at, expires_at, vendor_email, vendor_phone, ttl_minutes,
                    issued_share_id, issued_verification_code, target_assets,
                    current_stage_index, stage_approvals, provisioning_status,
                    provisioning_report, delivery_receipts, closeout_report,
                    step_events, escalated_at
                ) VALUES (
                    $1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, $12::timestamptz, $13,
                    $14, $15, $16, $17, $18, $19::jsonb, $20, $21::jsonb, $22, $23::jsonb,
                    $24::jsonb, $25::jsonb, $26::jsonb, $27::timestamptz
                )
                ON CONFLICT (id) DO UPDATE SET
                    status = EXCLUDED.status,
                    approvers = EXCLUDED.approvers,
                    expires_at = EXCLUDED.expires_at,
                    vendor_email = EXCLUDED.vendor_email,
                    vendor_phone = EXCLUDED.vendor_phone,
                    ttl_minutes = EXCLUDED.ttl_minutes,
                    issued_share_id = EXCLUDED.issued_share_id,
                    issued_verification_code = EXCLUDED.issued_verification_code,
                    target_assets = EXCLUDED.target_assets,
                    current_stage_index = EXCLUDED.current_stage_index,
                    stage_approvals = EXCLUDED.stage_approvals,
                    provisioning_status = EXCLUDED.provisioning_status,
                    provisioning_report = EXCLUDED.provisioning_report,
                    delivery_receipts = EXCLUDED.delivery_receipts,
                    closeout_report = EXCLUDED.closeout_report,
                    step_events = EXCLUDED.step_events,
                    escalated_at = EXCLUDED.escalated_at
                """,
                uuid.UUID(req.id),
                req.requester,
                req.asset_id,
                req.zone,
                req.workflow_id,
                req.ticket_ref,
                req.reason,
                req.status,
                req.approvals_required,
                json.dumps(req.approvers),
                req.break_glass_auto_rotate,
                datetime.fromisoformat(req.created_at),
                req.expires_at,
                req.vendor_email,
                req.vendor_phone,
                req.ttl_minutes,
                req.issued_share_id,
                req.issued_verification_code,
                json.dumps(req.target_assets),
                req.current_stage_index,
                json.dumps(req.stage_approvals),
                req.provisioning_status,
                json.dumps(req.provisioning_report) if req.provisioning_report is not None else None,
                json.dumps(req.delivery_receipts),
                json.dumps(req.closeout_report) if req.closeout_report is not None else None,
                json.dumps(req.step_events),
                datetime.fromisoformat(req.escalated_at) if req.escalated_at else None,
            )

    async def submit_request_async(
        self,
        payload: JITRequestIn,
        *,
        asset_criticality: int | None = None,
    ) -> JITRequestOut:
        """Create a new JIT elevation request and flush to PostgreSQL."""
        req = self.submit_request(payload, asset_criticality=asset_criticality)
        await self.persist_request(req)
        return req

    async def decide_request_async(
        self,
        req_id: str,
        payload: JITDecisionIn,
        *,
        now_ts: int | None = None,
        approver_groups: list[str] | None = None,
    ) -> JITRequestOut:
        """Decide a JIT elevation request and flush state changes to PostgreSQL."""
        updated = self.decide_request(
            req_id,
            payload,
            now_ts=now_ts,
            approver_groups=approver_groups,
        )
        await self.persist_request(updated)
        return updated

    def has_active_approved_grant(
        self,
        *,
        requester: str,
        zone: str,
        asset_id: str | None = None,
        now_ts: int | None = None,
    ) -> bool:
        """Return ``True`` when ``requester`` holds an active, unexpired approved JIT grant."""
        ts = now_ts if now_ts is not None else int(time.time())
        req_user = requester.strip()
        req_zone = zone.strip()
        for req in self._requests.values():
            if req.status != "approved":
                continue
            if req.provisioning_status == "blocked":
                continue
            if req.requester.strip() != req_user:
                continue
            if req.zone not in (req_zone, "*"):
                continue
            if asset_id is not None:
                allowed_ids = {req.asset_id, *(str(t.get("asset_id") or "") for t in req.target_assets)}
                if "*" not in allowed_ids and asset_id not in allowed_ids:
                    continue
            if req.expires_at is not None and req.expires_at <= ts:
                continue
            return True
        return False

    async def has_active_approved_grant_async(
        self,
        *,
        requester: str,
        zone: str,
        asset_id: str | None = None,
        now_ts: int | None = None,
    ) -> bool:
        """Check PG18 (when attached) or local cache for an active approved JIT grant."""
        ts = now_ts if now_ts is not None else int(time.time())
        if self._pool is not None:
            try:
                async with self._pool.acquire() as conn:
                    row = await conn.fetchrow(
                        f"""
                        SELECT {_JIT_SELECT_COLS}
                        FROM pam_jit_requests
                        WHERE requester = $1
                          AND status = 'approved'
                          AND provisioning_status != 'blocked'
                          AND (zone = $2 OR zone = '*')
                          AND (
                            $3::text IS NULL
                            OR asset_id = $3
                            OR asset_id = '*'
                            OR EXISTS (
                              SELECT 1 FROM jsonb_array_elements(target_assets) elem
                              WHERE elem->>'asset_id' = $3
                            )
                          )
                          AND (expires_at IS NULL OR expires_at > $4)
                        ORDER BY expires_at DESC NULLS LAST
                        LIMIT 1
                        """,
                        requester.strip(),
                        zone.strip(),
                        asset_id,
                        ts,
                    )
                if row is not None:
                    hydrated = _row_to_jit_request(row)
                    self._requests[hydrated.id] = hydrated
                    return True
                return False
            except Exception as exc:  # noqa: BLE001
                _logger.warning(f"[onepam-jit] Grant lookup fallback to memory: {exc}")
                if self.strict_persistent:
                    raise ControlPlaneStorageError(
                        subsystem="workflow_store",
                        operation="has_active_approved_grant_async",
                        cause=str(exc),
                    ) from exc
        return self.has_active_approved_grant(
            requester=requester,
            zone=zone,
            asset_id=asset_id,
            now_ts=ts,
        )

    async def _sync_active_requests_from_pool(self) -> None:
        """Refresh active or newly revoked requests from PG18 when pool is attached."""
        if self._pool is None:
            return
        try:
            async with self._pool.acquire() as conn:
                rows = await conn.fetch(
                    f"""
                    SELECT {_JIT_SELECT_COLS}
                    FROM pam_jit_requests
                    WHERE status IN ('approved', 'revoked', 'pending')
                    ORDER BY created_at ASC
                    """
                )
            for row in rows:
                req = _row_to_jit_request(row)
                self._requests[req.id] = req
        except Exception as exc:  # noqa: BLE001
            _logger.warning(f"[onepam-jit] Reaper PG18 sync skipped: {exc}")
            if self.strict_persistent:
                raise ControlPlaneStorageError(
                    subsystem="workflow_store",
                    operation="_sync_active_requests_from_pool",
                    cause=str(exc),
                ) from exc

    async def reap_expired_grants(
        self,
        *,
        koko_active_sessions: dict[str, dict[str, str]] | None = None,
        koko_kill_queue: set[str] | None = None,
        active_session_guards: dict[str, Any] | None = None,
        active_session_closers: dict[str, Callable[[], Awaitable[None]]] | None = None,
        vault_store: Any = None,
        soft_exit_grace_seconds: int = 60,
        now_ts: int | None = None,
    ) -> dict[str, object]:
        """Warn before OT expiry, soft-exit/freeze OT sessions, and terminate expired sessions."""
        await self._sync_active_requests_from_pool()
        ts = now_ts if now_ts is not None else int(time.time())
        warned_ids: list[str] = []
        soft_exit_session_ids: list[str] = []
        killed_sessions: list[str] = []
        closed_sessions: list[str] = []

        # Phase 1: Issue pre-expiry warnings on OT grants within 120 seconds of expiry
        for req_id, req in list(self._requests.items()):
            if (
                req.status == "approved"
                and req.expires_at is not None
                and is_ot_zone(req.zone)
                and 0 < (req.expires_at - ts) <= 120
                and req_id not in self._warned_requests
            ):
                self._warned_requests.add(req_id)
                warned_ids.append(req_id)

        # Phase 2: Reap elapsed grants and newly revoked grants
        expired_ids = self.expire_stale_requests(now_ts=ts)
        newly_revoked_ids: list[str] = []
        for req_id, req in list(self._requests.items()):
            if req.status == "revoked" and req_id not in self._reaped_revoked_requests:
                self._reaped_revoked_requests.add(req_id)
                newly_revoked_ids.append(req_id)

        for req_id in [*expired_ids, *newly_revoked_ids]:
            req = self._requests[req_id]
            if req_id in expired_ids:
                try:
                    await self.persist_request(req)
                except Exception as exc:  # noqa: BLE001
                    _logger.warning(f"[onepam-jit] Persist expired grant skipped: {exc}")
                    if self.strict_persistent:
                        raise ControlPlaneStorageError(
                            subsystem="workflow_store",
                            operation="persist_request",
                            cause=str(exc),
                        ) from exc
                req_asset_ids = {
                    req.asset_id,
                    *(str(t.get("asset_id") or "") for t in req.target_assets),
                }
                if koko_active_sessions:
                    for sid, meta in list(koko_active_sessions.items()):
                        if meta.get("user") == req.requester and (
                            "*" in req_asset_ids or meta.get("asset") in req_asset_ids
                        ):
                            if is_ot_zone(req.zone):
                                soft_exit_session_ids.append(sid)
                            elif koko_kill_queue is not None:
                                koko_kill_queue.add(sid)
                                killed_sessions.append(sid)

            if self.has_active_approved_grant(
                requester=req.requester,
                zone=req.zone,
                asset_id=req.asset_id,
                now_ts=ts,
            ):
                continue

            req_asset_ids_all = {
                req.asset_id,
                *(str(t.get("asset_id") or "") for t in req.target_assets),
            }
            if active_session_guards:
                for sid, guard in list(active_session_guards.items()):
                    guard_op = getattr(guard, "operator", None)
                    guard_zone = getattr(guard, "zone", None)
                    guard_asset = getattr(guard, "asset_id", None)
                    if guard_op != req.requester:
                        continue
                    if req.zone != "*" and guard_zone != req.zone:
                        continue
                    if guard_asset and "*" not in req_asset_ids_all and guard_asset not in req_asset_ids_all:
                        continue
                    if hasattr(guard, "evaluate_ttl"):
                        guard.evaluate_ttl(0)
                    if getattr(guard, "ot_safe_mode", False):
                        if sid not in soft_exit_session_ids:
                            soft_exit_session_ids.append(sid)
                    else:
                        if sid not in killed_sessions:
                            killed_sessions.append(sid)
                        if koko_kill_queue is not None:
                            koko_kill_queue.add(sid)
                    if active_session_closers and sid in active_session_closers:
                        closer = active_session_closers[sid]
                        with contextlib.suppress(Exception):
                            await closer()
                        if sid not in closed_sessions:
                            closed_sessions.append(sid)

            if active_session_closers:
                for sid, closer in list(active_session_closers.items()):
                    if sid in closed_sessions:
                        continue
                    meta = getattr(closer, "_session_meta", None)
                    if not isinstance(meta, dict):
                        continue
                    if meta.get("operator") != req.requester:
                        continue
                    if req.zone != "*" and meta.get("zone") != req.zone:
                        continue
                    if meta.get("asset_id") and req.asset_id not in ("*", meta.get("asset_id")):
                        continue
                    with contextlib.suppress(Exception):
                        await closer()
                    closed_sessions.append(sid)
                    if is_ot_zone(req.zone):
                        if sid not in soft_exit_session_ids:
                            soft_exit_session_ids.append(sid)
                    elif sid not in killed_sessions:
                        killed_sessions.append(sid)

            if req.break_glass_auto_rotate and vault_store is not None:
                for acc in vault_store.list_accounts(asset_id=req.asset_id):
                    if not acc.rotation_pending:
                        with contextlib.suppress(Exception):
                            await vault_store.update_account(acc.id, rotation_pending=True)

        return {
            "warned_request_ids": warned_ids,
            "expired_request_ids": expired_ids,
            "soft_exit_session_ids": soft_exit_session_ids,
            "soft_exit_grace_seconds": soft_exit_grace_seconds,
            "killed_session_ids": killed_sessions,
            "closed_session_ids": closed_sessions,
        }
