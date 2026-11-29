CREATE TABLE IF NOT EXISTS pam_sessions (
    id UUID PRIMARY KEY,
    session_key TEXT UNIQUE NOT NULL,
    operator TEXT NOT NULL,
    identity_source TEXT NOT NULL,
    asset_name TEXT NOT NULL,
    asset_zone TEXT NOT NULL,
    protocol TEXT NOT NULL,
    account_used TEXT NOT NULL,
    approval_mode TEXT NOT NULL,
    started_at TIMESTAMPTZ NOT NULL,
    ended_at TIMESTAMPTZ,
    status TEXT NOT NULL,
    max_risk_score INT NOT NULL DEFAULT 0,
    sentinel_action TEXT NOT NULL DEFAULT 'OBSERVE',
    summary TEXT NOT NULL,
    recording_uri TEXT NOT NULL DEFAULT '',
    recording_sha256 TEXT NOT NULL DEFAULT '',
    embedding_provider TEXT NOT NULL DEFAULT 'qwen3',
    embedding vector(1024),
    tsv tsvector GENERATED ALWAYS AS (
        to_tsvector(
            'simple',
            coalesce(session_key, '') || ' ' ||
            coalesce(operator, '') || ' ' ||
            coalesce(asset_name, '') || ' ' ||
            coalesce(asset_zone, '') || ' ' ||
            coalesce(protocol, '') || ' ' ||
            coalesce(summary, '')
        )
    ) STORED
);

CREATE TABLE IF NOT EXISTS pam_session_events (
    id UUID PRIMARY KEY,
    session_id UUID NOT NULL REFERENCES pam_sessions(id) ON DELETE CASCADE,
    seq_num INT NOT NULL,
    event_type TEXT NOT NULL,
    occurred_at TIMESTAMPTZ NOT NULL,
    content TEXT NOT NULL,
    output_excerpt TEXT NOT NULL DEFAULT '',
    risk_score INT NOT NULL DEFAULT 0,
    mitre_tactic TEXT NOT NULL DEFAULT '',
    sentinel_action TEXT NOT NULL DEFAULT 'OBSERVE',
    embedding_provider TEXT NOT NULL DEFAULT 'qwen3',
    embedding vector(1024),
    tsv tsvector GENERATED ALWAYS AS (
        to_tsvector(
            'simple',
            coalesce(event_type, '') || ' ' ||
            coalesce(content, '') || ' ' ||
            coalesce(output_excerpt, '') || ' ' ||
            coalesce(mitre_tactic, '')
        )
    ) STORED,
    UNIQUE (session_id, seq_num)
);

CREATE TABLE IF NOT EXISTS pam_search_documents (
    doc_key TEXT PRIMARY KEY,
    entity_type TEXT NOT NULL,
    title TEXT NOT NULL,
    zone TEXT NOT NULL DEFAULT 'default',
    protocol TEXT NOT NULL DEFAULT '',
    body TEXT NOT NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    embedding_provider TEXT NOT NULL DEFAULT 'qwen3',
    embedding vector(1024),
    tsv tsvector GENERATED ALWAYS AS (
        to_tsvector(
            'simple',
            coalesce(title, '') || ' ' ||
            coalesce(zone, '') || ' ' ||
            coalesce(protocol, '') || ' ' ||
            coalesce(body, '')
        )
    ) STORED
);

CREATE INDEX IF NOT EXISTS idx_pam_sessions_embedding_hnsw
    ON pam_sessions USING hnsw (embedding vector_cosine_ops);
CREATE INDEX IF NOT EXISTS idx_pam_sessions_tsv_gin
    ON pam_sessions USING gin (tsv);

CREATE INDEX IF NOT EXISTS idx_pam_session_events_embedding_hnsw
    ON pam_session_events USING hnsw (embedding vector_cosine_ops);
CREATE INDEX IF NOT EXISTS idx_pam_session_events_tsv_gin
    ON pam_session_events USING gin (tsv);

CREATE INDEX IF NOT EXISTS idx_pam_search_docs_embedding_hnsw
    ON pam_search_documents USING hnsw (embedding vector_cosine_ops);
CREATE INDEX IF NOT EXISTS idx_pam_search_docs_tsv_gin
    ON pam_search_documents USING gin (tsv);
