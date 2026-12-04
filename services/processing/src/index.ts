/**
 * Velocity AI — processing service public API.
 *
 * The enrichment pipeline stages:
 *   - classifier  (Phase 2): deterministic sector classification + LLM
 *                  escalation hook, now wired via `classifyWithEscalation`.
 *   - summariser  (Phase 6): Claude Haiku one-line digests, with a
 *                  deterministic offline fallback.
 *   - cluster     (Phase 6): same-story clustering across sources.
 *   - ranker      (Phase 7): personalised rankScore + interest-profile
 *                  learning from reads.
 *
 * See docs/ARCHITECTURE.md §3 and docs/DATA_MODEL.md.
 */

export * from "./classifier/index.js";
export * from "./summariser/index.js";
export * from "./cluster/index.js";
export * from "./ranker/index.js";
export { optionalEnv, requireEnv } from "./env.js";
