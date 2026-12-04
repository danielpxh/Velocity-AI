# Velocity AI — Data Model

Every source item, whether an article, a tweet, or a market blurb, is normalised into one schema so the clients only ever deal with a single shape.

## Normalised item

```ts
type Sector =
  | "finance"
  | "tech"
  | "gaming"
  | "sports"
  | "world"
  | "crypto";

type ItemKind = "article" | "tweet" | "market";

interface NewsItem {
  id: string;              // stable UUID
  kind: ItemKind;          // article | tweet | market — drives card rendering
  title: string;           // headline, or tweet text for tweets
  summary: string;         // AI one-line digest
  body?: string;           // full text when available
  url: string;             // canonical link
  imageUrl?: string;

  source: {
    name: string;          // "Reuters", "IGN", "@elonmusk"
    handle?: string;       // for tweets: "@elonmusk"
    avatarUrl?: string;
    iconUrl?: string;
  };

  sector: Sector;
  tags: string[];          // free-form topic tags

  timestamp: string;       // ISO 8601, original publish time
  ingestedAt: string;      // ISO 8601, when we saw it

  engagementScore: number; // normalised 0–1, drives ranking
  rankScore?: number;      // computed per-user by ranker

  clusterId?: string;      // same-story cluster (dedup)
  dedupHash: string;       // URL hash + headline fingerprint
}
```

## Market tick (ticker strip)

```ts
interface MarketTick {
  symbol: string;          // "S&P 500", "BTC", "AAPL", "NVDA"
  price: number;
  changePct: number;       // e.g. +0.8, -0.4
  asOf: string;            // ISO 8601
}
```

## User interest profile

```ts
interface InterestProfile {
  userId: string;
  weights: Record<Sector, number>;  // 0–1 affinity per sector, learned from reads
  followedHandles: string[];        // X accounts the user tracks
  mutedSources: string[];
  updatedAt: string;
}
```

## Dedup strategy

Two distinct mechanisms, at different stages:

**1. Exact dedup (ingestion, `services/aggregation`).** `dedupHash` =
`sha256("url:" + canonical URL)` when a usable http(s) URL exists, else
`sha256("headline:" + fingerprint)` (lowercased, punctuation stripped,
stopwords dropped, tokens sorted + deduped). A unique index on `dedupHash`
guarantees the same URL or an identical headline token set can never land
twice.

**2. Same-story clustering (processing, `services/processing`).** Exact dedup
cannot see the same story reported by different outlets with different URLs and
wording. The clustering stage compares normalised headlines by token-set
Jaccard similarity (within the same sector) and assigns matches a shared
`clusterId`. The personalised ranker then collapses each cluster to its single
highest-scoring item for display.

> Embedding-based clustering (via the reserved `pgvector` column) would catch
> same-story items that share little headline vocabulary; the token-Jaccard
> clusterer is the current, dependency-free implementation.

## Storage notes

- PostgreSQL full-text index on `title` + `summary` + `body`.
- `pgvector` column reserved for future embedding-based semantic clustering.
- Redis holds the hot feed (ranked IDs) per sector with a short TTL.
