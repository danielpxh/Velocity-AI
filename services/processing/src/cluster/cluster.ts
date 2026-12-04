/**
 * Same-story clustering stage — Phase 6 (AI layer).
 *
 * The exact-match dedup in the aggregation service (`computeDedupHash`) only
 * collapses the *same* URL or an identical headline token set. It cannot see
 * that "Fed holds rates steady" from Reuters and "Federal Reserve leaves
 * interest rates unchanged" from Bloomberg are the same story. This stage
 * groups such items into a cluster and assigns every member a shared
 * `clusterId`, so the client (and the ranker) can collapse duplicates.
 *
 * Design:
 *   - Pure and deterministic. No I/O, no model dependency. (A future embedding
 *     backed clusterer can implement the same `Clusterer` interface.)
 *   - Similarity is token-set Jaccard over a normalised headline, cheap and
 *     good enough for near-duplicate headlines across wire services.
 *   - Items only cluster within the same sector — a finance and a gaming item
 *     sharing a common word must never merge.
 *   - Greedy single-link agglomeration against existing cluster centroids,
 *     O(n·k) for n items and k clusters, which is fine for a batch per cycle.
 */

import { randomUUID } from "node:crypto";
import type { NewsItem } from "@velocity/schema";

/** Default Jaccard threshold above which two headlines are the same story. */
export const DEFAULT_SIMILARITY_THRESHOLD = 0.6;

/** Stopwords dropped from the headline token set before comparison. */
const STOPWORDS: ReadonlySet<string> = new Set([
  "a", "an", "the", "and", "or", "but", "of", "to", "in", "on", "for", "with",
  "at", "by", "from", "as", "is", "are", "was", "were", "be", "been", "it",
  "its", "this", "that", "these", "those", "has", "have", "had", "will",
  "would", "can", "could", "after", "over", "amid", "says", "say", "new",
]);

/** Normalise a headline into a comparable token set. */
export function headlineTokens(title: string): Set<string> {
  const tokens = title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((token) => token.length > 1 && !STOPWORDS.has(token));
  return new Set(tokens);
}

/** Jaccard similarity of two token sets: |A∩B| / |A∪B|, in [0, 1]. */
export function jaccard(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  if (a.size === 0 || b.size === 0) {
    return 0;
  }
  let intersection = 0;
  for (const token of a) {
    if (b.has(token)) {
      intersection += 1;
    }
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/** A clusterer groups items that report the same story. */
export interface Clusterer {
  cluster(items: readonly NewsItem[]): ClusterResult;
}

export interface ClusterAssignment {
  readonly itemId: string;
  readonly clusterId: string;
}

export interface ClusterResult {
  /** Items with `clusterId` populated (new array; inputs are not mutated). */
  readonly items: NewsItem[];
  /** Flat id→clusterId assignments, for persistence without re-deriving. */
  readonly assignments: ClusterAssignment[];
  /** Number of distinct clusters produced. */
  readonly clusterCount: number;
}

interface Bucket {
  readonly clusterId: string;
  /** Representative token set (the first/earliest member's headline). */
  readonly tokens: Set<string>;
  readonly sector: string;
}

export interface JaccardClustererOptions {
  readonly threshold?: number;
  /** Reuse an item's existing clusterId as the bucket id when present. */
  readonly respectExistingClusterId?: boolean;
}

/**
 * Deterministic token-overlap clusterer. Single-link greedy assignment: each
 * item joins the first same-sector bucket whose representative headline is
 * similar enough, otherwise it opens a new bucket.
 *
 * Determinism note: a stable input order yields a stable clustering. Callers
 * that want reproducible cluster ids across runs should sort items (e.g. by
 * timestamp then id) before calling.
 */
export class JaccardClusterer implements Clusterer {
  private readonly threshold: number;
  private readonly respectExisting: boolean;

  constructor(options: JaccardClustererOptions = {}) {
    this.threshold = options.threshold ?? DEFAULT_SIMILARITY_THRESHOLD;
    this.respectExisting = options.respectExistingClusterId ?? false;
  }

  cluster(items: readonly NewsItem[]): ClusterResult {
    const buckets: Bucket[] = [];
    const resultItems: NewsItem[] = [];
    const assignments: ClusterAssignment[] = [];

    for (const item of items) {
      const tokens = headlineTokens(item.title);
      let matched: Bucket | undefined;

      for (const bucket of buckets) {
        if (bucket.sector !== item.sector) {
          continue;
        }
        if (jaccard(tokens, bucket.tokens) >= this.threshold) {
          matched = bucket;
          break;
        }
      }

      let clusterId: string;
      if (matched !== undefined) {
        clusterId = matched.clusterId;
      } else {
        clusterId =
          this.respectExisting && item.clusterId !== undefined
            ? item.clusterId
            : randomUUID();
        buckets.push({ clusterId, tokens, sector: item.sector });
      }

      resultItems.push({ ...item, clusterId });
      assignments.push({ itemId: item.id, clusterId });
    }

    return {
      items: resultItems,
      assignments,
      clusterCount: buckets.length,
    };
  }
}
