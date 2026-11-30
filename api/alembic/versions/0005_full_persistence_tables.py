"""Full persistence tables for vault accounts, single-use tokens, and rotations.

Revision ID: 0005_full_persistence_tables
Revises: 0004_phase3_sentinel_mcp_compliance
Create Date: 2026-11-29 19:10:00
"""

from __future__ import annotations

from alembic import op

revision = "0005_full_persistence_tables"
down_revision = "0004_phase3_sentinel_mcp_compliance"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """Create PostgreSQL tables for accounts, single-use tokens, and rotation jobs."""
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS pam_accounts (
            id TEXT PRIMARY KEY,
            asset_id TEXT NOT NULL,
            username TEXT NOT NULL,
            auth_mode TEXT NOT NULL DEFAULT 'vault_secret',
            privileged BOOLEAN NOT NULL DEFAULT TRUE,
            auto_rotate_after_use BOOLEAN NOT NULL DEFAULT FALSE,
            vault_backend TEXT NOT NULL DEFAULT 'local_aes_gcm',
            secret_ref TEXT NOT NULL,
            secret_version INT NOT NULL DEFAULT 1,
            rotation_pending BOOLEAN NOT NULL DEFAULT FALSE,
            last_rotated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        """
    )
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS pam_single_use_tokens (
            token_id TEXT PRIMARY KEY,
            asset_id TEXT NOT NULL,
            account_id TEXT NOT NULL,
            principal TEXT NOT NULL,
            mode TEXT NOT NULL,
            consumed BOOLEAN NOT NULL DEFAULT FALSE,
            expires_at TIMESTAMPTZ NOT NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        """
    )
    op.execute(
        """
        CREATE INDEX IF NOT EXISTS ix_pam_single_use_tokens_expires
            ON pam_single_use_tokens (expires_at);
        """
    )
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS pam_rotation_jobs (
            job_id TEXT PRIMARY KEY,
            account_id TEXT NOT NULL,
            asset_id TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'pending',
            attempts INT NOT NULL DEFAULT 0,
            last_error TEXT NOT NULL DEFAULT '',
            created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            completed_at TIMESTAMPTZ NULL
        );
        """
    )


def downgrade() -> None:
    """Drop persistence tables created in revision 0005."""
    op.execute("DROP TABLE IF EXISTS pam_rotation_jobs CASCADE;")
    op.execute("DROP TABLE IF EXISTS pam_single_use_tokens CASCADE;")
    op.execute("DROP TABLE IF EXISTS pam_accounts CASCADE;")
