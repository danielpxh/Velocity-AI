/**
 * Read-only database access for the gateway.
 *
 * The gateway only reads from the `news_item` table; the ingestion and
 * processing services own writes. Every query is parameterised — no client
 * input is ever interpolated into SQL text. Inputs are typed and validated by
 * callers (see {@link FeedQuery}); this module trusts only its typed arguments.
 */

import pg from "pg";
import type { Sector } from "@velocity/schema";
import type { FeedCursor } from "./cursor.js";
import type { MarketTickRow, NewsItemRow } from "./mapper.js";

const { Pool } = pg;

/** Columns selected from `news_item`, aligned with {@link NewsItemRow}. */
const NEWS_ITEM_COLUMNS = `
  id,
  kind,
  title,
  summary,
  body,
  url,
  image_url,
  source_name,
  source_handle,
  source_avatar_url,
  source_icon_url,
  sector,
  tags,
  timestamp,
  ingested_at,
  engagement_score,
  rank_score,
  cluster_id,
  dedup_hash
`;

/** Columns selected from `market_tick`, aligned with {@link MarketTickRow}. */
const MARKET_TICK_COLUMNS = `
  symbol,
  price,
  change_pct,
  as_of
`;

/** Default cap on latest ticks returned; the ticker strip is small. */
const DEFAULT_MARKET_LIMIT = 50;
/** Hard upper bound to keep the query bounded regardless of caller input. */
const MAX_MARKET_LIMIT = 200;

/** Validated inputs for a feed page query. */
export interface FeedQuery {
  /** Max rows to return. Caller clamps to a sane range. */
  readonly limit: number;
  /** Optional sector filter, already validated against SECTORS. */
  readonly sector?: Sector;
  /** Keyset cursor for the page after a previous result, if any. */
  readonly cursor?: FeedCursor;
}

export class Database {
  private readonly pool: pg.Pool;

  constructor(connectionString: string) {
    this.pool = new Pool({ connectionString });
  }

  /** Verify connectivity. Used by the health check. */
  async ping(): Promise<void> {
    await this.pool.query("SELECT 1");
  }

  /**
   * Fetch a page of items ordered by `(timestamp DESC, id DESC)`. Uses keyset
   * pagination off the optional cursor for stable, index-friendly paging.
   */
  async fetchFeedPage(query: FeedQuery): Promise<NewsItemRow[]> {
    const params: unknown[] = [];
    const conditions: string[] = [];

    if (query.sector !== undefined) {
      params.push(query.sector);
      conditions.push(`sector = $${params.length}`);
    }

    if (query.cursor !== undefined) {
      // Keyset: strictly "older than" the cursor under (timestamp, id) order.
      params.push(query.cursor.timestamp);
      const tsParam = params.length;
      params.push(query.cursor.id);
      const idParam = params.length;
      conditions.push(
        `(timestamp, id) < ($${tsParam}::timestamptz, $${idParam})`,
      );
    }

    const where =
      conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    params.push(query.limit);
    const limitParam = params.length;

    const sql = `
      SELECT ${NEWS_ITEM_COLUMNS}
      FROM news_item
      ${where}
      ORDER BY timestamp DESC, id DESC
      LIMIT $${limitParam}
    `;

    const result = await this.pool.query<NewsItemRow>(sql, params);
    return result.rows;
  }

  /**
   * Fetch the latest market ticks, newest `as_of` first. The `market_tick`
   * table holds one row per display symbol (latest wins), so this returns the
   * current ticker state. The limit is clamped to a sane range; an empty table
   * yields an empty array rather than an error.
   */
  async fetchLatestTicks(limit = DEFAULT_MARKET_LIMIT): Promise<MarketTickRow[]> {
    const clamped =
      Number.isInteger(limit) && limit > 0
        ? Math.min(limit, MAX_MARKET_LIMIT)
        : DEFAULT_MARKET_LIMIT;

    const sql = `
      SELECT ${MARKET_TICK_COLUMNS}
      FROM market_tick
      ORDER BY as_of DESC
      LIMIT $1
    `;

    const result = await this.pool.query<MarketTickRow>(sql, [clamped]);
    return result.rows;
  }

  /** Close all pooled connections. Called on graceful shutdown. */
  async close(): Promise<void> {
    await this.pool.end();
  }
}
