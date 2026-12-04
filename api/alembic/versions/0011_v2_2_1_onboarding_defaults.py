"""Alembic 0011 migration: recorded first-run setup state and forced password change.

Revision ID: 0011_v2_2_1_onboarding_defaults
Revises: 0010_v2_2_0_admin_console_and_settings
Create Date: 2026-12-04 19:00:00

v2.2.0 treated "any row in ``pam_users``" as "setup complete", so the setup wizard was
closed on every real stack (the bootstrap admin is always seeded). From v2.2.1 setup
completion is a recorded row in ``pam_runtime_state``. This migration records an
existing install that already has users as complete, so an upgrade never reopens the
wizard. The API applies the same rule at startup (``RuntimeSettingsStore``) for stacks
that do not run Alembic.
"""

from __future__ import annotations

from alembic import op

revision = "0011_v2_2_1_onboarding_defaults"
down_revision = "0010_v2_2_0_admin_console_and_settings"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """Add ``must_change_password`` and record setup state for installs with users."""
    op.execute(
        """
        ALTER TABLE pam_users
            ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT FALSE;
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
        INSERT INTO pam_runtime_state (key, value_json, updated_at)
        SELECT 'setup_complete',
               jsonb_build_object(
                   'complete', true,
                   'completed_at', now()::text,
                   'source', 'upgrade',
                   'by', ''
               ),
               now()
        WHERE EXISTS (SELECT 1 FROM pam_users)
        ON CONFLICT (key) DO NOTHING;
        """
    )


def downgrade() -> None:
    """Drop ``must_change_password``; the recorded setup row is left in place."""
    op.execute("ALTER TABLE pam_users DROP COLUMN IF EXISTS must_change_password;")
