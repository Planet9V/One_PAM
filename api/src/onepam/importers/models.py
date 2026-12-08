"""Models and preset descriptors for read-only OT discovery and CMDB asset importers."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

ImportSourceKind = Literal[
    "claroty",
    "dragos",
    "nozomi",
    "netbox",
    "servicenow",
    "csv",
    "json",
]


class ImportSourcePreset(BaseModel):
    """Metadata describing a supported read-only OT inventory or CMDB connector."""

    id: ImportSourceKind
    label: str
    mode: Literal["api_or_payload", "file_or_payload"]
    default_endpoint_hint: str
    auth_header_hint: str
    notes: str


class NormalizedAssetCandidate(BaseModel):
    """Normalized OT/IT asset candidate ready for preview or idempotent ``AssetStore`` upsert."""

    id: str
    name: str
    address: str
    zone: str
    node_id: str
    node_name: str
    node_path: str
    gateway: str = "native-ssh-gateway"
    protocols: list[str] = Field(default_factory=list)
    platform: str = "OT-Device"
    criticality: int = Field(default=75, ge=0, le=100)
    read_only: bool = False
    http_url: str = ""
    serial_host: str = ""
    serial_port: int = 0
    action: Literal["create", "update"] = "create"


class ImportPreviewRequest(BaseModel):
    """Input payload for previewing or committing a read-only OT inventory import."""

    source: ImportSourceKind
    payload: dict[str, Any] | list[dict[str, Any]] | None = None
    csv_text: str = ""
    endpoint_url: str = ""
    api_token: str = ""
    default_zone: str = "ot-scada"
    default_gateway: str = "native-ssh-gateway"


class ImportPreviewOut(BaseModel):
    """Dry-run or committed diff summary for OT asset onboarding."""

    source: ImportSourceKind
    dry_run: bool
    nodes_to_create: list[dict[str, str]]
    assets: list[NormalizedAssetCandidate]
    created_count: int = 0
    updated_count: int = 0
    skipped_count: int = 0
    warnings: list[str] = Field(default_factory=list)


class ImportRunOut(BaseModel):
    """Recorded audit log entry of an OT inventory import execution."""

    id: str
    source: ImportSourceKind
    mode: str
    actor: str
    dry_run: bool
    created_count: int
    updated_count: int
    skipped_count: int
    nodes_created: int
    warnings: list[str] = Field(default_factory=list)
    created_at: str
