"""Pydantic v2 schemas and startup validators for single-tenant OT Sector Packs."""

from __future__ import annotations

import re
from typing import Any, Literal

from pydantic import BaseModel, Field, model_validator


class SectorAssetNode(BaseModel):
    """Organizational ``ltree`` zone node seeded by a Sector Pack."""

    id: str
    name: str
    path: str
    zone: str


class SectorAssetSpec(BaseModel):
    """Critical infrastructure asset definition inside a Sector Pack."""

    id: str
    node_id: str
    name: str
    address: str
    zone: str
    gateway: str = "airlock-native-gw"
    protocols: list[str] = Field(default_factory=list)
    platform: str
    criticality: int = Field(default=80, ge=0, le=100)
    read_only: bool = False
    http_url: str = ""
    serial_host: str = ""
    serial_port: int = Field(default=0, ge=0, le=65535)
    historian_engine: str = ""
    historian_dsn_ref: str = ""
    ssh_host_key_fingerprint: str = ""
    rotation_protocol: str = ""
    rotation_meta: dict[str, Any] = Field(default_factory=dict)


class SectorRuleSpec(BaseModel):
    """Sector-specific deterministic Sentinel command/script threat rule."""

    name: str
    pattern: str
    base_score: int = Field(ge=10, le=100)
    mitre: str
    reason: str


class SectorComplianceControl(BaseModel):
    """Deterministic compliance mapping attached to signed evidence exports."""

    framework: str
    control_id: str
    title: str
    evidence_source: str


class SectorProtocolGap(BaseModel):
    """Explicit equipment remote-access protocol matrix and support level."""

    subsystem: str
    oem_examples: str
    protocols: list[str] = Field(default_factory=list)
    support_level: Literal["supported", "partial", "gateway_bridged"]
    notes: str


class SentinelPolicyProfile(BaseModel):
    """Immutable compiled Sentinel zone & threat profile derived from active Sector Pack."""

    pack_id: str
    high_criticality_zones: tuple[str, ...]
    safe_mode_zones: tuple[str, ...]
    approval_zone_prefixes: tuple[str, ...]
    extra_rules: tuple[SectorRuleSpec, ...] = ()


class SectorPack(BaseModel):
    """Complete single-tenant Sector Pack descriptor loaded via stdlib JSON."""

    id: str
    name: str
    sector: str
    description: str
    nodes: list[SectorAssetNode]
    assets: list[SectorAssetSpec]
    high_risk_zones: list[str]
    safe_mode_zones: list[str]
    approval_zone_prefixes: list[str]
    extra_rules: list[SectorRuleSpec] = Field(default_factory=list)
    compliance_controls: list[SectorComplianceControl] = Field(default_factory=list)
    protocol_gaps: list[SectorProtocolGap] = Field(default_factory=list)

    @model_validator(mode="after")
    def _validate_pack_integrity(self) -> SectorPack:
        node_ids = {node.id for node in self.nodes}
        for asset in self.assets:
            if asset.node_id not in node_ids:
                raise ValueError(
                    f"SectorPack '{self.id}': asset '{asset.id}' references missing "
                    f"node_id '{asset.node_id}'"
                )
        for rule in self.extra_rules:
            try:
                re.compile(rule.pattern, re.IGNORECASE)
            except re.error as exc:
                raise ValueError(
                    f"SectorPack '{self.id}': invalid regex in rule '{rule.name}': {exc}"
                ) from exc
        if not self.safe_mode_zones:
            raise ValueError(f"SectorPack '{self.id}': safe_mode_zones must not be empty")
        return self
