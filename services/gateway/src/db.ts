/**
 * Database access for the gateway.
 *
 * Reads from `news_item` and `market_tick` back the feed and ticker. Phase 7
 * adds user-owned writes — read events, interest profiles, and device tokens —
 * since personalisation state originates at the client, not in ingestion. The
 * ingestion/processing services still own all `news_item` and `market_tick`
 * writes. Every query is parameterised; no client input is interpolated into
 * SQL text. Inputs are typed and validated by callers.
 */

import pg from "pg";
import type { Sector } from "@velocity/schema";
import type { FeedCursor } from "./cursor.js";
import type { MarketTickRow, NewsItemRow } from "./mapper.js";

/** Row shape of `interest_profile`. `weights` is a jsonb sector->affinity map. */
export interface InterestProfileRow {
  user_id: string;
  weights: Record<string, number>;
  followed_handles: string[];
  muted_sources: string[];
  updated_at: Date | string;
}

/** Row shape of `device_token`. */
export interface DeviceTokenRow {
  token: string;
  user_id: string;
  platform: "apns" | "fcm" | "webpush";
}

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
   * Fetch a recent candidate window for personalised ranking (Phase 7). The
   * ranker needs a pool of fresh items to re-sort by a user's affinity, so this
   * returns the newest `limit` items (optionally within a sector) ignoring any
   * cursor. Ranking + pagination happen in the feed layer over this window.
   */
  async fetchRankingCandidates(
    limit: number,
    sector?: Sector,
  ): Promise<NewsItemRow[]> {
    const params: unknown[] = [];
    let where = "";
    if (sector !== undefined) {
      params.push(sector);
      where = `WHERE sector = $${params.length}`;
    }
    params.push(limit);
    const sql = `
      SELECT ${NEWS_ITEM_COLUMNS}
      FROM news_item
      ${where}
      ORDER BY timestamp DESC, id DESC
      LIMIT $${params.length}
    `;
    const result = await this.pool.query<NewsItemRow>(sql, params);
    return result.rows;
  }

  /**
   * Load a user's interest profile, or undefined when they have no history.
   * The `weights` column is jsonb (sector -> affinity); callers normalise it
   * against the full sector set.
   */
  async fetchInterestProfile(
    userId: string,
  ): Promise<InterestProfileRow | undefined> {
    const result = await this.pool.query<InterestProfileRow>(
      `SELECT user_id, weights, followed_handles, muted_sources, updated_at
       FROM interest_profile
       WHERE user_id = $1`,
      [userId],
    );
    return result.rows[0];
  }

  /**
   * Record a read event and return the item's sector (needed to update the
   * interest profile). Returns undefined when the item id is unknown, so the
   * caller can 404 rather than learn from a phantom read.
   */
  async recordRead(userId: string, itemId: string): Promise<Sector | undefined> {
    const item = await this.pool.query<{ sector: string }>(
      `SELECT sector FROM news_item WHERE id = $1`,
      [itemId],
    );
    const sector = item.rows[0]?.sector as Sector | undefined;
    if (sector === undefined) {
      return undefined;
    }
    await this.pool.query(
      `INSERT INTO read_event (user_id, item_id, sector) VALUES ($1, $2, $3)`,
      [userId, itemId, sector],
    );
    return sector;
  }

  /** Upsert a user's interest profile (latest learned weights win). */
  async upsertInterestProfile(profile: {
    userId: string;
    weights: Record<string, number>;
    followedHandles: string[];
    mutedSources: string[];
    updatedAt: string;
  }): Promise<void> {
    await this.pool.query(
      `INSERT INTO interest_profile
         (user_id, weights, followed_handles, muted_sources, updated_at)
       VALUES ($1, $2::jsonb, $3, $4, $5)
       ON CONFLICT (user_id) DO UPDATE SET
         weights = EXCLUDED.weights,
         followed_handles = EXCLUDED.followed_handles,
         muted_sources = EXCLUDED.muted_sources,
         updated_at = EXCLUDED.updated_at`,
      [
        profile.userId,
        JSON.stringify(profile.weights),
        profile.followedHandles,
        profile.mutedSources,
        profile.updatedAt,
      ],
    );
  }

  /** Register (or refresh) a device push token. Idempotent on the token. */
  async registerDeviceToken(
    token: string,
    userId: string,
    platform: "apns" | "fcm" | "webpush",
  ): Promise<void> {
    await this.pool.query(
      `INSERT INTO device_token (token, user_id, platform)
       VALUES ($1, $2, $3)
       ON CONFLICT (token) DO UPDATE SET
         user_id = EXCLUDED.user_id,
         platform = EXCLUDED.platform`,
      [token, userId, platform],
    );
  }

  /** All registered device tokens for a user. */
  async fetchDeviceTokens(userId: string): Promise<DeviceTokenRow[]> {
    const result = await this.pool.query<DeviceTokenRow>(
      `SELECT token, user_id, platform FROM device_token WHERE user_id = $1`,
      [userId],
    );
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
