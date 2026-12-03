-- Velocity AI — aggregation store schema.
--
-- The news_item table mirrors the @velocity/schema NewsItem shape. The nested
-- source object is flattened into source_* columns; tags is a text[]. dedup_hash
-- carries a unique index so duplicate stories cannot land twice, and a GIN
-- full-text index over title + summary backs search (see docs/DATA_MODEL.md).
--
-- Idempotent: safe to run on every startup / migration.

CREATE TABLE IF NOT EXISTS news_item (
    id                UUID PRIMARY KEY,
    kind              TEXT NOT NULL CHECK (kind IN ('article', 'tweet', 'market')),
    title             TEXT NOT NULL,
    summary           TEXT NOT NULL DEFAULT '',
    body              TEXT,
    url               TEXT NOT NULL,
    image_url         TEXT,
    source_name       TEXT NOT NULL,
    source_handle     TEXT,
    source_avatar_url TEXT,
    source_icon_url   TEXT,
    sector            TEXT NOT NULL CHECK (
                          sector IN ('finance', 'tech', 'gaming', 'sports', 'world', 'crypto')
                      ),
    tags              TEXT[] NOT NULL DEFAULT '{}',
    timestamp         TIMESTAMPTZ NOT NULL,
    ingested_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    engagement_score  DOUBLE PRECISION NOT NULL DEFAULT 0,
    rank_score        DOUBLE PRECISION,
    cluster_id        UUID,
    dedup_hash        TEXT NOT NULL
);

-- Dedup guard: one row per story signature.
CREATE UNIQUE INDEX IF NOT EXISTS news_item_dedup_hash_key
    ON news_item (dedup_hash);

-- Full-text search over headline + summary.
CREATE INDEX IF NOT EXISTS news_item_fts_idx
    ON news_item
    USING GIN (
        to_tsvector(
            'english',
            coalesce(title, '') || ' ' || coalesce(summary, '')
        )
    );

-- Common access paths: by sector and by recency.
CREATE INDEX IF NOT EXISTS news_item_sector_idx ON news_item (sector);
CREATE INDEX IF NOT EXISTS news_item_timestamp_idx ON news_item (timestamp DESC);
CREATE INDEX IF NOT EXISTS news_item_cluster_idx ON news_item (cluster_id);

-- Velocity AI — market ticks (ticker strip).
--
-- One row per display symbol; the latest poll wins. Keyed by symbol so an
-- upsert (ON CONFLICT (symbol) DO UPDATE) keeps only the newest price,
-- changePct, and asOf. Mirrors the @velocity/schema MarketTick shape.
--
-- Idempotent: safe to run on every startup / migration.

CREATE TABLE IF NOT EXISTS market_tick (
    symbol      TEXT PRIMARY KEY,
    price       DOUBLE PRECISION NOT NULL,
    change_pct  DOUBLE PRECISION NOT NULL,
    as_of       TIMESTAMPTZ NOT NULL,
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Freshest ticks first for the ticker strip.
CREATE INDEX IF NOT EXISTS market_tick_as_of_idx ON market_tick (as_of DESC);
