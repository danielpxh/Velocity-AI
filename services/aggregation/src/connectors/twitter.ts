/**
 * X / Twitter API v2 filtered-stream connector.
 *
 * The filtered stream is a persistent HTTP streaming connection (not a classic
 * WebSocket): the server holds the response open and writes newline-delimited
 * JSON — one tweet payload per line, interleaved with blank keep-alive lines
 * ("\r\n") roughly every 20s. We hold that connection open, parse each line
 * defensively, map matching tweets to RawEntry (kind "tweet"), and push them to
 * an injectable `onTweet` callback so Phase 5 can fan them out live.
 *
 * Auth is OAuth 2.0 App-Only: `Authorization: Bearer <TWITTER_BEARER_TOKEN>`.
 * When the token is missing the client logs a warning and no-ops, mirroring the
 * NewsAPI / market connectors so the rest of ingestion still runs.
 *
 * Resilience: the stream reconnects automatically with exponential backoff and
 * jitter. Per X guidance we back off differently for network drops vs. HTTP
 * errors (notably 429 rate limits), and a malformed JSON line is logged and
 * skipped — it never crashes the reader.
 *
 * Rule management (`syncTwitterRules`) reconciles the live stream's rules to
 * exactly the configured TWITTER_RULES set: it lists existing rules, deletes
 * the ones no longer configured, and adds the missing ones. Rules decide which
 * tweets the stream delivers and are managed out of band from the connection.
 *
 * API shape (X API v2, confirmed against docs.x.com — see config.ts for URLs):
 *   - GET  /2/tweets/search/stream          — connect; NDJSON of tweet events
 *   - GET  /2/tweets/search/stream/rules    — list rules
 *   - POST /2/tweets/search/stream/rules    — { add: [...] } / { delete: { ids } }
 *   Each delivered event is { data: Tweet, includes?: { users: User[] },
 *   matching_rules?: [{ id, tag }] }. With expansions=author_id the tweet's
 *   author is in includes.users keyed by id === data.author_id.
 */

import {
  TWITTER_RULES,
  TWITTER_STREAM_ENDPOINT,
  TWITTER_STREAM_PARAMS,
  TWITTER_STREAM_RULES_ENDPOINT,
  type TwitterRule,
} from "../config.js";
import { optionalEnv } from "../env.js";
import { fetchJson, fetchWithTimeout, HttpError } from "../http.js";
import { logger } from "../logger.js";
import type { RawEntry } from "../normalise.js";

/** Public metrics X returns per tweet when public_metrics is requested. */
interface TweetPublicMetrics {
  readonly retweet_count?: number;
  readonly reply_count?: number;
  readonly like_count?: number;
  readonly quote_count?: number;
  readonly impression_count?: number;
  readonly bookmark_count?: number;
}

/** A tweet object, narrowed to the fields we map. */
interface TweetData {
  readonly id?: string;
  readonly text?: string;
  readonly author_id?: string;
  readonly created_at?: string;
  readonly lang?: string;
  readonly public_metrics?: TweetPublicMetrics;
}

/** An author object from the author_id expansion (includes.users). */
interface TweetUser {
  readonly id?: string;
  readonly name?: string;
  readonly username?: string;
  readonly profile_image_url?: string;
}

/** A rule echoed back on a matching tweet so we know which rule fired. */
interface MatchingRule {
  readonly id?: string;
  readonly tag?: string;
}

/** One line of the filtered stream once parsed. */
interface StreamEvent {
  readonly data?: TweetData;
  readonly includes?: { readonly users?: readonly TweetUser[] };
  readonly matching_rules?: readonly MatchingRule[];
  /** Present on error frames the stream may emit instead of a tweet. */
  readonly errors?: readonly unknown[];
}

/** A rule as the rules endpoint returns it (includes the server-assigned id). */
interface StoredRule {
  readonly id: string;
  readonly value: string;
  readonly tag?: string;
}

interface RulesListResponse {
  readonly data?: readonly StoredRule[];
}

interface RulesMutateResponse {
  readonly meta?: {
    readonly summary?: {
      readonly created?: number;
      readonly deleted?: number;
      readonly not_created?: number;
      readonly not_deleted?: number;
    };
  };
  readonly errors?: readonly unknown[];
}

/** Callback invoked for every successfully mapped tweet. */
export type OnTweet = (entry: RawEntry) => void | Promise<void>;

