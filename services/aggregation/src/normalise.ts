/**
 * Normalisation: turn a source-agnostic RawEntry into a schema NewsItem.
 *
 * Connectors (RSS, NewsAPI, ...) are responsible for mapping their own
 * payloads into RawEntry. This module owns the single path from RawEntry to
 * NewsItem so every source lands in exactly the same shape: ids, timestamps,
 * sector classification, and dedupHash are all assigned here.
 */

import { randomUUID } from "node:crypto";
import type { ItemKind, NewsItem, Sector } from "@velocity/schema";
import { classifySector } from "./classifier.js";
import { computeDedupHash } from "./dedup.js";

/**
 * Injectable classifier function. Receives a normalised NewsItem and returns
 * a new NewsItem with `sector` (and optionally `tags`) set. When not provided,
 * the built-in naive keyword classifier is used as a fallback.
 */
export type ItemClassifier = (item: NewsItem) => NewsItem;

/** Source-agnostic entry produced by a connector before normalisation. */
export interface RawEntry {
  readonly kind: ItemKind;
  readonly title: string;
  readonly url?: string;
  readonly summary?: string;
  readonly body?: string;
  readonly imageUrl?: string;
  /** Original publish time; any parseable date string or Date. */
  readonly publishedAt?: string | Date;
  readonly source: {
    readonly name: string;
    readonly handle?: string;
    readonly avatarUrl?: string;
    readonly iconUrl?: string;
  };
  readonly tags?: readonly string[];
  /** Per-source sector hint used only when classification is unsure. */
  readonly defaultSector?: Sector;
  /**
   * Optional pre-computed engagement signal in the inclusive 0–1 range. When a
   * connector can derive engagement from source metrics (e.g. a tweet's likes
   * and retweets), it sets this so normalise() seeds engagementScore from it
   * instead of the 0 default. Values outside 0–1 are clamped.
   */
  readonly engagement?: number;
}

function toText(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
}

/** Parses a date into an ISO string, falling back to "now" when unparseable. */
function toIso(value: string | Date | undefined, fallback: string): string {
  if (value === undefined) {
    return fallback;
  }
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return fallback;
  }
  return date.toISOString();
}

/** Clamps a numeric score into the inclusive 0–1 range. */
function clamp01(value: number): number {
  if (Number.isNaN(value)) {
    return 0;
  }
  return Math.min(1, Math.max(0, value));
}

/**
 * Validates the minimum viable entry: a title is mandatory. Returns a cleaned
 * copy or undefined when the entry is too broken to normalise.
 */
export function sanitiseEntry(entry: RawEntry): RawEntry | undefined {
  const title = toText(entry.title);
  const sourceName = toText(entry.source?.name);
  if (title === undefined || sourceName === undefined) {
    return undefined;
  }
  return {
    ...entry,
    title,
    url: toText(entry.url),
    summary: toText(entry.summary),
    body: toText(entry.body),
    imageUrl: toText(entry.imageUrl),
    source: {
      name: sourceName,
      handle: toText(entry.source.handle),
      avatarUrl: toText(entry.source.avatarUrl),
      iconUrl: toText(entry.source.iconUrl),
    },
    tags: (entry.tags ?? []).map((t) => t.trim()).filter((t) => t.length > 0),
  };
}

/**
 * Normalises a RawEntry into a NewsItem. The entry must already have passed
 * sanitiseEntry. Processing-stage fields (rankScore, clusterId) are left unset;
 * summary defaults to an empty string until the summariser fills it.
 *
 * When a `classifier` is provided, it is applied after the item is built so
 * the classifier has access to all NewsItem fields. Otherwise the built-in
 * naive keyword classifier is used as a fallback.
 */
export function normalise(entry: RawEntry, classifier?: ItemClassifier): NewsItem {
  const now = new Date().toISOString();
  const timestamp = toIso(entry.publishedAt, now);

  // Naive fallback sector — may be overridden by the injected classifier.
  const fallbackSector = classifySector({
    title: entry.title,
    summary: entry.summary,
    tags: entry.tags,
    defaultSector: entry.defaultSector,
  });

  const dedupHash = computeDedupHash({ url: entry.url, title: entry.title });

  const item: NewsItem = {
    id: randomUUID(),
    kind: entry.kind,
    title: entry.title,
    summary: entry.summary ?? "",
    url: entry.url ?? "",
    source: {
      name: entry.source.name,
    },
    sector: fallbackSector,
    tags: [...(entry.tags ?? [])],
    timestamp,
    ingestedAt: now,
    engagementScore: clamp01(entry.engagement ?? 0),
    dedupHash,
  };

  if (entry.body !== undefined) {
    item.body = entry.body;
  }
  if (entry.imageUrl !== undefined) {
    item.imageUrl = entry.imageUrl;
  }
  if (entry.source.handle !== undefined) {
    item.source.handle = entry.source.handle;
  }
  if (entry.source.avatarUrl !== undefined) {
    item.source.avatarUrl = entry.source.avatarUrl;
  }
  if (entry.source.iconUrl !== undefined) {
    item.source.iconUrl = entry.source.iconUrl;
  }

  // Apply the authoritative classifier when provided; otherwise the naive
  // fallbackSector above is already set.
  if (classifier !== undefined) {
    return classifier(item);
  }

  return item;
}
