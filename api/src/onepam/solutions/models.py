"""Pydantic contracts for per-business variation sites, launch artifacts, and leads."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

LeadStatus = Literal["new", "contacted", "pilot_scheduled", "qualified", "archived"]


class SolutionArtifactOut(BaseModel):
    """Allowlisted downloadable or interactive launch artifact for a business vertical."""

    key: str
    title: str
    kind: str
    format: str
    download_path: str
    available: bool
    size_bytes: int = 0


class SolutionPricingTier(BaseModel):
    """Commercial packaging & pricing anchor derived from Eigenia channel model."""

    name: str
    setup_fee_usd: str
    monthly_fee_usd: str
    scope: str
    highlights: list[str] = Field(default_factory=list)


class SolutionTamSamSom(BaseModel):
    """Triangulated TAM / SAM / SOM summary for the business vertical."""

    tam_usd: str
    sam_usd: str
    som_y3_usd: str
    som_y5_usd: str
    cagr: str
    bottom_up_formula: str
    key_drivers: list[str] = Field(default_factory=list)


class SolutionSummaryOut(BaseModel):
    """Summary card returned by ``GET /api/v1/solutions``."""

    slug: str
    pack_id: str
    brand_name: str
    vertical_title: str
    buyer_persona: str
    tagline: str
    accent_hex: str
    secondary_hex: str
    version: str
    asset_count: int
    zone_count: int
    compliance_frameworks: list[str] = Field(default_factory=list)
    headline_kpi: str
    tam_summary: SolutionTamSamSom


class SolutionDetailOut(SolutionSummaryOut):
    """Full business site payload enriched directly from the bundled SectorPack."""

    problem_statement: str
    solution_pillars: list[dict[str, str]] = Field(default_factory=list)
    differentiators: list[str] = Field(default_factory=list)
    wave_capabilities: list[str] = Field(default_factory=list)
    pricing_tiers: list[SolutionPricingTier] = Field(default_factory=list)
    pack_nodes: list[dict[str, Any]] = Field(default_factory=list)
    pack_assets: list[dict[str, Any]] = Field(default_factory=list)
    compliance_controls: list[dict[str, Any]] = Field(default_factory=list)
    sentinel_rules: list[dict[str, Any]] = Field(default_factory=list)
    protocol_gaps: list[dict[str, Any]] = Field(default_factory=list)
    artifacts: list[SolutionArtifactOut] = Field(default_factory=list)


class SolutionLeadCreateIn(BaseModel):
    """Public demo / pilot request submitted on a business site."""

    organization: str = Field(min_length=2, max_length=160)
    contact_name: str = Field(min_length=2, max_length=120)
    email: str = Field(min_length=5, max_length=200)
    role_title: str = Field(default="OT Security / Operations Lead", max_length=120)
    site_count: int = Field(default=1, ge=1, le=500)
    notes: str = Field(default="", max_length=1000)


class SolutionLeadOut(BaseModel):
    """Persisted demo / pilot inquiry record."""

    id: str
    slug: str
    brand_name: str
    organization: str
    contact_name: str
    email: str
    role_title: str
    site_count: int
    notes: str
    status: LeadStatus = "new"
    created_at: str


class SolutionLeadStatusUpdateIn(BaseModel):
    """Admin workflow status update for a captured pilot lead."""

    status: LeadStatus