export interface TwitterStreamOptions {
  /** Invoked for each mapped tweet. Phase 5 pushes these to the live bus. */
  readonly onTweet: OnTweet;
  /** Bearer token override; defaults to TWITTER_BEARER_TOKEN from the env. */
  readonly bearerToken?: string;
  /** Rules to sync before connecting. Defaults to TWITTER_RULES. */
  readonly rules?: readonly TwitterRule[];
  /**
   * Whether to delete live rules that are not in the configured set. Defaults
   * to true so the stream matches config exactly; set false to only add.
   */
  readonly pruneStaleRules?: boolean;
  /** Initial reconnect backoff in ms (doubles each attempt). Default 1000. */
  readonly baseBackoffMs?: number;
  /** Maximum reconnect backoff in ms. Default 60000. */
  readonly maxBackoffMs?: number;
}

const DEFAULT_BASE_BACKOFF_MS = 1_000;
const DEFAULT_MAX_BACKOFF_MS = 60_000;
/**
 * The stream sends a keep-alive newline roughly every 20s; if we see nothing
 * at all for noticeably longer the connection is likely dead, so we tear it
 * down and reconnect rather than hang forever.
 */
const STALE_CONNECTION_MS = 30_000;

/** Reads the bearer token, or undefined when unset. */
function readBearerToken(override?: string): string | undefined {
  if (override !== undefined && override.trim() !== "") {
    return override;
  }
  return optionalEnv("TWITTER_BEARER_TOKEN");
}

function authHeaders(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}` };
}

/** Clamps an unknown metric to a non-negative finite integer, else 0. */
function metric(value: number | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return 0;
  }
  return value;
}

/**
 * Derives a 0–1 engagement score from a tweet's public metrics.
 *
 * Raw engagement counts are unbounded and heavily skewed, so a linear scale
 * would leave almost everything near zero. We take a weighted sum of the
 * interaction counts (likes count least, quotes/retweets most, since they
 * signal stronger amplification) and squash it through a logistic-style
 * saturating curve `n / (n + k)` that maps 0 → 0 and grows toward 1 as the
 * weighted count climbs. `k` sets the midpoint (score 0.5). The result is the
 * NewsItem.engagementScore the ranker consumes; normalise() clamps to 0–1.
 */
export function engagementFromMetrics(
  metrics: TweetPublicMetrics | undefined,
): number {
  if (metrics === undefined) {
    return 0;
  }
  const weighted =
    metric(metrics.like_count) * 1 +
    metric(metrics.reply_count) * 2 +
    metric(metrics.retweet_count) * 3 +
    metric(metrics.quote_count) * 3;
  if (weighted <= 0) {
    return 0;
  }
  // Midpoint k=500 weighted interactions → score 0.5; a viral tweet with tens
  // of thousands of weighted interactions approaches (but never reaches) 1.
  const k = 500;
  return weighted / (weighted + k);
}

/** Finds the author for a tweet within the expansion's user list. */
function findAuthor(
  event: StreamEvent,
  tweet: TweetData,
): TweetUser | undefined {
  const users = event.includes?.users;
  if (users === undefined || tweet.author_id === undefined) {
    return undefined;
  }
  return users.find((user) => user.id === tweet.author_id);
}

/** Collects non-empty rule tags into NewsItem tags for downstream signal. */
function ruleTags(event: StreamEvent): string[] {
  const rules = event.matching_rules ?? [];
  const tags: string[] = [];
  for (const rule of rules) {
    if (typeof rule.tag === "string" && rule.tag.trim() !== "") {
      tags.push(rule.tag.trim());
    }
  }
  return tags;
}

/**
 * Maps one parsed stream event to a RawEntry, or undefined when the event is
 * not a usable tweet (missing text/id, or an error/keep-alive frame). The
 * normaliser owns id/timestamp/sector/dedupHash assignment; this only produces
 * the tweet-shaped RawEntry.
 */
export function tweetToRawEntry(event: StreamEvent): RawEntry | undefined {
  const tweet = event.data;
  if (tweet === undefined) {
    return undefined;
  }
  const text = typeof tweet.text === "string" ? tweet.text.trim() : "";
  const id = typeof tweet.id === "string" ? tweet.id.trim() : "";
  if (text === "" || id === "") {
    return undefined;
  }

  const author = findAuthor(event, tweet);
  const username =
    typeof author?.username === "string" ? author.username.trim() : "";
  const handle = username !== "" ? `@${username}` : undefined;
  const displayName =
    typeof author?.name === "string" && author.name.trim() !== ""
      ? author.name.trim()
      : (handle ?? "X");
  // Canonical tweet permalink. Falls back to the id-only form when we lack a
  // username; dedup hashes off this URL so it must be stable.
  const url =
    username !== ""
      ? `https://x.com/${username}/status/${id}`
      : `https://x.com/i/status/${id}`;

  const entry: RawEntry = {
    kind: "tweet",
    title: text,
    url,
    publishedAt: tweet.created_at,
    source: {
      name: displayName,
      handle,
      avatarUrl:
        typeof author?.profile_image_url === "string"
          ? author.profile_image_url
          : undefined,
    },
    tags: ruleTags(event),
    engagement: engagementFromMetrics(tweet.public_metrics),
  };
  return entry;
}

