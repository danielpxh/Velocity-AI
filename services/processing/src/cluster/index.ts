/** Public API of the clustering stage (Phase 6 — same-story dedup). */

export {
  JaccardClusterer,
  headlineTokens,
  jaccard,
  DEFAULT_SIMILARITY_THRESHOLD,
  type Clusterer,
  type ClusterResult,
  type ClusterAssignment,
  type JaccardClustererOptions,
} from "./cluster.js";
