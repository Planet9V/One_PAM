"""Pydantic models for visual React Flow approval workflows and JIT requests."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

JITStatus = Literal["pending", "approved", "denied", "expired", "revoked"]
ProvisioningStatus = Literal["not_started", "passed", "blocked"]


class WorkflowDefinition(BaseModel):
    """React Flow visual approval workflow definition."""

    id: str
    name: str
    zone: str
    ttl_minutes: int = Field(default=60, ge=5, le=1440)
    require_dual_approval: bool = False
    require_ticket: bool = False
    require_mfa_step_up: bool = True
    break_glass_auto_rotate: bool = False
    chatops_channel: str = "#pam-approvals"
    nodes: list[dict[str, Any]] = Field(default_factory=list)
    edges: list[dict[str, Any]] = Field(default_factory=list)


class JITRequestIn(BaseModel):
    """Operator submission requesting temporary privileged access."""

    requester: str = Field(default="marco", min_length=1, max_length=64)
    asset_id: str
    zone: str
    workflow_id: str
    ticket_ref: str = Field(default="", max_length=64)
    reason: str = Field(min_length=4, max_length=500)
    vendor_email: str = Field(default="", max_length=254)
    vendor_phone: str = Field(default="", max_length=40)
    ttl_minutes: int | None = Field(default=None, ge=5, le=1440)
    asset_ids: list[str] = Field(default_factory=list)
    delivery_channels: list[str] = Field(default_factory=list)


class JITRequestOut(BaseModel):
    """Tracked JIT elevation request and lifecycle state."""

    id: str
    requester: str
    asset_id: str
    zone: str
    workflow_id: str
    ticket_ref: str = ""
    ticket_provider: str = ""
    ticket_verified: bool = False
    ticket_external_url: str = ""
    reason: str
    status: JITStatus
    approvals_required: int
    approvers: list[str] = Field(default_factory=list)
    break_glass_auto_rotate: bool = False
    created_at: str
    expires_at: int | None = None
    vendor_email: str = ""
    vendor_phone: str = ""
    ttl_minutes: int | None = None
    issued_share_id: str = ""
    issued_verification_code: str = ""
    target_assets: list[dict[str, Any]] = Field(default_factory=list)
    current_stage_index: int = 0
    stage_approvals: list[dict[str, Any]] = Field(default_factory=list)
    provisioning_status: ProvisioningStatus = "not_started"
    provisioning_report: dict[str, Any] | None = None
    delivery_receipts: list[dict[str, Any]] = Field(default_factory=list)
    closeout_report: dict[str, Any] | None = None
    step_events: list[dict[str, Any]] = Field(default_factory=list)
    escalated_at: str | None = None


class JITDecisionIn(BaseModel):
    """1-click Slack/Teams/UI approval, denial, or emergency revocation."""

    approver: str | None = Field(
        default=None,
        min_length=1,
        max_length=64,
        description="Defaults to the signed-in user when omitted.",
    )
    decision: Literal["approve", "deny", "revoke"]
    comment: str = Field(default="", max_length=500)
