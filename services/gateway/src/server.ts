/**
 * Fastify server wiring.
 *
 * Handlers stay thin: they validate/sanitise input at the boundary (delegated
 * to the feed module) and delegate all logic to typed modules. Routes:
 *   GET /health      — liveness + DB connectivity + push stats.
 *   GET /feed        — paginated {@link FeedResponse}.
 *   GET /markets     — latest market ticks for the Markets tab.
 *   GET /stream/ws   — WebSocket push (PushEvent JSON messages).
 *   GET /stream/sse  — SSE push (lightweight fallback).
 */

import Fastify, { type FastifyInstance } from "fastify";
import websocketPlugin from "@fastify/websocket";
import type { MarketTick } from "@velocity/schema";
import type { Database } from "./db.js";
import { BadRequestError, getFeed, type RawFeedQuery } from "./feed.js";
import { getLatestTicks } from "./markets.js";
import { Hub } from "./hub.js";
import { registerStreamRoutes } from "./stream.js";

export interface ServerDeps {
  readonly db: Database;
}

interface FeedQuerystring {
  sector?: string;
  cursor?: string;
  limit?: string;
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

  // Real-time push endpoints.
  registerStreamRoutes(app, hub);

  return { app, hub };
}
