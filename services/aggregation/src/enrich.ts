/**
 * Phase 6 enrichment wiring for the ingestion pipeline.
 *
 * Composes the processing-service AI stages into a single `Enricher` the
 * pipeline runs over each normalised batch before insert:
 *   1. Summarise — fill `NewsItem.summary` with a one-line digest (Claude
 *      Haiku when ANTHROPIC_API_KEY is set, deterministic fallback otherwise).
 *   2. Cluster — assign a shared `clusterId` to same-story items so the client
 *      and ranker can collapse near-duplicates across sources.
 *
 * Every stage degrades safely: the summariser never throws (empty → keep the
 * item's existing summary) and clustering is pure. A whole-batch failure is
 * caught by the pipeline, which stores the un-enriched items instead.
 */

import type { NewsItem } from "@velocity/schema";
import {
  JaccardClusterer,
  applySummary,
  createSummariser,
  type Summariser,
} from "@velocity/processing";
import { logger } from "./logger.js";
import type { Enricher } from "./pipeline.js";

export interface EnricherDeps {
  readonly summariser?: Summariser;
}

/**
 * Build the ingestion enricher. Summaries are generated concurrently (bounded
 * by batch size, which is already small per cycle); clustering then runs once
 * over the summarised batch.
 */
export function createEnricher(deps: EnricherDeps = {}): Enricher {
  const summariser =
    deps.summariser ??
    createSummariser({
      log: (message, meta) => logger.info(message, meta ?? {}),
    });
  const clusterer = new JaccardClusterer();

  return async (items: readonly NewsItem[]): Promise<NewsItem[]> => {
    // 1. Summarise each item (best-effort per item; applySummary keeps the
    //    existing summary when the summariser returns nothing).
    const summarised = await Promise.all(
      items.map(async (item) => {
        try {
          const { item: next } = await applySummary(item, summariser);
          return next;
        } catch (error) {
          logger.warn("summary failed for item (keeping raw)", {
            id: item.id,
            error: error instanceof Error ? error.message : String(error),
          });
          return item;
        }
      }),
    );

    // 2. Cluster same-story items across sources.
    const { items: clustered, clusterCount } = clusterer.cluster(summarised);
    logger.info("enrichment complete", {
      count: clustered.length,
      clusters: clusterCount,
    });
    return clustered;
  };
}
