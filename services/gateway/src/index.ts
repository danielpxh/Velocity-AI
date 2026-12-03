/**
 * Gateway entrypoint.
 *
 * Loads and validates config (fail fast on missing env), wires dependencies
 * (DB, the push hub, and the Redis subscriber that feeds it), starts the HTTP
 * server, and installs graceful shutdown on SIGTERM/SIGINT so in-flight
 * requests drain, push clients close, and the DB + Redis connections close
 * cleanly.
 *
 * The push layer degrades independently: if Redis is unreachable the subscriber
 * logs and retries while REST (/feed, /markets, /health) keeps serving.
 */

import { loadConfig } from "./config.js";
import { Database } from "./db.js";
import { buildServer } from "./server.js";
import { PushSubscriber } from "./subscriber.js";

async function main(): Promise<void> {
  const config = loadConfig();
  const db = new Database(config.databaseUrl);
  const { app, hub } = buildServer({ db });

  // Subscribe to the Redis push bus and fan out to connected clients. start()
  // never throws — a Redis outage leaves REST working while it retries.
  const subscriber = new PushSubscriber(config.redisUrl, hub, app.log);

  let shuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    app.log.info({ signal }, "shutting down");
    try {
      hub.closeAll();
      await subscriber.stop();
      await app.close();
      await db.close();
      process.exit(0);
    } catch (err) {
      app.log.error({ err }, "error during shutdown");
      process.exit(1);
    }
  };

  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));

  try {
    await app.listen({ host: "0.0.0.0", port: config.port });
    await subscriber.start();
  } catch (err) {
    app.log.error({ err }, "failed to start");
    await subscriber.stop();
    await db.close();
    process.exit(1);
  }
}

void main();
