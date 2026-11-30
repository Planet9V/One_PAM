"""Phase 1B/1C identity, Passkeys, ltree assets, and encrypted storage tables.

Revision ID: 0002_phase1_identity_assets_vault
Revises: 0001_initial_airlock_schema
Create Date: 2026-11-29 18:00:00
"""

from __future__ import annotations

from alembic import op
from onepam.assets.store import ASSET_SCHEMA_STATEMENTS
from onepam.auth.store import AUTH_SCHEMA_STATEMENTS

revision = "0002_phase1_identity_assets_vault"
down_revision = "0001_initial_airlock_schema"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """Create identity, Passkey, and PostgreSQL ltree asset tables."""
    for stmt in AUTH_SCHEMA_STATEMENTS:
        op.execute(stmt)
    for stmt in ASSET_SCHEMA_STATEMENTS:
        op.execute(stmt)
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS stored_files (
            id UUID PRIMARY KEY,
            object_key TEXT UNIQUE NOT NULL,
            storage_uri TEXT NOT NULL,
            sha256 TEXT NOT NULL,
            size_bytes BIGINT NOT NULL,
            content_type TEXT NOT NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        """
    )


def downgrade() -> None:
    """Drop Phase 1B/1C tables in reverse dependency order."""
    op.execute("DROP TABLE IF EXISTS stored_files CASCADE;")
    op.execute("DROP TABLE IF EXISTS pam_assets CASCADE;")
    op.execute("DROP TABLE IF EXISTS pam_asset_nodes CASCADE;")
    op.execute("DROP TABLE IF EXISTS pam_passkeys CASCADE;")
    op.execute("DROP TABLE IF EXISTS pam_auth_providers CASCADE;")
    op.execute("DROP TABLE IF EXISTS pam_users CASCADE;")
