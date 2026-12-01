"""Alembic 0008 migration: extend pam_assets for wire gateways/rotation & persist host keys.

Revision ID: 0008_v2_1_0_production_cutover
Revises: 0007_v1_2_0_schema_hygiene
Create Date: 2026-11-30 22:10:00
"""

from __future__ import annotations

from alembic import op

revision = "0008_v2_1_0_production_cutover"
down_revision = "0007_v1_2_0_schema_hygiene"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """Add OT gateway, historian, host-key, and rotation columns plus host key storage table."""
    op.execute(
        """
        ALTER TABLE pam_assets
            ADD COLUMN IF NOT EXISTS read_only BOOLEAN NOT NULL DEFAULT FALSE,
            ADD COLUMN IF NOT EXISTS http_url TEXT NOT NULL DEFAULT '',
            ADD COLUMN IF NOT EXISTS serial_host TEXT NOT NULL DEFAULT '',
            ADD COLUMN IF NOT EXISTS serial_port INT NOT NULL DEFAULT 0,
            ADD COLUMN IF NOT EXISTS historian_engine TEXT NOT NULL DEFAULT '',
            ADD COLUMN IF NOT EXISTS historian_dsn_ref TEXT NOT NULL DEFAULT '',
            ADD COLUMN IF NOT EXISTS ssh_host_key_fingerprint TEXT NOT NULL DEFAULT '',
            ADD COLUMN IF NOT EXISTS rotation_protocol TEXT NOT NULL DEFAULT '',
            ADD COLUMN IF NOT EXISTS rotation_meta JSONB NOT NULL DEFAULT '{}'::jsonb;
        """
    )
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS pam_gateway_host_keys (
            id TEXT PRIMARY KEY,
            algorithm TEXT NOT NULL,
            encrypted_private_key TEXT NOT NULL,
            public_key TEXT NOT NULL,
            fingerprint TEXT NOT NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        """
    )


def downgrade() -> None:
    """Remove v2.1.0 asset metadata columns and gateway host key table."""
    op.execute("DROP TABLE IF EXISTS pam_gateway_host_keys;")
    op.execute(
        """
        ALTER TABLE pam_assets
            DROP COLUMN IF EXISTS rotation_meta,
            DROP COLUMN IF EXISTS rotation_protocol,
            DROP COLUMN IF EXISTS ssh_host_key_fingerprint,
            DROP COLUMN IF EXISTS historian_dsn_ref,
            DROP COLUMN IF EXISTS historian_engine,
            DROP COLUMN IF EXISTS serial_port,
            DROP COLUMN IF EXISTS serial_host,
            DROP COLUMN IF EXISTS http_url,
            DROP COLUMN IF EXISTS read_only;
        """
    )
