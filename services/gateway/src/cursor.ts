/**
 * Opaque feed cursor.
 *
 * The feed is ordered by `(timestamp DESC, id DESC)` so ordering is stable
 * even when multiple items share a timestamp. A cursor captures the last item
 * of a page as `(timestamp, id)` and is base64url-encoded so clients treat it
 * as opaque. The value is validated on decode — a malformed or tampered cursor
 * is rejected at the trust boundary rather than fed into a query.
 */

export interface FeedCursor {
  /** ISO 8601 timestamp of the last item on the previous page. */
  readonly timestamp: string;
  /** Id of the last item on the previous page (tie-breaker). */
  readonly id: string;
}

class CursorError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CursorError";
  }
}

/** Encode a cursor to an opaque base64url string. */
export function encodeCursor(cursor: FeedCursor): string {
  const json = JSON.stringify({ t: cursor.timestamp, i: cursor.id });
  return Buffer.from(json, "utf8").toString("base64url");
}

/**
 * Decode and validate an opaque cursor. Returns the parsed cursor or throws
 * {@link CursorError} for any malformed input.
 */
export function decodeCursor(raw: string): FeedCursor {
  let decoded: string;
  try {
    decoded = Buffer.from(raw, "base64url").toString("utf8");
  } catch {
    throw new CursorError("Cursor is not valid base64url");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(decoded);
  } catch {
    throw new CursorError("Cursor payload is not valid JSON");
  }

  if (typeof parsed !== "object" || parsed === null) {
    throw new CursorError("Cursor payload must be an object");
  }

  const record = parsed as Record<string, unknown>;
  const timestamp = record["t"];
  const id = record["i"];

  if (typeof timestamp !== "string" || typeof id !== "string") {
    throw new CursorError("Cursor is missing required fields");
  }

  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) {
    throw new CursorError("Cursor timestamp is invalid");
  }

  return { timestamp, id };
}

/**
 * Cursor for the personalised feed, which is ordered by `(rankScore DESC, id)`
 * rather than by time. Captures the last item's score and id so the next page
 * continues strictly "after" it under that order.
 */
export interface RankCursor {
  /** rankScore of the last item on the previous page. */
  readonly rankScore: number;
  /** Id of the last item on the previous page (tie-breaker). */
  readonly id: string;
}

/** Encode a rank cursor to an opaque base64url string. */
export function encodeRankCursor(cursor: RankCursor): string {
  const json = JSON.stringify({ r: cursor.rankScore, i: cursor.id });
  return Buffer.from(json, "utf8").toString("base64url");
}

/** Decode and validate a rank cursor. Throws {@link CursorError} if malformed. */
export function decodeRankCursor(raw: string): RankCursor {
  let decoded: string;
  try {
    decoded = Buffer.from(raw, "base64url").toString("utf8");
  } catch {
    throw new CursorError("Cursor is not valid base64url");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(decoded);
  } catch {
    throw new CursorError("Cursor payload is not valid JSON");
  }

  if (typeof parsed !== "object" || parsed === null) {
    throw new CursorError("Cursor payload must be an object");
  }

  const record = parsed as Record<string, unknown>;
  const rankScore = record["r"];
  const id = record["i"];

  if (typeof rankScore !== "number" || !Number.isFinite(rankScore)) {
    throw new CursorError("Cursor rankScore is invalid");
  }
  if (typeof id !== "string") {
    throw new CursorError("Cursor is missing required fields");
  }

  return { rankScore, id };
}

export { CursorError };
