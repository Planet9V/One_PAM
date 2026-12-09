"""v2.6.1 PostgreSQL 18 persistence for repeatable graph onboarding blueprints."""

from __future__ import annotations

from collections.abc import Sequence

from alembic import op

revision: str = "0017_v2_6_1_onboarding_blueprints"
down_revision: str | None = "0016_v2_6_0_tickets_email_concierge"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Create ``pam_onboarding_blueprints`` table for repeatable graph onboarding templates."""
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS pam_onboarding_blueprints (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            description TEXT NOT NULL DEFAULT '',
            sector_pack TEXT NOT NULL DEFAULT 'default_ci',
            draft_json JSONB NOT NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        """
    )


def downgrade() -> None:
    """Drop ``pam_onboarding_blueprints`` table."""
    op.execute("DROP TABLE IF EXISTS pam_onboarding_blueprints;")
