/**
 * Client configuration.
 *
 * The gateway base URL is resolved from an environment value so the same
 * build can point at local, staging, or production. Expo statically inlines
 * public env vars prefixed with `EXPO_PUBLIC_` into `process.env` at bundle
 * time. We declare only the one key we read rather than pulling Node's global
 * types into a React Native app.
 */

declare const process:
  | { readonly env?: Record<string, string | undefined> }
  | undefined;

const DEFAULT_API_BASE_URL = "http://localhost:4000";

function readApiBaseUrl(): string {
  const fromEnv =
    typeof process !== "undefined"
      ? process?.env?.["EXPO_PUBLIC_API_BASE_URL"]
      : undefined;

  const value = fromEnv?.trim();
  if (value === undefined || value === "") {
    return DEFAULT_API_BASE_URL;
  }
  // Normalise: drop any trailing slash so path joins are predictable.
  return value.replace(/\/+$/, "");
}

export interface ClientConfig {
  readonly apiBaseUrl: string;
}

export const config: ClientConfig = {
  apiBaseUrl: readApiBaseUrl(),
};
