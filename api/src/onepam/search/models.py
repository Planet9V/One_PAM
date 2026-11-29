"""Pydantic schemas for session history ingestion and Qwen3 hybrid search."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

SearchScope = Literal["all", "sessions", "events", "catalog"]


class SessionEventIn(BaseModel):
    """Single chronological event inside an ingested PAM session.

    Attributes:
        seq_num: 1-based sequence index within the session.
        event_type: Event category (``approval``, ``connect``, ``command``, ``sql``,
            ``file_transfer``, ``sentinel``, ``close``).
        occurred_at: UTC timestamp of the event.
        content: Command text, SQL query, or structured action description.
        output_excerpt: Truncated terminal/DB output snippet.
        risk_score: Optional explicit risk score; computed by Sentinel if omitted.
        mitre_tactic: Optional explicit MITRE ATT&CK tactic tag.
        sentinel_action: Optional explicit action; computed by Sentinel if omitted.
    """

    seq_num: int = Field(ge=1)
    event_type: str
    occurred_at: datetime
    content: str = Field(min_length=1)
    output_excerpt: str = ""
    risk_score: int | None = Field(default=None, ge=0, le=100)
    mitre_tactic: str = ""
    sentinel_action: Literal["OBSERVE", "WARN", "STEP_UP", "AUTO_KILL"] | None = None


class SessionIngestIn(BaseModel):
    """Complete PAM session record with full chronological event transcript.

    Attributes:
        session_key: Human-readable unique session reference (e.g., ``SES-OT-2026-001``).
        operator: Username or AI agent identifier.
        identity_source: Auth connector used (``LDAP/AD``, ``OIDC+Passkey``, ``OAuth 2.1 PKCE``).
        asset_name: Target asset display name.
        asset_zone: Target network zone or domain.
        protocol: Connection protocol (``SSH/SFTP``, ``RDP (guacd)``, ``PostgreSQL 18``, ``K8s``).
        account_used: Target account or ephemeral certificate/role used.
        approval_mode: How the session was authorized (``4-Eyes + Single-Use``, ``JIT 2h``).
        started_at: Session start timestamp.
        ended_at: Optional session end timestamp.
        status: Final or live status (``closed``, ``killed_by_sentinel``, ``active``).
        summary: Executive summary of the session activity.
        recording_uri: Storage URI for `.cast.gz` / graphical replay artifact.
        recording_sha256: Tamper-evidence SHA-256 digest of the stored recording.
        events: Complete ordered transcript of session events.
    """

    session_key: str = Field(min_length=3, max_length=64)
    operator: str
    identity_source: str
    asset_name: str
    asset_zone: str
    protocol: str
    account_used: str
    approval_mode: str
    started_at: datetime
    ended_at: datetime | None = None
    status: str = "closed"
    summary: str
    recording_uri: str = ""
    recording_sha256: str = ""
    events: list[SessionEventIn] = Field(default_factory=list)


class SessionEventOut(BaseModel):
    """Persisted session event returned by detail endpoints."""

    id: str
    seq_num: int
    event_type: str
    occurred_at: datetime
    content: str
    output_excerpt: str
    risk_score: int
    mitre_tactic: str
    sentinel_action: str


class SessionSummaryOut(BaseModel):
    """Summary metadata for a stored PAM session."""

    id: str
    session_key: str
    operator: str
    identity_source: str
    asset_name: str
    asset_zone: str
    protocol: str
    account_used: str
    approval_mode: str
    started_at: datetime
    ended_at: datetime | None
    status: str
    max_risk_score: int
    sentinel_action: str
    summary: str
    recording_uri: str
    recording_sha256: str
    embedding_provider: str
    event_count: int = 0


class SessionDetailOut(SessionSummaryOut):
    """Full session record including ordered chronological transcript events."""

    events: list[SessionEventOut] = Field(default_factory=list)


class SearchQueryIn(BaseModel):
    """Hybrid Qwen3 semantic + PostgreSQL full-text search query payload.

    Attributes:
        query: Natural-language or exact command/asset query string.
        scope: Filter across ``all``, ``sessions``, ``events``, or ``catalog``.
        zone: Optional zone filter.
        protocol: Optional protocol filter.
        min_risk: Minimum risk score filter (0–100).
        limit: Maximum number of hits returned (1–50).
    """

    query: str = Field(min_length=1, max_length=1000)
    scope: SearchScope = "all"
    zone: str | None = None
    protocol: str | None = None
    min_risk: int = Field(default=0, ge=0, le=100)
    limit: int = Field(default=12, ge=1, le=50)


class SearchHitOut(BaseModel):
    """Single ranked hit from hybrid Qwen3 pgvector + full-text RRF search."""

    hit_type: Literal["session", "event", "catalog"]
    id: str
    session_id: str | None = None
    session_key: str | None = None
    title: str
    snippet: str
    zone: str
    protocol: str
    risk_score: int = 0
    sentinel_action: str = ""
    mitre_tactic: str = ""
    occurred_at: datetime | None = None
    vector_score: float
    lexical_score: float
    rrf_score: float = 0.0
    combined_score: float


class SearchResponseOut(BaseModel):
    """Search response containing ranked hits and active embedder provenance."""

    query: str
    scope: SearchScope
    provider: str
    model: str
    dimensions: int
    total_hits: int
    hits: list[SearchHitOut]


class SearchStatusOut(BaseModel):
    """Index health and Qwen3 embedding status across PostgreSQL 18 tables."""

    model: str
    dimensions: int
    base_url: str
    sessions_indexed: int
    events_indexed: int
    catalog_docs_indexed: int
    qwen3_vectors: int
    fallback_vectors: int
