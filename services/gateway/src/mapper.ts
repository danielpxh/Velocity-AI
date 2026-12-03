/**
 * Maps `news_item` database rows (snake_case columns produced by the
 * ingestion service) into the shared {@link NewsItem} wire shape.
 *
 * The gateway owns this translation so the DB layout and the client contract
 * can evolve independently. Keep every field that `NewsItem` declares covered
 * here.
 */

import type { ItemKind, MarketTick, NewsItem, Sector } from "@velocity/schema";
import { SECTORS } from "@velocity/schema";

const ITEM_KINDS: readonly ItemKind[] = ["article", "tweet", "market"] as const;

/** Row shape of the `news_item` table. `pg` returns column names verbatim. */
export interface NewsItemRow {
  id: string;
  kind: string;
  title: string;
  summary: string;
  body: string | null;
  url: string;
  image_url: string | null;
  source_name: string;
  source_handle: string | null;
  source_avatar_url: string | null;
  source_icon_url: string | null;
  sector: string;
  tags: string[] | null;
  timestamp: Date | string;
  ingested_at: Date | string;
  engagement_score: number | string;
  rank_score: number | string | null;
  cluster_id: string | null;
  dedup_hash: string;
}

class MappingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MappingError";
  }
}

function toIso(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new MappingError(`Invalid timestamp value: ${String(value)}`);
  }
  return date.toISOString();
}

function toNumber(value: number | string): number {
  // `pg` returns NUMERIC/DECIMAL columns as strings to preserve precision.
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) {
    throw new MappingError(`Expected numeric value, got: ${String(value)}`);
  }
  return n;
}

function toKind(value: string): ItemKind {
  const kind = ITEM_KINDS.find((k) => k === value);
  if (kind === undefined) {
    throw new MappingError(`Unknown item kind: ${value}`);
  }
  return kind;
}

function toSector(value: string): Sector {
  const sector = SECTORS.find((s) => s === value);
  if (sector === undefined) {
    throw new MappingError(`Unknown sector: ${value}`);
  }
  return sector;
}

/** Convert one database row into a {@link NewsItem}. */
export function rowToNewsItem(row: NewsItemRow): NewsItem {
  const item: NewsItem = {
    id: row.id,
    kind: toKind(row.kind),
    title: row.title,
    summary: row.summary,
    url: row.url,
    source: {
      name: row.source_name,
      ...(row.source_handle !== null ? { handle: row.source_handle } : {}),
      ...(row.source_avatar_url !== null
        ? { avatarUrl: row.source_avatar_url }
        : {}),
      ...(row.source_icon_url !== null
        ? { iconUrl: row.source_icon_url }
        : {}),
    },
    sector: toSector(row.sector),
    tags: row.tags ?? [],
    timestamp: toIso(row.timestamp),
    ingestedAt: toIso(row.ingested_at),
    engagementScore: toNumber(row.engagement_score),
    dedupHash: row.dedup_hash,
    ...(row.body !== null ? { body: row.body } : {}),
    ...(row.image_url !== null ? { imageUrl: row.image_url } : {}),
    ...(row.rank_score !== null
      ? { rankScore: toNumber(row.rank_score) }
      : {}),
    ...(row.cluster_id !== null ? { clusterId: row.cluster_id } : {}),
  };
  return item;
}

/**
 * Row shape of the `market_tick` table. One row per display symbol, latest
 * wins. `pg` returns column names verbatim and may serialise DOUBLE PRECISION
 * as a string, so numeric columns are typed `number | string`.
 */
export interface MarketTickRow {
  symbol: string;
  price: number | string;
  change_pct: number | string;
  as_of: Date | string;
}

/** Convert one `market_tick` row into a {@link MarketTick}. */
export function rowToMarketTick(row: MarketTickRow): MarketTick {
  return {
    symbol: row.symbol,
    price: toNumber(row.price),
    changePct: toNumber(row.change_pct),
    asOf: toIso(row.as_of),
  };
}

export { MappingError };
