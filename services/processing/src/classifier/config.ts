/**
 * Classifier configuration: the deterministic signal sets the sector
 * classifier scores against. Kept separate from the scoring logic so the
 * vocabulary can be maintained and reviewed without touching the algorithm.
 *
 * All sector keys are driven by the shared `SECTORS` constant — never hardcode
 * the sector string list. A compile-time check below fails the build if this
 * module drifts out of sync with the schema.
 *
 * No secrets live here; the deterministic path needs none.
 */

import type { Sector } from "@velocity/schema";
import { SECTORS } from "@velocity/schema";

/** Sector used when no signal is confident enough. See DATA_MODEL dedup/default. */
export const DEFAULT_SECTOR: Sector = "world";

/**
 * A weighted keyword. `phrase` is matched case-insensitively as a whole-word
 * token sequence (see matching.ts). `weight` lets strong, unambiguous signals
 * (e.g. "bitcoin") outscore weak, generic ones (e.g. "market").
 */
export interface WeightedKeyword {
  readonly phrase: string;
  readonly weight: number;
}

/** Terse helper so the keyword tables below stay readable. */
function kw(phrase: string, weight = 1): WeightedKeyword {
  return { phrase, weight };
}

/**
 * Per-sector weighted keyword tables. Richer than the ingestion-side naive
 * list: strong brand/entity terms carry more weight than generic topic words,
 * which keeps ambiguous generic matches from winning over specific ones.
 */
export const SECTOR_KEYWORDS: Readonly<Record<Sector, readonly WeightedKeyword[]>> = {
  finance: [
    kw("stock market", 3),
    kw("stock", 2),
    kw("stocks", 2),
    kw("shares", 2),
    kw("earnings", 3),
    kw("quarterly results", 3),
    kw("revenue", 2),
    kw("profit", 1),
    kw("ipo", 3),
    kw("merger", 2),
    kw("acquisition", 2),
    kw("dividend", 2),
    kw("federal reserve", 3),
    kw("the fed", 3),
    kw("interest rate", 3),
    kw("interest rates", 3),
    kw("inflation", 2),
    kw("recession", 2),
    kw("gdp", 2),
    kw("nasdaq", 2),
    kw("dow jones", 3),
    kw("s&p 500", 3),
    kw("bond", 1),
    kw("bonds", 1),
    kw("treasury", 2),
    kw("hedge fund", 2),
    kw("wall street", 3),
    kw("economy", 1),
    kw("economic", 1),
  ],
  tech: [
    kw("artificial intelligence", 3),
    kw("machine learning", 3),
    kw("software", 2),
    kw("startup", 2),
    kw("startups", 2),
    kw("semiconductor", 3),
    kw("chipmaker", 3),
    kw("gpu", 2),
    kw("cloud computing", 3),
    kw("data center", 2),
    kw("cybersecurity", 3),
    kw("data breach", 2),
    kw("gadget", 2),
    kw("smartphone", 2),
    kw("apple", 2),
    kw("google", 2),
    kw("microsoft", 2),
    kw("nvidia", 2),
    kw("openai", 3),
    kw("meta", 1),
    kw("quantum computing", 3),
    kw("robotics", 2),
    kw("app", 1),
    kw("silicon valley", 3),
  ],
  gaming: [
    kw("video game", 3),
    kw("video games", 3),
    kw("gaming", 2),
    kw("gamer", 2),
    kw("console", 2),
    kw("playstation", 3),
    kw("ps5", 3),
    kw("xbox", 3),
    kw("nintendo", 3),
    kw("nintendo switch", 3),
    kw("steam", 2),
    kw("esports", 3),
    kw("game studio", 2),
    kw("developer", 1),
    kw("dlc", 2),
    kw("rpg", 2),
    kw("fps", 2),
    kw("multiplayer", 2),
    kw("game pass", 3),
  ],
  sports: [
    kw("football", 2),
    kw("soccer", 2),
    kw("basketball", 2),
    kw("baseball", 2),
    kw("tennis", 2),
    kw("cricket", 2),
    kw("golf", 2),
    kw("nba", 3),
    kw("nfl", 3),
    kw("mlb", 3),
    kw("nhl", 3),
    kw("premier league", 3),
    kw("champions league", 3),
    kw("world cup", 3),
    kw("olympics", 3),
    kw("tournament", 1),
    kw("championship", 2),
    kw("playoffs", 2),
    kw("quarterback", 2),
    kw("coach", 1),
    kw("match", 1),
  ],
  world: [
    kw("election", 2),
    kw("government", 1),
    kw("parliament", 2),
    kw("president", 2),
    kw("prime minister", 2),
    kw("war", 2),
    kw("ceasefire", 2),
    kw("conflict", 1),
    kw("diplomacy", 2),
    kw("sanctions", 2),
    kw("united nations", 3),
    kw("climate change", 2),
    kw("protest", 1),
    kw("refugee", 2),
    kw("border", 1),
    kw("foreign policy", 3),
    kw("geopolitics", 3),
    kw("humanitarian", 2),
  ],
  crypto: [
    kw("cryptocurrency", 3),
    kw("crypto", 2),
    kw("bitcoin", 3),
    kw("btc", 2),
    kw("ethereum", 3),
    kw("eth", 2),
    kw("blockchain", 3),
    kw("defi", 3),
    kw("nft", 3),
    kw("stablecoin", 3),
    kw("altcoin", 3),
    kw("crypto exchange", 3),
    kw("binance", 3),
    kw("coinbase", 3),
    kw("solana", 3),
    kw("dogecoin", 3),
    kw("token", 1),
    kw("mining", 1),
    kw("web3", 2),
  ],
};

/**
 * Source-name hints. Matched case-insensitively as a substring of
 * `NewsItem.source.name`. A hint is a cheap prior: it nudges a sector up but
 * does not by itself overrule a strong keyword signal (see scoring in
 * classify.ts). Keep conservative — only sources with a clear sector lean.
 */
export const SOURCE_HINTS: Readonly<Record<Sector, readonly string[]>> = {
  finance: ["bloomberg", "financial times", "cnbc", "marketwatch", "the economist", "forbes"],
  tech: ["techcrunch", "the verge", "wired", "ars technica", "engadget", "hacker news"],
  gaming: ["ign", "polygon", "kotaku", "gamespot", "eurogamer", "pc gamer"],
  sports: ["espn", "sky sports", "bleacher report", "the athletic", "goal.com"],
  world: ["bbc", "reuters", "associated press", "al jazeera", "the guardian"],
  crypto: ["coindesk", "cointelegraph", "the block", "decrypt"],
};

/** Weight added to a sector's score when a source hint matches. */
export const SOURCE_HINT_WEIGHT = 2;

/**
 * Minimum winning score required to trust a non-default classification. Below
 * this the classifier falls back to `DEFAULT_SECTOR` rather than emit a weak,
 * possibly wrong, confident label.
 */
export const MIN_CONFIDENT_SCORE = 2;

/**
 * Compile-time guard: every Sector in the shared schema must have a keyword
 * table and a source-hint table. If a sector is ever added to @velocity/schema,
 * this reference fails to type-check until the tables above are extended.
 */
const _sectorCoverage: ReadonlyArray<Sector> = SECTORS.map((sector) => {
  // Access both tables so an omitted sector surfaces as a missing-key error.
  void SECTOR_KEYWORDS[sector];
  void SOURCE_HINTS[sector];
  return sector;
});
void _sectorCoverage;
