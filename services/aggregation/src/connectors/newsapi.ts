/**
 * NewsAPI connector. Reads NEWSAPI_KEY from the environment; when it is absent
 * the connector logs a clear warning and returns an empty list instead of
 * crashing, so ingestion still runs on the other sources.
 */

import { NEWSAPI_ENDPOINT } from "../config.js";
import { optionalEnv } from "../env.js";
import { fetchJson, HttpError } from "../http.js";
import { logger } from "../logger.js";
import type { RawEntry } from "../normalise.js";

/** Shape of a NewsAPI article, narrowed to the fields we consume. */
interface NewsApiArticle {
  readonly source?: { readonly id?: string | null; readonly name?: string | null };
  readonly author?: string | null;
  readonly title?: string | null;
  readonly description?: string | null;
  readonly url?: string | null;
  readonly urlToImage?: string | null;
  readonly publishedAt?: string | null;
  readonly content?: string | null;
}

interface NewsApiResponse {
  readonly status?: string;
  readonly code?: string;
  readonly message?: string;
  readonly totalResults?: number;
  readonly articles?: readonly NewsApiArticle[];
}

function toOptional(value: string | null | undefined): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
}

function mapArticle(article: NewsApiArticle): RawEntry | undefined {
  const title = toOptional(article.title);
  if (title === undefined) {
    return undefined;
  }
  const sourceName = toOptional(article.source?.name) ?? "NewsAPI";

  return {
    kind: "article",
    title,
    url: toOptional(article.url),
    summary: toOptional(article.description),
    body: toOptional(article.content),
    imageUrl: toOptional(article.urlToImage),
    publishedAt: toOptional(article.publishedAt),
    source: { name: sourceName },
    tags: [],
  };
}

/**
 * Fetches top headlines from NewsAPI. Returns [] (never throws) when the key is
 * missing or the request fails, logging the reason.
 */
export async function pollNewsApi(): Promise<RawEntry[]> {
  const apiKey = optionalEnv("NEWSAPI_KEY");
  if (apiKey === undefined) {
    logger.warn(
      "NEWSAPI_KEY not set — skipping NewsAPI connector. Set it in .env to enable.",
    );
    return [];
  }

  try {
    const response = await fetchJson<NewsApiResponse>(NEWSAPI_ENDPOINT, {
      headers: { "X-Api-Key": apiKey },
    });

    if (response.status !== "ok") {
      logger.error("NewsAPI returned an error status", {
        status: response.status,
        code: response.code,
        message: response.message,
      });
      return [];
    }

    const articles = response.articles ?? [];
    const entries: RawEntry[] = [];
    for (const article of articles) {
      const mapped = mapArticle(article);
      if (mapped !== undefined) {
        entries.push(mapped);
      }
    }
    logger.info("NewsAPI polled", {
      fetched: articles.length,
      mapped: entries.length,
    });
    return entries;
  } catch (error) {
    const status = error instanceof HttpError ? error.status : undefined;
    logger.error("NewsAPI request failed", {
      status,
      error: error instanceof Error ? error.message : String(error),
    });
    return [];
  }
}
