/**
 * Public surface of the aggregation service. Re-exports the pieces other
 * services (and tests) wire together: connectors, normalisation, dedup, the
 * classifier, the pipeline, and the store.
 */

export { RSS_FEEDS, NEWSAPI_ENDPOINT, DEFAULT_SECTOR } from "./config.js";
export type { FeedSource } from "./config.js";

export { pollRssFeeds } from "./connectors/rss.js";
export { pollNewsApi } from "./connectors/newsapi.js";

export { classifySector } from "./classifier.js";
export type { ClassifierInput } from "./classifier.js";

export {
  canonicalUrl,
  headlineFingerprint,
  computeDedupHash,
} from "./dedup.js";
export type { DedupInput } from "./dedup.js";

export { normalise, sanitiseEntry } from "./normalise.js";
export type { RawEntry } from "./normalise.js";

export {
  runIngestion,
  normaliseBatch,
  DEFAULT_CONNECTORS,
} from "./pipeline.js";
export type { Connector, IngestResult } from "./pipeline.js";

export { NewsStore } from "./store.js";
