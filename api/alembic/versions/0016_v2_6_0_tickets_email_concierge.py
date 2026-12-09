"""v2.6.0 persistent ticketing, user emails, soft-provenance, and Concierge Crew tables."""

from __future__ import annotations

from collections.abc import Sequence

from alembic import op

revision: str = "0016_v2_6_0_tickets_email_concierge"
down_revision: str | None = "0015_v2_5_0_lead_status"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Create pam_tickets and concierge tables; add email/persona and soft-provenance columns."""
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS pam_tickets (
            ticket_ref TEXT PRIMARY KEY,
            provider TEXT NOT NULL DEFAULT 'builtin',
            title TEXT NOT NULL,
            description TEXT NOT NULL DEFAULT '',
            requester TEXT NOT NULL,
            asset_id TEXT NOT NULL DEFAULT '',
            zone TEXT NOT NULL DEFAULT 'ot-scada',
            priority TEXT NOT NULL DEFAULT 'normal',
            status TEXT NOT NULL DEFAULT 'open',
            external_url TEXT NOT NULL DEFAULT '',
            notes_json JSONB NOT NULL DEFAULT '[]'::jsonb,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            closed_at TIMESTAMPTZ
        );
        """
    )
    op.execute(
        """
        ALTER TABLE pam_users
            ADD COLUMN IF NOT EXISTS email TEXT NOT NULL DEFAULT '',
            ADD COLUMN IF NOT EXISTS persona TEXT NOT NULL DEFAULT '';
        """
    )
    op.execute(
        """
        ALTER TABLE pam_sessions
            ADD COLUMN IF NOT EXISTS ticket_ref TEXT NOT NULL DEFAULT '',
            ADD COLUMN IF NOT EXISTS jit_request_id TEXT NOT NULL DEFAULT '',
            ADD COLUMN IF NOT EXISTS share_id TEXT NOT NULL DEFAULT '';
        """
    )
    op.execute(
        """
        ALTER TABLE audit_events
            ADD COLUMN IF NOT EXISTS ticket_ref TEXT NOT NULL DEFAULT '',
            ADD COLUMN IF NOT EXISTS jit_request_id TEXT NOT NULL DEFAULT '',
            ADD COLUMN IF NOT EXISTS share_id TEXT NOT NULL DEFAULT '';
        """
    )
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS pam_concierge_threads (
            thread_id TEXT PRIMARY KEY,
            username TEXT NOT NULL,
            role TEXT NOT NULL,
            specialist TEXT NOT NULL DEFAULT 'field_concierge',
            title TEXT NOT NULL DEFAULT 'New Operational Thread',
            created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        """
    )
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS pam_concierge_messages (
            message_id TEXT PRIMARY KEY,
            thread_id TEXT NOT NULL REFERENCES pam_concierge_threads(thread_id) ON DELETE CASCADE,
            sender TEXT NOT NULL,
            content TEXT NOT NULL,
            tool_calls_json JSONB NOT NULL DEFAULT '[]'::jsonb,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        """
    )
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS pam_concierge_actions (
            action_id TEXT PRIMARY KEY,
            thread_id TEXT NOT NULL REFERENCES pam_concierge_threads(thread_id) ON DELETE CASCADE,
            username TEXT NOT NULL,
            specialist TEXT NOT NULL,
            tool_name TEXT NOT NULL,
            title TEXT NOT NULL,
            summary TEXT NOT NULL DEFAULT '',
            args_json JSONB NOT NULL DEFAULT '{}'::jsonb,
            status TEXT NOT NULL DEFAULT 'pending_confirmation',
            result_json JSONB NOT NULL DEFAULT '{}'::jsonb,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            resolved_at TIMESTAMPTZ
        );
        """
    )


def downgrade() -> None:
    """Drop v2.6.0 Concierge tables and pam_tickets."""
    op.execute("DROP TABLE IF EXISTS pam_concierge_actions;")
    op.execute("DROP TABLE IF EXISTS pam_concierge_messages;")
    op.execute("DROP TABLE IF EXISTS pam_concierge_threads;")
    op.execute("DROP TABLE IF EXISTS pam_tickets;")
