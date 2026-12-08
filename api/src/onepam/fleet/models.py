"""Pydantic models for G&T Co-op & MSSP single-tenant fleet aggregation."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class FleetNodeCreateIn(BaseModel):
    """Registration payload for a managed single-tenant Airlock deployment."""

    id: str = ""
    name: str = Field(min_length=1, max_length=128)
    region: str = Field(default="us-central", min_length=1, max_length=64)
    sector: str = Field(default="electric_coop", min_length=1, max_length=64)
    base_url: str = Field(min_length=8, max_length=512)
    api_token: str = ""


class FleetNodeOut(BaseModel):
    """Sanitized status & health record for a managed Airlock control-plane node."""

    id: str
    name: str
    region: str
    sector: str
    base_url: str
    has_token: bool = False
    status: Literal["unknown", "healthy", "degraded", "unreachable"] = "unknown"
    version: str = ""
    fips_enabled: bool = False
    active_sessions: int = 0
    edge_nodes_online: int = 0
    audit_chain_valid: bool | None = None
    last_error: str = ""
    last_polled_at: str | None = None
    created_at: str = ""


class FleetSummaryOut(BaseModel):
    """Aggregate posture across all registered G&T Co-op / MSSP Airlock instances."""

    total_nodes: int
    healthy_nodes: int
    degraded_nodes: int
    unreachable_nodes: int
    fips_compliant_nodes: int
    total_active_sessions: int
    total_edge_nodes_online: int
    nodes: list[FleetNodeOut]
