/**
 * Anthropic (Claude Haiku) implementation of the `Summariser` interface.
 *
 * Phase 6. This is the only place in the processing service that performs
 * network I/O. It is deliberately dependency-free: it calls the Anthropic
 * Messages REST API with `fetch` and a hard timeout rather than pulling in the
 * SDK, matching the aggregation service's lightweight HTTP style.
 *
 * Contract with the rest of the pipeline:
 *   - `summarise` NEVER throws. On timeout, transport error, a non-2xx
 *     response, or an unparseable body it resolves with an empty string, and
 *     the caller falls back to the deterministic summariser.
 *   - It bounds its own latency with an AbortController.
 *
 * Claude Haiku 5.5 (`claude-haiku-5-5`) is the current low-cost, low-latency
 * tier Anthropic recommends for high-volume summary workloads.
 */

import {
  tidyOneLine,
  bestSource,
  type Summariser,
  type SummariserInput,
} from "./summarise.js";

/** Current Claude Haiku model id (low-cost, low-latency tier). */
export const DEFAULT_HAIKU_MODEL = "claude-haiku-5-5";

const ANTHROPIC_MESSAGES_URL = "https://api.anthropic.com/v1/messages";
const ANTHROPIC_VERSION = "2023-06-01";
/** Hard per-request latency bound; a summary is never worth stalling ingestion. */
const DEFAULT_TIMEOUT_MS = 8_000;
/** Small output ceiling — we only want one line. */
const MAX_TOKENS = 128;

export interface AnthropicSummariserOptions {
  readonly apiKey: string;
  readonly model?: string;
  readonly timeoutMs?: number;
  /** Injectable for testing; defaults to global fetch. */
  readonly fetchImpl?: typeof fetch;
  readonly log?: (message: string, meta?: Record<string, unknown>) => void;
}

/** Minimal shape of the Messages API success body we read. */
interface AnthropicMessageResponse {
  readonly content?: ReadonlyArray<{ readonly type: string; readonly text?: string }>;
}

function buildPrompt(input: SummariserInput): string {
  const parts = [`Headline: ${input.title}`];
  if (input.sourceName !== undefined) {
    parts.push(`Source: ${input.sourceName}`);
  }
  const detail = input.rawSummary ?? input.body;
  if (detail !== undefined && detail.trim().length > 0) {
    // Cap the context we send so cost/latency stay predictable.
    parts.push(`Detail: ${detail.slice(0, 2_000)}`);
  }
  parts.push(
    "",
    "Write a single neutral one-line summary of this story in 25 words or fewer. " +
      "No preamble, no quotes, no trailing punctuation beyond a period. Reply with the sentence only.",
  );
  return parts.join("\n");
}

function extractText(body: AnthropicMessageResponse): string {
  if (!Array.isArray(body.content)) {
    return "";
  }
  return body.content
    .filter((block) => block.type === "text" && typeof block.text === "string")
    .map((block) => block.text ?? "")
    .join(" ")
    .trim();
}

export class AnthropicSummariser implements Summariser {
  private readonly apiKey: string;
  private readonly model: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;
  private readonly log: (message: string, meta?: Record<string, unknown>) => void;

  constructor(options: AnthropicSummariserOptions) {
    this.apiKey = options.apiKey;
    this.model = options.model ?? DEFAULT_HAIKU_MODEL;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.log = options.log ?? (() => undefined);
  }

  async summarise(input: SummariserInput): Promise<string> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.fetchImpl(ANTHROPIC_MESSAGES_URL, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "content-type": "application/json",
          "x-api-key": this.apiKey,
          "anthropic-version": ANTHROPIC_VERSION,
        },
        body: JSON.stringify({
          model: this.model,
          max_tokens: MAX_TOKENS,
          messages: [{ role: "user", content: buildPrompt(input) }],
        }),
      });

      if (!response.ok) {
        this.log("anthropic summariser non-2xx (falling back)", {
          status: response.status,
        });
        return "";
      }

      const body = (await response.json()) as AnthropicMessageResponse;
      const text = extractText(body);
      if (text.length === 0) {
        return "";
      }
      // Strip a trailing period the model may add, then normalise to one line.
      return tidyOneLine(text.replace(/\.\s*$/, ""));
    } catch (error) {
      this.log("anthropic summariser failed (falling back)", {
        error: error instanceof Error ? error.message : String(error),
      });
      return "";
    } finally {
      clearTimeout(timer);
    }
  }
}

/**
 * A summariser that tries the model first and falls back to a deterministic
 * one whenever the model returns nothing usable. This is the composition the
 * pipeline should use: best-quality digest when the API is healthy, always a
 * digest when it is not.
 */
export class FallbackSummariser implements Summariser {
  constructor(
    private readonly primary: Summariser,
    private readonly fallback: Summariser,
  ) {}

  async summarise(input: SummariserInput): Promise<string> {
    const primary = await this.primary.summarise(input);
    if (primary.trim().length > 0) {
      return primary;
    }
    const fallback = await this.fallback.summarise(input);
    if (fallback.trim().length > 0) {
      return fallback;
    }
    // Last resort: never return an empty digest.
    return tidyOneLine(bestSource(input));
  }
}
