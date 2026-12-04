/**
 * Ingestion pipeline: poll -> sanitise -> normalise -> dedup -> enrich -> store.
 *
 * Connectors return RawEntry lists (and never throw — they isolate their own
 * failures). This module sanitises and normalises them, drops in-batch
 * duplicates by dedupHash, and hands the survivors to the store, which applies
 * the authoritative unique-index dedup at write time.
 */

import type { MarketTick, NewsItem } from "@velocity/schema";
import { pollRssFeeds } from "./connectors/rss.js";
import { pollNewsApi } from "./connectors/newsapi.js";
import { pollMarketData } from "./connectors/market.js";
import { logger } from "./logger.js";
import { normalise, sanitiseEntry, type RawEntry, type ItemClassifier } from "./normalise.js";
import type { NewsStore } from "./store.js";
import type { PushPublisher } from "./publisher.js";

/** A connector is any async producer of RawEntry[] that never throws. */
export type Connector = () => Promise<RawEntry[]>;

/**
 * An enricher runs the Phase 6 processing stages (AI summary + same-story
 * clustering) over a normalised batch, returning the enriched items. It runs
 * BEFORE insert so stored and published items already carry `summary` and
 * `clusterId`. It must never throw — on failure it returns the items unchanged
 * so ingestion is never blocked by an AI outage.
 */
export type Enricher = (items: readonly NewsItem[]) => Promise<NewsItem[]>;

/** Re-export so runner.ts can import from one place. */
export type { ItemClassifier } from "./normalise.js";

/** Default set of connectors wired for Phase 1. */
export const DEFAULT_CONNECTORS: readonly Connector[] = [
  pollRssFeeds,
  pollNewsApi,
];

export interface IngestResult {
  readonly fetched: number;
  readonly normalised: number;
  readonly inserted: number;
  readonly skipped: number;
}

/** Runs every connector concurrently and flattens the raw entries. */
async function collect(connectors: readonly Connector[]): Promise<RawEntry[]> {
  const batches = await Promise.all(
    connectors.map(async (connector) => {
      try {
        return await connector();
      } catch (error) {
        // Connectors are expected to swallow their own errors; this is a
        // last-resort guard so one misbehaving connector cannot abort the run.
        logger.error("connector threw unexpectedly", {
          error: error instanceof Error ? error.message : String(error),
        });
        return [];
      }
    }),
  );
  return batches.flat();
}

/** Sanitises and normalises raw entries, dropping in-batch dedup duplicates. */
export function normaliseBatch(
  entries: readonly RawEntry[],
  classifier?: ItemClassifier,
): NewsItem[] {
  const items: NewsItem[] = [];
  const seen = new Set<string>();
  for (const entry of entries) {
    const clean = sanitiseEntry(entry);
    if (clean === undefined) {
      continue;
    }
    const item = normalise(clean, classifier);
    if (seen.has(item.dedupHash)) {
      continue;
    }
    seen.add(item.dedupHash);
    items.push(item);
  }
  return items;
}

/** Runs one full ingestion cycle against the given store. */
export async function runIngestion(
  store: NewsStore,
  connectors: readonly Connector[] = DEFAULT_CONNECTORS,
  classifier?: ItemClassifier,
  publisher?: PushPublisher,
  enrich?: Enricher,
): Promise<IngestResult> {
  const rawEntries = await collect(connectors);
  const normalised = normaliseBatch(rawEntries, classifier);

  // Phase 6 enrichment (AI summary + same-story clustering) runs before insert
  // so stored and published items already carry summary + clusterId. The
  // enricher isolates its own failures; this guard is a last resort.
  let items = normalised;
  if (enrich !== undefined && normalised.length > 0) {
    try {
      items = await enrich(normalised);
    } catch (error) {
      logger.error("enrichment threw unexpectedly (storing raw items)", {
        error: error instanceof Error ? error.message : String(error),
      });
      items = normalised;
    }
  }

  // Publish each newly-inserted item to the live bus (best-effort — the
  // publisher swallows its own failures so ingestion never blocks on Redis).
  const { inserted, skipped } = await store.insertMany(
    items,
    publisher !== undefined
      ? (item) => void publisher.publishItem(item)
      : undefined,
  );

  const result: IngestResult = {
    fetched: rawEntries.length,
    normalised: items.length,
    inserted,
    skipped,
  };
  logger.info("ingestion cycle complete", { ...result });
  return result;
}

/** A market poller is any async producer of MarketTick[] that never throws. */
export type MarketPoller = () => Promise<MarketTick[]>;

export interface MarketResult {
  readonly fetched: number;
  readonly upserted: number;
}

/**
 * Runs one market-data poll and upserts the ticks (latest wins per symbol).
 * The poller isolates its own failures; this is a last-resort guard so a
 * throwing poller cannot abort the cycle.
 */
export async function runMarketPoll(
  store: NewsStore,
  poll: MarketPoller = pollMarketData,
  publisher?: PushPublisher,
): Promise<MarketResult> {
  let ticks: MarketTick[] = [];
  try {
    ticks = await poll();
  } catch (error) {
    logger.error("market poller threw unexpectedly", {
      error: error instanceof Error ? error.message : String(error),
    });
  }

  const { upserted } = await store.upsertTicks(ticks);
  // Publish the full tick set (not just upserted) so the ticker strip is
  // always current on every poll. Best-effort — publisher swallows failures.
  if (publisher !== undefined && ticks.length > 0) {
    void publisher.publishTicks(ticks);
  }
  const result: MarketResult = { fetched: ticks.length, upserted };
  logger.info("market poll complete", { ...result });
  return result;
}
