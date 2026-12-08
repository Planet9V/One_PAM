"""Add Wave 3 v2.4.0 pam_fleet_nodes table for G&T Co-op / MSSP multi-node telemetry."""

from __future__ import annotations

from alembic import op

revision = "0013_v2_4_0_fleet_fips_db_proxy"
down_revision = "0012_v2_3_0_edge_scim_importers"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS pam_fleet_nodes (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            region TEXT NOT NULL DEFAULT 'us-central',
            sector TEXT NOT NULL DEFAULT 'electric_coop',
            base_url TEXT NOT NULL,
            encrypted_token TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL DEFAULT 'unknown',
            version TEXT NOT NULL DEFAULT '',
            fips_enabled BOOLEAN NOT NULL DEFAULT FALSE,
            active_sessions INT NOT NULL DEFAULT 0,
            edge_nodes_online INT NOT NULL DEFAULT 0,
            audit_chain_valid BOOLEAN,
            last_error TEXT NOT NULL DEFAULT '',
            last_polled_at TIMESTAMPTZ,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        """
    )


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS pam_fleet_nodes;")
