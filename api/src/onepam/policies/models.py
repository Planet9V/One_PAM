"""Pydantic policy models for the 6 Eigenia Airlock granular ACL engines."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

ACLDecision = Literal["allow", "deny", "require_approval"]


class AssetPermissionRule(BaseModel):
    """Maps subject/role to an ``ltree`` node prefix or asset ID and allowed session actions."""

    id: str
    subject: str  # username, role name, or "*"
    ltree_prefix: str = "eigenia"
    asset_id: str = "*"
    actions: list[str] = Field(
        default_factory=lambda: ["connect", "upload", "download", "copy", "paste", "share"]
    )
    enabled: bool = True


class LoginACL(BaseModel):
    """Source IP CIDR allow/deny and UTC time-of-day window enforced on authentication."""

    id: str
    name: str
    zone: str = "*"
    allow_cidrs: list[str] = Field(default_factory=lambda: ["0.0.0.0/0", "::/0"])
    deny_cidrs: list[str] = Field(default_factory=list)
    utc_hour_start: int = Field(default=0, ge=0, le=23)
    utc_hour_end: int = Field(default=23, ge=0, le=23)
    enabled: bool = True


class AssetAccessACL(BaseModel):
    """Pre-connect ticket, step-up MFA, dual-approval, and post-close rotation controls."""

    id: str
    name: str
    zone: str = "ot-scada"
    require_ticket: bool = True
    require_step_up_mfa: bool = True
    require_dual_approval: bool = False
    auto_rotate_after_close: bool = True
    enabled: bool = True


class CommandFilterACL(BaseModel):
    """Deterministic regex allow / deny / require_approval rules evaluated on live commands."""

    id: str
    name: str
    zone: str = "*"
    pattern: str
    decision: ACLDecision = "deny"
    priority: int = 100
    enabled: bool = True


class ClipboardACL(BaseModel):
    """Session copy/paste direction and byte-size cap propagated via KoKo."""

    id: str
    name: str
    zone: str = "*"
    allow_copy: bool = True
    allow_paste: bool = True
    max_bytes: int = Field(default=65536, ge=0, le=10_485_760)
    enabled: bool = True


class FileTransferACL(BaseModel):
    """SFTP upload/download controls and maximum file size propagated via KoKo."""

    id: str
    name: str
    zone: str = "*"
    allow_upload: bool = True
    allow_download: bool = True
    max_file_mb: int = Field(default=100, ge=0, le=10240)
    enabled: bool = True
