/**
 * Summariser stage — Phase 6 (AI layer).
 *
 * Produces the one-line digest carried by `NewsItem.summary`. The stage is
 * defined behind an injectable `Summariser` interface so the pipeline never
 * hard-depends on an AI provider:
 *
 *   - `DeterministicSummariser` is the always-available offline fallback. It
 *     derives a clean single sentence from the item's own text, so the feed
 *     has a usable digest with zero API cost or latency.
 *   - `createSummariser()` returns a model-backed summariser (Claude Haiku)
 *     when `ANTHROPIC_API_KEY` is set, and the deterministic one otherwise.
 *
 * Any model-backed implementation MUST bound its own latency and degrade to
 * the deterministic result on any failure — a summariser outage must never
 * block or fail ingestion.
 */

import type { NewsItem } from "@velocity/schema";

/** The subset of an item a summariser reads. Drawn from a `NewsItem`. */
export interface SummariserInput {
  readonly title: string;
  readonly body?: string;
  /** The raw source summary/description, if the connector supplied one. */
  readonly rawSummary?: string;
  readonly sourceName?: string;
}

/**
 * Injectable async summariser. Implementations must be side-effect-safe to
 * call and must not throw for transport errors — resolve with a best-effort
 * string (the caller treats an empty string as "no opinion" and falls back).
 */
export interface Summariser {
  summarise(input: SummariserInput): Promise<string>;
}

/** Max characters in a one-line digest. Keeps cards scannable. */
export const MAX_SUMMARY_LENGTH = 160;

/**
 * Collapse whitespace and trim a candidate down to a single clean line,
 * truncating on a word boundary with an ellipsis when it is too long.
 */
export function tidyOneLine(text: string, maxLength = MAX_SUMMARY_LENGTH): string {
  const collapsed = text.replace(/\s+/g, " ").trim();
  if (collapsed.length <= maxLength) {
    return collapsed;
  }
  // Prefer the first sentence if it already fits.
  const firstSentence = collapsed.match(/^.*?[.!?](?=\s|$)/)?.[0]?.trim();
  if (firstSentence !== undefined && firstSentence.length <= maxLength) {
    return firstSentence;
  }
  const clipped = collapsed.slice(0, maxLength - 1);
  const lastSpace = clipped.lastIndexOf(" ");
  const base = lastSpace > maxLength * 0.6 ? clipped.slice(0, lastSpace) : clipped;
  return `${base.trimEnd()}…`;
}

/**
 * Pick the best source text available to summarise from, preferring the raw
 * summary, then the body, then the title.
 */
function bestSource(input: SummariserInput): string {
  const candidates = [input.rawSummary, input.body, input.title];
  for (const candidate of candidates) {
    if (candidate !== undefined && candidate.trim().length > 0) {
      return candidate;
    }
  }
  return "";
}

/**
 * Offline, deterministic summariser. No I/O, no cost. Derives a tidy one-line
 * digest from the item's own text. Used as the default and as the fallback
 * when a model-backed summariser is unavailable or fails.
 */
export class DeterministicSummariser implements Summariser {
  async summarise(input: SummariserInput): Promise<string> {
    return tidyOneLine(bestSource(input));
  }
}

export { bestSource };
