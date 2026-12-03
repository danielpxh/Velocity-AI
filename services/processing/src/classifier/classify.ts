/**
 * Sector classifier stage — the authoritative, testable classification step.
 *
 * Design (per the agent spec):
 *   1. Cheap deterministic signals first: source-name hints + weighted keyword
 *      scoring across all six sectors, plus the item's existing tags.
 *   2. Exactly one sector per item.
 *   3. A deterministic `world` default when confidence is low, rather than a
 *      wrong confident label. The reason is returned via `confidence` and
 *      `reason` so callers can see why.
 *   4. An LLM escalation hook that is defined but NOT invoked by the default
 *      synchronous path (Phase 2 carries no API dependency). See llm.ts.
 *
 * Pure: inputs in, result out. No I/O, no hidden state.
 */

import type { Sector } from "@velocity/schema";
import { SECTORS } from "@velocity/schema";
import {
  DEFAULT_SECTOR,
  MIN_CONFIDENT_SCORE,
  SECTOR_KEYWORDS,
  SOURCE_HINTS,
  SOURCE_HINT_WEIGHT,
} from "./config.js";
import { containsPhrase, normaliseText } from "./matching.js";

/** Fields the classifier reads. All drawn from a `NewsItem`. */
export interface ClassifierInput {
  readonly title: string;
  readonly summary?: string;
  readonly body?: string;
  /** `NewsItem.source.name`, used for source-based hints. */
  readonly sourceName?: string;
  /** Existing `NewsItem.tags`, treated as extra keyword signal. */
  readonly tags?: readonly string[];
}

/** Why the classifier landed on its label. Useful for logs and evals. */
export type ClassificationReason = "keyword" | "source-hint" | "low-confidence-default";

export interface ClassificationResult {
  readonly sector: Sector;
  /** Normalised 0–1. Low values indicate the `world` default was taken. */
  readonly confidence: number;
  /** Matched terms that drove the decision, for transparency. */
  readonly tags?: string[];
  readonly reason: ClassificationReason;
}

interface SectorScore {
  sector: Sector;
  score: number;
  matched: string[];
}

/**
 * Deterministic priority order used only to break exact score ties. More
 * specific sectors win over the broad `world` catch-all.
 */
const TIE_BREAK_ORDER: readonly Sector[] = [
  "crypto",
  "gaming",
  "sports",
  "finance",
  "tech",
  "world",
];

function tieBreakRank(sector: Sector): number {
  const index = TIE_BREAK_ORDER.indexOf(sector);
  return index === -1 ? TIE_BREAK_ORDER.length : index;
}

/**
 * Map the raw winning score to a 0–1 confidence. Monotonic and saturating:
 * a single weak match reads as low confidence, a pile of strong matches
 * approaches 1. The exact curve is a heuristic, not a probability.
 */
function scoreToConfidence(score: number): number {
  if (score <= 0) {
    return 0;
  }
  // Saturating curve: score of ~8 reads near 0.8, flattening toward 1.
  return Math.min(1, score / (score + 2));
}

function scoreSectors(input: ClassifierInput): SectorScore[] {
  const haystack = normaliseText(
    [input.title, input.summary ?? "", input.body ?? "", ...(input.tags ?? [])].join(" "),
  );
  const normalisedSource =
    input.sourceName !== undefined ? normaliseText(input.sourceName) : undefined;

  return SECTORS.map<SectorScore>((sector) => {
    const matched: string[] = [];
    let score = 0;

    for (const { phrase, weight } of SECTOR_KEYWORDS[sector]) {
      if (containsPhrase(haystack, phrase)) {
        score += weight;
        matched.push(phrase);
      }
    }

    if (normalisedSource !== undefined) {
      for (const hint of SOURCE_HINTS[sector]) {
        if (normalisedSource.includes(hint.toLowerCase())) {
          score += SOURCE_HINT_WEIGHT;
          matched.push(`source:${hint}`);
          break; // one source hint per sector is enough
        }
      }
    }

    return { sector, score, matched };
  });
}

function pickWinner(scores: readonly SectorScore[]): SectorScore {
  return scores.reduce((best, current) => {
    if (current.score > best.score) {
      return current;
    }
    if (current.score === best.score && tieBreakRank(current.sector) < tieBreakRank(best.sector)) {
      return current;
    }
    return best;
  });
}

/**
 * Classify an item into exactly one sector using cheap deterministic signals.
 *
 * When the strongest signal is below `MIN_CONFIDENT_SCORE`, returns the
 * deterministic `world` default with a `low-confidence-default` reason rather
 * than emit a weak, possibly wrong label.
 */
export function classify(input: ClassifierInput): ClassificationResult {
  const scores = scoreSectors(input);
  const winner = pickWinner(scores);

  if (winner.score < MIN_CONFIDENT_SCORE) {
    return {
      sector: DEFAULT_SECTOR,
      confidence: scoreToConfidence(winner.score),
      reason: "low-confidence-default",
      ...(winner.matched.length > 0 ? { tags: winner.matched } : {}),
    };
  }

  const reason: ClassificationReason = winner.matched.some((m) => m.startsWith("source:"))
    ? winner.matched.length === 1
      ? "source-hint"
      : "keyword"
    : "keyword";

  return {
    sector: winner.sector,
    confidence: scoreToConfidence(winner.score),
    reason,
    tags: winner.matched,
  };
}
