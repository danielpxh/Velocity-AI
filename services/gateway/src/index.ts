/**
 * Gateway entrypoint.
 *
 * Loads and validates config (fail fast on missing env), wires dependencies,
 * starts the HTTP server, and installs graceful shutdown on SIGTERM/SIGINT so
 * in-flight requests drain and the DB pool closes cleanly.
 */

import { loadConfig } from "./config.js";
import { Database } from "./db.js";
import { buildServer } from "./server.js";

async function main(): Promise<void> {
  const config = loadConfig();
  const db = new Database(config.databaseUrl);
  const app = buildServer({ db });

  let shuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    app.log.info({ signal }, "shutting down");
    try {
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
  } catch (err) {
    app.log.error({ err }, "failed to start");
    await db.close();
    process.exit(1);
  }
}

void main();
