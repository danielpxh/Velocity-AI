/**
 * LLM classifier escalation — Phase 6 wiring of the dormant hook in llm.ts.
 *
 * The deterministic `classify` stays the authoritative, zero-cost path. This
 * wrapper consults an injected `LlmClassifier` ONLY when the deterministic
 * classifier was not confident (it returned the `world` default with reason
 * `low-confidence-default`). In every other case the LLM is never called, so
 * the common path carries no API cost or latency.
 *
 * Failure handling honours the llm.ts contract: a thrown or low-confidence
 * model result is treated as "no opinion" and the deterministic result stands.
 * The caller is never blocked by an AI outage.
 */

import type { NewsItem } from "@velocity/schema";
import { classify, type ClassificationResult } from "./classify.js";
import type { LlmClassifier } from "./llm.js";
import { applyClassification, type ClassifiedNewsItem } from "./apply.js";

/** Minimum model confidence required to override the deterministic default. */
export const MIN_LLM_OVERRIDE_CONFIDENCE = 0.6;

export interface EscalatingClassifierOptions {
  readonly llm: LlmClassifier;
  readonly minConfidence?: number;
  readonly log?: (message: string, meta?: Record<string, unknown>) => void;
}

/**
 * Classify `item`, escalating to the LLM only for low-confidence items. Returns
 * the same `ClassifiedNewsItem` shape as `applyClassification`, so it is a
 * drop-in async replacement wherever the deterministic classifier is used.
 */
export async function classifyWithEscalation(
  item: NewsItem,
  options: EscalatingClassifierOptions,
): Promise<ClassifiedNewsItem> {
  const deterministic = applyClassification(item, { enrichTags: true });

  // Only genuinely ambiguous items escalate.
  if (deterministic.classification.reason !== "low-confidence-default") {
    return deterministic;
  }

  const minConfidence = options.minConfidence ?? MIN_LLM_OVERRIDE_CONFIDENCE;
  const log = options.log ?? (() => undefined);

  try {
    const result = await options.llm.classify({
      title: item.title,
      ...(item.summary.trim().length > 0 ? { summary: item.summary } : {}),
      ...(item.body !== undefined ? { body: item.body } : {}),
      sourceName: item.source.name,
      tags: item.tags,
    });

    if (result.confidence < minConfidence) {
      return deterministic;
    }

    const classification: ClassificationResult = {
      sector: result.sector,
      confidence: result.confidence,
      reason: "keyword",
    };
    log("llm classifier override", {
      id: item.id,
      sector: result.sector,
      confidence: result.confidence,
    });
    return {
      item: { ...deterministic.item, sector: result.sector },
      classification,
    };
  } catch (error) {
    log("llm classifier failed (using deterministic)", {
      id: item.id,
      error: error instanceof Error ? error.message : String(error),
    });
    return deterministic;
  }
}

/** Re-exported for callers that want the pure deterministic result directly. */
export { classify };
