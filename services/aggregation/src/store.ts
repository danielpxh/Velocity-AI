/**
 * PostgreSQL store for NewsItems using node-postgres (pg).
 *
 * All queries are parameterised. Dedup happens at write time: inserts use
 * ON CONFLICT (dedup_hash) DO NOTHING so a duplicate story is silently skipped
 * and the caller learns whether a row was actually written.
 */

import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { Pool, type PoolClient, type QueryResultRow } from "pg";
import type { MarketTick, NewsItem, Sector } from "@velocity/schema";
import { requireEnv } from "./env.js";
import { logger } from "./logger.js";

const MODULE_DIR = dirname(fileURLToPath(import.meta.url));
/** schema.sql lives in services/aggregation/sql, i.e. ../sql from dist or src. */
const SCHEMA_PATH = join(MODULE_DIR, "..", "sql", "schema.sql");

/** Row shape as stored in Postgres (snake_case columns). */
interface NewsItemRow extends QueryResultRow {
  readonly id: string;
  readonly kind: string;
  readonly title: string;
  readonly summary: string;
  readonly body: string | null;
  readonly url: string;
  readonly image_url: string | null;
  readonly source_name: string;
  readonly source_handle: string | null;
  readonly source_avatar_url: string | null;
  readonly source_icon_url: string | null;
  readonly sector: string;
  readonly tags: string[];
  readonly timestamp: Date;
  readonly ingested_at: Date;
  readonly engagement_score: number;
  readonly rank_score: number | null;
  readonly cluster_id: string | null;
  readonly dedup_hash: string;
}

/** Row shape of market_tick (snake_case columns). */
interface MarketTickRow extends QueryResultRow {
  readonly symbol: string;
  readonly price: number;
  readonly change_pct: number;
  readonly as_of: Date;
}

function rowToMarketTick(row: MarketTickRow): MarketTick {
  return {
    symbol: row.symbol,
    price: row.price,
    changePct: row.change_pct,
    asOf: row.as_of.toISOString(),
  };
}

function rowToNewsItem(row: NewsItemRow): NewsItem {
  const item: NewsItem = {
    id: row.id,
    kind: row.kind as NewsItem["kind"],
    title: row.title,
    summary: row.summary,
    url: row.url,
    source: { name: row.source_name },
    sector: row.sector as Sector,
    tags: row.tags,
    timestamp: row.timestamp.toISOString(),
    ingestedAt: row.ingested_at.toISOString(),
    engagementScore: row.engagement_score,
    dedupHash: row.dedup_hash,
  };
  if (row.body !== null) item.body = row.body;
  if (row.image_url !== null) item.imageUrl = row.image_url;
  if (row.source_handle !== null) item.source.handle = row.source_handle;
  if (row.source_avatar_url !== null) {
    item.source.avatarUrl = row.source_avatar_url;
  }
  if (row.source_icon_url !== null) item.source.iconUrl = row.source_icon_url;
  if (row.rank_score !== null) item.rankScore = row.rank_score;
  if (row.cluster_id !== null) item.clusterId = row.cluster_id;
  return item;
}

export class NewsStore {
  private readonly pool: Pool;

  constructor(pool?: Pool) {
    this.pool =
      pool ??
      new Pool({
        connectionString: requireEnv("DATABASE_URL"),
      });
  }

  /** Applies the DDL. Idempotent — safe to call on every startup. */
  async migrate(): Promise<void> {
    const ddl = await readFile(SCHEMA_PATH, "utf8");
    await this.pool.query(ddl);
    logger.info("store migrated", { schema: SCHEMA_PATH });
  }

  /**
   * Returns true if a row with the given dedupHash already exists. The insert
   * path relies on the unique index as the authoritative guard; this is for
   * callers that want to check before doing expensive work.
   */
  async existsByDedupHash(dedupHash: string): Promise<boolean> {
    const result = await this.pool.query<{ exists: boolean }>(
      "SELECT EXISTS (SELECT 1 FROM news_item WHERE dedup_hash = $1) AS exists",
      [dedupHash],
    );
    return result.rows[0]?.exists ?? false;
  }

