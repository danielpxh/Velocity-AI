/**
 * Fastify server wiring.
 *
 * Handlers stay thin: they validate/sanitise input at the boundary (delegated
 * to the feed module) and delegate all logic to typed modules. Routes:
 *   GET  /health      — liveness + DB connectivity + push stats.
 *   GET  /feed        — paginated {@link FeedResponse}; personalised when
 *                       ?userId= is supplied (Phase 7 "For you").
 *   GET  /markets     — latest market ticks for the Markets tab.
 *   POST /reads       — record a read + update the interest profile (Phase 7).
 *   POST /devices     — register a device push token (Phase 7).
 *   GET  /stream/ws   — WebSocket push (PushEvent JSON messages).
 *   GET  /stream/sse  — SSE push (lightweight fallback).
 */

import Fastify, { type FastifyInstance } from "fastify";
import websocketPlugin from "@fastify/websocket";
import type { MarketTick } from "@velocity/schema";
import type { Database } from "./db.js";
import { BadRequestError, getFeed, type RawFeedQuery } from "./feed.js";
import { getLatestTicks } from "./markets.js";
import { Hub } from "./hub.js";
import { registerStreamRoutes } from "./stream.js";
import {
  BadInputError,
  NotFoundError,
  recordReadAndLearn,
  registerDevice,
} from "./personalisation.js";

export interface ServerDeps {
  readonly db: Database;
}

interface FeedQuerystring {
  sector?: string;
  cursor?: string;
  limit?: string;
  userId?: string;
}

export interface BuildResult {
  readonly app: FastifyInstance;
  readonly hub: Hub;
}

export function buildServer(deps: ServerDeps): BuildResult {
  const app = Fastify({ logger: true });

  // Register WebSocket support (required before stream routes).
  void app.register(websocketPlugin);

  // The hub fans out PushEvents to connected WS / SSE clients.
  const hub = new Hub(app.log);

  app.get("/health", async (_request, reply) => {
    try {
      await deps.db.ping();
      return { status: "ok", push: hub.stats() };
    } catch {
      return reply.code(503).send({ status: "degraded" });
    }
  });

  app.get<{ Querystring: FeedQuerystring }>(
    "/feed",
    async (request, reply) => {
      const raw: RawFeedQuery = {
        ...(request.query.sector !== undefined
          ? { sector: request.query.sector }
          : {}),
        ...(request.query.cursor !== undefined
          ? { cursor: request.query.cursor }
          : {}),
        ...(request.query.limit !== undefined
          ? { limit: request.query.limit }
          : {}),
        ...(request.query.userId !== undefined
          ? { userId: request.query.userId }
          : {}),
      };

      try {
        return await getFeed(deps.db, request.log, raw);
      } catch (err) {
        if (err instanceof BadRequestError) {
          return reply.code(400).send({ error: err.message });
        }
        throw err;
      }
    },
  );

  app.get("/markets", async (request): Promise<{ ticker: MarketTick[] }> => {
    const ticker = await getLatestTicks(deps.db, request.log);
    return { ticker };
  });

  // Phase 7: record a read and fold it into the user's interest profile.
  app.post<{ Body: { userId?: unknown; itemId?: unknown } }>(
    "/reads",
    async (request, reply) => {
      try {
        const body = request.body ?? {};
        const result = await recordReadAndLearn(deps.db, {
          userId: body.userId,
          itemId: body.itemId,
        });
        return { status: "ok", ...result };
      } catch (err) {
        if (err instanceof BadInputError) {
          return reply.code(400).send({ error: err.message });
        }
        if (err instanceof NotFoundError) {
          return reply.code(404).send({ error: err.message });
        }
        throw err;
      }
    },
  );

  // Phase 7: register a device push token for notifications.
  app.post<{ Body: { userId?: unknown; token?: unknown; platform?: unknown } }>(
    "/devices",
    async (request, reply) => {
      try {
        const body = request.body ?? {};
        await registerDevice(deps.db, {
          userId: body.userId,
          token: body.token,
          platform: body.platform,
        });
        return reply.code(201).send({ status: "ok" });
      } catch (err) {
        if (err instanceof BadInputError) {
          return reply.code(400).send({ error: err.message });
        }
        throw err;
      }
    },
  );

  // Real-time push endpoints.
  registerStreamRoutes(app, hub);

  return { app, hub };
}
