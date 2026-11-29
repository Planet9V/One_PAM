"""Representative client onboarding Kanban blueprint with cross-column links."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

ColumnId = Literal["identities", "paths", "protocols", "assets", "sentinel"]
CardStatus = Literal["active", "configured", "onboarding", "planned"]
SentinelPolicy = Literal["OBSERVE", "WARN", "STEP_UP", "AUTO_KILL"]


class BoardCard(BaseModel):
    """A single Kanban onboarding card representing a client PAM building block.

    Attributes:
        id: Stable unique card identifier.
        column: Column key within the 5-stage onboarding flow.
        title: Concise card title.
        subtitle: Secondary technical summary.
        zone: Infrastructure domain or network zone.
        protocol: Protocol or connector standard.
        auth_mode: Credential or MFA verification mode.
        sentinel_policy: Active AI Sentinel enforcement posture.
        status: Client onboarding readiness status.
        tags: Short classification tags.
        linked_ids: IDs of connected cards across adjacent columns.
        graph_node_id: Optional corresponding node ID in ``AccessGraphEngine``.
        notes: Implementation/onboarding notes for this client deployment.
    """

    id: str
    column: ColumnId
    title: str
    subtitle: str
    zone: str
    protocol: str
    auth_mode: str
    sentinel_policy: SentinelPolicy
    status: CardStatus
    tags: list[str] = Field(default_factory=list)
    linked_ids: list[str] = Field(default_factory=list)
    graph_node_id: str | None = None
    notes: str = ""


class BoardColumn(BaseModel):
    """A vertical Kanban column grouping cards of one onboarding stage.

    Attributes:
        id: Column identifier.
        title_key: i18n translation key for the column header.
        description_key: i18n translation key for the column subtitle.
        cards: Ordered list of cards in this column.
    """

    id: ColumnId
    title_key: str
    description_key: str
    cards: list[BoardCard]


class BoardLink(BaseModel):
    """Explicit cross-column dependency or access line between two Kanban cards.

    Attributes:
        source_card_id: Upstream card ID.
        target_card_id: Downstream card ID.
        label: Line label shown in the relationship ribbon.
        protocol: Transport or policy mechanism along this edge.
    """

    source_card_id: str
    target_card_id: str
    label: str
    protocol: str


class BoardBlueprint(BaseModel):
    """Complete 5-column client onboarding board returned by ``/api/v1/board/blueprint``.

    Attributes:
        organization: Single-tenant organization name.
        editable_mode: Indicates current persistence scope (``"client_draft"`` in Phase 0).
        columns: Ordered 5-column Kanban structure.
        links: Explicit cross-column access and monitoring lines.
    """

    organization: str
    editable_mode: Literal["client_draft", "persisted"] = "client_draft"
    columns: list[BoardColumn]
    links: list[BoardLink]


def build_default_onboarding_board(
    organization: str = "Eigenia Critical Infrastructure",
) -> BoardBlueprint:
    """Build the representative 5-column critical-infrastructure onboarding board.

    Args:
        organization: Single-tenant organization display name.

    Returns:
        BoardBlueprint: Complete Kanban board with verified cross-column links and
            ``AccessGraphEngine`` node bindings.
    """
    cards: list[BoardCard] = [
        # 1. Identities & Auth
        BoardCard(
            id="id-ad-ldap",
            column="identities",
            title="Corp Active Directory (LDAPS)",
            subtitle="Primary OT & IT directory sync + failover DCs",
            zone="corp-idp",
            protocol="LDAPS / StartTLS",
            auth_mode="TOTP 6-Digit + Passkey",
            sentinel_policy="STEP_UP",
            status="active",
            tags=["LDAP", "TOTP", "FIDO2"],
            linked_ids=["path-ot-4eyes", "proto-ot-rdp"],
            graph_node_id="usr:elena",
            notes="Maps AD security groups into single-tenant Airlock roles.",
        ),
        BoardCard(
            id="id-oidc-radius",
            column="identities",
            title="OIDC + RADIUS MFA Bridge",
            subtitle="Entra ID / Keycloak SSO + RADIUS Challenge",
            zone="corp-idp",
            protocol="OIDC + RADIUS",
            auth_mode="Passkey + RADIUS OTP",
            sentinel_policy="WARN",
            status="configured",
            tags=["OIDC", "RADIUS", "SAML2"],
            linked_ids=["path-sre-jit", "proto-eu-ssh"],
            graph_node_id="usr:marco",
            notes="Strict TLS verification enabled; hardware token fallback via RADIUS.",
        ),
        BoardCard(
            id="id-mcp-agent",
            column="identities",
            title="AI Coding / Ops MCP Agents",
            subtitle="OAuth 2.1 + S256 PKCE scoped non-human clients",
            zone="ai-plane",
            protocol="OAuth 2.1 / MCP",
            auth_mode="PKCE + Scoped Token",
            sentinel_policy="AUTO_KILL",
            status="onboarding",
            tags=["MCP", "NHI", "PKCE"],
            linked_ids=["path-sre-jit", "proto-k8s"],
            graph_node_id="agt:claude-mcp",
            notes="Agents never receive raw SSH keys or DB passwords.",
        ),
        # 2. Access Paths & Approvals
        BoardCard(
            id="path-ot-4eyes",
            column="paths",
            title="OT Break-Glass (4-Eyes + Auto-Rotate)",
            subtitle="Dual approval + single-use password checkout",
            zone="ot-scada",
            protocol="JIT Workflow DAG",
            auth_mode="Single-Use Password",
            sentinel_policy="AUTO_KILL",
            status="active",
            tags=["Single-Use", "4-Eyes", "Break-Glass"],
            linked_ids=["id-ad-ldap", "proto-ot-rdp", "ast-scada-hmi", "sen-kill-switch"],
            graph_node_id="jit:scada-win",
            notes="Auto-rotates target credential immediately upon session termination.",
        ),
        BoardCard(
            id="path-sre-jit",
            column="paths",
            title="EU-Prod JIT Elevation (2h TTL)",
            subtitle="Slack/Teams 1-click approval -> auto-revoke",
            zone="eu-prod",
            protocol="JIT Approval",
            auth_mode="Single-Use Token",
            sentinel_policy="STEP_UP",
            status="configured",
            tags=["ZSP", "JIT", "ChatOps"],
            linked_ids=["id-oidc-radius", "id-mcp-agent", "proto-eu-ssh", "proto-k8s"],
            graph_node_id="role:sre-jit",
            notes="Zero standing privileges; active sockets terminate at TTL expiry.",
        ),
        # 3. Gateways & Protocols
        BoardCard(
            id="proto-ot-rdp",
            column="protocols",
            title="OT Airlock Jumpbox (RDP / VNC / WinRM)",
            subtitle="Clientless HTML5 guacd canvas + clipboard ACL",
            zone="ot-dmz",
            protocol="RDP (guacd) + WinRM",
            auth_mode="Single-Use Token",
            sentinel_policy="AUTO_KILL",
            status="active",
            tags=["RDP", "VNC", "WinRM"],
            linked_ids=["path-ot-4eyes", "ast-scada-hmi", "sen-kill-switch"],
            graph_node_id="gw:ot-airgap",
            notes="Browser-only RDP isolation across OT DMZ boundary.",
        ),
        BoardCard(
            id="proto-eu-ssh",
            column="protocols",
            title="EU-West KoKo Bastion (SSH / SFTP / DB)",
            subtitle="OpenBao SSH CA 15m certs + psql/mysql proxy",
            zone="dmz",
            protocol="SSH / SFTP / SQL",
            auth_mode="OpenBao SSH CA",
            sentinel_policy="STEP_UP",
            status="active",
            tags=["SSH", "SFTP", "SSH-CA"],
            linked_ids=["path-sre-jit", "ast-pg-core", "sen-pgvector-audit"],
            graph_node_id="gw:eu-bastion",
            notes="Single-use connection tokens consumed atomically via Redis GETDEL.",
        ),
        BoardCard(
            id="proto-k8s",
            column="protocols",
            title="Kubernetes & MCP Proxy",
            subtitle="Audited kubectl shell + /koko/mcp Streamable HTTP",
            zone="dmz",
            protocol="K8s + MCP",
            auth_mode="OAuth 2.1 + Cert",
            sentinel_policy="STEP_UP",
            status="onboarding",
            tags=["K8s", "MCP", "kubectl"],
            linked_ids=["path-sre-jit", "ast-k8s-ctrl", "sen-pgvector-audit"],
            graph_node_id="gw:eu-bastion",
            notes="Enforces CommandFilterACL on destructive pod/namespace commands.",
        ),
        # 4. Protected Assets & Zones
        BoardCard(
            id="ast-scada-hmi",
            column="assets",
            title="Water SCADA HMI Cluster",
            subtitle="Critical OT operator consoles (zone: ot-scada)",
            zone="ot-scada",
            protocol="RDP (guacd)",
            auth_mode="Auto-Rotate on Close",
            sentinel_policy="AUTO_KILL",
            status="active",
            tags=["OT", "SCADA", "Critical"],
            linked_ids=["proto-ot-rdp", "sen-kill-switch"],
            graph_node_id="ast:scada-hmi",
            notes="Tier-0 critical infrastructure; mandatory screen recording & 4-eyes.",
        ),
        BoardCard(
            id="ast-pg-core",
            column="assets",
            title="EU-Prod PostgreSQL 18 Cluster",
            subtitle="Core telemetry & vector ledger (zone: eu-prod)",
            zone="eu-prod",
            protocol="PostgreSQL 18",
            auth_mode="Dynamic PG Role",
            sentinel_policy="AUTO_KILL",
            status="active",
            tags=["PG18", "pgvector", "SQL"],
            linked_ids=["proto-eu-ssh", "sen-pgvector-audit"],
            graph_node_id="ast:pg-core",
            notes="DDL drops and bulk pg_dump exfil pipes intercepted inline.",
        ),
        BoardCard(
            id="ast-k8s-ctrl",
            column="assets",
            title="K8s Production Control Plane",
            subtitle="Cluster API & ingress controllers (zone: eu-prod)",
            zone="eu-prod",
            protocol="K8s",
            auth_mode="Scoped Audit Shell",
            sentinel_policy="STEP_UP",
            status="configured",
            tags=["Kubernetes", "Prod"],
            linked_ids=["proto-k8s", "sen-pgvector-audit"],
            graph_node_id="ast:k8s-ctrl",
            notes="Namespace-scoped kubeconfig never leaves the KoKo gateway.",
        ),
        # 5. Active AI Sentinel & Audit
        BoardCard(
            id="sen-kill-switch",
            column="sentinel",
            title="Live AI Sentinel Kill-Switch",
            subtitle="Tier-1 MITRE guard + Tier-2 sequence kill-session",
            zone="ot-scada",
            protocol="Command Stream",
            auth_mode="Automatic Enforcement",
            sentinel_policy="AUTO_KILL",
            status="active",
            tags=["AUTO_KILL", "MITRE", "Live"],
            linked_ids=["path-ot-4eyes", "proto-ot-rdp", "ast-scada-hmi"],
            graph_node_id="ast:scada-hmi",
            notes="Drops active KoKo socket and revokes token on critical score >= 90.",
        ),
        BoardCard(
            id="sen-pgvector-audit",
            column="sentinel",
            title="pgvector Semantic Audit & Replay",
            subtitle="Encrypted .cast.gz + SHA-256 storage + AI summary",
            zone="eu-prod",
            protocol="StorageService + OTLP",
            auth_mode="Immutable Ledger",
            sentinel_policy="OBSERVE",
            status="configured",
            tags=["pgvector", "Replay", "SIEM"],
            linked_ids=["proto-eu-ssh", "proto-k8s", "ast-pg-core", "ast-k8s-ctrl"],
            graph_node_id="ast:pg-core",
            notes="Stores session recordings and embeddings for natural-language audit search.",
        ),
    ]

    links: list[BoardLink] = [
        BoardLink(
            source_card_id="id-ad-ldap",
            target_card_id="path-ot-4eyes",
            label="TOTP + 4-Eyes",
            protocol="LDAPS",
        ),
        BoardLink(
            source_card_id="path-ot-4eyes",
            target_card_id="proto-ot-rdp",
            label="Single-Use Token",
            protocol="RDP (guacd)",
        ),
        BoardLink(
            source_card_id="proto-ot-rdp",
            target_card_id="ast-scada-hmi",
            label="Recorded Canvas",
            protocol="RDP",
        ),
        BoardLink(
            source_card_id="ast-scada-hmi",
            target_card_id="sen-kill-switch",
            label="Live Telemetry",
            protocol="AUTO_KILL",
        ),
        BoardLink(
            source_card_id="id-oidc-radius",
            target_card_id="path-sre-jit",
            label="Passkey + RADIUS",
            protocol="OIDC",
        ),
        BoardLink(
            source_card_id="id-mcp-agent",
            target_card_id="path-sre-jit",
            label="PKCE Read Scope",
            protocol="OAuth 2.1",
        ),
        BoardLink(
            source_card_id="path-sre-jit",
            target_card_id="proto-eu-ssh",
            label="15m SSH Cert",
            protocol="OpenBao CA",
        ),
        BoardLink(
            source_card_id="proto-eu-ssh",
            target_card_id="ast-pg-core",
            label="Dynamic PG Role",
            protocol="PostgreSQL 18",
        ),
        BoardLink(
            source_card_id="path-sre-jit",
            target_card_id="proto-k8s",
            label="Scoped Kube",
            protocol="K8s / MCP",
        ),
        BoardLink(
            source_card_id="proto-k8s",
            target_card_id="ast-k8s-ctrl",
            label="Audited Shell",
            protocol="K8s",
        ),
        BoardLink(
            source_card_id="ast-pg-core",
            target_card_id="sen-pgvector-audit",
            label="SQL & Replay",
            protocol="pgvector",
        ),
        BoardLink(
            source_card_id="ast-k8s-ctrl",
            target_card_id="sen-pgvector-audit",
            label="Command Ledger",
            protocol="OTLP / S3",
        ),
    ]

    column_specs: list[tuple[ColumnId, str, str]] = [
        ("identities", "colIdentities", "colIdentitiesDesc"),
        ("paths", "colPaths", "colPathsDesc"),
        ("protocols", "colProtocols", "colProtocolsDesc"),
        ("assets", "colAssets", "colAssetsDesc"),
        ("sentinel", "colSentinel", "colSentinelDesc"),
    ]

    columns = [
        BoardColumn(
            id=col_id,
            title_key=title_key,
            description_key=desc_key,
            cards=[c for c in cards if c.column == col_id],
        )
        for col_id, title_key, desc_key in column_specs
    ]

    return BoardBlueprint(
        organization=organization,
        editable_mode="client_draft",
        columns=columns,
        links=links,
    )
