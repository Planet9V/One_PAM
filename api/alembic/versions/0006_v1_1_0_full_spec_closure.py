"""Alembic 0006 migration: stored_files, guest shares, policy_rules, pgvector sentinel & runbooks.

Revision ID: 0006_v1_1_0_full_spec_closure
Revises: 0005_full_persistence_tables
Create Date: 2026-11-30 05:30:00
"""

from __future__ import annotations

from alembic import op

revision = "0006_v1_1_0_full_spec_closure"
down_revision = "0005_full_persistence_tables"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """Create PostgreSQL 18 + pgvector tables required for v1.1.0 full persistence."""
    op.execute("CREATE EXTENSION IF NOT EXISTS vector;")
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS stored_files (
            id UUID PRIMARY KEY,
            object_key TEXT UNIQUE NOT NULL,
            storage_uri TEXT NOT NULL DEFAULT '',
            content_type TEXT NOT NULL DEFAULT 'application/octet-stream',
            size_bytes BIGINT NOT NULL DEFAULT 0,
            sha256 TEXT NOT NULL,
            encrypted BOOLEAN NOT NULL DEFAULT TRUE,
            storage_backend TEXT NOT NULL DEFAULT 'local',
            blob_b64 TEXT NOT NULL DEFAULT '',
            created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        """
    )
    op.execute(
        """
        ALTER TABLE stored_files
            ADD COLUMN IF NOT EXISTS encrypted BOOLEAN NOT NULL DEFAULT TRUE,
            ADD COLUMN IF NOT EXISTS storage_backend TEXT NOT NULL DEFAULT 'local',
            ADD COLUMN IF NOT EXISTS blob_b64 TEXT NOT NULL DEFAULT '';
        """
    )
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS koko_access_keys (
            key_id TEXT PRIMARY KEY,
            secret TEXT NOT NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        """
    )
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS pam_guest_shares (
            share_id TEXT PRIMARY KEY,
            session_id TEXT NOT NULL,
            host_username TEXT NOT NULL DEFAULT 'admin',
            vendor_email TEXT NOT NULL,
            verification_code TEXT NOT NULL,
            expires_at BIGINT NOT NULL,
            consumed BOOLEAN NOT NULL DEFAULT FALSE,
            revoked BOOLEAN NOT NULL DEFAULT FALSE,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        """
    )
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
        CREATE TABLE IF NOT EXISTS threat_signatures (
            sig_id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            mitre TEXT NOT NULL,
            signature_text TEXT NOT NULL,
            severity_floor INT NOT NULL DEFAULT 70,
            embedding vector(1024) NOT NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        """
    )
    op.execute(
        """
        CREATE INDEX IF NOT EXISTS idx_threat_signatures_embedding_hnsw
        ON threat_signatures USING hnsw (embedding vector_cosine_ops);
        """
    )
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS runbook_chunks (
            chunk_id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            zone TEXT NOT NULL,
            commands JSONB NOT NULL DEFAULT '[]'::jsonb,
            guidance TEXT NOT NULL,
            embedding vector(1024) NOT NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        """
    )
    op.execute(
        """
        CREATE INDEX IF NOT EXISTS idx_runbook_chunks_embedding_hnsw
        ON runbook_chunks USING hnsw (embedding vector_cosine_ops);
        """
    )


def downgrade() -> None:
    """Drop v1.1.0 tables safely."""
    op.execute("DROP TABLE IF EXISTS runbook_chunks;")
    op.execute("DROP TABLE IF EXISTS threat_signatures;")
    op.execute("DROP TABLE IF EXISTS policy_rules;")
    op.execute("DROP TABLE IF EXISTS pam_guest_shares;")
    op.execute("DROP TABLE IF EXISTS stored_files;")
