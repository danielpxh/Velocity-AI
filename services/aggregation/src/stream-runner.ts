/**
 * Twitter filtered-stream entrypoint.
 *
 * Unlike the one-shot ingestion runner (runner.js), this is a long-lived
 * process: it opens the persistent X/Twitter filtered stream and keeps it alive
 * with auto-reconnect until the process is signalled to stop. Each tweet is
 * sanitised, normalised to a NewsItem (kind "tweet"), classified by the
 * processing classifier, and inserted — dedup applied at write time by the
 * store's unique index, exactly like the polling pipeline.
 *
 * Run with `npm run stream -w @velocity/aggregation` (after build) or
 * `node dist/stream-runner.js`. Requires DATABASE_URL and TWITTER_BEARER_TOKEN;
 * when the token is missing the stream client logs a warning and no-ops, so the
 * process simply idles (useful in environments without X access).
 *
 * Phase 5 note: the `onTweet` hook below is where live fan-out plugs in. It is
 * called with a fully normalised NewsItem for every stored tweet; publish that
 * to the Redis pub/sub bus there to push tweets to clients in real time.
 */

import { applyClassification } from "@velocity/processing";
import type { NewsItem } from "@velocity/schema";
import { TwitterStreamClient, type OnTweet } from "./connectors/twitter.js";
import { logger } from "./logger.js";
import { normalise, sanitiseEntry, type ItemClassifier } from "./normalise.js";
import { createPublisher } from "./publisher.js";
import { NewsStore } from "./store.js";

/** Authoritative classifier — same wiring as the polling runner. */
const processingClassifier: ItemClassifier = (item) => {
  const { item: classified } = applyClassification(item, { enrichTags: true });
  return classified;
};

async function main(): Promise<void> {
  const store = new NewsStore();
  const publisher = createPublisher();
  await store.migrate();

  /**
   * Per-tweet handler: sanitise → normalise → classify → insert → publish.
   * On a genuinely new insert (not a dedup skip) the item is published to the
   * Redis bus so the gateway pushes it to clients live. Never throws: the
   * stream client isolates callback failures, but we also guard here so one
   * bad tweet cannot disturb the connection.
   */
  const onTweet: OnTweet = async (entry) => {
    const clean = sanitiseEntry(entry);
    if (clean === undefined) {
      return;
    }
    const item: NewsItem = normalise(clean, processingClassifier);
    try {
      const inserted = await store.insert(item);
      logger.info("tweet ingested", {
        id: item.id,
        handle: item.source.handle,
        sector: item.sector,
        engagementScore: item.engagementScore,
        inserted,
      });
      // Live push: only fan out genuinely new tweets, not dedup skips.
      if (inserted) {
        await publisher.publishItem(item);
      }
    } catch (error) {
      logger.error("tweet insert failed", {
        id: item.id,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  };

  const client = new TwitterStreamClient({ onTweet });

  // Graceful shutdown: stop the stream and close the pool on SIGINT/SIGTERM.
  let shuttingDown = false;
  const shutdown = (signal: string): void => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    logger.info("twitter stream shutting down", { signal });
    client
      .stop()
      .then(() => publisher.close())
      .then(() => store.close())
      .then(() => {
        process.exit(0);
      })
      .catch((error: unknown) => {
        logger.error("twitter stream shutdown error", {
          error: error instanceof Error ? error.message : String(error),
        });
        process.exit(1);
      });
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));

  await client.start();
  logger.info("twitter stream runner started");
}

main().catch((error: unknown) => {
  logger.error("twitter stream runner failed", {
    error: error instanceof Error ? error.message : String(error),
  });
  process.exitCode = 1;
});
