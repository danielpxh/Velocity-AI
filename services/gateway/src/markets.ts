/**
 * Market ticker logic.
 *
 * The ticker strip is sourced from the `market_tick` table. Markets are a
 * secondary concern to the news feed: if the table is empty or the query
 * fails, callers get an empty ticker rather than an error, so an unavailable
 * market source never breaks the feed. The failure is logged by the caller via
 * the injected logger.
 */

import type { MarketTick } from "@velocity/schema";
import type { Database } from "./db.js";
import { rowToMarketTick } from "./mapper.js";

/** Minimal logger surface, satisfied by Fastify's logger. */
export interface Logger {
  error(obj: unknown, msg?: string): void;
}

/**
 * Fetch the latest ticks and map them to the wire shape. Degrades gracefully:
 * on any query or mapping failure, logs and returns an empty array so the
 * caller can keep serving. An empty table is a normal empty result, not an
 * error.
 */
export async function getLatestTicks(
  db: Database,
  log: Logger,
  limit?: number,
): Promise<MarketTick[]> {
  try {
    const rows = await db.fetchLatestTicks(limit);
    return rows.map(rowToMarketTick);
  } catch (err) {
    log.error({ err }, "failed to load market ticks; serving empty ticker");
    return [];
  }
}
