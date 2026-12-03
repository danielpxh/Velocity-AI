/**
 * Environment configuration for the gateway.
 *
 * Secrets and connection strings come from the environment only. Required
 * variables are validated once at startup so the process fails fast with a
 * clear message instead of erroring deep in a request handler.
 */

export interface GatewayConfig {
  readonly databaseUrl: string;
  readonly redisUrl: string;
  readonly port: number;
}

class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

function requireEnv(env: NodeJS.ProcessEnv, key: string): string {
  const value = env[key];
  if (value === undefined || value.trim() === "") {
    throw new ConfigError(`Missing required environment variable: ${key}`);
  }
  return value;
}

function parsePort(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === "") {
    return fallback;
  }
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new ConfigError(`PORT must be an integer in 1..65535, got: ${raw}`);
  }
  return port;
}

/**
 * Load and validate configuration from the given environment. Throws
 * {@link ConfigError} if a required variable is missing or malformed.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): GatewayConfig {
  return {
    databaseUrl: requireEnv(env, "DATABASE_URL"),
    // REDIS_URL is reserved for Phase 2 (pub/sub + cache). Required at startup
    // so the deployment is configured correctly before streaming lands.
    redisUrl: requireEnv(env, "REDIS_URL"),
    port: parsePort(env["PORT"], 4000),
  };
}

export { ConfigError };
