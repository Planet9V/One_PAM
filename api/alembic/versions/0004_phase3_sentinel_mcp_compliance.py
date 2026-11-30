"""Phase 3 threat vector signatures, runbooks, and MCP client tables.

Revision ID: 0004_phase3_sentinel_mcp_compliance
Revises: 0003_phase2_workflows_board_graph
Create Date: 2026-11-29 18:30:00
"""

from __future__ import annotations

from alembic import op

revision = "0004_phase3_sentinel_mcp_compliance"
down_revision = "0003_phase2_workflows_board_graph"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """Create Phase 3 threat signatures, RAG runbooks, and MCP client tables."""
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS pam_mcp_clients (
            client_id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            agent_type TEXT NOT NULL,
            allowed_zones JSONB NOT NULL DEFAULT '["eu-prod"]'::jsonb,
            scopes JSONB NOT NULL DEFAULT '["agent:access"]'::jsonb,
            require_pkce BOOLEAN NOT NULL DEFAULT TRUE,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        """
    )
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS pam_threat_signatures (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            mitre TEXT NOT NULL,
            signature_text TEXT NOT NULL,
            severity_floor INT NOT NULL DEFAULT 75
        );
        """
    )


def downgrade() -> None:
    """Drop Phase 3 Sentinel and MCP client tables."""
    op.execute("DROP TABLE IF EXISTS pam_threat_signatures CASCADE;")
    op.execute("DROP TABLE IF EXISTS pam_mcp_clients CASCADE;")
