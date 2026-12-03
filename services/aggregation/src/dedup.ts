/**
 * Deduplication helpers.
 *
 * dedupHash is a sha256 over two signals:
 *   1. the canonical URL (scheme/host lowercased, tracking params and fragments
 *      stripped) when a usable URL exists, and
 *   2. a normalised-headline token fingerprint (lowercased, punctuation
 *      removed, stopwords dropped, tokens sorted and deduplicated).
 *
 * Two items with the same canonical URL, or the same headline fingerprint and
 * no URL, collapse to the same hash. The store checks for an existing row with
 * that hash before inserting (see store.ts).
 */

import { createHash } from "node:crypto";

/** Tracking query params removed when canonicalising a URL. */
const TRACKING_PARAMS: readonly string[] = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "utm_id",
  "fbclid",
  "gclid",
  "mc_cid",
  "mc_eid",
  "ref",
  "ref_src",
  "cmp",
];

/** Common English stopwords dropped from the headline fingerprint. */
const STOPWORDS: ReadonlySet<string> = new Set([
  "a",
  "an",
  "the",
  "and",
  "or",
  "but",
  "of",
  "to",
  "in",
  "on",
  "for",
  "with",
  "at",
  "by",
  "from",
  "as",
  "is",
  "are",
  "was",
  "were",
  "be",
  "been",
  "it",
  "its",
  "this",
  "that",
  "these",
  "those",
  "has",
  "have",
  "had",
  "will",
  "would",
  "can",
  "could",
]);

/**
 * Canonicalises a URL for hashing. Returns undefined when the input is not a
 * valid absolute http(s) URL, so callers fall back to the headline.
 */
export function canonicalUrl(raw: string | undefined): string | undefined {
  if (raw === undefined || raw.trim() === "") {
    return undefined;
  }
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    return undefined;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return undefined;
  }

  parsed.hash = "";
  parsed.hostname = parsed.hostname.toLowerCase();
  parsed.protocol = parsed.protocol.toLowerCase();

  for (const param of TRACKING_PARAMS) {
    parsed.searchParams.delete(param);
  }
  parsed.searchParams.sort();

  // Drop a trailing slash on the path (but keep the root "/").
  if (parsed.pathname.length > 1 && parsed.pathname.endsWith("/")) {
    parsed.pathname = parsed.pathname.slice(0, -1);
  }

  return parsed.toString();
}

/**
 * Builds a normalised token fingerprint of a headline: lowercase, strip
 * punctuation, drop stopwords, sort and dedupe the remaining tokens.
 */
export function headlineFingerprint(title: string): string {
  const tokens = title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((token) => token.length > 0 && !STOPWORDS.has(token));

  const unique = Array.from(new Set(tokens)).sort();
  return unique.join(" ");
}

export interface DedupInput {
  readonly url?: string;
  readonly title: string;
}

/**
 * Computes the dedupHash. Uses the canonical URL when available (prefixed so a
 * URL hash and a headline hash never collide), otherwise the headline
 * fingerprint.
 */
export function computeDedupHash(input: DedupInput): string {
  const url = canonicalUrl(input.url);
  const fingerprint = headlineFingerprint(input.title);

  const basis =
    url !== undefined ? `url:${url}` : `headline:${fingerprint}`;

  return createHash("sha256").update(basis, "utf8").digest("hex");
}
