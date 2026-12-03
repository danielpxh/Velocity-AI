/**
 * Static ingestion configuration and environment-derived settings.
 *
 * Secrets never live here — they are read from the environment at call sites
 * (see env.ts). This module holds only non-secret source configuration and
 * tunable defaults.
 */

export interface FeedSource {
  /** Display name used as NewsItem.source.name. */
  readonly name: string;
  /** RSS/Atom feed URL. */
  readonly url: string;
  /** Default sector hint applied when the classifier is unsure. */
  readonly defaultSector?: import("@velocity/schema").Sector;
  /** Optional icon shown on the client. */
  readonly iconUrl?: string;
}

/**
 * RSS/Atom feeds to poll. Real, public feeds for traditional and tech media.
 * Extend this list as sources are added.
 */
export const RSS_FEEDS: readonly FeedSource[] = [
  {
    name: "BBC News",
    url: "https://feeds.bbci.co.uk/news/rss.xml",
    defaultSector: "world",
  },
  {
    name: "TechCrunch",
    url: "https://techcrunch.com/feed/",
    defaultSector: "tech",
  },
  {
    name: "The Verge",
    url: "https://www.theverge.com/rss/index.xml",
    defaultSector: "tech",
  },
];

/** NewsAPI top-headlines endpoint. */
export const NEWSAPI_ENDPOINT =
  "https://newsapi.org/v2/top-headlines?language=en&pageSize=50";

/** Network timeout for a single source fetch, in milliseconds. */
export const FETCH_TIMEOUT_MS = 15_000;

/** Default sector when nothing else matches. */
export const DEFAULT_SECTOR = "world" as const;
