/**
 * Ingestion entrypoint. Migrates the store, runs one ingestion cycle, and exits.
 *
 * Run with `npm run ingest -w @velocity/aggregation` (after build) or
 * `node dist/runner.js`. Requires DATABASE_URL; NEWSAPI_KEY and
 * ALPHA_VANTAGE_KEY are optional (their connectors skip gracefully when unset).
 *
 * The runner wires the authoritative classifier from @velocity/processing into
 * the ingestion pipeline so every item gets properly classified by the
 * weighted keyword + source-hint classifier rather than the naive fallback.
 *
 * Scheduling (cron / interval loop) lives outside this process — this runner
 * performs a single pass so it is easy to invoke from a scheduler.
 */

import { applyClassification } from "@velocity/processing";
import { logger } from "./logger.js";
import { runIngestion, runMarketPoll } from "./pipeline.js";
import type { ItemClassifier } from "./normalise.js";
import { createPublisher } from "./publisher.js";
import { createEnricher } from "./enrich.js";
import { NewsStore } from "./store.js";

/**
 * The authoritative classifier: wraps `applyClassification` from the
 * processing service into the `ItemClassifier` shape the pipeline expects.
 */
const processingClassifier: ItemClassifier = (item) => {
  const { item: classified, classification } = applyClassification(item, {
    enrichTags: true,
  });
  logger.info("classified", {
    id: classified.id,
    sector: classification.sector,
    confidence: classification.confidence,
    reason: classification.reason,
  });
  return classified;
};

async function main(): Promise<void> {
  const store = new NewsStore();
  const publisher = createPublisher();
  // Phase 6: AI summary + same-story clustering, applied before insert/publish.
  const enrich = createEnricher();
  try {
    await store.migrate();
    const result = await runIngestion(
      store,
      undefined,
      processingClassifier,
      publisher,
      enrich,
    );
    logger.info("ingestion run finished", { ...result });
    const market = await runMarketPoll(store, undefined, publisher);
    logger.info("market run finished", { ...market });
  } finally {
    await publisher.close();
    await store.close();
  }
}

main().catch((error: unknown) => {
  logger.error("ingestion run failed", {
    error: error instanceof Error ? error.message : String(error),
  });
  process.exitCode = 1;
});
