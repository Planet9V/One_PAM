"""LLM and offline rule-based orchestrator for the 4-specialist Airlock Concierge Crew."""

from __future__ import annotations

import json
import re
import sys
from typing import Any

from onepam.ai.llm_client import LLMProviderConfig, UniversalLLMClient
from onepam.auth.rbac import Principal
from onepam.concierge.models import (
    SPECIALISTS,
    ConciergeActionOut,
    ConciergeThreadOut,
    ConciergeTurnOut,
    SpecialistId,
)
from onepam.concierge.store import ConciergeStore
from onepam.concierge.tools import TOOL_PERMISSIONS, collect_readonly_context
from onepam.core.state import AirlockState

_LLM_SYSTEM_PROMPT = """You are the Eigenia Airlock Concierge Crew assistant helping plant
engineers, approvers, dispatchers, security admins, and auditors operate safely.
You receive live read-only JSON context from Airlock and the user's message.

IMPORTANT RULES:
1. NEVER pretend you executed a mutation directly; instead, return a single `proposed_action`
   when the user wants to create a work order, request access, approve/deny a request,
   invite a vendor, draft a workflow, or add a command guardrail.
2. Allowed `proposed_action.tool_name` values:
   - "create_ticket" (args: title, asset_id, zone, reason, assignee_email?)
   - "submit_access_request" (args: asset_id, zone, workflow_id, ticket_ref, reason)
   - "decide_access_request" (args: request_id, decision: "approve"|"deny"|"revoke", comment?)
   - "issue_vendor_pass" (args: asset_id, vendor_name, vendor_email, ttl_minutes)
   - "save_workflow_draft" (args: name, zone, ttl_minutes, require_ticket, require_mfa_step_up,
     require_dual_approval, break_glass_auto_rotate, chatops_channel)
   - "create_command_guardrail" (args: name, pattern, zone, decision)
   - "extend_session_window" (args: session_id, seconds)
3. Respond STRICTLY as a JSON object with keys:
   {
     "reply": "Clear plain-English answer summarizing what you found or staged.",
     "proposed_action": {
       "tool_name": "...",
       "title": "Short card title",
       "summary": "Plain-English impact preview",
       "args": { ... }
     } OR null
   }
"""


def _extract_asset_id(text: str, assets: list[dict[str, Any]]) -> str:
    lowered = text.lower()
    for asset in assets:
        aid = str(asset.get("id", ""))
        aname = str(asset.get("name", ""))
        if aid and aid.lower() in lowered:
            return aid
        if aname and aname.lower() in lowered:
            return aid
    return str(assets[0].get("id")) if assets else "ast-plc-west"


