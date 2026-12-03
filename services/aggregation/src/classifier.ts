/**
 * Naive keyword-based sector classifier. A placeholder until the processing
 * service takes over classification with a real model. Deterministic and
 * cheap: scan the title/summary/tags for sector keywords, pick the best match,
 * and fall back to a default.
 */

import type { Sector } from "@velocity/schema";
import { DEFAULT_SECTOR } from "./config.js";

/** Keyword sets per sector. Lowercased, matched as whole-word substrings. */
const SECTOR_KEYWORDS: Readonly<Record<Sector, readonly string[]>> = {
  finance: [
    "stock",
    "stocks",
    "market",
    "markets",
    "earnings",
    "fed",
    "inflation",
    "economy",
    "economic",
    "nasdaq",
    "dow",
    "s&p",
    "bond",
    "bonds",
    "ipo",
    "merger",
    "revenue",
    "interest rate",
  ],
  tech: [
    "tech",
    "technology",
    "ai",
    "artificial intelligence",
    "software",
    "startup",
    "startups",
    "app",
    "apple",
    "google",
    "microsoft",
    "chip",
    "chips",
    "semiconductor",
    "gadget",
    "cloud",
    "cybersecurity",
    "robot",
  ],
  gaming: [
    "game",
    "gaming",
    "gamer",
    "console",
    "playstation",
    "xbox",
    "nintendo",
    "steam",
    "esports",
    "rpg",
    "fps",
  ],
  sports: [
    "sport",
    "sports",
    "football",
    "soccer",
    "basketball",
    "nba",
    "nfl",
    "baseball",
    "mlb",
    "tennis",
    "olympics",
    "match",
    "league",
    "tournament",
    "championship",
  ],
  world: [
    "world",
    "election",
    "government",
    "war",
    "conflict",
    "president",
    "diplomacy",
    "climate",
    "protest",
    "united nations",
    "foreign",
    "border",
  ],
  crypto: [
    "crypto",
    "cryptocurrency",
    "bitcoin",
    "btc",
    "ethereum",
    "eth",
    "blockchain",
    "token",
    "defi",
    "nft",
    "stablecoin",
    "altcoin",
  ],
};

/** Sectors in scoring priority order (first wins on ties). */
const SECTOR_PRIORITY: readonly Sector[] = [
  "crypto",
  "gaming",
  "finance",
  "tech",
  "sports",
  "world",
];

export interface ClassifierInput {
  readonly title: string;
  readonly summary?: string;
  readonly tags?: readonly string[];
  /** Per-source hint applied only when no keyword matches. */
  readonly defaultSector?: Sector;
}

function countMatches(haystack: string, keywords: readonly string[]): number {
  let score = 0;
  for (const keyword of keywords) {
    if (haystack.includes(keyword)) {
      score += 1;
    }
  }
  return score;
}

/** Classifies an item into a Sector using keyword frequency. */
export function classifySector(input: ClassifierInput): Sector {
  const haystack = [input.title, input.summary ?? "", ...(input.tags ?? [])]
    .join(" ")
    .toLowerCase();

  let best: Sector | undefined;
  let bestScore = 0;

  for (const sector of SECTOR_PRIORITY) {
    const score = countMatches(haystack, SECTOR_KEYWORDS[sector]);
    if (score > bestScore) {
      bestScore = score;
      best = sector;
    }
  }

  if (best !== undefined) {
    return best;
  }
  return input.defaultSector ?? DEFAULT_SECTOR;
}
