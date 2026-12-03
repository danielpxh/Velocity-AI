/**
 * Typed gateway API client.
 *
 * The single place that talks to the gateway over REST. Components never call
 * `fetch` directly; they go through hooks that call these functions. Every
 * boundary is typed against `@velocity/schema` and the response is validated
 * before it is handed back, so malformed payloads fail here rather than deep
 * in a component.
 */

import type { FeedResponse, Sector } from "@velocity/schema";
import { SECTORS } from "@velocity/schema";
import { config } from "../config.js";

/** Error thrown for any failed or malformed feed request. */
export class ApiError extends Error {
  readonly status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = "ApiError";
    if (status !== undefined) {
      this.status = status;
    }
  }
}

export interface FeedQuery {
  /** Sector filter; omit for the personalised "For you" feed. */
  readonly sector?: Sector;
  /** Opaque pagination cursor from a previous {@link FeedResponse}. */
  readonly cursor?: string;
  /** Page size (gateway clamps to its own bounds). */
  readonly limit?: number;
}

function isSector(value: string): value is Sector {
  return (SECTORS as readonly string[]).includes(value);
}

function buildFeedUrl(query: FeedQuery): string {
  const url = new URL(`${config.apiBaseUrl}/feed`);
  if (query.sector !== undefined) {
    url.searchParams.set("sector", query.sector);
  }
  if (query.cursor !== undefined) {
    url.searchParams.set("cursor", query.cursor);
  }
  if (query.limit !== undefined) {
    url.searchParams.set("limit", String(query.limit));
  }
  return url.toString();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/**
 * Narrow an unknown JSON payload to {@link FeedResponse}. We do a shallow
 * structural check (the fields the UI depends on) rather than a full schema
 * walk; the gateway is the source of truth for item contents.
 */
function parseFeedResponse(payload: unknown): FeedResponse {
  if (!isRecord(payload)) {
    throw new ApiError("Malformed feed response: expected an object");
  }
  const { items, ticker, nextCursor } = payload;

  if (!Array.isArray(items)) {
    throw new ApiError("Malformed feed response: `items` is not an array");
  }
  // `ticker` is empty in Phase 1 but must be an array when present.
  if (ticker !== undefined && !Array.isArray(ticker)) {
    throw new ApiError("Malformed feed response: `ticker` is not an array");
  }
  if (nextCursor !== undefined && typeof nextCursor !== "string") {
    throw new ApiError("Malformed feed response: `nextCursor` is not a string");
  }

  const result: FeedResponse = {
    items: items as FeedResponse["items"],
    ticker: (ticker ?? []) as FeedResponse["ticker"],
  };
  if (typeof nextCursor === "string") {
    result.nextCursor = nextCursor;
  }
  return result;
}

async function requestFeed(
  query: FeedQuery,
  signal?: AbortSignal,
): Promise<FeedResponse> {
  if (query.sector !== undefined && !isSector(query.sector)) {
    throw new ApiError(`Invalid sector: ${String(query.sector)}`);
  }

  let response: Response;
  try {
    response = await fetch(buildFeedUrl(query), {
      method: "GET",
      headers: { Accept: "application/json" },
      ...(signal !== undefined ? { signal } : {}),
    });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : "Network error";
    throw new ApiError(`Failed to reach the feed: ${message}`);
  }

  if (!response.ok) {
    throw new ApiError(
      `Feed request failed with status ${response.status}`,
      response.status,
    );
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new ApiError("Feed response was not valid JSON");
  }

  return parseFeedResponse(body);
}

/** Fetch the first page of the feed for the given sector (or "For you"). */
export function fetchFeedPage(
  options: { sector?: Sector; limit?: number } = {},
  signal?: AbortSignal,
): Promise<FeedResponse> {
  const query: FeedQuery = {
    ...(options.sector !== undefined ? { sector: options.sector } : {}),
    ...(options.limit !== undefined ? { limit: options.limit } : {}),
  };
  return requestFeed(query, signal);
}

/** Fetch the next page using a cursor from a previous {@link FeedResponse}. */
export function fetchNextFeedPage(
  cursor: string,
  options: { sector?: Sector; limit?: number } = {},
  signal?: AbortSignal,
): Promise<FeedResponse> {
  const query: FeedQuery = {
    cursor,
    ...(options.sector !== undefined ? { sector: options.sector } : {}),
    ...(options.limit !== undefined ? { limit: options.limit } : {}),
  };
  return requestFeed(query, signal);
}