  /**
   * Inserts a NewsItem, skipping on dedup_hash conflict. Returns true when a
   * row was written, false when it was a duplicate.
   */
  async insert(item: NewsItem): Promise<boolean> {
    const result = await this.pool.query(
      `INSERT INTO news_item (
         id, kind, title, summary, body, url, image_url,
         source_name, source_handle, source_avatar_url, source_icon_url,
         sector, tags, timestamp, ingested_at,
         engagement_score, rank_score, cluster_id, dedup_hash
       ) VALUES (
         $1, $2, $3, $4, $5, $6, $7,
         $8, $9, $10, $11,
         $12, $13, $14, $15,
         $16, $17, $18, $19
       )
       ON CONFLICT (dedup_hash) DO NOTHING`,
      [
        item.id,
        item.kind,
        item.title,
        item.summary,
        item.body ?? null,
        item.url,
        item.imageUrl ?? null,
        item.source.name,
        item.source.handle ?? null,
        item.source.avatarUrl ?? null,
        item.source.iconUrl ?? null,
        item.sector,
        item.tags,
        item.timestamp,
        item.ingestedAt,
        item.engagementScore,
        item.rankScore ?? null,
        item.clusterId ?? null,
        item.dedupHash,
      ],
    );
    return (result.rowCount ?? 0) > 0;
  }

  /**
   * Inserts many items, skipping duplicates within the same batch and against
   * the table. Each item is written in its own statement so one bad row does
   * not roll back the batch. Returns counts.
   */
  async insertMany(
    items: readonly NewsItem[],
    onInserted?: (item: NewsItem) => void,
  ): Promise<{ inserted: number; skipped: number }> {
    let inserted = 0;
    let skipped = 0;
    const seen = new Set<string>();

    for (const item of items) {
      if (seen.has(item.dedupHash)) {
        skipped += 1;
        continue;
      }
      seen.add(item.dedupHash);
      try {
        const wrote = await this.insert(item);
        if (wrote) {
          inserted += 1;
          // Notify only for genuinely new rows (post-dedup) so downstream
          // publishers never fan out a duplicate story.
          if (onInserted !== undefined) {
            onInserted(item);
          }
        } else {
          skipped += 1;
        }
      } catch (error) {
        logger.error("insert failed", {
          id: item.id,
          source: item.source.name,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    return { inserted, skipped };
  }

  /** Most recent items, newest first. */
  async recent(limit = 50): Promise<NewsItem[]> {
    const result = await this.pool.query<NewsItemRow>(
      `SELECT * FROM news_item ORDER BY timestamp DESC LIMIT $1`,
      [limit],
    );
    return result.rows.map(rowToNewsItem);
  }

  /** Full-text search over title + summary, newest first among matches. */
  async search(query: string, limit = 50): Promise<NewsItem[]> {
    const result = await this.pool.query<NewsItemRow>(
      `SELECT * FROM news_item
       WHERE to_tsvector('english', coalesce(title, '') || ' ' || coalesce(summary, ''))
             @@ plainto_tsquery('english', $1)
       ORDER BY timestamp DESC
       LIMIT $2`,
      [query, limit],
    );
    return result.rows.map(rowToNewsItem);
  }

  /**
   * Upserts one market tick keyed by symbol — latest wins. Returns true when a
   * row was inserted or updated.
   */
  async upsertTick(tick: MarketTick): Promise<boolean> {
    const result = await this.pool.query(
      `INSERT INTO market_tick (symbol, price, change_pct, as_of, updated_at)
       VALUES ($1, $2, $3, $4, now())
       ON CONFLICT (symbol) DO UPDATE SET
         price = EXCLUDED.price,
         change_pct = EXCLUDED.change_pct,
         as_of = EXCLUDED.as_of,
         updated_at = now()`,
      [tick.symbol, tick.price, tick.changePct, tick.asOf],
    );
    return (result.rowCount ?? 0) > 0;
  }

  /**
   * Upserts many ticks. Each is written in its own statement so one bad row
   * does not abort the rest. Returns how many were written.
   */
  async upsertTicks(ticks: readonly MarketTick[]): Promise<{ upserted: number }> {
    let upserted = 0;
    for (const tick of ticks) {
      try {
        const wrote = await this.upsertTick(tick);
        if (wrote) {
          upserted += 1;
        }
      } catch (error) {
        logger.error("tick upsert failed", {
          symbol: tick.symbol,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    return { upserted };
  }

  /** Latest tick per symbol, freshest first — the ticker strip. */
  async latestTicks(limit = 50): Promise<MarketTick[]> {
    const result = await this.pool.query<MarketTickRow>(
      `SELECT symbol, price, change_pct, as_of
       FROM market_tick
       ORDER BY as_of DESC
       LIMIT $1`,
      [limit],
    );
    return result.rows.map(rowToMarketTick);
  }

  /** Runs a function inside a transaction, committing or rolling back. */
  async withTransaction<T>(
    fn: (client: PoolClient) => Promise<T>,
  ): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const result = await fn(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  /** Closes the pool. Call on shutdown. */
  async close(): Promise<void> {
    await this.pool.end();
  }
}
