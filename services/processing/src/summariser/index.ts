/**
 * Public API of the summariser stage (Phase 6 — AI layer).
 *
 * `createSummariser()` is the entry point callers should use: it returns a
 * model-backed summariser that falls back to deterministic when
 * `ANTHROPIC_API_KEY` is set, and a purely deterministic one otherwise. In
 * both cases the returned summariser never throws and always yields a digest.
 */

import { optionalEnv } from "../env.js";
import {
  DeterministicSummariser,
  type Summariser,
} from "./summarise.js";
import { AnthropicSummariser, FallbackSummariser } from "./anthropic.js";

export {
  DeterministicSummariser,
  tidyOneLine,
  MAX_SUMMARY_LENGTH,
  type Summariser,
  type SummariserInput,
} from "./summarise.js";

export {
  AnthropicSummariser,
  FallbackSummariser,
  DEFAULT_HAIKU_MODEL,
  type AnthropicSummariserOptions,
} from "./anthropic.js";

export { applySummary, type SummarisedNewsItem } from "./apply.js";

export interface CreateSummariserOptions {
  /** Override the env-derived key (mainly for tests). */
  readonly apiKey?: string;
  readonly model?: string;
  readonly log?: (message: string, meta?: Record<string, unknown>) => void;
}

/**
 * Build the summariser the pipeline should use. When an Anthropic key is
 * available, model output is preferred with a deterministic fallback; with no
 * key, the deterministic summariser is used directly. Either way the result is
 * safe to call on every item and never throws.
 */
export function createSummariser(options: CreateSummariserOptions = {}): Summariser {
  const deterministic = new DeterministicSummariser();
  const apiKey = options.apiKey ?? optionalEnv("ANTHROPIC_API_KEY");
  if (apiKey === undefined) {
    return deterministic;
  }
  const anthropic = new AnthropicSummariser({
    apiKey,
    ...(options.model !== undefined ? { model: options.model } : {}),
    ...(options.log !== undefined ? { log: options.log } : {}),
  });
  return new FallbackSummariser(anthropic, deterministic);
}
