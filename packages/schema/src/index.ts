/**
 * Velocity AI — shared schema.
 *
 * The single source of truth for the normalised item shape used across
 * ingestion, processing, the API gateway, and every client. See
 * docs/DATA_MODEL.md for the design rationale.
 */

export type Sector =
  | "finance"
  | "tech"
  | "gaming"
  | "sports"
  | "world"
  | "crypto";

export const SECTORS: readonly Sector[] = [
  "finance",
  "tech",
  "gaming",
  "sports",
  "world",
  "crypto",
] as const;

export type ItemKind = "article" | "tweet" | "market";

export interface ItemSource {
  /** Display name: "Reuters", "IGN", "@elonmusk". */
  name: string;
  /** For tweets: "@elonmusk". */
  handle?: string;
  avatarUrl?: string;
  iconUrl?: string;
}

export interface NewsItem {
  id: string;
  /** Drives which card the client renders. */
  kind: ItemKind;
  /** Headline, or tweet text for tweets. */
  title: string;
  /** AI one-line digest. */
  summary: string;
  /** Full text when available. */
  body?: string;
  url: string;
  imageUrl?: string;

  source: ItemSource;

  sector: Sector;
  tags: string[];

  /** ISO 8601 original publish time. */
  timestamp: string;
  /** ISO 8601 time we ingested it. */
  ingestedAt: string;

  /** Normalised 0–1, drives ranking. */
  engagementScore: number;
  /** Computed per-user by the ranker. */
  rankScore?: number;

  /** Same-story cluster id (dedup). */
  clusterId?: string;
  /** URL hash + headline fingerprint. */
  dedupHash: string;
}

export interface MarketTick {
  /** "S&P 500", "BTC", "AAPL", "NVDA". */
  symbol: string;
  price: number;
  /** Percent change, e.g. +0.8 or -0.4. */
  changePct: number;
  /** ISO 8601. */
  asOf: string;
}

export interface InterestProfile {
  userId: string;
  /** 0–1 affinity per sector, learned from reads. */
  weights: Record<Sector, number>;
  /** X accounts the user tracks. */
  followedHandles: string[];
  mutedSources: string[];
  updatedAt: string;
}

/** Shape returned by GET /feed. */
export interface FeedResponse {
  items: NewsItem[];
  ticker: MarketTick[];
  nextCursor?: string;
}

/** Real-time push envelope sent over WebSocket / SSE. */
export type PushEvent =
  | { type: "item"; item: NewsItem }
  | { type: "ticker"; ticks: MarketTick[] };
