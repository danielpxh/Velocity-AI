/**
 * Apply classification to a `NewsItem`. Pure, no I/O: given an item, returns a
 * new item with `sector` set and `tags` optionally enriched with the matched
 * signal terms. The input item is never mutated.
 */

import type { NewsItem } from "@velocity/schema";
import { classify, type ClassificationResult } from "./classify.js";

export interface ApplyClassificationOptions {
  /**
   * Merge the matched signal terms into `NewsItem.tags`. Off by default: the
   * matched terms are diagnostic (they include `source:` markers) and may not
   * be desirable as user-facing tags. When on, only clean keyword matches are
   * added (source markers are stripped) and existing tags are de-duplicated.
   */
  readonly enrichTags?: boolean;
}

/** The enriched item plus the classification result that produced it. */
export interface ClassifiedNewsItem {
  readonly item: NewsItem;
  readonly classification: ClassificationResult;
}

function mergeTags(existing: readonly string[], matched: readonly string[]): string[] {
  const cleaned = matched.filter((tag) => !tag.startsWith("source:"));
  const merged = new Set<string>([...existing, ...cleaned]);
  return [...merged];
}

/**
 * Classify `item` and return a new item with the resulting `sector` (and,
 * optionally, enriched `tags`). Also returns the raw classification so callers
 * can log confidence/reason without re-running the classifier.
 */
export function applyClassification(
  item: NewsItem,
  options: ApplyClassificationOptions = {},
): ClassifiedNewsItem {
  const classification = classify({
    title: item.title,
    summary: item.summary,
    body: item.body,
    sourceName: item.source.name,
    tags: item.tags,
  });

  const tags =
    options.enrichTags && classification.tags !== undefined
      ? mergeTags(item.tags, classification.tags)
      : item.tags;

  const enriched: NewsItem = {
    ...item,
    sector: classification.sector,
    tags,
  };

  return { item: enriched, classification };
}
