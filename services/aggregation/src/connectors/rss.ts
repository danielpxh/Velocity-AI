/**
 * RSS/Atom poller. Fetches each configured feed with rss-parser, maps every
 * entry into a RawEntry, and isolates failures per feed so one broken source
 * never takes down the poll.
 */

import Parser from "rss-parser";
import type { FeedSource } from "../config.js";
import { RSS_FEEDS, FETCH_TIMEOUT_MS } from "../config.js";
import { logger } from "../logger.js";
import type { RawEntry } from "../normalise.js";

/** Extra fields we read off items beyond rss-parser's defaults. */
interface ExtraItemFields {
  readonly "media:content"?: { readonly $?: { readonly url?: string } };
  readonly "media:thumbnail"?: { readonly $?: { readonly url?: string } };
  readonly "content:encoded"?: string;
}

type FeedItem = Parser.Item & ExtraItemFields;

const parser: Parser<Record<string, unknown>, ExtraItemFields> = new Parser({
  timeout: FETCH_TIMEOUT_MS,
  customFields: {
    item: ["media:content", "media:thumbnail", "content:encoded"],
  },
});

function firstString(...values: Array<string | undefined>): string | undefined {
  for (const value of values) {
    if (typeof value === "string" && value.trim() !== "") {
      return value.trim();
    }
  }
  return undefined;
}

function extractImageUrl(item: FeedItem): string | undefined {
  const enclosureUrl =
    item.enclosure?.type?.startsWith("image/") === true
      ? item.enclosure.url
      : undefined;
  return firstString(
    item["media:content"]?.$?.url,
    item["media:thumbnail"]?.$?.url,
    enclosureUrl,
  );
}

function mapItem(item: FeedItem, source: FeedSource): RawEntry | undefined {
  const title = firstString(item.title);
  if (title === undefined) {
    return undefined;
  }

  const summary = firstString(item.contentSnippet, item.summary);
  const body = firstString(item["content:encoded"], item.content);
  const tags = (item.categories ?? [])
    .map((c) => (typeof c === "string" ? c.trim() : ""))
    .filter((c) => c.length > 0);

  const entry: RawEntry = {
    kind: "article",
    title,
    url: firstString(item.link),
    summary,
    body,
    imageUrl: extractImageUrl(item),
    publishedAt: firstString(item.isoDate, item.pubDate),
    source: { name: source.name, iconUrl: source.iconUrl },
    tags,
    defaultSector: source.defaultSector,
  };
  return entry;
}

/** Fetches and maps a single feed. Never throws — logs and returns []. */
async function pollFeed(source: FeedSource): Promise<RawEntry[]> {
  try {
    const feed = await parser.parseURL(source.url);
    const items = (feed.items ?? []) as FeedItem[];
    const entries: RawEntry[] = [];
    for (const item of items) {
      const mapped = mapItem(item, source);
      if (mapped !== undefined) {
        entries.push(mapped);
      }
    }
    logger.info("rss feed polled", {
      source: source.name,
      fetched: items.length,
      mapped: entries.length,
    });
    return entries;
  } catch (error) {
    logger.error("rss feed failed", {
      source: source.name,
      url: source.url,
      error: error instanceof Error ? error.message : String(error),
    });
    return [];
  }
}

/** Polls every configured RSS/Atom feed concurrently and flattens results. */
export async function pollRssFeeds(
  feeds: readonly FeedSource[] = RSS_FEEDS,
): Promise<RawEntry[]> {
  const results = await Promise.all(feeds.map((feed) => pollFeed(feed)));
  return results.flat();
}
