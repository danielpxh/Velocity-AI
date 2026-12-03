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

/**
 * X / Twitter API v2 filtered stream.
 *
 * The filtered stream is a persistent HTTP streaming connection (not a classic
 * WebSocket): the server holds the response open and writes newline-delimited
 * JSON — one tweet payload per line, with blank "\r\n" keep-alive lines in
 * between. Rules that decide which tweets the stream delivers are managed out
 * of band via the rules endpoint. See:
 *   https://docs.x.com/x-api/posts/filtered-stream/introduction
 *   GET  /2/tweets/search/stream          — connect to the stream
 *   GET/POST /2/tweets/search/stream/rules — list / add / delete rules
 * Auth is OAuth 2.0 App-Only: Authorization: Bearer <TWITTER_BEARER_TOKEN>.
 */
export const TWITTER_STREAM_ENDPOINT =
  "https://api.x.com/2/tweets/search/stream";
export const TWITTER_STREAM_RULES_ENDPOINT =
  "https://api.x.com/2/tweets/search/stream/rules";

/**
 * Query parameters appended to the stream connection so each delivered tweet
 * carries the author's profile (for source.name / handle / avatar) and public
 * metrics (for engagementScore). `expansions=author_id` pulls the author into
 * `includes.users`; the field lists select exactly what we map.
 */
export const TWITTER_STREAM_PARAMS: Readonly<Record<string, string>> = {
  expansions: "author_id",
  "tweet.fields": "created_at,public_metrics,lang",
  "user.fields": "name,username,profile_image_url",
};

/**
 * A filtered-stream rule. `value` is the rule query (keywords, operators, or
 * `from:` account filters); `tag` is a human-readable label echoed back on
 * matching tweets so we know which rule fired. Keep the list small — standard
 * access caps the number of rules and their length.
 */
export interface TwitterRule {
  readonly value: string;
  readonly tag: string;
}

/**
 * Tracked keywords / accounts for the filtered stream. These define what the
 * real-time tweet firehose delivers. Edit this list to follow more accounts or
 * topics; the rule sync (connectors/twitter.ts) reconciles the live stream to
 * exactly this set on startup.
 */
export const TWITTER_RULES: readonly TwitterRule[] = [
  { value: "(breaking news OR markets) lang:en -is:retweet", tag: "news-markets" },
  { value: "(stocks OR \"stock market\" OR earnings) lang:en -is:retweet", tag: "finance" },
  { value: "(crypto OR bitcoin OR ethereum) lang:en -is:retweet", tag: "crypto" },
  { value: "from:Reuters OR from:BBCBreaking OR from:CNBC", tag: "wire-accounts" },
];

/** Base URL for the Alpha Vantage REST API. */
export const ALPHA_VANTAGE_ENDPOINT = "https://www.alphavantage.co/query";

/**
 * How a market symbol is sourced from Alpha Vantage.
 *
 * - `equity`  — a stock or ETF quoted via the GLOBAL_QUOTE function. On the
 *               free tier equity indices (S&P 500, NASDAQ, DOW) are not
 *               directly quotable, so we track the liquid ETF proxies SPY, QQQ
 *               and DIA instead and label them with a human-readable symbol.
 * - `crypto`  — a digital currency quoted via the DIGITAL_CURRENCY_DAILY
 *               function, which returns a daily series we derive price and
 *               day-over-day change from.
 */
export type MarketProvider = "equity" | "crypto";

export interface MarketSymbol {
  /** Display symbol stored on the MarketTick, e.g. "S&P 500", "AAPL", "BTC". */
  readonly symbol: string;
  /** Ticker as Alpha Vantage knows it, e.g. "SPY", "AAPL", "BTC". */
  readonly ticker: string;
  /** Which Alpha Vantage function to call for this symbol. */
  readonly provider: MarketProvider;
  /** Fiat quote currency for crypto symbols. Ignored for equities. */
  readonly market?: string;
}

/**
 * Symbols shown on the ticker strip. Indices are tracked via ETF proxies on
 * the free tier (see MarketProvider docs): SPY→S&P 500, QQQ→NASDAQ, DIA→DOW.
 * Extend this list as the strip grows.
 */
export const MARKET_SYMBOLS: readonly MarketSymbol[] = [
  { symbol: "S&P 500", ticker: "SPY", provider: "equity" },
  { symbol: "NASDAQ", ticker: "QQQ", provider: "equity" },
  { symbol: "DOW", ticker: "DIA", provider: "equity" },
  { symbol: "AAPL", ticker: "AAPL", provider: "equity" },
  { symbol: "NVDA", ticker: "NVDA", provider: "equity" },
  { symbol: "BTC", ticker: "BTC", provider: "crypto", market: "USD" },
];

/** Network timeout for a single source fetch, in milliseconds. */
export const FETCH_TIMEOUT_MS = 15_000;

/** Default sector when nothing else matches. */
export const DEFAULT_SECTOR = "world" as const;
