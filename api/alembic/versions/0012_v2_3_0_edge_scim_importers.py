"""Alembic 0012 migration: outbound edge nodes, SCIM 2.0 provisioning & OT asset import runs.

Revision ID: 0012_v2_3_0_edge_scim_importers
Revises: 0011_v2_2_1_onboarding_defaults
Create Date: 2026-12-08 12:00:00
"""

from __future__ import annotations

from alembic import op

revision = "0012_v2_3_0_edge_scim_importers"
down_revision = "0011_v2_2_1_onboarding_defaults"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """Create Wave 2 tables and add SCIM lifecycle fields onto ``pam_users``."""
    op.execute(
        """
        ALTER TABLE pam_users
            ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT TRUE,
            ADD COLUMN IF NOT EXISTS external_id TEXT NOT NULL DEFAULT '',
            ADD COLUMN IF NOT EXISTS revoked_before BIGINT NOT NULL DEFAULT 0;
        """
    )
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS pam_edge_nodes (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            zone TEXT NOT NULL,
            ltree_prefix TEXT NOT NULL DEFAULT 'eigenia',
            token_hash TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'enrolled',
            agent_version TEXT NOT NULL DEFAULT '',
            remote_addr TEXT NOT NULL DEFAULT '',
            capabilities JSONB NOT NULL DEFAULT '[]'::jsonb,
            allowed_cidrs JSONB NOT NULL DEFAULT '[]'::jsonb,
            last_heartbeat_at TIMESTAMPTZ,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            revoked_at TIMESTAMPTZ
        );
        """
    )
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS pam_scim_tokens (
            id TEXT PRIMARY KEY,
            label TEXT NOT NULL,
            token_hash TEXT NOT NULL,
            enabled BOOLEAN NOT NULL DEFAULT TRUE,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            last_used_at TIMESTAMPTZ
        );
        """
    )
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS pam_scim_groups (
            id TEXT PRIMARY KEY,
            display_name TEXT UNIQUE NOT NULL,
            external_id TEXT NOT NULL DEFAULT '',
            mapped_role TEXT NOT NULL DEFAULT 'Operator',
            mapped_zones JSONB NOT NULL DEFAULT '["*"]'::jsonb,
            members JSONB NOT NULL DEFAULT '[]'::jsonb,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        """
    )
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS pam_asset_import_runs (
            id TEXT PRIMARY KEY,
            source TEXT NOT NULL,
            mode TEXT NOT NULL,
            actor TEXT NOT NULL,
            dry_run BOOLEAN NOT NULL DEFAULT TRUE,
            created_count INT NOT NULL DEFAULT 0,
            updated_count INT NOT NULL DEFAULT 0,
            skipped_count INT NOT NULL DEFAULT 0,
            nodes_created INT NOT NULL DEFAULT 0,
            warnings_json JSONB NOT NULL DEFAULT '[]'::jsonb,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        """
    )


def downgrade() -> None:
    """Drop Wave 2 tables and remove SCIM user columns."""
    op.execute("DROP TABLE IF EXISTS pam_asset_import_runs;")
    op.execute("DROP TABLE IF EXISTS pam_scim_groups;")
    op.execute("DROP TABLE IF EXISTS pam_scim_tokens;")
    op.execute("DROP TABLE IF EXISTS pam_edge_nodes;")
    op.execute(
        """
        ALTER TABLE pam_users
            DROP COLUMN IF EXISTS revoked_before,
            DROP COLUMN IF EXISTS external_id,
            DROP COLUMN IF EXISTS active;
        """
    )
