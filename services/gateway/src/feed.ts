/**
 * Feed assembly logic.
 *
 * Validates and sanitises the raw `GET /feed` query parameters at the trust
 * boundary, pages the database via keyset pagination, maps rows to the wire
 * shape, and builds the {@link FeedResponse}. Returns an empty page (not an
 * error) when there is nothing to serve.
 */

import type { FeedResponse, Sector } from "@velocity/schema";
import { SECTORS } from "@velocity/schema";
import type { Database } from "./db.js";
import { decodeCursor, encodeCursor, type FeedCursor } from "./cursor.js";
import { rowToNewsItem } from "./mapper.js";
import { getLatestTicks, type Logger } from "./markets.js";
import { getPersonalisedFeed } from "./personalisedFeed.js";

const DEFAULT_LIMIT = 30;
const MAX_LIMIT = 100;

/** Raw, untrusted query parameters as received from the client. */
export interface RawFeedQuery {
  readonly sector?: string;
  readonly cursor?: string;
  readonly limit?: string;
  /**
   * Opaque client-supplied user id. When present, the feed is personalised:
   * items are re-ranked by the user's learned interest affinity (Phase 7).
   */
  readonly userId?: string;
}

/** Max length of a client-supplied user id, to bound DB keys and logs. */
const MAX_USER_ID_LENGTH = 128;

function parseUserId(raw: string | undefined): string | undefined {
  if (raw === undefined || raw.trim() === "") {
    return undefined;
  }
  const trimmed = raw.trim();
  if (trimmed.length > MAX_USER_ID_LENGTH) {
    throw new BadRequestError(
      `Invalid userId: exceeds ${MAX_USER_ID_LENGTH} characters`,
    );
  }
  return trimmed;
}

/** Thrown when client input fails validation; maps to HTTP 400. */
export class BadRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BadRequestError";
  }
}

function isSector(value: string): value is Sector {
  return (SECTORS as readonly string[]).includes(value);
}

function parseSector(raw: string | undefined): Sector | undefined {
  if (raw === undefined) {
    return undefined;
  }
  if (!isSector(raw)) {
    throw new BadRequestError(
      `Invalid sector "${raw}". Expected one of: ${SECTORS.join(", ")}`,
    );
  }
  return raw;
}

function parseLimit(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === "") {
    return DEFAULT_LIMIT;
  }
  const limit = Number(raw);
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
    throw new BadRequestError(
      `Invalid limit "${raw}". Expected an integer in 1..${MAX_LIMIT}`,
    );
  }
  return limit;
}

function parseCursor(raw: string | undefined): FeedCursor | undefined {
  if (raw === undefined || raw.trim() === "") {
    return undefined;
  }
  try {
    return decodeCursor(raw);
  } catch {
    throw new BadRequestError("Invalid cursor");
  }
}

/**
 * Build a {@link FeedResponse} for the given raw query.
 *
 * @throws {BadRequestError} when any query parameter is invalid.
 */
export async function getFeed(
  db: Database,
  log: Logger,
  raw: RawFeedQuery,
): Promise<FeedResponse> {
  const sector = parseSector(raw.sector);
  const limit = parseLimit(raw.limit);
  const userId = parseUserId(raw.userId);

  // Personalised "For you" path (Phase 7): re-rank a recent window by the
  // user's learned interest affinity. Falls back to the chronological feed on
  // any ranking failure so a personalisation outage never breaks the feed.
  if (userId !== undefined) {
    try {
      return await getPersonalisedFeed(db, log, {
        userId,
        limit,
        ...(sector !== undefined ? { sector } : {}),
        // The personalised path uses a rank cursor, so it decodes the raw
        // string itself rather than reusing the chronological FeedCursor.
        ...(raw.cursor !== undefined ? { cursor: raw.cursor } : {}),
      });
    } catch (err) {
      if (err instanceof BadRequestError) {
        throw err;
      }
      log.error(
        { err },
        "personalised feed failed; serving chronological feed",
      );
    }
  }

  const cursor = parseCursor(raw.cursor);

  // Fetch one extra row to detect whether another page exists.
  const rows = await db.fetchFeedPage({
    limit: limit + 1,
    ...(sector !== undefined ? { sector } : {}),
    ...(cursor !== undefined ? { cursor } : {}),
  });

  // Markets are secondary: a missing/empty table or a failed query yields an
  // empty ticker (logged inside getLatestTicks) so the news feed still serves.
  const ticker = await getLatestTicks(db, log);

  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;
  const items = pageRows.map(rowToNewsItem);

  const response: FeedResponse = {
    items,
    ticker,
  };

  if (hasMore) {
    const last = items[items.length - 1];
    if (last !== undefined) {
      response.nextCursor = encodeCursor({
        timestamp: last.timestamp,
        id: last.id,
      });
    }
  }

  return response;
}
