/**
 * Apply a summary to a `NewsItem`. Given an item and a summariser, returns a
 * new item with `summary` set to the generated one-line digest. The input item
 * is never mutated.
 *
 * The item's existing `summary` (seeded by the connector / normaliser from the
 * raw source description) is passed to the summariser as `rawSummary` so a
 * model can condense it, and is also the natural fallback for the deterministic
 * path.
 */

import type { NewsItem } from "@velocity/schema";
import type { Summariser } from "./summarise.js";

/** The item with its AI digest applied, plus whether the summary changed. */
export interface SummarisedNewsItem {
  readonly item: NewsItem;
  /** True when the summariser produced a digest different from the input. */
  readonly changed: boolean;
}

export async function applySummary(
  item: NewsItem,
  summariser: Summariser,
): Promise<SummarisedNewsItem> {
  const generated = await summariser.summarise({
    title: item.title,
    ...(item.body !== undefined ? { body: item.body } : {}),
    ...(item.summary.trim().length > 0 ? { rawSummary: item.summary } : {}),
    sourceName: item.source.name,
  });

  const summary = generated.trim().length > 0 ? generated : item.summary;
  const changed = summary !== item.summary;

  return { item: { ...item, summary }, changed };
}
