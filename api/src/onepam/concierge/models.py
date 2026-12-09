"""Pydantic data contracts and specialist definitions for Airlock Concierge Crew."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

SpecialistId = Literal[
    "field_concierge",
    "dispatch_coordinator",
    "policy_architect",
    "audit_investigator",
]
ActionStatus = Literal[
    "pending_confirmation",
    "executed",
    "rejected",
    "failed",
]


class SpecialistInfo(BaseModel):
    """Describes one role-aligned Concierge Crew specialist persona."""

    id: SpecialistId
    name: str
    subtitle: str
    focus_tools: list[str] = Field(default_factory=list)


SPECIALISTS: list[SpecialistInfo] = [
    SpecialistInfo(
        id="field_concierge",
        name="Field Concierge",
        subtitle="Helps engineers open work orders, request timed OT access, and connect safely.",
        focus_tools=["create_ticket", "submit_access_request", "extend_session_window"],
    ),
    SpecialistInfo(
        id="dispatch_coordinator",
        name="Dispatch Coordinator",
        subtitle=(
            "Coordinates approvals, issues Vendor Airlock passes, and sends email alerts."
        ),
        focus_tools=["create_ticket", "decide_access_request", "issue_vendor_pass"],
    ),
    SpecialistInfo(
        id="policy_architect",
        name="Policy Architect",
        subtitle="Designs 4-stage access workflows and plain-English plant safety guardrails.",
        focus_tools=["save_workflow_draft", "create_command_guardrail"],
    ),
    SpecialistInfo(
        id="audit_investigator",
        name="Audit Investigator",
        subtitle="Inspects session alerts, tamper-evident audit chains, and closed work orders.",
        focus_tools=["list_active_sessions", "search_audits", "list_tickets"],
    ),
]


class ConciergeStatusOut(BaseModel):
    """Runtime status of the toggleable Airlock Concierge Crew subsystem."""

    enabled: bool
    provider: str
    model: str
    specialists: list[SpecialistInfo] = Field(default_factory=list)


class ConciergeThreadCreateIn(BaseModel):
    """Request payload to open a new multi-session Concierge thread."""

    specialist: SpecialistId = "field_concierge"
    title: str = Field(default="New Operational Thread", min_length=1, max_length=120)


class ConciergeThreadOut(BaseModel):
    """Metadata summarizing one persisted Concierge conversation thread."""

    thread_id: str
    username: str
    role: str
    specialist: SpecialistId = "field_concierge"
    title: str
    created_at: str
    updated_at: str


class ConciergeMessageIn(BaseModel):
    """User message submitted into an active Concierge thread."""

    content: str = Field(min_length=1, max_length=4000)


class ConciergeMessageOut(BaseModel):
    """Single message persisted inside a Concierge thread."""

    message_id: str
    thread_id: str
    sender: Literal["user", "assistant", "system"]
    content: str
    tool_calls: list[dict[str, Any]] = Field(default_factory=list)
    created_at: str


class ConciergeActionOut(BaseModel):
    """Proposed or executed mutation action card requiring human confirmation."""

    action_id: str
    thread_id: str
    username: str
    specialist: SpecialistId
    tool_name: str
    title: str
    summary: str = ""
    args: dict[str, Any] = Field(default_factory=dict)
    status: ActionStatus = "pending_confirmation"
    result: dict[str, Any] = Field(default_factory=dict)
    created_at: str
    resolved_at: str | None = None


class ConciergeThreadDetailOut(BaseModel):
    """Full thread payload including messages and action cards."""

    thread: ConciergeThreadOut
    messages: list[ConciergeMessageOut] = Field(default_factory=list)
    actions: list[ConciergeActionOut] = Field(default_factory=list)


class ConciergeTurnOut(BaseModel):
    """Response returned after processing one user prompt turn."""

    thread: ConciergeThreadOut
    user_message: ConciergeMessageOut
    assistant_message: ConciergeMessageOut
    proposed_actions: list[ConciergeActionOut] = Field(default_factory=list)
