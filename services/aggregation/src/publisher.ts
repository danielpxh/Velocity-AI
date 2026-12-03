/**
 * Redis publisher — the ingestion side of the real-time bus.
 *
 * When a new item or tick lands, we publish a JSON-stringified `PushEvent` to
 * the channels the gateway subscribes to (see services/gateway/src/channels.ts
 * for the matching contract). The gateway validates and fans each event out to
 * connected WebSocket / SSE clients.
 *
 * Channel + message contract (must match the gateway):
 *   velocity:feed   — JSON.stringify({ type: "item",  item:  NewsItem })
 *   velocity:ticker — JSON.stringify({ type: "ticker", ticks: MarketTick[] })
 *
 * Publishing is best-effort: a Redis outage must never block or fail ingestion.
 * Every publish is wrapped so a failure is logged and swallowed. When REDIS_URL
 * is not set the publisher is a no-op, so ingestion still runs without the bus.
 */

import { Redis } from "ioredis";
import type { MarketTick, NewsItem, PushEvent } from "@velocity/schema";
import { optionalEnv } from "./env.js";
import { logger } from "./logger.js";

/** Channels — kept in lockstep with services/gateway/src/channels.ts. */
export const CHANNEL_FEED = "velocity:feed";
export const CHANNEL_TICKER = "velocity:ticker";

/** A publisher the pipeline can call. The no-op impl is used without Redis. */
export interface PushPublisher {
  publishItem(item: NewsItem): Promise<void>;
  publishTicks(ticks: readonly MarketTick[]): Promise<void>;
  close(): Promise<void>;
}

/** A publisher that does nothing — used when REDIS_URL is unset. */
class NoopPublisher implements PushPublisher {
  async publishItem(): Promise<void> {
    /* no-op */
  }
  async publishTicks(): Promise<void> {
    /* no-op */
  }
  async close(): Promise<void> {
    /* no-op */
  }
}

/** A Redis-backed publisher. Best-effort: never throws from publish paths. */
class RedisPublisher implements PushPublisher {
  private readonly redis: Redis;

  constructor(redisUrl: string) {
    this.redis = new Redis(redisUrl, {
      retryStrategy: (times) => Math.min(times * 200, 10_000),
      maxRetriesPerRequest: 1,
      lazyConnect: false,
    });
    this.redis.on("error", (err: unknown) => {
      logger.warn("redis publisher error (ingestion continues)", {
        error: err instanceof Error ? err.message : String(err),
      });
    });
  }

  private async publish(channel: string, event: PushEvent): Promise<void> {
    try {
      await this.redis.publish(channel, JSON.stringify(event));
    } catch (error) {
      logger.warn("redis publish failed (dropped)", {
        channel,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  async publishItem(item: NewsItem): Promise<void> {
    await this.publish(CHANNEL_FEED, { type: "item", item });
  }

  async publishTicks(ticks: readonly MarketTick[]): Promise<void> {
    if (ticks.length === 0) {
      return;
    }
    await this.publish(CHANNEL_TICKER, { type: "ticker", ticks: [...ticks] });
  }

  async close(): Promise<void> {
    try {
      await this.redis.quit();
    } catch {
      this.redis.disconnect();
    }
  }
}

/**
 * Build a publisher from the environment. Returns a no-op publisher (logging a
 * notice) when REDIS_URL is unset, so ingestion runs with or without the bus.
 */
export function createPublisher(): PushPublisher {
  const redisUrl = optionalEnv("REDIS_URL");
  if (redisUrl === undefined) {
    logger.info("REDIS_URL not set — live push disabled (no-op publisher)");
    return new NoopPublisher();
  }
  logger.info("redis publisher enabled");
  return new RedisPublisher(redisUrl);
}
