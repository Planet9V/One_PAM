"""v2.5.0 add status column to pam_solution_leads."""

from __future__ import annotations

from collections.abc import Sequence

from alembic import op

revision: str = "0015_v2_5_0_lead_status"
down_revision: str | None = "0014_v2_4_0_solution_leads"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Add lead status tracking column to pam_solution_leads."""
    op.execute(
        "ALTER TABLE pam_solution_leads "
        "ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'new';"
    )


def downgrade() -> None:
    """Drop lead status column from pam_solution_leads."""
    op.execute("ALTER TABLE pam_solution_leads DROP COLUMN IF EXISTS status;")
