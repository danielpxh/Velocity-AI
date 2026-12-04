/**
 * Personalised "For you" feed assembly — Phase 7.
 *
 * Unlike the chronological feed, this path re-ranks a recent candidate window
 * by the user's learned interest affinity. It:
 *   1. loads a bounded window of the newest items (optionally sector-filtered),
 *   2. loads the user's interest profile (neutral when they have no history),
 *   3. ranks + collapses same-story clusters with the processing ranker,
 *   4. paginates the ranked list with an opaque `(rankScore, id)` cursor.
 *
 * The window is bounded (RANK_WINDOW) so ranking cost is predictable; items
 * older than the window are only reachable via the chronological feed. On any
 * failure the caller falls back to the chronological feed.
 */

import type { FeedResponse, Sector } from "@velocity/schema";
import { rankItems } from "@velocity/processing";
import type { Database } from "./db.js";
import { decodeRankCursor, encodeRankCursor } from "./cursor.js";
import { rowToNewsItem } from "./mapper.js";
import { getLatestTicks, type Logger } from "./markets.js";
import { BadRequestError } from "./feed.js";
import { rowToProfileModel } from "./profileMap.js";

/** Size of the recent window re-ranked per request. Bounds ranking cost. */
const RANK_WINDOW = 500;

export interface PersonalisedFeedQuery {
  readonly userId: string;
  readonly limit: number;
  readonly sector?: Sector;
  readonly cursor?: string;
}

export async function getPersonalisedFeed(
  db: Database,
  log: Logger,
  query: PersonalisedFeedQuery,
): Promise<FeedResponse> {
  const rankCursor =
    query.cursor !== undefined ? parseRankCursor(query.cursor) : undefined;

  const [rows, profileRow] = await Promise.all([
    db.fetchRankingCandidates(RANK_WINDOW, query.sector),
    db.fetchInterestProfile(query.userId),
  ]);

  const candidates = rows.map(rowToNewsItem);
  const profile =
    profileRow !== undefined ? rowToProfileModel(profileRow) : undefined;

  // Rank all candidates, then collapse same-story clusters to one card each.
  const ranked = rankItems(
    candidates,
    profile !== undefined ? { profile } : {},
    /* collapseClusters */ true,
  );

  // Keyset pagination over the ranked order: drop everything up to and
  // including the cursor's (rankScore, id).
  let startIndex = 0;
  if (rankCursor !== undefined) {
    const idx = ranked.findIndex((item) => item.id === rankCursor.id);
    startIndex = idx >= 0 ? idx + 1 : 0;
  }

  const page = ranked.slice(startIndex, startIndex + query.limit);
  const hasMore = ranked.length > startIndex + query.limit;

  const ticker = await getLatestTicks(db, log);

  const response: FeedResponse = { items: page, ticker };

  if (hasMore) {
    const last = page[page.length - 1];
    if (last !== undefined) {
      response.nextCursor = encodeRankCursor({
        rankScore: last.rankScore ?? 0,
        id: last.id,
      });
    }
  }

  return response;
}

function parseRankCursor(raw: string): ReturnType<typeof decodeRankCursor> {
  try {
    return decodeRankCursor(raw);
  } catch {
    throw new BadRequestError("Invalid cursor");
  }
}
