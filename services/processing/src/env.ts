/**
 * Environment access for the processing service.
 *
 * Processing is a pure library by default (classifier needs no I/O). The
 * AI-backed stages added in Phase 6 (summariser, LLM classifier escalation)
 * read optional secrets here and nowhere else. They are *optional*: when a key
 * is unset the stage degrades to a deterministic, offline fallback so the
 * pipeline never hard-depends on an AI provider.
 */

/** Reads an optional environment variable, returning undefined when unset. */
export function optionalEnv(name: string): string | undefined {
  const value = process.env[name];
  if (value === undefined || value.trim() === "") {
    return undefined;
  }
  return value;
}

/** Reads a required environment variable, throwing if it is absent or blank. */
export function requireEnv(name: string): string {
  const value = optionalEnv(name);
  if (value === undefined) {
    throw new Error(
      `Missing required environment variable ${name}. ` +
        `Set it in your environment or .env (see .env.example).`,
    );
  }
  return value;
}
