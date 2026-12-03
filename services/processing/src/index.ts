/**
 * Velocity AI — processing service public API.
 *
 * The enrichment pipeline stages (classifier, summariser, deduplicator,
 * ranker). Phase 2 ships the classifier; later stages are added here as they
 * land. See docs/ARCHITECTURE.md §3 and docs/DATA_MODEL.md.
 */

export * from "./classifier/index.js";
