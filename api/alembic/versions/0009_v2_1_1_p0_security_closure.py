"""Alembic 0009 migration: IdP trust-anchor pinning, password history, runtime state, TOTP steps.

Revision ID: 0009_v2_1_1_p0_security_closure
Revises: 0008_v2_1_0_production_cutover
Create Date: 2026-12-01 10:10:00
"""

from __future__ import annotations

from alembic import op

revision = "0009_v2_1_1_p0_security_closure"
down_revision = "0008_v2_1_0_production_cutover"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """Add P0-1 IdP trust-anchor columns and P0-7 state/security tables."""
    op.execute(
        """
        ALTER TABLE pam_auth_providers
            ADD COLUMN IF NOT EXISTS idp_x509_cert_pem TEXT NOT NULL DEFAULT '',
            ADD COLUMN IF NOT EXISTS token_endpoint TEXT NOT NULL DEFAULT '',
            ADD COLUMN IF NOT EXISTS jwks_uri TEXT NOT NULL DEFAULT '',
            ADD COLUMN IF NOT EXISTS issuer TEXT NOT NULL DEFAULT '',
            ADD COLUMN IF NOT EXISTS radius_shared_secret TEXT NOT NULL DEFAULT '';
        """
    )
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS pam_password_history (
            id BIGSERIAL PRIMARY KEY,
            username TEXT NOT NULL REFERENCES pam_users(username) ON DELETE CASCADE,
            password_hash TEXT NOT NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        """
    )
    op.execute(
        """
        CREATE INDEX IF NOT EXISTS ix_pam_password_history_user_created
            ON pam_password_history (username, created_at DESC);
        """
    )
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS pam_runtime_state (
            key TEXT PRIMARY KEY,
            value_json JSONB NOT NULL DEFAULT '{}'::jsonb,
            updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        """
    )
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS pam_totp_consumed_steps (
            username TEXT NOT NULL,
            time_step BIGINT NOT NULL,
            consumed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            PRIMARY KEY (username, time_step)
        );
        """
    )


def downgrade() -> None:
    """Revert v2.1.1 P0 security and state tables/columns."""
    op.execute("DROP TABLE IF EXISTS pam_totp_consumed_steps;")
    op.execute("DROP TABLE IF EXISTS pam_runtime_state;")
    op.execute("DROP TABLE IF EXISTS pam_password_history;")
    op.execute(
        """
        ALTER TABLE pam_auth_providers
            DROP COLUMN IF EXISTS radius_shared_secret,
            DROP COLUMN IF EXISTS issuer,
            DROP COLUMN IF EXISTS jwks_uri,
            DROP COLUMN IF EXISTS token_endpoint,
            DROP COLUMN IF EXISTS idp_x509_cert_pem;
        """
    )
