"""Alembic 0010 migration: runtime settings store and CA certificate trust bundle.

Revision ID: 0010_v2_2_0_admin_console_and_settings
Revises: 0009_v2_1_1_p0_security_closure
Create Date: 2026-12-01 18:30:00
"""

from __future__ import annotations

from alembic import op

revision = "0010_v2_2_0_admin_console_and_settings"
down_revision = "0009_v2_1_1_p0_security_closure"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """Create ``pam_settings`` and ``pam_ca_certs`` tables for v2.2.0 Admin Console."""
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS pam_settings (
            key TEXT PRIMARY KEY,
            category TEXT NOT NULL,
            value_json JSONB NOT NULL DEFAULT '{}'::jsonb,
            secret_encrypted TEXT NOT NULL DEFAULT '',
            updated_by TEXT NOT NULL DEFAULT 'system',
            updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        """
    )
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS pam_ca_certs (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            pem_bundle TEXT NOT NULL,
            sha256 TEXT NOT NULL,
            enabled BOOLEAN NOT NULL DEFAULT TRUE,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        """
    )


def downgrade() -> None:
    """Drop v2.2.0 ``pam_ca_certs`` and ``pam_settings`` tables."""
    op.execute("DROP TABLE IF EXISTS pam_ca_certs;")
    op.execute("DROP TABLE IF EXISTS pam_settings;")
