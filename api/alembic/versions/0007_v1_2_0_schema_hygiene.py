"""Alembic 0007 migration: reconcile legacy duplicate tables (policy_rules & pam_threat_signatures).

Revision ID: 0007_v1_2_0_schema_hygiene
Revises: 0006_v1_1_0_full_spec_closure
Create Date: 2026-11-30 10:10:00
"""

from __future__ import annotations

from alembic import op

revision = "0007_v1_2_0_schema_hygiene"
down_revision = "0006_v1_1_0_full_spec_closure"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """Consolidate duplicate ACL/threat tables into canonical tables."""
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS pam_policy_acls (
            id TEXT PRIMARY KEY,
            acl_kind TEXT NOT NULL,
            name TEXT NOT NULL,
            zone TEXT NOT NULL DEFAULT '*',
            enabled BOOLEAN NOT NULL DEFAULT TRUE,
            priority INT NOT NULL DEFAULT 100,
            spec_json JSONB NOT NULL DEFAULT '{}'::jsonb,
            updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        """
    )
    op.execute(
        """
        DO $$
        BEGIN
            IF EXISTS (
                SELECT 1 FROM information_schema.tables
                WHERE table_schema = 'public' AND table_name = 'policy_rules'
            ) THEN
                INSERT INTO pam_policy_acls (
                    id, acl_kind, name, enabled, priority, spec_json, updated_at
                )
                SELECT rule_id, kind, name, enabled, priority, payload, created_at
                FROM policy_rules
                ON CONFLICT (id) DO NOTHING;
                DROP TABLE policy_rules;
            END IF;
        END $$;
        """
    )
    op.execute("DROP TABLE IF EXISTS pam_threat_signatures;")


def downgrade() -> None:
    """Restore empty legacy helper tables for schema downgrade compatibility."""
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS policy_rules (
            rule_id TEXT PRIMARY KEY,
            kind TEXT NOT NULL,
            name TEXT NOT NULL,
            enabled BOOLEAN NOT NULL DEFAULT TRUE,
            priority INT NOT NULL DEFAULT 100,
            payload JSONB NOT NULL DEFAULT '{}'::jsonb,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        """
    )
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS pam_threat_signatures (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            mitre TEXT NOT NULL,
            signature_text TEXT NOT NULL,
            severity_floor INT NOT NULL DEFAULT 75
        );
        """
    )
