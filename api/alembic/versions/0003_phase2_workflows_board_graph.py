"""Phase 2 persisted Kanban board and Visual Approval Workflow tables.

Revision ID: 0003_phase2_workflows_board_graph
Revises: 0002_phase1_identity_assets_vault
Create Date: 2026-11-29 18:15:00
"""

from __future__ import annotations

from alembic import op
from onepam.board.store import BOARD_SCHEMA_STATEMENTS
from onepam.workflows.store import WORKFLOW_SCHEMA_STATEMENTS

revision = "0003_phase2_workflows_board_graph"
down_revision = "0002_phase1_identity_assets_vault"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """Create persisted Kanban board, visual workflows, and JIT elevation tables."""
    for stmt in BOARD_SCHEMA_STATEMENTS:
        op.execute(stmt)
    for stmt in WORKFLOW_SCHEMA_STATEMENTS:
        op.execute(stmt)


def downgrade() -> None:
    """Drop Phase 2 board and workflow tables."""
    op.execute("DROP TABLE IF EXISTS pam_jit_requests CASCADE;")
    op.execute("DROP TABLE IF EXISTS pam_workflows CASCADE;")
    op.execute("DROP TABLE IF EXISTS pam_board_links CASCADE;")
    op.execute("DROP TABLE IF EXISTS pam_board_cards CASCADE;")
