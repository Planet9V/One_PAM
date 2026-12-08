"""Add Wave 3 v2.4.0 pam_solution_leads table for vertical business site inquiries."""

from __future__ import annotations

from alembic import op

revision = "0014_v2_4_0_solution_leads"
down_revision = "0013_v2_4_0_fleet_fips_db_proxy"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS pam_solution_leads (
            id TEXT PRIMARY KEY,
            slug TEXT NOT NULL,
            brand_name TEXT NOT NULL,
            organization TEXT NOT NULL,
            contact_name TEXT NOT NULL,
            email TEXT NOT NULL,
            role_title TEXT NOT NULL DEFAULT '',
            site_count INT NOT NULL DEFAULT 1,
            notes TEXT NOT NULL DEFAULT '',
            created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        """
    )


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS pam_solution_leads;")