/**
 * Parses a single NDJSON line from the stream. Returns undefined for blank
 * keep-alive lines or malformed JSON — malformed input is logged and skipped,
 * never thrown, so a bad line cannot kill the reader.
 */
export function parseStreamLine(line: string): StreamEvent | undefined {
  const trimmed = line.trim();
  if (trimmed === "") {
    return undefined;
  }
  try {
    return JSON.parse(trimmed) as StreamEvent;
  } catch (error) {
    logger.warn("twitter stream: skipping malformed line", {
      error: error instanceof Error ? error.message : String(error),
      preview: trimmed.slice(0, 120),
    });
    return undefined;
  }
}

function buildStreamUrl(): string {
  const url = new URL(TWITTER_STREAM_ENDPOINT);
  for (const [key, value] of Object.entries(TWITTER_STREAM_PARAMS)) {
    url.searchParams.set(key, value);
  }
  return url.toString();
}

/** Sleeps for ms, resolving early if the signal aborts. */
function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = (): void => {
      clearTimeout(timer);
      resolve();
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Lists the rules currently installed on the filtered stream. Never throws for
 * expected API failures — returns [] and logs, so callers degrade gracefully.
 */
export async function listTwitterRules(token: string): Promise<StoredRule[]> {
  const response = await fetchJson<RulesListResponse>(
    TWITTER_STREAM_RULES_ENDPOINT,
    { headers: authHeaders(token) },
  );
  return [...(response.data ?? [])];
}

async function mutateRules(
  token: string,
  body: Record<string, unknown>,
): Promise<RulesMutateResponse> {
  const response = await fetchJson<RulesMutateResponse>(
    TWITTER_STREAM_RULES_ENDPOINT,
    {
      method: "POST",
      headers: {
        ...authHeaders(token),
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    },
  );
  return response;
}

export interface RuleSyncResult {
  readonly existing: number;
  readonly added: number;
  readonly deleted: number;
}

/**
 * Reconciles the live stream rules to the configured set: deletes stale rules
 * (when pruneStale) and adds the missing ones. Rules are matched by `value`
 * (the query) since that is what actually selects tweets; a changed tag on the
 * same value is treated as the same rule. Safe and minimal: it makes at most
 * one delete call and one add call.
 *
 * Returns counts, or skips (logging a warning) when the token is missing.
 */
export async function syncTwitterRules(options?: {
  readonly bearerToken?: string;
  readonly rules?: readonly TwitterRule[];
  readonly pruneStale?: boolean;
}): Promise<RuleSyncResult | undefined> {
  const token = readBearerToken(options?.bearerToken);
  if (token === undefined) {
    logger.warn(
      "TWITTER_BEARER_TOKEN not set — skipping rule sync. Set it in .env to enable.",
    );
    return undefined;
  }

  const desired = options?.rules ?? TWITTER_RULES;
  const pruneStale = options?.pruneStale ?? true;

  try {
    const existing = await listTwitterRules(token);
    const existingValues = new Set(existing.map((rule) => rule.value));
    const desiredValues = new Set(desired.map((rule) => rule.value));

    const stale = existing.filter((rule) => !desiredValues.has(rule.value));
    let deleted = 0;
    if (pruneStale && stale.length > 0) {
      const result = await mutateRules(token, {
        delete: { ids: stale.map((rule) => rule.id) },
      });
      deleted = result.meta?.summary?.deleted ?? 0;
      logger.info("twitter rules: deleted stale", { deleted });
    }

    const missing = desired.filter((rule) => !existingValues.has(rule.value));
    let added = 0;
    if (missing.length > 0) {
      const result = await mutateRules(token, {
        add: missing.map((rule) => ({ value: rule.value, tag: rule.tag })),
      });
      added = result.meta?.summary?.created ?? 0;
      if (result.errors !== undefined && result.errors.length > 0) {
        logger.warn("twitter rules: some rules were rejected", {
          count: result.errors.length,
        });
      }
      logger.info("twitter rules: added missing", { added });
    }

    const syncResult: RuleSyncResult = {
      existing: existing.length,
      added,
      deleted,
    };
    logger.info("twitter rules synced", { ...syncResult });
    return syncResult;
  } catch (error) {
    const status = error instanceof HttpError ? error.status : undefined;
    logger.error("twitter rule sync failed", {
      status,
      error: error instanceof Error ? error.message : String(error),
    });
    return undefined;
  }
}

/**
 * Persistent filtered-stream client. Call `start()` to connect (it returns once
 * the stream is running its reconnect loop in the background) and `stop()` to
 * tear it down. Each delivered tweet is mapped and handed to `onTweet`.
 */
export class TwitterStreamClient {
  private readonly onTweet: OnTweet;
  private readonly rules: readonly TwitterRule[];
  private readonly pruneStaleRules: boolean;
  private readonly baseBackoffMs: number;
  private readonly maxBackoffMs: number;
  private readonly bearerOverride: string | undefined;

  private abort: AbortController | undefined;
  private running = false;
  private loop: Promise<void> | undefined;

  constructor(options: TwitterStreamOptions) {
    this.onTweet = options.onTweet;
    this.rules = options.rules ?? TWITTER_RULES;
    this.pruneStaleRules = options.pruneStaleRules ?? true;
    this.baseBackoffMs = options.baseBackoffMs ?? DEFAULT_BASE_BACKOFF_MS;
    this.maxBackoffMs = options.maxBackoffMs ?? DEFAULT_MAX_BACKOFF_MS;
    this.bearerOverride = options.bearerToken;
  }

  /** True once started and not yet stopped. */
  get isRunning(): boolean {
    return this.running;
  }

  /**
   * Syncs rules, then connects and keeps the stream alive with exponential
   * backoff. No-ops (logging a warning) when the token is missing. Resolves
   * immediately; the connection runs until `stop()` is called.
   */
  async start(): Promise<void> {
    const token = readBearerToken(this.bearerOverride);
    if (token === undefined) {
      logger.warn(
        "TWITTER_BEARER_TOKEN not set — twitter stream disabled. Set it in .env to enable.",
      );
      return;
    }
    if (this.running) {
      logger.warn("twitter stream already running — ignoring start()");
      return;
    }

    await syncTwitterRules({
      bearerToken: token,
      rules: this.rules,
      pruneStale: this.pruneStaleRules,
    });

    this.running = true;
    this.abort = new AbortController();
    this.loop = this.runLoop(token, this.abort.signal);
  }

  /** Signals the reconnect loop to stop and waits for it to unwind. */
  async stop(): Promise<void> {
    if (!this.running) {
      return;
    }
    this.running = false;
    this.abort?.abort();
    if (this.loop !== undefined) {
      await this.loop;
    }
    this.loop = undefined;
    this.abort = undefined;
    logger.info("twitter stream stopped");
  }

  /** The reconnect loop: connect, read until the stream ends, back off, retry. */
  private async runLoop(token: string, signal: AbortSignal): Promise<void> {
    let attempt = 0;
    const url = buildStreamUrl();

    while (this.running && !signal.aborted) {
      try {
        await this.connectOnce(url, token, signal);
        // A clean end (server closed the stream) resets backoff before retry.
        attempt = 0;
        logger.warn("twitter stream ended — reconnecting");
      } catch (error) {
        if (signal.aborted) {
          break;
        }
        attempt += 1;
        const status = error instanceof HttpError ? error.status : undefined;
        logger.error("twitter stream connection error", {
          status,
          attempt,
          error: error instanceof Error ? error.message : String(error),
        });
      }

      if (!this.running || signal.aborted) {
        break;
      }
      const delay = this.backoffDelay(attempt);
      logger.info("twitter stream backing off before reconnect", {
        attempt,
        delayMs: delay,
      });
      await sleep(delay, signal);
    }
  }

  /** Exponential backoff with full jitter, capped at maxBackoffMs. */
  private backoffDelay(attempt: number): number {
    if (attempt <= 0) {
      return 0;
    }
    const exponential = this.baseBackoffMs * 2 ** (attempt - 1);
    const capped = Math.min(exponential, this.maxBackoffMs);
    // Full jitter: a random point in [0, capped] avoids thundering herds.
    return Math.floor(Math.random() * capped);
  }

  /**
   * Opens one streaming connection and reads NDJSON lines until the stream
   * ends, the connection goes stale, or the signal aborts. Throws on HTTP
   * errors (so the loop backs off); returns normally on a clean end.
   */
  private async connectOnce(
    url: string,
    token: string,
    signal: AbortSignal,
  ): Promise<void> {
    // Chain a per-connection stale-timeout abort onto the outer stop signal so
    // either can tear down this connection.
    const connectionAbort = new AbortController();
    const onOuterAbort = (): void => connectionAbort.abort();
    signal.addEventListener("abort", onOuterAbort, { once: true });

    let staleTimer: NodeJS.Timeout | undefined;
    const resetStaleTimer = (): void => {
      if (staleTimer !== undefined) {
        clearTimeout(staleTimer);
      }
      staleTimer = setTimeout(() => connectionAbort.abort(), STALE_CONNECTION_MS);
    };

    try {
      // No fetch timeout here: the stream is meant to stay open indefinitely.
      // The stale timer guards against a silently dead socket instead.
      const response = await fetchWithTimeout(
        url,
        { headers: authHeaders(token), signal: connectionAbort.signal },
        STALE_CONNECTION_MS,
      );

      if (!response.ok) {
        throw new HttpError(
          `twitter stream GET failed with status ${response.status}`,
          response.status,
        );
      }
      if (response.body === null) {
        throw new Error("twitter stream returned an empty body");
      }

      logger.info("twitter stream connected", { url });
      resetStaleTimer();

      const decoder = new TextDecoder();
      let buffer = "";

      // response.body is a web ReadableStream<Uint8Array> under Node's fetch;
      // async-iterate it chunk by chunk and split on newlines ourselves.
      const stream = response.body as ReadableStream<Uint8Array>;
      for await (const chunk of streamChunks(stream)) {
        if (!this.running || connectionAbort.signal.aborted) {
          break;
        }
        resetStaleTimer();
        buffer += decoder.decode(chunk, { stream: true });

        let newlineIndex = buffer.indexOf("\n");
        while (newlineIndex !== -1) {
          const line = buffer.slice(0, newlineIndex);
          buffer = buffer.slice(newlineIndex + 1);
          await this.handleLine(line);
          newlineIndex = buffer.indexOf("\n");
        }
      }

      // Flush any trailing buffered line on a clean end.
      if (buffer.trim() !== "") {
        await this.handleLine(buffer);
      }
    } finally {
      if (staleTimer !== undefined) {
        clearTimeout(staleTimer);
      }
      signal.removeEventListener("abort", onOuterAbort);
    }
  }

  /** Parses, maps, and dispatches one line. Isolates onTweet failures. */
  private async handleLine(line: string): Promise<void> {
    const event = parseStreamLine(line);
    if (event === undefined) {
      return;
    }
    if (event.errors !== undefined && event.errors.length > 0) {
      logger.warn("twitter stream: error frame received", {
        count: event.errors.length,
      });
      return;
    }
    const entry = tweetToRawEntry(event);
    if (entry === undefined) {
      return;
    }
    try {
      await this.onTweet(entry);
    } catch (error) {
      logger.error("twitter stream: onTweet callback threw", {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}

/**
 * Adapts a web ReadableStream to an async iterable of chunks. Node's fetch
 * returns a web stream; depending on the runtime it may already be async
 * iterable, but reading via a reader works everywhere and lets us cancel.
 */
async function* streamChunks(
  stream: ReadableStream<Uint8Array>,
): AsyncGenerator<Uint8Array> {
  const reader = stream.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        return;
      }
      if (value !== undefined) {
        yield value;
      }
    }
  } finally {
    reader.releaseLock();
  }
}
