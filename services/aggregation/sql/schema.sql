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

-- Velocity AI — Phase 7 personalisation tables.
--
-- These power the "For you" ranker and read-driven interest learning. There is
-- no auth system yet, so user_id is an opaque client-supplied id (e.g. a device
-- or install id); the schema is ready for a real users table to reference later.
--
-- Idempotent: safe to run on every startup / migration.

-- One learned interest profile per user. weights is a jsonb map of
-- sector -> affinity (0..1), mirroring @velocity/schema InterestProfile.
CREATE TABLE IF NOT EXISTS interest_profile (
    user_id          TEXT PRIMARY KEY,
    weights          JSONB NOT NULL DEFAULT '{}'::jsonb,
    followed_handles TEXT[] NOT NULL DEFAULT '{}',
    muted_sources    TEXT[] NOT NULL DEFAULT '{}',
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Append-only reading history. Each row is one "user read this item" signal,
-- consumed by the interest learner to update interest_profile.
CREATE TABLE IF NOT EXISTS read_event (
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id    TEXT NOT NULL,
    item_id    UUID NOT NULL,
    sector     TEXT NOT NULL CHECK (
                   sector IN ('finance', 'tech', 'gaming', 'sports', 'world', 'crypto')
               ),
    read_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Access path: a user's reads, newest first.
CREATE INDEX IF NOT EXISTS read_event_user_idx ON read_event (user_id, read_at DESC);

-- Registered push targets for notifications (APNs / FCM / web push). One row
-- per device token; a user may have several. platform selects the sender.
CREATE TABLE IF NOT EXISTS device_token (
    token       TEXT PRIMARY KEY,
    user_id     TEXT NOT NULL,
    platform    TEXT NOT NULL CHECK (platform IN ('apns', 'fcm', 'webpush')),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS device_token_user_idx ON device_token (user_id);
