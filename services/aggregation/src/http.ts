/**
 * Fetch helpers with a hard timeout. External sources are untrusted and may
 * hang or rate-limit us, so every request is bounded by an AbortController.
 */

import { FETCH_TIMEOUT_MS } from "./config.js";

export class HttpError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

/** Performs a GET with a timeout and returns the raw Response. */
export async function fetchWithTimeout(
  url: string,
  init?: RequestInit,
  timeoutMs: number = FETCH_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    return response;
  } finally {
    clearTimeout(timer);
  }
}

/** GETs a URL and parses the JSON body, enforcing a successful status. */
export async function fetchJson<T>(
  url: string,
  init?: RequestInit,
  timeoutMs?: number,
): Promise<T> {
  const response = await fetchWithTimeout(url, init, timeoutMs);
  if (!response.ok) {
    throw new HttpError(
      `GET ${url} failed with status ${response.status}`,
      response.status,
    );
  }
  return (await response.json()) as T;
}

/** GETs a URL and returns the body as text. */
export async function fetchText(
  url: string,
  init?: RequestInit,
  timeoutMs?: number,
): Promise<string> {
  const response = await fetchWithTimeout(url, init, timeoutMs);
  if (!response.ok) {
    throw new HttpError(
      `GET ${url} failed with status ${response.status}`,
      response.status,
    );
  }
  return await response.text();
}
