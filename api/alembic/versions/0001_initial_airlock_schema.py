"""Initial PostgreSQL 18 + pgvector + partitioned audit schema for Eigenia Airlock.

Revision ID: 0001_initial_airlock_schema
Revises:
Create Date: 2026-11-29 17:38:00
"""

from __future__ import annotations

from alembic import op
from onepam.search.store import _SCHEMA_STATEMENTS

revision = "0001_initial_airlock_schema"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    """Create extensions, session/search tables, HNSW/GIN indexes, and partitioned audits."""
    for stmt in _SCHEMA_STATEMENTS:
        op.execute(stmt)


def downgrade() -> None:
    """Drop Phase 1A tables in reverse dependency order."""
    op.execute("DROP TABLE IF EXISTS audit_events CASCADE;")
    op.execute("DROP TABLE IF EXISTS pam_search_documents CASCADE;")
    op.execute("DROP TABLE IF EXISTS pam_session_events CASCADE;")
    op.execute("DROP TABLE IF EXISTS pam_sessions CASCADE;")
