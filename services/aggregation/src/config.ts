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
