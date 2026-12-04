/**
 * Personalised ranker — Phase 7.
 *
 * Computes `NewsItem.rankScore`, a 0–1 blend that drives the "For you" feed:
 *
 *   rankScore = wR·recency + wE·engagement + wA·affinity
 *
 * where
 *   recency    — exponential decay on age (fresh items score ~1, old ~0),
 *   engagement — the item's normalised `engagementScore` (already 0–1),
 *   affinity   — the user's learned interest in the item's sector, nudged by
 *                followed handles and penalised for muted sources.
 *
 * Pure and deterministic. When no profile is supplied it falls back to a
 * neutral affinity so the ranker degrades to recency + engagement only, which
 * is the sensible default for an anonymous feed. No I/O.
 */

import type { InterestProfile, NewsItem, Sector } from "@velocity/schema";

export interface RankWeights {
  readonly recency: number;
  readonly engagement: number;
  readonly affinity: number;
}

/** Default blend. Recency dominates a breaking-news feed; affinity re-sorts. */
export const DEFAULT_WEIGHTS: RankWeights = {
  recency: 0.5,
  engagement: 0.2,
  affinity: 0.3,
};

/** Half-life of the recency decay, in hours. */
export const DEFAULT_HALF_LIFE_HOURS = 12;

/** Affinity used when the profile has no opinion about a sector. */
const NEUTRAL_AFFINITY = 0.5;
/** Bonus added (pre-clamp) when a tweet is from a followed handle. */
const FOLLOWED_HANDLE_BONUS = 0.3;

export interface RankContext {
  /** The user's learned interests. Omit for an anonymous / default ranking. */
  readonly profile?: InterestProfile;
  readonly weights?: RankWeights;
  readonly halfLifeHours?: number;
  /** Clock injection for deterministic tests. Defaults to Date.now(). */
  readonly now?: number;
}

/** Exponential recency decay in [0, 1] from an ISO timestamp. */
export function recencyScore(
  timestamp: string,
  now: number,
  halfLifeHours: number,
): number {
  const then = new Date(timestamp).getTime();
  if (Number.isNaN(then)) {
    return 0;
  }
  const ageHours = Math.max(0, (now - then) / 3_600_000);
  return Math.pow(0.5, ageHours / halfLifeHours);
}

/** Per-sector affinity in [0, 1] from a profile, defaulting to neutral. */
export function sectorAffinity(
  profile: InterestProfile | undefined,
  sector: Sector,
): number {
  if (profile === undefined) {
    return NEUTRAL_AFFINITY;
  }
  const weight = profile.weights[sector];
  return typeof weight === "number" && Number.isFinite(weight)
    ? clamp01(weight)
    : NEUTRAL_AFFINITY;
}

function affinityFor(item: NewsItem, profile: InterestProfile | undefined): number {
  if (profile === undefined) {
    return NEUTRAL_AFFINITY;
  }

  // Muted sources sink to the bottom regardless of sector interest.
  if (profile.mutedSources.includes(item.source.name)) {
    return 0;
  }

  let affinity = sectorAffinity(profile, item.sector);

  // A tweet from a followed handle is a strong personal signal.
  const handle = item.source.handle;
  if (handle !== undefined && profile.followedHandles.includes(handle)) {
    affinity = clamp01(affinity + FOLLOWED_HANDLE_BONUS);
  }

  return affinity;
}

function clamp01(value: number): number {
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

/** Compute the 0–1 rank score for a single item. */
export function scoreItem(item: NewsItem, context: RankContext = {}): number {
  const weights = context.weights ?? DEFAULT_WEIGHTS;
  const halfLife = context.halfLifeHours ?? DEFAULT_HALF_LIFE_HOURS;
  const now = context.now ?? Date.now();

  const recency = recencyScore(item.timestamp, now, halfLife);
  const engagement = clamp01(item.engagementScore);
  const affinity = affinityFor(item, context.profile);

  const total = weights.recency + weights.engagement + weights.affinity;
  if (total <= 0) {
    return 0;
  }
  const raw =
    weights.recency * recency +
    weights.engagement * engagement +
    weights.affinity * affinity;
  return clamp01(raw / total);
}

/**
 * Rank a batch: returns a new array of items with `rankScore` set, sorted by
 * descending score. Inputs are not mutated. Same-story clusters are collapsed
 * to their single highest-scoring representative when `collapseClusters` is on.
 */
export function rankItems(
  items: readonly NewsItem[],
  context: RankContext = {},
  collapseClusters = false,
): NewsItem[] {
  const scored = items.map((item) => ({
    ...item,
    rankScore: scoreItem(item, context),
  }));

  scored.sort((a, b) => (b.rankScore ?? 0) - (a.rankScore ?? 0));

  if (!collapseClusters) {
    return scored;
  }

  const seenClusters = new Set<string>();
  const collapsed: NewsItem[] = [];
  for (const item of scored) {
    if (item.clusterId !== undefined) {
      if (seenClusters.has(item.clusterId)) {
        continue;
      }
      seenClusters.add(item.clusterId);
    }
    collapsed.push(item);
  }
  return collapsed;
}
