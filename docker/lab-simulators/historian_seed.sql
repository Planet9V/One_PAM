-- Synthetic SCADA Historian Seed Schema for Eigenia Airlock Turnkey Lab Kit

CREATE TABLE IF NOT EXISTS substation_tags (
    id BIGSERIAL PRIMARY KEY,
    tag_name TEXT NOT NULL,
    substation TEXT NOT NULL,
    value DOUBLE PRECISION NOT NULL,
    unit TEXT NOT NULL,
    quality TEXT NOT NULL,
    recorded_at TIMESTAMPTZ NOT NULL
);

INSERT INTO substation_tags (tag_name, substation, value, unit, quality, recorded_at)
SELECT
    'substation.bay' || ((g % 8) + 1) || '.' ||
    (ARRAY['bus_kv', 'freq_hz', 'ia_amps', 'mw_flow', 'xfmr_temp_c'])[1 + (g % 5)],
    'SUB-NORTH-' || LPAD(((g % 4) + 1)::text, 2, '0'),
    ROUND((60.0 + ((g % 100) - 50) * 0.002)::numeric, 4)::double precision,
    (ARRAY['kV', 'Hz', 'A', 'MW', 'C'])[1 + (g % 5)],
    CASE WHEN g % 97 = 0 THEN 'SUSPECT' ELSE 'GOOD' END,
    NOW() - ((10000 - g) * INTERVAL '5 seconds')
FROM generate_series(1, 10000) AS g;

CREATE INDEX IF NOT EXISTS idx_substation_tags_name ON substation_tags (tag_name);

CREATE TABLE IF NOT EXISTS operator_sessions (
    id BIGSERIAL PRIMARY KEY,
    operator_name TEXT NOT NULL,
    zone TEXT NOT NULL,
    operator_token TEXT NOT NULL,
    api_key TEXT NOT NULL,
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO operator_sessions (operator_name, zone, operator_token, api_key)
VALUES
    ('elena', 'ot-substation', 'tok-lab-secret-001', 'ak-live-99887766'),
    ('marcus', 'ot-scada', 'tok-lab-secret-002', 'ak-live-55443322');
