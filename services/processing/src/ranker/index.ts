/** Public API of the ranker stage (Phase 7 — personalisation). */

export {
  scoreItem,
  rankItems,
  recencyScore,
  sectorAffinity,
  DEFAULT_WEIGHTS,
  DEFAULT_HALF_LIFE_HOURS,
  type RankWeights,
  type RankContext,
} from "./rank.js";

export {
  emptyProfile,
  applyRead,
  applyReads,
  type ReadEvent,
} from "./interest.js";
