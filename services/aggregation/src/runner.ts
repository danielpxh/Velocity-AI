/**
 * Ingestion entrypoint. Migrates the store, runs one ingestion cycle, and exits.
 *
 * Run with `npm run ingest -w @velocity/aggregation` (after build) or
 * `node dist/runner.js`. Requires DATABASE_URL; NEWSAPI_KEY and
 * ALPHA_VANTAGE_KEY are optional (their connectors skip gracefully when unset).
 *
 * Scheduling (cron / interval loop) lives outside this process for Phase 1 —
 * this runner performs a single pass so it is easy to invoke from a scheduler.
 */

import { logger } from "./logger.js";
import { runIngestion, runMarketPoll } from "./pipeline.js";
import { NewsStore } from "./store.js";

async function main(): Promise<void> {
  const store = new NewsStore();
  try {
    await store.migrate();
    const result = await runIngestion(store);
    logger.info("ingestion run finished", { ...result });
    const market = await runMarketPoll(store);
    logger.info("market run finished", { ...market });
  } finally {
    await store.close();
  }
}

main().catch((error: unknown) => {
  logger.error("ingestion run failed", {
    error: error instanceof Error ? error.message : String(error),
  });
  process.exitCode = 1;
});
