/**
 * Public surface of the aggregation service. Re-exports the pieces other
 * services (and tests) wire together: connectors, normalisation, dedup, the
 * classifier, the pipeline, and the store.
 */

export {
  RSS_FEEDS,
  NEWSAPI_ENDPOINT,
  ALPHA_VANTAGE_ENDPOINT,
  MARKET_SYMBOLS,
  DEFAULT_SECTOR,
  TWITTER_RULES,
  TWITTER_STREAM_ENDPOINT,
  TWITTER_STREAM_RULES_ENDPOINT,
  TWITTER_STREAM_PARAMS,
} from "./config.js";
export type {
  FeedSource,
  MarketSymbol,
  MarketProvider,
  TwitterRule,
} from "./config.js";

export { pollRssFeeds } from "./connectors/rss.js";
export { pollNewsApi } from "./connectors/newsapi.js";
export { pollMarketData } from "./connectors/market.js";
export {
  TwitterStreamClient,
  syncTwitterRules,
  tweetToRawEntry,
  parseStreamLine,
  engagementFromMetrics,
} from "./connectors/twitter.js";
export type { OnTweet, TwitterStreamOptions } from "./connectors/twitter.js";

export { classifySector } from "./classifier.js";
export type { ClassifierInput } from "./classifier.js";

export {
  canonicalUrl,
  headlineFingerprint,
  computeDedupHash,
} from "./dedup.js";
export type { DedupInput } from "./dedup.js";

export { normalise, sanitiseEntry } from "./normalise.js";
export type { RawEntry, ItemClassifier } from "./normalise.js";

export {
  runIngestion,
  runMarketPoll,
  normaliseBatch,
  DEFAULT_CONNECTORS,
} from "./pipeline.js";
export type {
  Connector,
  IngestResult,
  MarketPoller,
  MarketResult,
} from "./pipeline.js";

export { NewsStore } from "./store.js";

export {
  createPublisher,
  CHANNEL_FEED,
  CHANNEL_TICKER,
} from "./publisher.js";
export type { PushPublisher } from "./publisher.js";
