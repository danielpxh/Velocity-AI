/**
 * Ingestion pipeline: poll sources -> sanitise -> normalise -> dedup -> store.
 *
 * Connectors return RawEntry lists (and never throw — they isolate their own
 * failures). This module sanitises and normalises them, drops in-batch
 * duplicates by dedupHash, and hands the survivors to the store, which applies
 * the authoritative unique-index dedup at write time.
 */

import type { NewsItem } from "@velocity/schema";
import { pollRssFeeds } from "./connectors/rss.js";
import { pollNewsApi } from "./connectors/newsapi.js";
import { logger } from "./logger.js";
import { normalise, sanitiseEntry, type RawEntry } from "./normalise.js";
import type { NewsStore } from "./store.js";

/** A connector is any async producer of RawEntry[] that never throws. */
export type Connector = () => Promise<RawEntry[]>;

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
export function normaliseBatch(entries: readonly RawEntry[]): NewsItem[] {
  const items: NewsItem[] = [];
  const seen = new Set<string>();
  for (const entry of entries) {
    const clean = sanitiseEntry(entry);
    if (clean === undefined) {
      continue;
    }
    const item = normalise(clean);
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
): Promise<IngestResult> {
  const rawEntries = await collect(connectors);
  const items = normaliseBatch(rawEntries);
  const { inserted, skipped } = await store.insertMany(items);

  const result: IngestResult = {
    fetched: rawEntries.length,
    normalised: items.length,
    inserted,
    skipped,
  };
  logger.info("ingestion cycle complete", { ...result });
  return result;
}
