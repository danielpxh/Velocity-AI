/**
 * PushEvent parsing and validation.
 *
 * Messages arrive from Redis as untrusted JSON strings. We validate them into
 * the `@velocity/schema` `PushEvent` shape before fanning out — a malformed or
 * unexpected message is rejected here (returns undefined) and never reaches a
 * connected client or crashes the subscriber.
 */

import type { MarketTick, NewsItem, PushEvent } from "@velocity/schema";
import { SECTORS } from "@velocity/schema";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/** Shallow structural check of a NewsItem — the fields clients rely on. */
function isNewsItem(value: unknown): value is NewsItem {
  if (!isRecord(value)) {
    return false;
  }
  const kindOk =
    value["kind"] === "article" ||
    value["kind"] === "tweet" ||
    value["kind"] === "market";
  const sectorOk =
    isString(value["sector"]) &&
    (SECTORS as readonly string[]).includes(value["sector"]);
  return (
    isString(value["id"]) &&
    kindOk &&
    isString(value["title"]) &&
    isString(value["url"]) &&
    isRecord(value["source"]) &&
    isString((value["source"] as Record<string, unknown>)["name"]) &&
    sectorOk &&
    isString(value["timestamp"]) &&
    isString(value["dedupHash"])
  );
}

function isMarketTick(value: unknown): value is MarketTick {
  return (
    isRecord(value) &&
    isString(value["symbol"]) &&
    isFiniteNumber(value["price"]) &&
    isFiniteNumber(value["changePct"]) &&
    isString(value["asOf"])
  );
}

/**
 * Parse a raw Redis message into a {@link PushEvent}. Returns undefined for any
 * malformed, non-JSON, or structurally invalid payload.
 */
export function parsePushEvent(raw: string): PushEvent | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return undefined;
  }
  if (!isRecord(parsed)) {
    return undefined;
  }

  if (parsed["type"] === "item") {
    return isNewsItem(parsed["item"])
      ? { type: "item", item: parsed["item"] }
      : undefined;
  }

  if (parsed["type"] === "ticker") {
    const ticks = parsed["ticks"];
    if (Array.isArray(ticks) && ticks.every(isMarketTick)) {
      return { type: "ticker", ticks };
    }
    return undefined;
  }

  return undefined;
}

/** Serialise a PushEvent for transport (WS message / SSE data frame). */
export function serialisePushEvent(event: PushEvent): string {
  return JSON.stringify(event);
}
