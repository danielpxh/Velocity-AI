/**
 * Market-data connector. Fetches quotes from Alpha Vantage for the configured
 * MARKET_SYMBOLS and maps them into @velocity/schema MarketTick[].
 *
 * Mirrors the NewsAPI connector's contract: reads ALPHA_VANTAGE_KEY via
 * optionalEnv and, when it is missing, logs a clear warning and returns [] —
 * never throwing. Each symbol is fetched in its own try/catch so a single
 * rate-limited or malformed response cannot sink the others.
 *
 * Alpha Vantage quirks this module defends against:
 *  - Rate limits and usage notices arrive with HTTP 200 and a `Note`,
 *    `Information`, or `Error Message` field instead of data.
 *  - Numeric fields are delivered as strings and must be parsed and validated.
 */

import type { MarketTick } from "@velocity/schema";
import {
  ALPHA_VANTAGE_ENDPOINT,
  MARKET_SYMBOLS,
  type MarketSymbol,
} from "../config.js";
import { optionalEnv } from "../env.js";
import { fetchJson, HttpError } from "../http.js";
import { logger } from "../logger.js";

/**
 * Common envelope fields Alpha Vantage uses to signal a non-data response
 * (rate limit, invalid call, or a usage note) on an HTTP 200.
 */
interface AlphaVantageEnvelope {
  readonly Note?: string;
  readonly Information?: string;
  readonly "Error Message"?: string;
}

/** GLOBAL_QUOTE response for equities and ETFs. */
interface GlobalQuoteResponse extends AlphaVantageEnvelope {
  readonly "Global Quote"?: {
    readonly "05. price"?: string;
    readonly "10. change percent"?: string;
    readonly "07. latest trading day"?: string;
  };
}

/** DIGITAL_CURRENCY_DAILY response for crypto symbols. */
interface DigitalCurrencyResponse extends AlphaVantageEnvelope {
  readonly "Time Series (Digital Currency Daily)"?: Readonly<
    Record<string, Readonly<Record<string, string>>>
  >;
}

/** Detects and logs an Alpha Vantage usage note / error envelope. */
function envelopeIssue(
  envelope: AlphaVantageEnvelope,
  symbol: MarketSymbol,
): boolean {
  const message =
    envelope["Error Message"] ?? envelope.Note ?? envelope.Information;
  if (message !== undefined) {
    logger.warn("Alpha Vantage returned a notice instead of data", {
      symbol: symbol.symbol,
      ticker: symbol.ticker,
      message,
    });
    return true;
  }
  return false;
}

/** Parses a finite number from an untrusted string; undefined when invalid. */
function parseNumber(value: string | undefined): number | undefined {
  if (typeof value !== "string" || value.trim() === "") {
    return undefined;
  }
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

/** Parses a "1.23%" style change-percent string into a number. */
function parseChangePercent(value: string | undefined): number | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  return parseNumber(value.replace("%", "").trim());
}

/** Turns an Alpha Vantage trading day (or now) into an ISO 8601 timestamp. */
function toIsoAsOf(day: string | undefined): string {
  if (typeof day === "string") {
    const parsed = new Date(day);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString();
    }
  }
  return new Date().toISOString();
}

function buildUrl(params: Readonly<Record<string, string>>): string {
  const url = new URL(ALPHA_VANTAGE_ENDPOINT);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  return url.toString();
}

/** Fetches one equity/ETF quote via GLOBAL_QUOTE. */
async function fetchEquity(
  symbol: MarketSymbol,
  apiKey: string,
): Promise<MarketTick | undefined> {
  const url = buildUrl({
    function: "GLOBAL_QUOTE",
    symbol: symbol.ticker,
    apikey: apiKey,
  });
  const response = await fetchJson<GlobalQuoteResponse>(url);
  if (envelopeIssue(response, symbol)) {
    return undefined;
  }

  const quote = response["Global Quote"];
  const price = parseNumber(quote?.["05. price"]);
  const changePct = parseChangePercent(quote?.["10. change percent"]);
  if (price === undefined || changePct === undefined) {
    logger.warn("Alpha Vantage quote missing price/change", {
      symbol: symbol.symbol,
      ticker: symbol.ticker,
    });
    return undefined;
  }

  return {
    symbol: symbol.symbol,
    price,
    changePct,
    asOf: toIsoAsOf(quote?.["07. latest trading day"]),
  };
}