def _extract_email(text: str) -> str:
    match = re.search(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", text)
    return match.group(0) if match else ""


def _deterministic_plan(
    *,
    prompt: str,
    specialist: SpecialistId,
    context: dict[str, Any],
) -> tuple[str, dict[str, Any] | None]:
    """Deterministic zero-dependency intent planner when LLM is disabled or unreachable."""
    lower = prompt.lower()
    assets = context.get("assets") or []
    tickets = context.get("open_tickets") or []
    pending_reqs = context.get("pending_requests") or []
    asset_id = _extract_asset_id(prompt, assets)
    matched_asset = next((a for a in assets if a.get("id") == asset_id), None)
    zone = str(matched_asset.get("zone")) if matched_asset else "ot-scada"
    email = _extract_email(prompt)

    if any(k in lower for k in ("vendor", "invite", "contractor", "oem", "pass")):
        ttl_match = re.search(r"(\d+)\s*(min|minute|minutes|m)\b", lower)
        ttl_minutes = int(ttl_match.group(1)) if ttl_match else 45
        vendor_email = email or "vendor@external.example"
        return (
            f"I found {asset_id} in {zone} and prepared a {ttl_minutes}-minute "
            f"supervised Vendor Airlock pass for {vendor_email}. "
            "Confirm below to issue the guest link and dispatch notification.",
            {
                "tool_name": "issue_vendor_pass",
                "title": f"Issue {ttl_minutes}m Vendor Pass ({asset_id})",
                "summary": (
                    f"Creates a one-time pass to {asset_id} and notifies {vendor_email}."
                ),
                "args": {
                    "asset_id": asset_id,
                    "zone": zone,
                    "vendor_email": vendor_email,
                    "ttl_minutes": ttl_minutes,
                },
            },
        )

    if any(k in lower for k in ("work order", "ticket", "incident")) and any(
        k in lower for k in ("create", "open", "log", "new", "make", "file")
    ):
        clean_title = prompt.strip()[:96]
        return (
            f"I prepared a new Work Order targeting {asset_id} ({zone}). "
            "Review the details and confirm to save it in Airlock.",
            {
                "tool_name": "create_ticket",
                "title": f"Open Work Order for {asset_id}",
                "summary": f'Creates an open Work Order in zone {zone}: "{clean_title}".',
                "args": {
                    "title": clean_title,
                    "asset_id": asset_id,
                    "zone": zone,
                    "reason": clean_title,
                    "assignee_email": email,
                },
            },
        )

    if any(k in lower for k in ("request access", "access request", "connect to", "jit")):
        ticket_ref = str(tickets[0]["ticket_ref"]) if tickets else ""
        return (
            f"I prepared an access request for {asset_id} ({zone})"
            + (f" linked to open Work Order {ticket_ref}." if ticket_ref else ".")
            + " Confirm below to route it to approvers.",
            {
                "tool_name": "submit_access_request",
                "title": f"Request Timed Access to {asset_id}",
                "summary": f"Submits a timed maintenance access request for {asset_id}.",
                "args": {
                    "asset_id": asset_id,
                    "zone": zone,
                    "workflow_id": "wf-ot-4eyes" if zone == "ot-scada" else "wf-it-standard",
                    "ticket_ref": ticket_ref,
                    "reason": prompt.strip()[:240],
                },
            },
        )

    if any(k in lower for k in ("approve", "deny", "revoke")) and pending_reqs:
        target_req = pending_reqs[0]
        decision = "deny" if "deny" in lower else "revoke" if "revoke" in lower else "approve"
        return (
            f"I staged a '{decision}' decision for pending request {target_req['id']} "
            f"({target_req['requester']} → {target_req['asset_id']}). "
            "Confirm below to record sign-off.",
            {
                "tool_name": "decide_access_request",
                "title": f"{decision.title()} Request {target_req['id']}",
                "summary": f"Records {decision} on access window for {target_req['requester']}.",
                "args": {
                    "request_id": target_req["id"],
                    "decision": decision,
                    "comment": f"Approved via {specialist}",
                },
            },
        )

    if any(k in lower for k in ("guardrail", "block command", "command filter")) and any(
        k in lower for k in ("add", "create", "block", "protect")
    ):
        return (
            f"I drafted a command safety guardrail blocking destructive commands in {zone}. "
            "Confirm below to enforce it on SSH and Browser Terminals.",
            {
                "tool_name": "create_command_guardrail",
                "title": f"Block Dangerous Commands ({zone})",
                "summary": "Enforces command blocking on SSH and Web Terminal sessions.",
                "args": {
                    "name": "Block Destructive Plant Commands",
                    "pattern": r"\b(reboot|shutdown|poweroff|flash)\b",
                    "zone": zone,
                    "decision": "deny",
                },
            },
        )

    if any(k in lower for k in ("workflow", "4-eyes", "pipeline")) and any(
        k in lower for k in ("create", "save", "draft", "build")
    ):
        return (
            f"I prepared a 4-stage workflow draft for zone {zone} requiring a Work Order, "
            "MFA step-up, dual approval, 60-minute window, and automatic exit rotation.",
            {
                "tool_name": "save_workflow_draft",
                "title": f"Save 4-Stage OT Workflow ({zone})",
                "summary": "Enforces work order + MFA + dual sign-off + exit credential rotation.",
                "args": {
                    "name": f"Concierge {zone.upper()} 4-Eyes",
                    "zone": zone,
                    "ttl_minutes": 60,
                    "require_ticket": True,
                    "require_mfa_step_up": True,
                    "require_dual_approval": True,
                    "break_glass_auto_rotate": True,
                    "chatops_channel": "#ot-approvals",
                },
            },
        )

    summary_parts = [
        f"Live snapshot ({len(assets)} systems, {len(tickets)} open tickets, "
        f"{len(pending_reqs)} pending approvals)."
    ]
    if tickets:
        refs = ", ".join(str(t["ticket_ref"]) for t in tickets[:4])
        summary_parts.append(f"Open work orders: {refs}.")
    if pending_reqs:
        summary_parts.append(
            f"Oldest pending approval: {pending_reqs[0]['requester']} "
            f"→ {pending_reqs[0]['asset_id']}."
        )
    summary_parts.append(
        "Ask me to open a work order, request OT access, invite a vendor, or build a guardrail."
    )
    return (" ".join(summary_parts), None)


class ConciergeOrchestrator:
    """Coordinates LLM + deterministic tool planning and confirmation card creation."""

    def __init__(self, store: ConciergeStore) -> None:
        """Initialize the orchestrator backed by a ``ConciergeStore``."""
        self._store = store
        self._llm = UniversalLLMClient()

    @staticmethod
    def _build_llm_config(state: AirlockState) -> LLMProviderConfig:
        cfg = state.settings
        ca_pems = (
            [c.pem_bundle for c in state.runtime_settings.list_ca_certs() if c.enabled]
            if state.runtime_settings is not None
            else []
        )
        return LLMProviderConfig(
            provider=cfg.llm_provider,
            base_url=cfg.llm_base_url,
            model=cfg.llm_model,
            api_key=cfg.llm_api_key,
            api_version=cfg.llm_api_version,
            extra_headers=cfg.llm_extra_headers,
            site_url=cfg.llm_site_url,
            app_name=cfg.llm_app_name,
            timeout_seconds=cfg.llm_timeout_seconds,
            verify_ssl=cfg.verify_ssl,
            extra_ca_pems=ca_pems,
        )

    async def handle_turn(
        self,
        *,
        state: AirlockState,
        principal: Principal,
        thread: ConciergeThreadOut,
        content: str,
    ) -> ConciergeTurnOut:
        """Process a user prompt, run read-only context tools, and stage optional action cards."""
        user_msg = await self._store.append_message(
            thread_id=thread.thread_id,
            sender="user",
            content=content,
        )

        context, tool_calls = await collect_readonly_context(state, principal, thread.specialist)
        specialist_info = next(
            (s for s in SPECIALISTS if s.id == thread.specialist),
            SPECIALISTS[0],
        )
        history = await self._store.list_messages(thread.thread_id)
        recent_turns = [{"sender": m.sender, "content": m.content[:400]} for m in history[-6:]]

        reply_text = ""
        proposed_raw: dict[str, Any] | None = None
        provider = (state.settings.llm_provider or "disabled").strip().lower()

        if provider != "disabled":
            try:
                user_prompt = json.dumps(
                    {
                        "specialist": specialist_info.model_dump(),
                        "recent_messages": recent_turns,
                        "live_context": context,
                        "user_request": content,
                    },
                    indent=2,
                )
                llm_res = await self._llm.complete_json(
                    config=self._build_llm_config(state),
                    system_prompt=_LLM_SYSTEM_PROMPT,
                    user_prompt=user_prompt,
                    temperature=0.1,
                )
                reply_text = str(llm_res.parsed_json.get("reply") or "").strip()
                candidate = llm_res.parsed_json.get("proposed_action")
                if isinstance(candidate, dict) and candidate.get("tool_name") in TOOL_PERMISSIONS:
                    proposed_raw = candidate
                tool_calls.append(
                    {
                        "tool": "llm_planner",
                        "provider": llm_res.provider,
                        "model": llm_res.model,
                        "latency_ms": llm_res.latency_ms,
                    }
                )
            except Exception as exc:  # noqa: BLE001
                sys.stderr.write(
                    f"[onepam-concierge] LLM call failed ({provider}), falling back: {exc}\n"
                )

        if not reply_text:
            reply_text, proposed_raw = _deterministic_plan(
                prompt=content,
                specialist=thread.specialist,
                context=context,
            )

        proposed_actions: list[ConciergeActionOut] = []
        if proposed_raw and proposed_raw.get("tool_name") in TOOL_PERMISSIONS:
            action = await self._store.create_action(
                thread_id=thread.thread_id,
                username=principal.username,
                specialist=thread.specialist,
                tool_name=str(proposed_raw["tool_name"]),
                title=str(proposed_raw.get("title") or proposed_raw["tool_name"]),
                summary=str(proposed_raw.get("summary") or ""),
                args=dict(proposed_raw.get("args") or {}),
            )
            proposed_actions.append(action)

        assistant_msg = await self._store.append_message(
            thread_id=thread.thread_id,
            sender="assistant",
            content=reply_text,
            tool_calls=tool_calls,
        )
        updated_thread = await self._store.get_thread(thread.thread_id) or thread
        return ConciergeTurnOut(
            thread=updated_thread,
            user_message=user_msg,
            assistant_message=assistant_msg,
            proposed_actions=proposed_actions,
        )
