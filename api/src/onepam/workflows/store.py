"""PostgreSQL 18 store for Visual Approval Workflows and JIT grant lifecycles."""

from __future__ import annotations

import json
import time
import uuid
from datetime import UTC, datetime

import asyncpg

from onepam.workflows.models import JITDecisionIn, JITRequestIn, JITRequestOut, WorkflowDefinition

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
        expires_at BIGINT
    );
    """,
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
                    "data": {"label": "Auto-Kill & Rotate Secret", "stage": "enforce"},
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
    ]


class WorkflowStore:
    """Manages Visual Approval Workflow graphs and live JIT elevation requests."""

    def __init__(self) -> None:
        self._pool: asyncpg.Pool | None = None
        self._workflows: dict[str, WorkflowDefinition] = {
            w.id: w for w in _default_workflows()
        }
        self._requests: dict[str, JITRequestOut] = {}

    def attach_pool(self, pool: asyncpg.Pool | None) -> None:
        """Attach shared PostgreSQL pool."""
        self._pool = pool

    async def ensure_schema_and_seed(self) -> None:
        """Create workflow tables and seed default visual DAG definitions."""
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
                    json.dumps({"nodes": wf.nodes, "edges": wf.edges}),
                )

    def list_workflows(self) -> list[WorkflowDefinition]:
        """Return all configured visual approval workflows."""
        return list(self._workflows.values())

    async def upsert_workflow(self, wf: WorkflowDefinition) -> WorkflowDefinition:
        """Save an updated visual workflow DAG from React Flow."""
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
                    json.dumps({"nodes": wf.nodes, "edges": wf.edges}),
                )
        return wf

    def submit_request(self, payload: JITRequestIn) -> JITRequestOut:
        """Create a new JIT elevation request tied to a visual workflow."""
        wf = self._workflows.get(payload.workflow_id)
        if wf is None:
            raise KeyError(f"Workflow '{payload.workflow_id}' not found")
        req = JITRequestOut(
            id=str(uuid.uuid4()),
            requester=payload.requester,
            asset_id=payload.asset_id,
            zone=payload.zone,
            workflow_id=wf.id,
            ticket_ref=payload.ticket_ref,
            reason=payload.reason,
            status="pending",
            approvals_required=2 if wf.require_dual_approval else 1,
            approvers=[],
            break_glass_auto_rotate=wf.break_glass_auto_rotate,
            created_at=datetime.now(UTC).isoformat(),
            expires_at=None,
        )
        self._requests[req.id] = req
        return req

    def decide_request(
        self,
        req_id: str,
        payload: JITDecisionIn,
        *,
        now_ts: int | None = None,
    ) -> JITRequestOut:
        """Approve (handling 4-eyes), deny, or revoke an active JIT elevation request."""
        req = self._requests.get(req_id)
        if req is None:
            raise KeyError(f"JIT request '{req_id}' not found")
        wf = self._workflows[req.workflow_id]
        ts = now_ts if now_ts is not None else int(time.time())

        if payload.decision == "deny":
            updated = req.model_copy(update={"status": "denied"})
        elif payload.decision == "revoke":
            updated = req.model_copy(update={"status": "revoked", "expires_at": ts})
        else:
            if payload.approver in req.approvers:
                raise ValueError("Same approver cannot satisfy dual-control twice")
            new_approvers = [*req.approvers, payload.approver]
            if len(new_approvers) >= req.approvals_required:
                updated = req.model_copy(
                    update={
                        "approvers": new_approvers,
                        "status": "approved",
                        "expires_at": ts + wf.ttl_minutes * 60,
                    }
                )
            else:
                updated = req.model_copy(update={"approvers": new_approvers, "status": "pending"})

        self._requests[req_id] = updated
        return updated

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
