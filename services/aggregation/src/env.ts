/**
 * Environment access. Secrets and connection strings come from here and
 * nowhere else. Required secrets fail loudly; optional ones return undefined
 * so callers can skip gracefully.
 */

/** Reads a required environment variable, throwing if it is absent or blank. */
export function requireEnv(name: string): string {
  const value = process.env[name];
  if (value === undefined || value.trim() === "") {
    throw new Error(
      `Missing required environment variable ${name}. ` +
        `Set it in your environment or .env (see .env.example).`,
    );
  }
  return value;
}

/** Reads an optional environment variable, returning undefined when unset. */
export function optionalEnv(name: string): string | undefined {
  const value = process.env[name];
  if (value === undefined || value.trim() === "") {
    return undefined;
  }
  return value;
}