/**
 * Fetches one crypto quote via DIGITAL_CURRENCY_DAILY and derives the latest
 * close plus the day-over-day percent change from the two most recent days.
 */
async function fetchCrypto(
  symbol: MarketSymbol,
  apiKey: string,
): Promise<MarketTick | undefined> {
  const market = symbol.market ?? "USD";
  const url = buildUrl({
    function: "DIGITAL_CURRENCY_DAILY",
    symbol: symbol.ticker,
    market,
    apikey: apiKey,
  });
  const response = await fetchJson<DigitalCurrencyResponse>(url);
  if (envelopeIssue(response, symbol)) {
    return undefined;
  }

  const series = response["Time Series (Digital Currency Daily)"];
  if (series === undefined || typeof series !== "object") {
    logger.warn("Alpha Vantage crypto series missing", {
      symbol: symbol.symbol,
      ticker: symbol.ticker,
    });
    return undefined;
  }

  // Dates are ISO (YYYY-MM-DD) so a descending string sort is chronological.
  const dates = Object.keys(series).sort((a, b) => b.localeCompare(a));
  const latestDate = dates[0];
  if (latestDate === undefined) {
    logger.warn("Alpha Vantage crypto series empty", {
      symbol: symbol.symbol,
      ticker: symbol.ticker,
    });
    return undefined;
  }

  const closeKey = `4a. close (${market})`;
  const latestClose = parseNumber(series[latestDate]?.[closeKey]);
  if (latestClose === undefined) {
    logger.warn("Alpha Vantage crypto close missing", {
      symbol: symbol.symbol,
      ticker: symbol.ticker,
    });
    return undefined;
  }

  const previousDate = dates[1];
  const previousClose =
    previousDate !== undefined
      ? parseNumber(series[previousDate]?.[closeKey])
      : undefined;
  const changePct =
    previousClose !== undefined && previousClose !== 0
      ? ((latestClose - previousClose) / previousClose) * 100
      : 0;

  return {
    symbol: symbol.symbol,
    price: latestClose,
    changePct,
    asOf: toIsoAsOf(latestDate),
  };
}

/** Fetches a single symbol, isolating its failures. */
async function fetchSymbol(
  symbol: MarketSymbol,
  apiKey: string,
): Promise<MarketTick | undefined> {
  try {
    return symbol.provider === "crypto"
      ? await fetchCrypto(symbol, apiKey)
      : await fetchEquity(symbol, apiKey);
  } catch (error) {
    const status = error instanceof HttpError ? error.status : undefined;
    logger.error("market symbol fetch failed", {
      symbol: symbol.symbol,
      ticker: symbol.ticker,
      status,
      error: error instanceof Error ? error.message : String(error),
    });
    return undefined;
  }
}

/**
 * Fetches quotes for every configured market symbol. Returns [] (never throws)
 * when ALPHA_VANTAGE_KEY is missing, logging the reason. Partial results are
 * expected: symbols that fail or are rate-limited are simply omitted.
 *
 * Symbols are fetched sequentially to stay within the free tier's strict
 * per-minute rate limit rather than bursting all requests at once.
 */
export async function pollMarketData(
  symbols: readonly MarketSymbol[] = MARKET_SYMBOLS,
): Promise<MarketTick[]> {
  const apiKey = optionalEnv("ALPHA_VANTAGE_KEY");
  if (apiKey === undefined) {
    logger.warn(
      "ALPHA_VANTAGE_KEY not set — skipping market connector. Set it in .env to enable.",
    );
    return [];
  }

  const ticks: MarketTick[] = [];
  for (const symbol of symbols) {
    const tick = await fetchSymbol(symbol, apiKey);
    if (tick !== undefined) {
      ticks.push(tick);
    }
  }

  logger.info("market data polled", {
    requested: symbols.length,
    fetched: ticks.length,
  });
  return ticks;
}
