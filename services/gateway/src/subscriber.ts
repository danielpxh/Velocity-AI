/**
 * Redis subscriber.
 *
 * Holds one dedicated Redis connection (a client in subscribe mode cannot issue
 * other commands) that SUBSCRIBEs to the push channels. Each message is parsed
 * and validated into a `PushEvent` and handed to the hub for fan-out. Malformed
 * messages are dropped, not thrown.
 *
 * Resilience: ioredis reconnects automatically with a bounded backoff. If Redis
 * is unavailable the gateway's REST endpoints keep working — the push layer
 * degrades (logs and retries) rather than taking the process down.
 */

import { Redis } from "ioredis";
import { SUBSCRIBED_CHANNELS } from "./channels.js";
import type { Hub } from "./hub.js";
import { parsePushEvent } from "./push.js";

/** Minimal logger surface, satisfied by Fastify's logger. */
export interface Logger {
  info(obj: unknown, msg?: string): void;
  warn(obj: unknown, msg?: string): void;
  error(obj: unknown, msg?: string): void;
}

export class PushSubscriber {
  private readonly redis: Redis;
  private readonly hub: Hub;
  private readonly log: Logger;
  private started = false;

  constructor(redisUrl: string, hub: Hub, log: Logger) {
    this.hub = hub;
    this.log = log;
    this.redis = new Redis(redisUrl, {
      // Bounded exponential backoff, capped at 10s, so a Redis outage retries
      // forever without hammering it.
      retryStrategy: (times) => Math.min(times * 200, 10_000),
      lazyConnect: true,
      maxRetriesPerRequest: null,
    });

    this.redis.on("error", (err: unknown) => {
      this.log.error({ err }, "redis subscriber error (will retry)");
    });
    this.redis.on("reconnecting", () => {
      this.log.warn({}, "redis subscriber reconnecting");
    });
    this.redis.on("ready", () => {
      this.log.info({}, "redis subscriber ready");
    });
  }

  /**
   * Connect and subscribe. Never throws: a failure to reach Redis is logged and
   * left to ioredis's retry loop, so the gateway starts serving REST regardless.
   */
  async start(): Promise<void> {
    if (this.started) {
      return;
    }
    this.started = true;

    this.redis.on("message", (channel: string, message: string) => {
      const event = parsePushEvent(message);
      if (event === undefined) {
        this.log.warn({ channel }, "dropped malformed push message");
        return;
      }
      this.hub.broadcast(event);
    });

    try {
      await this.redis.connect();
      await this.redis.subscribe(...SUBSCRIBED_CHANNELS);
      this.log.info(
        { channels: SUBSCRIBED_CHANNELS },
        "subscribed to push channels",
      );
    } catch (err) {
      // Degrade: REST keeps working; ioredis keeps retrying the connection.
      this.log.error(
        { err },
        "failed to subscribe to redis; push disabled until it recovers",
      );
    }
  }

  /** Disconnect the subscriber. Called on graceful shutdown. */
  async stop(): Promise<void> {
    try {
      await this.redis.quit();
    } catch {
      this.redis.disconnect();
    }
  }
}
