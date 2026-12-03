/**
 * Fastify server wiring.
 *
 * Handlers stay thin: they validate/sanitise input at the boundary (delegated
 * to the feed module) and delegate all logic to typed modules. Routes:
 *   GET /health  — liveness + DB connectivity.
 *   GET /feed    — paginated {@link FeedResponse}.
 *   GET /markets — latest market ticks for the Markets tab.
 */

import Fastify, { type FastifyInstance } from "fastify";
import type { MarketTick } from "@velocity/schema";
import type { Database } from "./db.js";
import { BadRequestError, getFeed, type RawFeedQuery } from "./feed.js";
import { getLatestTicks } from "./markets.js";

export interface ServerDeps {
  readonly db: Database;
}

interface FeedQuerystring {
  sector?: string;
  cursor?: string;
  limit?: string;
}

export function buildServer(deps: ServerDeps): FastifyInstance {
  const app = Fastify({ logger: true });

  app.get("/health", async (_request, reply) => {
    try {
      await deps.db.ping();
      return { status: "ok" };
    } catch {
      // Don't leak connection details to clients or logs here.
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
    // getLatestTicks degrades gracefully: an empty/missing table or a failed
    // query yields an empty array (logged), so this always returns 200.
    const ticker = await getLatestTicks(deps.db, request.log);
    return { ticker };
  });

  return app;
}
